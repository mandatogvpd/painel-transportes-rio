"""IQT: os relatórios trimestrais da SMTR só existem em PDF.

Fluxo:
1. `descobrir_urls()` junta os endereços conhecidos (dados/fontes/iqt/urls.txt) com os que a
   busca do site da SMTR devolver.
2. `baixar_faltantes()` baixa os PDFs que ainda não estão em dados/fontes/iqt/.
   Se o site bloquear o robô, basta colocar o PDF nessa pasta pelo GitHub.
3. `processar_pasta()` lê cada PDF, confere as notas e grava um arquivo por trimestre em
   dados/historico/iqt/<AAAA>T<n>.parquet, usando a versão mais nova de cada trimestre.
"""

from __future__ import annotations

import hashlib
import re
import unicodedata
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import unquote, urlparse

import pyarrow as pa

from painel import config, historico

INDICADORES = ("ia", "ifpa", "imf", "ir", "id", "iac", "isu")
NOME_INDICADORES = {
    "ia": "Atendimento",
    "ifpa": "Faixas sem penalidade",
    "imf": "Idade média da frota",
    "ir": "Regularidade",
    "id": "Infrações disciplinares",
    "iac": "Ar-condicionado",
    "isu": "Satisfação do usuário",
}

_NUMERO = r"\d,\d{2}"
_NA = r"N\.?\s?/?A\.?|-|—|–"
_VALOR = rf"(?:{_NUMERO}|{_NA})"
_LINHA = re.compile(
    rf"^(?P<servico>[A-Z]{{0,5}}\d{{1,4}}[A-Z]{{0,4}})\s+"
    rf"(?P<km>\d{{1,3}}(?:\.\d{{3}})*,\d{{2}})\s+"
    rf"(?P<valores>(?:{_VALOR}\s+){{7}}{_NUMERO})\s*$"
)
_TRIMESTRE_TEXTO = re.compile(r"\b([1-4])\s*T\s*/\s*(20\d{2})\b")
_TRIMESTRE_ARQUIVO = re.compile(r"([1-4])T[_\-\s]?(20\d{2})", re.IGNORECASE)
_TRIMESTRE_EXTENSO = re.compile(
    r"(primeiro|segundo|terceiro|quarto|último|ultimo)\s+trimestre\s+de\s+(20\d{2})",
    re.IGNORECASE,
)
_ORDINAIS = {"primeiro": 1, "segundo": 2, "terceiro": 3, "quarto": 4, "último": 4, "ultimo": 4}
_VERSAO = re.compile(r"(?<![A-Za-z])v(\d{1,2})(?![A-Za-z0-9])", re.IGNORECASE)

MINIMO_SERVICOS = 200
TOLERANCIA_MEDIA = 0.011


class ErroIQT(Exception):
    pass


def numero_br(texto: str) -> float | None:
    texto = texto.strip()
    if re.fullmatch(_NA, texto):
        return None
    return float(texto.replace(".", "").replace(",", "."))


@dataclass
class Relatorio:
    trimestre: str  # ex.: 2026T2
    versao: int
    arquivo: str
    sha256: str
    linhas: list[dict] = field(default_factory=list)
    avisos: list[str] = field(default_factory=list)


_TRIMESTRE_CABECALHO = re.compile(r"SPPO\s*-\s*([1-4])T\s*/\s*(20\d{2})")


def identificar_trimestre(texto: str, nome_arquivo: str) -> str:
    """Ordem: cabeçalho do relatório, nome do arquivo, texto, trimestre por extenso."""
    tentativas = (
        (_TRIMESTRE_CABECALHO, texto[:8000]),
        (_TRIMESTRE_ARQUIVO, nome_arquivo),
        (_TRIMESTRE_TEXTO, texto[:4000]),
    )
    for padrao, fonte in tentativas:
        achado = padrao.search(fonte)
        if achado:
            return f"{achado.group(2)}T{achado.group(1)}"
    achado = _TRIMESTRE_EXTENSO.search(texto[:6000])
    if achado:
        n = _ORDINAIS[achado.group(1).lower()]
        return f"{achado.group(2)}T{n}"
    raise ErroIQT(f"não consegui identificar o trimestre de {nome_arquivo}")


def identificar_versao(texto: str, nome_arquivo: str) -> int:
    cabecalho = re.search(r"SPPO\s*-\s*[1-4]T/20\d{2}\s+v(\d+)", texto[:6000])
    if cabecalho:
        return int(cabecalho.group(1))
    achado = _VERSAO.search(nome_arquivo)
    return int(achado.group(1)) if achado else 0


def ler_linhas(texto: str) -> list[dict]:
    """Extrai as linhas da tabela "IQT por Serviço" do texto do PDF."""
    linhas: dict[str, dict] = {}
    for bruta in texto.splitlines():
        linha = re.sub(r"\s+", " ", bruta).strip()
        achado = _LINHA.match(linha)
        if not achado:
            continue
        valores = achado.group("valores").split()
        registro = {
            "servico": achado.group("servico"),
            "km_planejada": numero_br(achado.group("km")),
            **{nome: numero_br(v) for nome, v in zip(INDICADORES, valores[:7], strict=True)},
            "iqt": numero_br(valores[7]),
        }
        anterior = linhas.get(registro["servico"])
        if anterior and anterior != registro:
            raise ErroIQT(f"serviço {registro['servico']} aparece com valores diferentes")
        linhas[registro["servico"]] = registro
    return list(linhas.values())


def conferir(linhas: list[dict]) -> list[str]:
    """Erros graves viram exceção; diferenças pequenas viram aviso."""
    if len(linhas) < MINIMO_SERVICOS:
        raise ErroIQT(f"só {len(linhas)} serviços lidos; esperado pelo menos {MINIMO_SERVICOS}")
    avisos = []
    for r in linhas:
        for nome in (*INDICADORES, "iqt"):
            v = r[nome]
            if v is not None and not 0 <= v <= 1:
                raise ErroIQT(f"{r['servico']}: {nome.upper()} = {v} fora de 0 a 1")
        presentes = [r[n] for n in INDICADORES if r[n] is not None]
        if presentes:
            media = sum(presentes) / len(presentes)
            if abs(media - r["iqt"]) > TOLERANCIA_MEDIA:
                avisos.append(
                    f"{r['servico']}: IQT {r['iqt']:.2f} difere da média simples dos "
                    f"indicadores ({media:.3f})"
                )
    return avisos


def ler_pdf(caminho: Path) -> Relatorio:
    import pdfplumber

    with pdfplumber.open(caminho) as pdf:
        texto = "\n".join((pagina.extract_text() or "") for pagina in pdf.pages)
    return ler_texto(texto, caminho.name, hashlib.sha256(caminho.read_bytes()).hexdigest())


def ler_texto(texto: str, nome_arquivo: str, sha256: str = "") -> Relatorio:
    relatorio = Relatorio(
        trimestre=identificar_trimestre(texto, nome_arquivo),
        versao=identificar_versao(texto, nome_arquivo),
        arquivo=nome_arquivo,
        sha256=sha256,
        linhas=ler_linhas(texto),
    )
    relatorio.avisos = conferir(relatorio.linhas)
    return relatorio


def para_tabela(relatorio: Relatorio) -> pa.Table:
    ano, tri = relatorio.trimestre.split("T")
    colunas = {
        "trimestre": [relatorio.trimestre] * len(relatorio.linhas),
        "ano": [int(ano)] * len(relatorio.linhas),
        "tri": [int(tri)] * len(relatorio.linhas),
        "versao": [relatorio.versao] * len(relatorio.linhas),
        "servico": [r["servico"] for r in relatorio.linhas],
        "km_planejada": [r["km_planejada"] for r in relatorio.linhas],
        **{n: [r[n] for r in relatorio.linhas] for n in (*INDICADORES, "iqt")},
        "arquivo_origem": [relatorio.arquivo] * len(relatorio.linhas),
        "sha256_origem": [relatorio.sha256] * len(relatorio.linhas),
    }
    esquema = pa.schema(
        [
            ("trimestre", pa.string()),
            ("ano", pa.int16()),
            ("tri", pa.int8()),
            ("versao", pa.int8()),
            ("servico", pa.string()),
            ("km_planejada", pa.float64()),
            *[(n, pa.float64()) for n in (*INDICADORES, "iqt")],
            ("arquivo_origem", pa.string()),
            ("sha256_origem", pa.string()),
        ]
    )
    return pa.Table.from_pydict(colunas, schema=esquema)


def processar_pasta(pasta: Path | None = None, raiz_historico: Path | None = None) -> list[str]:
    """Lê todos os PDFs e grava a versão mais nova de cada trimestre. Devolve o relatório."""
    pasta = pasta or config.FONTES_IQT
    mensagens: list[str] = []
    melhores: dict[str, Relatorio] = {}
    for pdf in sorted(pasta.glob("*.pdf")):
        try:
            rel = ler_pdf(pdf)
        except Exception as erro:  # noqa: BLE001 - um PDF ruim não impede os outros
            mensagens.append(f"❌ {pdf.name}: {erro}")
            continue
        atual = melhores.get(rel.trimestre)
        if atual is None or (rel.versao, rel.arquivo) > (atual.versao, atual.arquivo):
            melhores[rel.trimestre] = rel
        mensagens.append(
            f"✅ {pdf.name}: {rel.trimestre} v{rel.versao}, {len(rel.linhas)} serviços"
            + (f", {len(rel.avisos)} aviso(s)" if rel.avisos else "")
        )
    for trimestre, rel in sorted(melhores.items()):
        destino = (raiz_historico or config.HISTORICO) / "iqt" / f"{trimestre}.parquet"
        estado = historico.gravar(destino, historico.para_bytes(para_tabela(rel), ("servico",)))
        mensagens.append(f"{trimestre}: usando {rel.arquivo} (v{rel.versao}) → {estado}")
        for aviso in rel.avisos[:10]:
            mensagens.append(f"  ⚠️ {aviso}")
        if len(rel.avisos) > 10:
            mensagens.append(f"  ⚠️ … e mais {len(rel.avisos) - 10} aviso(s)")
    return mensagens


# ---------------------------------------------------------------- download


def _nome_arquivo(url: str) -> str:
    nome = unquote(Path(urlparse(url).path).name)
    nome = unicodedata.normalize("NFKD", nome).encode("ascii", "ignore").decode()
    return re.sub(r"[^A-Za-z0-9._-]+", "-", nome)


def _parece_iqt(texto: str) -> bool:
    t = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode().lower()
    return "qualidade" in t and "transporte" in t and "sppo" in t


def descobrir_urls(pasta: Path | None = None, buscar_no_site: bool = True) -> list[str]:
    pasta = pasta or config.FONTES_IQT
    urls: list[str] = []
    lista = pasta / "urls.txt"
    if lista.exists():
        for linha in lista.read_text(encoding="utf-8").splitlines():
            linha = linha.strip()
            if linha and not linha.startswith("#"):
                urls.append(linha)
    if buscar_no_site:
        urls.extend(_buscar_no_wordpress())
    vistos: set[str] = set()
    return [u for u in urls if not (u in vistos or vistos.add(u))]


def _buscar_no_wordpress() -> list[str]:
    """O site da SMTR é WordPress; a API pública de mídia lista os PDFs publicados."""
    import requests

    encontrados = []
    for termo in ("Qualidade de Transportes do SPPO", "Indice de Qualidade de Transportes"):
        try:
            resposta = requests.get(
                "https://transportes.prefeitura.rio/wp-json/wp/v2/media",
                params={"search": termo, "per_page": 100, "mime_type": "application/pdf"},
                headers={"User-Agent": config.AGENTE_HTTP},
                timeout=30,
            )
            resposta.raise_for_status()
            for item in resposta.json():
                url = item.get("source_url", "")
                titulo = (item.get("title") or {}).get("rendered", "")
                if url.lower().endswith(".pdf") and _parece_iqt(titulo + " " + url):
                    encontrados.append(url)
        except Exception:  # noqa: BLE001 - a busca é um bônus; a lista fixa continua valendo
            continue
    return encontrados


def _descrever_resposta(resposta) -> str:
    """Resume o que o site devolveu no lugar do PDF, para o aviso dizer o motivo."""
    tipo = resposta.headers.get("content-type", "?").split(";")[0]
    servidor = resposta.headers.get("server", "?")
    achado = re.search(r"<title[^>]*>(.*?)</title>", resposta.text[:5000], re.I | re.S)
    titulo = re.sub(r"\s+", " ", achado.group(1)).strip()[:120] if achado else "sem título"
    return (
        f"HTTP {resposta.status_code}, tipo {tipo}, servidor {servidor}, "
        f"{len(resposta.content)} bytes, título da página: {titulo!r}"
    )


def baixar_faltantes(pasta: Path | None = None, buscar_no_site: bool = True) -> list[str]:
    import requests

    pasta = pasta or config.FONTES_IQT
    pasta.mkdir(parents=True, exist_ok=True)
    mensagens = []
    for url in descobrir_urls(pasta, buscar_no_site):
        destino = pasta / _nome_arquivo(url)
        if destino.exists():
            continue
        try:
            resposta = requests.get(
                url,
                headers={
                    "User-Agent": config.AGENTE_HTTP,
                    "Accept": "application/pdf,*/*;q=0.8",
                    "Accept-Language": "pt-BR,pt;q=0.9",
                },
                timeout=120,
            )
            resposta.raise_for_status()
            if not resposta.content.startswith(b"%PDF"):
                raise ErroIQT(
                    "o endereço não devolveu um PDF (o site pode ter bloqueado o robô). "
                    + _descrever_resposta(resposta)
                )
            destino.write_bytes(resposta.content)
            mensagens.append(f"⬇️ baixado: {destino.name}")
        except Exception as erro:  # noqa: BLE001
            mensagens.append(f"⚠️ não consegui baixar {url}: {erro}")
    return mensagens

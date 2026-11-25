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
import json
import re
import unicodedata
from dataclasses import dataclass, field
from datetime import UTC, date, datetime
from html import unescape
from pathlib import Path
from urllib.parse import unquote, urljoin, urlparse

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
    # A partir de 2026 a tabela traz o consórcio (1 ou 2 palavras, só letras) antes do km.
    rf"(?:(?P<consorcio>[^\W\d_]+(?:\s[^\W\d_]+)?)\s+)?"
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
    consorcios: list[dict] = field(default_factory=list)  # só relatórios de 2026 em diante
    sociedades: list[dict] = field(default_factory=list)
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
            "consorcio": achado.group("consorcio"),
            "km_planejada": numero_br(achado.group("km")),
            **{nome: numero_br(v) for nome, v in zip(INDICADORES, valores[:7], strict=True)},
            "iqt": numero_br(valores[7]),
        }
        anterior = linhas.get(registro["servico"])
        if anterior and anterior != registro:
            raise ErroIQT(f"serviço {registro['servico']} aparece com valores diferentes")
        linhas[registro["servico"]] = registro
    return list(linhas.values())


_AGREGADO = re.compile(
    r"^(?P<nome>[^\W\d_]+(?:\s[^\W\d_]+)*)\s+(?P<servicos>\d+)\s+"
    r"(?P<iqt>\d,\d{2})\s+(?P<km>\d{1,3}(?:\.\d{3})*,\d{2})$"
)


def ler_agregados(texto: str) -> tuple[list[dict], list[dict]]:
    """Tabelas 1 (por consórcio) e 2 (por sociedade consorciada), publicadas desde 2026.

    Devolve (consorcios, sociedades). Em relatórios mais antigos, que não têm essas
    tabelas, as duas listas vêm vazias.
    """
    consorcios: dict[str, dict] = {}
    sociedades: dict[str, dict] = {}
    destino: dict[str, dict] | None = None
    chave = ""
    for bruta in texto.splitlines():
        linha = re.sub(r"\s+", " ", bruta).strip()
        if re.match(r"^Tabela 1\s*:.*Cons[óo]rcio", linha, re.I):
            destino, chave = consorcios, "consorcio"
        elif re.match(r"^Tabela 2\s*:.*Sociedade", linha, re.I):
            destino, chave = sociedades, "sociedade"
        elif re.match(r"^(Tabela [3-9]\s*:|ANEXO)", linha, re.I):
            destino = None
        elif destino is not None and (achado := _AGREGADO.match(linha)):
            destino[achado.group("nome")] = {
                chave: achado.group("nome"),
                "n_servicos": int(achado.group("servicos")),
                "iqt": numero_br(achado.group("iqt")),
                "km_planejada_milhoes": numero_br(achado.group("km")),
            }
    return list(consorcios.values()), list(sociedades.values())


def conferir_agregados(
    linhas: list[dict], consorcios: list[dict], sociedades: list[dict]
) -> list[str]:
    """Confere o IQT por consórcio contra a média dos serviços ponderada pelo km.

    Os números publicados são os da SMTR; aqui só se avisa se algo não bate. Para as
    sociedades consorciadas não há conferência: o PDF não traz a divisão dos serviços
    compartilhados.
    """
    avisos = []
    if consorcios:
        total = sum(c["n_servicos"] for c in consorcios)
        if total != len(linhas):
            avisos.append(f"consórcios somam {total} serviços, mas foram lidos {len(linhas)}")
    for c in consorcios:
        do_consorcio = [
            r for r in linhas if r.get("consorcio") == c["consorcio"] and r["iqt"] is not None
        ]
        km = sum(r["km_planejada"] for r in do_consorcio)
        if not do_consorcio or not km:
            avisos.append(f"consórcio {c['consorcio']}: nenhum serviço encontrado para conferir")
            continue
        if len(do_consorcio) != c["n_servicos"]:
            avisos.append(
                f"consórcio {c['consorcio']}: tabela diz {c['n_servicos']} serviços, "
                f"lidos {len(do_consorcio)}"
            )
        ponderado = sum(r["iqt"] * r["km_planejada"] for r in do_consorcio) / km
        if abs(ponderado - c["iqt"]) > TOLERANCIA_MEDIA:
            avisos.append(
                f"consórcio {c['consorcio']}: IQT publicado {c['iqt']:.2f} difere da média "
                f"ponderada pelo km dos serviços ({ponderado:.3f})"
            )
    return avisos


def conferir(linhas: list[dict]) -> list[str]:
    """Leitura incompleta vira exceção; diferenças nos números viram aviso.

    Os valores são publicados exatamente como a SMTR divulgou, mesmo fora de 0 a 1
    (ex.: IR = 1,01): o painel não corrige nem trunca a fonte oficial, só avisa.
    """
    if len(linhas) < MINIMO_SERVICOS:
        raise ErroIQT(f"só {len(linhas)} serviços lidos; esperado pelo menos {MINIMO_SERVICOS}")
    avisos = []
    for r in linhas:
        for nome in (*INDICADORES, "iqt"):
            v = r[nome]
            if v is not None and not 0 <= v <= 1:
                avisos.append(
                    f"{r['servico']}: {nome.upper()} = {v:.2f} fora de 0 a 1 "
                    "(mantido como na fonte)"
                )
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
    relatorio.consorcios, relatorio.sociedades = ler_agregados(texto)
    relatorio.avisos = conferir(relatorio.linhas) + conferir_agregados(
        relatorio.linhas, relatorio.consorcios, relatorio.sociedades
    )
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
    campos = [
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
    # Desde 2026 a tabela por serviço traz o consórcio. A coluna só existe nesses trimestres:
    # assim os arquivos dos trimestres antigos continuam idênticos aos já gravados.
    if any(r.get("consorcio") for r in relatorio.linhas):
        colunas["consorcio"] = [r.get("consorcio") for r in relatorio.linhas]
        campos.insert(5, ("consorcio", pa.string()))
    return pa.Table.from_pydict(colunas, schema=pa.schema(campos))


def para_tabela_agregada(relatorio: Relatorio, tipo: str) -> pa.Table:
    """tipo: "consorcio" ou "sociedade". Valores exatamente como a SMTR publicou."""
    registros = relatorio.consorcios if tipo == "consorcio" else relatorio.sociedades
    ano, tri = relatorio.trimestre.split("T")
    n = len(registros)
    colunas = {
        "trimestre": [relatorio.trimestre] * n,
        "ano": [int(ano)] * n,
        "tri": [int(tri)] * n,
        "versao": [relatorio.versao] * n,
        tipo: [r[tipo] for r in registros],
        "n_servicos": [r["n_servicos"] for r in registros],
        "iqt": [r["iqt"] for r in registros],
        "km_planejada_milhoes": [r["km_planejada_milhoes"] for r in registros],
        "arquivo_origem": [relatorio.arquivo] * n,
        "sha256_origem": [relatorio.sha256] * n,
    }
    esquema = pa.schema(
        [
            ("trimestre", pa.string()),
            ("ano", pa.int16()),
            ("tri", pa.int8()),
            ("versao", pa.int8()),
            (tipo, pa.string()),
            ("n_servicos", pa.int32()),
            ("iqt", pa.float64()),
            ("km_planejada_milhoes", pa.float64()),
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
        for tipo, registros in (("consorcio", rel.consorcios), ("sociedade", rel.sociedades)):
            if not registros:
                continue
            destino_agregado = (
                (raiz_historico or config.HISTORICO) / f"iqt_{tipo}" / f"{trimestre}.parquet"
            )
            estado_agregado = historico.gravar(
                destino_agregado,
                historico.para_bytes(para_tabela_agregada(rel, tipo), (tipo,)),
            )
            mensagens.append(f"  {trimestre}: {len(registros)} por {tipo} → {estado_agregado}")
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


_TRIMESTRE_NO_NOME = re.compile(r"(^|[^0-9])[1-4]t[_-]?20\d{2}")


def eh_relatorio_de_resultado(url: str) -> bool:
    """Só os relatórios de RESULTADO do IQT (ex.: ...-SPPO-4T_2024.pdf).

    Fica de fora a nota técnica de metodologia e qualquer outro PDF do site. A mesma regra
    está em `infra/coletor-iqt/coletar-iqt.ps1` (função Test-RelatorioIQT): mude as duas juntas.
    """
    nome = _nome_arquivo(url).lower()
    return (
        nome.endswith(".pdf")
        and "resultado" in nome
        and "sppo" in nome
        and bool(_TRIMESTRE_NO_NOME.search(nome))
    )


PAGINA_IQT = "https://transportes.prefeitura.rio/indicequalidadesppo/"
COMPLEMENTARES = "complementares"  # subpasta: PDFs do site que não são relatórios de resultado


def _pdfs_da_pagina() -> list[str]:
    """Todos os PDFs da página pública do IQT (a API do WordPress do site dá 401)."""
    import requests

    try:
        resposta = requests.get(PAGINA_IQT, headers={"User-Agent": "Mozilla/5.0"}, timeout=30)
        resposta.raise_for_status()
    except Exception:  # noqa: BLE001 - a busca é um bônus; a lista fixa continua valendo
        return []
    links = re.findall(r"""href=["']([^"']+\.pdf[^"']*)""", resposta.text, re.I)
    return list(dict.fromkeys(urljoin(PAGINA_IQT, unescape(link)) for link in links))


def descobrir_urls(pasta: Path | None = None, buscar_no_site: bool = True) -> list[str]:
    """Relatórios de RESULTADO: lista fixa (urls.txt) mais o que a página do site trouxer."""
    pasta = pasta or config.FONTES_IQT
    urls: list[str] = []
    lista = pasta / "urls.txt"
    if lista.exists():
        for linha in lista.read_text(encoding="utf-8").splitlines():
            linha = linha.strip()
            if linha and not linha.startswith("#"):
                urls.append(linha)
    if buscar_no_site:
        urls.extend(u for u in _pdfs_da_pagina() if eh_relatorio_de_resultado(u))
    vistos: set[str] = set()
    return [u for u in urls if not (u in vistos or vistos.add(u))]


def descobrir_complementares(buscar_no_site: bool = True) -> list[str]:
    """Os demais PDFs da página (nota técnica, tabelas...): guardados, mas não lidos."""
    if not buscar_no_site:
        return []
    return [
        u
        for u in _pdfs_da_pagina()
        if not eh_relatorio_de_resultado(u) and _nome_arquivo(u).lower().endswith(".pdf")
    ]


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


def _baixar_pdf(url: str, destino: Path) -> str:
    import requests

    try:
        resposta = requests.get(
            url,
            headers={
                "User-Agent": "Mozilla/5.0",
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
        destino.parent.mkdir(parents=True, exist_ok=True)
        destino.write_bytes(resposta.content)
        return f"⬇️ baixado: {destino.parent.name}/{destino.name}"
    except Exception as erro:  # noqa: BLE001
        return f"⚠️ não consegui baixar {url}: {erro}"


def baixar_faltantes(pasta: Path | None = None, buscar_no_site: bool = True) -> list[str]:
    """Baixa o que ainda não está na pasta: os relatórios e, em `complementares/`, o resto."""
    pasta = pasta or config.FONTES_IQT
    pasta.mkdir(parents=True, exist_ok=True)
    mensagens = []
    alvos = [(u, pasta) for u in descobrir_urls(pasta, buscar_no_site)]
    alvos += [(u, pasta / COMPLEMENTARES) for u in descobrir_complementares(buscar_no_site)]
    for url, onde in alvos:
        destino = onde / _nome_arquivo(url)
        if not destino.exists():
            mensagens.append(_baixar_pdf(url, destino))
    return mensagens


# ---------------------------------------------------------------- coletor do gabinete

# O coletor roda toda segunda (o IQT é trimestral); os limites cobrem 1 e 3 execuções perdidas.
COLETOR_ALERTA_DIAS = 10
COLETOR_ERRO_DIAS = 21
TOKEN_ALERTA_DIAS = 30
TOKEN_ERRO_DIAS = 14


def _data_br(d: date) -> str:
    return d.strftime("%d/%m/%Y")


def verificar_coletor(
    caminho: Path | None = None, agora: datetime | None = None
) -> tuple[list[str], bool]:
    """Confere o sinal de vida do coletor do IQT (computador do gabinete, infra/coletor-iqt).

    Devolve (mensagens, coletor_configurado). Mensagens que começam com ❌ fazem o fluxo
    falhar e abrir um aviso; as com ⚠️ só aparecem no resumo da execução.
    """
    caminho = caminho or config.FONTES_IQT.parent / "coletor.json"
    if not caminho.exists():
        return (
            [
                "⚠️ O coletor do IQT (computador do gabinete) ainda não foi configurado: "
                "relatórios novos dependem de envio manual. Ver infra/coletor-iqt/LEIA-ME.md."
            ],
            False,
        )
    agora = agora or datetime.now(UTC)
    try:
        sinal = json.loads(caminho.read_text(encoding="utf-8"))
        ultima = datetime.fromisoformat(sinal["ultima_verificacao"].replace("Z", "+00:00"))
    except (ValueError, KeyError, TypeError):
        return (["⚠️ dados/fontes/coletor.json está ilegível; o coletor deve reescrevê-lo."], True)

    mensagens = []
    dias = (agora - ultima).total_seconds() / 86400
    quando = _data_br(ultima.date())
    if dias > COLETOR_ERRO_DIAS:
        mensagens.append(
            f"❌ O coletor do IQT não reporta há {int(dias)} dias "
            f"(última verificação em {quando}). Confira se o computador do gabinete está ligado "
            "e se a tarefa agendada continua ativa."
        )
    elif dias > COLETOR_ALERTA_DIAS:
        mensagens.append(f"⚠️ O coletor do IQT não reporta há {int(dias)} dias (desde {quando}).")
    else:
        mensagens.append(f"✅ Coletor do IQT: última verificação em {quando}.")

    falhas = sinal.get("falhas_na_ultima_execucao") or 0
    if falhas:
        mensagens.append(
            f"⚠️ Na última execução o coletor teve {falhas} falha(s). "
            "O registro fica em coletor.log no computador do gabinete."
        )

    validade = sinal.get("token_expira_em")
    if validade:
        try:
            restam = (date.fromisoformat(validade) - agora.date()).days
        except ValueError:
            restam = None
        if restam is not None:
            quando_vence = _data_br(date.fromisoformat(validade))
            ajuda = "Crie um token novo e rode o instalador de novo (infra/coletor-iqt/LEIA-ME.md)."
            if restam < 0:
                mensagens.append(f"❌ O token do coletor expirou em {quando_vence}. {ajuda}")
            elif restam < TOKEN_ERRO_DIAS:
                mensagens.append(
                    f"❌ O token do coletor expira em {restam} dia(s), em {quando_vence}. {ajuda}"
                )
            elif restam < TOKEN_ALERTA_DIAS:
                mensagens.append(
                    f"⚠️ O token do coletor expira em {restam} dias, em {quando_vence}. {ajuda}"
                )
    return mensagens, True

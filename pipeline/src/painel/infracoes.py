"""Descrição dos códigos de infração (07.I, 024.XV, 4.1…) que aparecem nas autuações.

As autuações (`monitoramento.autuacao_disciplinar_historico`) trazem só o código. O texto de cada
código está em `rj-smtr.veiculo.infracao` (histórico até jun/2025, 341 códigos), em caixa alta e sem
acento. Aqui o texto é lido uma vez e guardado em `dados/referencia/infracoes.json`, que o site usa.
Só se leem o código e o texto: nenhuma placa, permissão ou auto individual.

Rodar: `python -m painel referencia-infracoes` (precisa de acesso ao BigQuery; custo ~3,5 GB).

Um mesmo código pode ter textos diferentes conforme o decreto (ex.: 023.II é "ar-condicionado" no
Decreto 36.343/12 e "carroceria" no 37.154/13). Fica o texto mais frequente de cada código e a
quantidade de variantes é registrada, para o site avisar quando houver ambiguidade.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

from painel import config

ARQUIVO = config.DADOS / "referencia" / "infracoes.json"

CONSULTA = """
SELECT CAST(id_infracao AS STRING) AS codigo, infracao AS texto, COUNT(*) AS autos
FROM `rj-smtr.veiculo.infracao`
WHERE id_infracao IS NOT NULL AND infracao IS NOT NULL
GROUP BY 1, 2
"""

# A fonte vem sem acento; estas são as palavras mais comuns nos textos, para ler melhor.
ACENTOS = {
    "inoperancia": "inoperância",
    "servicos": "serviços",
    "servico": "serviço",
    "veiculo": "veículo",
    "veiculos": "veículos",
    "autorizacao": "autorização",
    "nao": "não",
    "operacao": "operação",
    "organizacao": "organização",
    "informacao": "informação",
    "sancao": "sanção",
    "penalidade": "penalidade",
    "acessibilidade": "acessibilidade",
    "pneumaticos": "pneumáticos",
    "eletronica": "eletrônica",
    "otico": "ótico",
    "oticos": "óticos",
    "dedetizacao": "dedetização",
    "estacoes": "estações",
    "intimacoes": "intimações",
    "comunicacoes": "comunicações",
    "apresentacao": "apresentação",
    "ordinaria": "ordinária",
    "ordinario": "ordinário",
    "extraordinaria": "extraordinária",
    "extraordinario": "extraordinário",
    "orgao": "órgão",
    "transportes": "transportes",
    "tecnologia": "tecnologia",
    "itinerario": "itinerário",
    "horas": "horas",
    "previa": "prévia",
    "ruido": "ruído",
    "luminarias": "luminárias",
    "lanternas": "lanternas",
    "acionamento": "acionamento",
    "emergencia": "emergência",
    "carroceria": "carroceria",
    "periodo": "período",
    "limpeza": "limpeza",
    "estofamento": "estofamento",
    "validade": "validade",
    "obrigatorios": "obrigatórios",
    "seguranca": "segurança",
    "resolucao": "resolução",
    "circulacao": "circulação",
    "proibidas": "proibidas",
    "vias": "vias",
    "numero": "número",
    "area": "área",
    "areas": "áreas",
    "retardar": "retardar",
    "passageiro": "passageiro",
    "tres": "três",
    "frisos": "frisos",
    "usuario": "usuário",
    "avisos": "avisos",
    "ordem": "ordem",
    "vistoria": "vistoria",
    "contrario": "contrário",
    "unico": "único",
    "responsavel": "responsável",
    "possivel": "possível",
    "valido": "válido",
    "excecao": "exceção",
    "aprovacao": "aprovação",
    "instalacao": "instalação",
    "fiscalizacao": "fiscalização",
    "execucao": "execução",
    "obrigatoria": "obrigatória",
    "obrigatorio": "obrigatório",
    "publico": "público",
    "publica": "pública",
    "oficio": "ofício",
    "regulamentacao": "regulamentação",
    "licenca": "licença",
    "ausencia": "ausência",
    "indevida": "indevida",
    "irregularidade": "irregularidade",
    "especificacao": "especificação",
    "condicoes": "condições",
    "higiene": "higiene",
    "lotacao": "lotação",
    "tarifaria": "tarifária",
    "tarifario": "tarifário",
}

LIMITE_FONTE = 100  # tamanho máximo do texto na tabela de origem

SIGLAS = {"dec", "art", "inc", "brt", "smtr", "smtu", "stpl", "vlt", "gps", "cnh", "rj"}

# "ART 023 INC II DEC 36343/12 ..." | "ART.20.IX DEC.52095/23 ..." | "ART10.IV DEC48072/20 ..."
NORMA = re.compile(
    r"^\s*ART\.?\s*0*(?P<art>\d+)\.?\s*(?:INC\.?\s*)?(?P<inc>[IVXL]+)?\s*"
    r"(?:ANEXO\s+(?P<anexo>[IVXL]+)\s*)?"
    r"(?:DEC(?:RETO)?\.?\s*(?P<dec>\d+/\d+))?\s*",
    re.I,
)
RESOLUCAO = re.compile(r"^\s*(RESOLU[CÇ][AÃ]O\s*\d+/\d+)\s*", re.I)


def _acentuar(palavra: str) -> str:
    chave = palavra.lower()
    return ACENTOS.get(chave, chave)


def limpar_texto(texto: str) -> tuple[str | None, str]:
    """Separa a citação da norma (se houver) da descrição e devolve (norma, descrição legível)."""
    bruto = " ".join(texto.split())
    norma = None
    m = NORMA.match(bruto)
    if m and m.group("art"):
        partes = [f"art. {m.group('art')}"]
        if m.group("inc"):
            partes.append(f"inc. {m.group('inc').upper()}")
        if m.group("anexo"):
            partes.append(f"anexo {m.group('anexo').upper()}")
        if m.group("dec"):
            partes.append(f"Decreto {m.group('dec')}")
        norma = ", ".join(partes)
        bruto = bruto[m.end() :]
    else:
        r = RESOLUCAO.match(bruto)
        if r:
            norma = r.group(1).capitalize()
            bruto = bruto[r.end() :]
    bruto = re.sub(r"(\s+00|\s*\.\.\.)\s*$", "", bruto).strip(" -:.")
    texto_limpo = re.sub(
        r"[A-Za-z]+",
        lambda m: m.group(0).lower() if m.group(0).lower() in SIGLAS else _acentuar(m.group(0)),
        bruto,
    ).strip()
    if texto_limpo:
        texto_limpo = texto_limpo[0].upper() + texto_limpo[1:]
    return norma, texto_limpo


def montar_referencia(linhas: list[dict]) -> list[dict]:
    """De (codigo, texto, autos) para um item por código, com o texto mais frequente."""
    por_codigo: dict[str, list[dict]] = {}
    for linha in linhas:
        por_codigo.setdefault(str(linha["codigo"]).strip(), []).append(linha)
    saida = []
    for codigo, itens in sorted(por_codigo.items()):
        itens.sort(key=lambda i: i["autos"], reverse=True)
        norma, descricao = limpar_texto(itens[0]["texto"])
        # A fonte corta o texto em 100 caracteres (citação da norma incluída): marca o corte.
        if len(itens[0]["texto"].strip()) >= LIMITE_FONTE - 1:
            descricao = descricao.rstrip() + "…"
        diferentes = {limpar_texto(i["texto"])[1].lower() for i in itens}
        saida.append(
            {
                "codigo": codigo,
                "descricao": descricao,
                "norma": norma,
                "variantes": len(diferentes),
                "autos_na_base": sum(i["autos"] for i in itens),
            }
        )
    return saida


NORMA_ESTRUTURADA = re.compile(
    r"art\. (?P<art>\d+)(?:, inc\. (?P<inc>[IVXL]+))?(?:, anexo [IVXL]+)?"
    r"(?:, Decreto (?P<dec>\d+/\d+))?"
)


def completar_com_decretos(
    itens: list[dict], incisos: dict[str, dict[tuple[int, str], str]]
) -> int:
    """Troca o texto cortado (termina em "…") pelo texto oficial do inciso do decreto.

    Só troca se o texto do decreto começar igual ao trecho da fonte (ver decretos.texto_completo).
    Devolve quantos códigos foram completados.
    """
    from painel import decretos

    completados = 0
    for item in itens:
        item["completo"] = not item["descricao"].endswith("…")
        if item["completo"] or not item["norma"]:
            continue
        m = NORMA_ESTRUTURADA.match(item["norma"])
        if not m or m.group("dec") not in incisos:
            continue
        oficial = incisos[m.group("dec")].get((int(m.group("art")), m.group("inc") or ""))
        completo = decretos.texto_completo(item["descricao"], oficial)
        if completo:
            item["descricao"] = completo[0].upper() + completo[1:]
            item["completo"] = True
            item["fonte_texto"] = f"Decreto {m.group('dec')} (texto do inciso)"
            completados += 1
    return completados


def gerar(cliente, destino: Path | None = None) -> Path:
    from painel import decretos

    destino = destino or ARQUIVO
    tabela = cliente.consultar(CONSULTA, {})
    itens = montar_referencia(tabela.to_pylist())
    incisos = {}
    for decreto, url in decretos.DECRETOS.items():
        try:
            incisos[decreto] = decretos.baixar_incisos(url)
        except Exception as erro:  # noqa: BLE001 - sem rede, fica o texto cortado da fonte
            print(f"Aviso: não li o Decreto {decreto} ({type(erro).__name__}): {erro}")
    print(f"Completados pelo decreto: {completar_com_decretos(itens, incisos)}")
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_text(
        json.dumps(
            {
                "fonte": "rj-smtr.veiculo.infracao (código e texto; de 2023-03 a 2025-06)",
                "observacao": (
                    "Texto mais frequente de cada código. Um código pode ter redação "
                    "diferente conforme o decreto; 'variantes' > 1 indica isso."
                ),
                "itens": itens,
            },
            ensure_ascii=False,
            indent=1,
        ),
        encoding="utf-8",
    )
    return destino


def carregar(pasta: Path | None = None) -> dict[str, dict]:
    """Código → item da referência (vazio se o arquivo ainda não foi gerado)."""
    arquivo = (pasta / "infracoes.json") if pasta else ARQUIVO
    if not arquivo.exists():
        return {}
    dados = json.loads(arquivo.read_text(encoding="utf-8"))
    return {i["codigo"]: i for i in dados["itens"]}

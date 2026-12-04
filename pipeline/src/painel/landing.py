"""Dados da landing "Como está a sua linha?" (parceria com o Diário do Rio).

Junta, por linha de ônibus, o que já está no histórico (regras em docs/METODOLOGIA-LANDING.md):

- quilometragem rodada x planejada, com cada faixa horária limitada ao planejado;
- viagens feitas com ônibus com ar-condicionado (classificação oficial do subsídio);
- intervalo entre partidas registradas x planejado, nos picos da manhã e da tarde dos dias úteis;
- movimento por horário (embarques do Jaé; não é lotação);
- nota do último trimestre do IQT;
- partidas planejadas por faixa e tipo de dia (para comparar com o "ônibus agora").

Cada indicador traz o período e só aparece quando a linha tem a amostra mínima. Sem dado, o campo
fica vazio (None) e o site diz "em construção" ou "sem dado". Nada é estimado.
"""

from __future__ import annotations

import unicodedata
from collections import Counter, defaultdict
from datetime import date, timedelta
from pathlib import Path
from statistics import median

import pyarrow.compute as pc
import pyarrow.parquet as pq

from painel import historico

DIAS = 28  # janela de cada indicador: os últimos 28 dias com dado da fonte
DIAS_MINIMOS = 14  # quilometragem e movimento
VIAGENS_MINIMAS_AR = 100
INTERVALOS_MINIMOS = 20  # por sentido, somando as faixas do pico no período
INTERVALO_PLANEJADO_MAXIMO = 30  # minutos: pelo menos 2 partidas planejadas por hora
PICO_MANHA = (6, 9)  # faixas que começam das 6h às 8h59 (hora local)
# Pico da tarde (pedido do gabinete, 04/12/2026). A SMTR planeja o dia em blocos fixos de 3 horas
# (6h, 9h, 12h, 15h, 18h) e só informa o intervalo programado por bloco, então o pico segue um
# bloco inteiro, sem cortar no meio (isso exigiria estimar): o da tarde vai das 15h às 17h59.
PICO_TARDE = (15, 18)
PICOS = {"manha": PICO_MANHA, "tarde": PICO_TARDE}
TAMANHO_RANKING = 10

# Tipo de dia do calendário da SMTR (feriado segue o domingo). "Ponto Facultativo" fica de fora.
TIPOS_DIA = {"Dia Útil": "dia_util", "Sabado": "sabado", "Sábado": "sabado", "Domingo": "domingo"}
SENTIDOS = {"I": "ida", "V": "volta", "C": "circular"}
SEM_INFORMACAO = "(não informado)"

# Classificação oficial do subsídio que conta como "viagem com ar-condicionado".
TIPO_COM_AR = "licenciado com ar e nao autuado"


def _periodo(inicio: date, fim: date) -> dict:
    return {"inicio": inicio.isoformat(), "fim": fim.isoformat()}


def _sem_acento(texto: str) -> str:
    decomposto = unicodedata.normalize("NFKD", texto)
    return "".join(c for c in decomposto if not unicodedata.combining(c))


def _janela(fonte: str, base: Path, colunas: list[str] | None = None, fim: date | None = None):
    """Os últimos DIAS dias da fonte (até `fim`, se informado)."""
    dias = historico.dias_existentes(fonte, base)
    if fim is not None:
        dias = [d for d in dias if d <= fim]
    if not dias:
        return None, None, None
    fim = dias[-1]
    inicio = fim - timedelta(days=DIAS - 1)
    return historico.ler_dias(fonte, inicio, fim, colunas, base), inicio, fim


# ---------------------------------------------------------------- calendário e linhas


def calendario(base: Path) -> dict[date, str]:
    """Tipo de dia de cada data pelo calendário da SMTR, como vem nas fontes de viagens."""
    contagem: dict[date, Counter] = defaultdict(Counter)
    for fonte in ("viagens_servico_dia", "regularidade_servico_dia"):
        dias = historico.dias_existentes(fonte, base)
        if not dias:
            continue
        inicio = dias[-1] - timedelta(days=2 * DIAS)
        tabela = historico.ler_dias(fonte, inicio, dias[-1], ["data", "tipo_dia"], base)
        for r in tabela.to_pylist():
            if r["tipo_dia"]:
                contagem[r["data"]][r["tipo_dia"]] += 1
    return {d: c.most_common(1)[0][0] for d, c in contagem.items()}


def _nomes(base: Path) -> dict[str, str]:
    """Nome atual de cada linha no cadastro da SMTR (vínculo sem data de fim)."""
    tabela = historico.ultimo_retrato("cadastro_servicos", base)
    if tabela is None:
        return {}
    nomes: dict[str, tuple[int, str]] = {}
    for r in tabela.to_pylist():
        servico, nome = r.get("servico"), r.get("descricao_servico")
        if not servico or not nome or r.get("data_fim_vigencia") is not None:
            continue
        prioridade = 0 if r.get("tabela_origem_gtfs") == "routes" else 1
        if servico not in nomes or prioridade < nomes[servico][0]:
            nomes[servico] = (prioridade, nome)
    return {s: nome for s, (_, nome) in nomes.items()}


def _iqt(base: Path):
    arquivos = sorted((base / "iqt").glob("*.parquet"))
    if not arquivos:
        return None
    colunas = ["trimestre", "servico", "consorcio", "km_planejada", "iqt"]
    tabela = pq.read_table(arquivos[-1])
    return tabela.select([c for c in colunas if c in tabela.column_names])


def universo(base: Path) -> dict[str, dict]:
    """Linhas de ônibus que a SMTR acompanha (SPPO e Sistema Rio): as que aparecem nos últimos 28
    dias das viagens válidas ou do subsídio.

    O Jaé só completa o nome e dá o código usado nos embarques (`codigo_jae`): no Jaé, as linhas
    do Sistema Rio levam um "R" no fim (804 vira 804R). Linhas que só existem no Jaé (executivos,
    terminais, registros de teste) e BRT, VLT, metrô e vans ficam fora desta primeira versão. O IQT
    só completa o consórcio.
    """
    linhas: dict[str, dict] = {}

    def anotar(servico, consorcio=None, sistema=None):
        if not servico or servico == SEM_INFORMACAO:
            return
        d = linhas.setdefault(
            servico,
            {
                "codigo": servico,
                "nome": None,
                "consorcio": None,
                "sistema": None,
                "codigo_jae": None,
            },
        )
        if consorcio and consorcio != SEM_INFORMACAO and not d["consorcio"]:
            d["consorcio"] = consorcio
        if sistema and sistema != SEM_INFORMACAO and not d["sistema"]:
            d["sistema"] = sistema

    fontes = (("viagens_servico_dia", None), ("subsidio_operacao_servico_dia", "SPPO"))
    for fonte, sistema_fixo in fontes:
        tabela, _, _ = _janela(fonte, base)
        if tabela is None:
            continue
        tem_sistema = "sistema" in tabela.column_names
        for r in tabela.to_pylist():
            anotar(r["servico"], r.get("consorcio"), r["sistema"] if tem_sistema else sistema_fixo)
    if not linhas:
        return {}

    nomes_jae: dict[str, str] = {}
    tabela, _, _ = _janela(
        "jae_linha_hora_dia", base, ["modo", "consorcio", "servico_jae", "descricao_servico_jae"]
    )
    if tabela is not None:
        onibus = tabela.filter(pc.equal(tabela["modo"], "Ônibus"))
        for r in (
            onibus.group_by(["servico_jae", "descricao_servico_jae"]).aggregate([]).to_pylist()
        ):
            if r["servico_jae"] and r["descricao_servico_jae"]:
                nomes_jae.setdefault(r["servico_jae"], r["descricao_servico_jae"])
    iqt = _iqt(base)
    if iqt is not None:
        for r in iqt.to_pylist():
            if r["servico"] in linhas:
                anotar(r["servico"], r.get("consorcio"))
    nomes = _nomes(base)
    for servico, d in linhas.items():
        if servico in nomes_jae:
            d["codigo_jae"] = servico
        elif d["sistema"] == "RIO" and f"{servico}R" in nomes_jae:
            d["codigo_jae"] = f"{servico}R"
        d["nome"] = nomes.get(servico) or nomes_jae.get(d["codigo_jae"] or "")
    return dict(sorted(linhas.items()))


# ---------------------------------------------------------------- indicadores


def _razao(parte: float, total: float) -> float | None:
    return round(parte / total, 4) if total else None


def quilometragem(
    base: Path,
) -> tuple[dict[str, dict], dict | None, float | None, dict | None]:
    """Quilometragem rodada (cada faixa limitada ao planejado) ÷ planejada, nos últimos 28 dias.

    Devolve o resultado por linha, o período, o resultado da cidade (todas as linhas somadas) e,
    para a cidade, quantas faixas horárias rodaram 60% ou menos do planejado.
    """
    tabela, inicio, fim = _janela("subsidio_operacao_servico_dia", base)
    if tabela is None or "km_apurada_limitada" not in tabela.column_names:
        return {}, None, None, None
    soma: dict[str, dict] = defaultdict(
        lambda: {"dias": set(), "planejada": 0.0, "limitada": 0.0, "faixas": 0, "ate_60": 0}
    )
    for r in tabela.to_pylist():
        if r["km_apurada_limitada"] is None or not r["km_planejada"]:
            continue
        d = soma[r["servico"]]
        d["dias"].add(r["data"])
        d["planejada"] += r["km_planejada"]
        d["limitada"] += r["km_apurada_limitada"]
        d["faixas"] += r.get("faixas") or 0
        d["ate_60"] += r.get("faixas_pof_ate_60") or 0
    saida = {}
    for servico, d in soma.items():
        if len(d["dias"]) < DIAS_MINIMOS:
            continue
        saida[servico] = {
            "pct": _razao(d["limitada"], d["planejada"]),
            "km_planejada": round(d["planejada"], 1),
            "km_rodada_limitada": round(d["limitada"], 1),
            "dias": len(d["dias"]),
            "faixas": d["faixas"],
            "faixas_ate_60": d["ate_60"],
        }
    cidade = _razao(
        sum(d["limitada"] for d in soma.values()), sum(d["planejada"] for d in soma.values())
    )
    faixas = sum(d["faixas"] for d in soma.values())
    ate_60 = sum(d["ate_60"] for d in soma.values())
    faixas_cidade = (
        {"faixas": faixas, "ate_60": ate_60, "pct_ate_60": _razao(ate_60, faixas)}
        if faixas
        else None
    )
    return saida, _periodo(inicio, fim), cidade, faixas_cidade


def categoria_ar(tipo_viagem: str | None) -> str:
    """Agrupa o tipo de viagem do subsídio em: com_ar, ar_com_problema, sem_ar ou outros."""
    texto = _sem_acento(tipo_viagem or "").casefold().strip()
    if texto == TIPO_COM_AR:
        return "com_ar"
    if "com ar" in texto and ("autuado" in texto or "inoperante" in texto):
        return "ar_com_problema"
    if "sem ar" in texto:
        return "sem_ar"
    return "outros"


def ar_condicionado(
    base: Path,
) -> tuple[dict[str, dict], dict | None, dict, float | None, dict | None]:
    """Parte das viagens apuradas feitas com ônibus com ar (e sem autuação pelo ar), em 28 dias.

    Devolve o resultado por linha, o período, os tipos de viagem encontrados (com a categoria de
    cada um, para conferência), o resultado da cidade e as viagens da cidade em cada categoria.
    """
    tabela, inicio, fim = _janela("viagens_tipo_servico_dia", base)
    if tabela is None:
        return {}, None, {}, None, None
    por_linha: dict[str, Counter] = defaultdict(Counter)
    tipos: Counter = Counter()
    for r in tabela.to_pylist():
        viagens = r["viagens"] or 0
        por_linha[r["servico"]][categoria_ar(r["tipo_viagem"])] += viagens
        tipos[r["tipo_viagem"]] += viagens
    saida = {}
    for servico, c in por_linha.items():
        total = sum(c.values())
        if total < VIAGENS_MINIMAS_AR:
            continue
        saida[servico] = {
            "pct_com_ar": _razao(c["com_ar"], total),
            "viagens": total,
            **{k: c[k] for k in ("com_ar", "ar_com_problema", "sem_ar", "outros")},
        }
    vistos = {t: {"viagens": n, "categoria": categoria_ar(t)} for t, n in sorted(tipos.items())}
    com_ar = sum(c["com_ar"] for c in por_linha.values())
    total = sum(sum(c.values()) for c in por_linha.values())
    cidade = _razao(com_ar, total)
    categorias = (
        {
            "viagens": total,
            **{
                k: sum(c[k] for c in por_linha.values())
                for k in ("com_ar", "ar_com_problema", "sem_ar", "outros")
            },
        }
        if total
        else None
    )
    return saida, _periodo(inicio, fim), vistos, cidade, categorias


def _hhmm(texto: str) -> str:
    return texto[11:16]


def _acumulador() -> dict:
    return {
        "medianas": [],
        "planejados": [],
        "intervalos": 0,
        "acima": 0,
        "faixas": 0,
        "sem_partida": 0,
    }


def _pico_da_faixa(hora: int) -> str | None:
    """O pico ("manha" ou "tarde") em que começa a faixa que abre às `hora` horas, ou None."""
    for nome, (inicio, fim) in PICOS.items():
        if inicio <= hora < fim:
            return nome
    return None


def _intervalo_do_pico(pico: dict, qual: str) -> dict[str, dict]:
    """Intervalo de cada linha, por sentido, em um pico ("manha" ou "tarde"): o valor típico é a
    mediana, entre as faixas do pico nos dias úteis, da mediana diária dos intervalos (e do
    intervalo planejado). Sem INTERVALOS_MINIMOS no período, o sentido não aparece. A razão da
    linha é a média, entre os sentidos, de registrado ÷ planejado."""
    saida: dict[str, dict] = defaultdict(dict)
    for (servico, sentido, nome), d in pico.items():
        if nome != qual or d["intervalos"] < INTERVALOS_MINIMOS or not d["medianas"]:
            continue
        saida[servico][SENTIDOS.get(sentido, sentido)] = {
            "registrado_min": round(median(d["medianas"]), 1),
            "planejado_min": round(median(d["planejados"]), 1),
            "intervalos": d["intervalos"],
            "pct_acima_do_dobro": round(d["acima"] / d["intervalos"], 4),
            "faixas": d["faixas"],
            "faixas_sem_partida": d["sem_partida"],
        }
    for por_sentido in saida.values():
        razoes = [v["registrado_min"] / v["planejado_min"] for v in por_sentido.values()]
        por_sentido["razao"] = round(sum(razoes) / len(razoes), 4)
    return dict(saida)


def intervalos(
    base: Path,
) -> tuple[dict[str, dict], dict[str, dict], dict | None, dict | None, dict[str, dict]]:
    """Intervalo registrado x planejado nos picos dos dias úteis (manhã e tarde), as partidas
    planejadas e, para a cidade, quantos intervalos do pico da manhã passaram do dobro do planejado
    (as mesmas faixas que entram no cálculo das linhas, de todas as linhas).

    Devolve, nesta ordem: o intervalo da manhã por linha, as partidas planejadas, o período, o
    resultado da cidade (só manhã) e o intervalo da tarde por linha. O ranking usa só a manhã.

    O valor típico de cada sentido, em cada pico (PICO_MANHA e PICO_TARDE, calculados do mesmo
    jeito), é a mediana, entre as faixas de pico dos dias úteis do período, da mediana diária dos
    intervalos. Só entram faixas com pelo menos 2 partidas planejadas por hora, e o sentido só
    aparece com INTERVALOS_MINIMOS intervalos no período (ver `_intervalo_do_pico`).

    As partidas registradas vêm das viagens válidas da SMTR, que chegam incompletas nos dias ainda
    não processados (ou com volume muito abaixo do normal). Por isso o intervalo usa só os dias que
    o robô aceitou em `viagens_servico_dia` (mesma tabela, já conferida pela trava de volume). As
    partidas planejadas não dependem do GPS e usam o dia mais recente de cada tipo.
    """
    recente, _, _ = _janela("regularidade_servico_dia", base)
    if recente is None:
        return {}, {}, None, None, {}
    ultimo_dia: dict[str, date] = {}
    linhas = recente.to_pylist()
    for r in linhas:
        tipo = TIPOS_DIA.get(r["tipo_dia"])
        if tipo and (tipo not in ultimo_dia or r["data"] > ultimo_dia[tipo]):
            ultimo_dia[tipo] = r["data"]

    aceitos = set(historico.dias_existentes("viagens_servico_dia", base))
    dias_validos = [
        d for d in historico.dias_existentes("regularidade_servico_dia", base) if d in aceitos
    ]
    tabela, inicio, fim = (
        _janela("regularidade_servico_dia", base, fim=dias_validos[-1])
        if dias_validos
        else (None, None, None)
    )
    # Uma entrada por linha, sentido e pico (manhã ou tarde).
    pico: dict[tuple[str, str, str], dict] = defaultdict(_acumulador)
    for r in tabela.to_pylist() if tabela is not None else []:
        if r["data"] not in aceitos:
            continue
        tipo = TIPOS_DIA.get(r["tipo_dia"])
        qual = _pico_da_faixa(int(r["faixa_inicio"][11:13]))
        planejado = r["intervalo_planejado_min"]
        if (
            tipo != "dia_util"
            or qual is None
            or planejado is None
            or planejado > INTERVALO_PLANEJADO_MAXIMO
        ):
            continue
        d = pico[(r["servico"], r["sentido"], qual)]
        d["faixas"] += 1
        d["planejados"].append(planejado)
        if not r["partidas_registradas"]:
            d["sem_partida"] += 1
        if r["intervalo_mediano_min"] is not None:
            d["medianas"].append(r["intervalo_mediano_min"])
        d["intervalos"] += r["intervalos"] or 0
        d["acima"] += r["intervalos_acima_do_dobro"] or 0

    saida = _intervalo_do_pico(pico, "manha")
    saida_tarde = _intervalo_do_pico(pico, "tarde")

    # Partidas planejadas por faixa: o dia mais recente de cada tipo de dia.
    planejadas: dict[str, dict] = defaultdict(lambda: defaultdict(lambda: defaultdict(list)))
    for r in linhas:
        tipo = TIPOS_DIA.get(r["tipo_dia"])
        if not tipo or r["data"] != ultimo_dia.get(tipo):
            continue
        sentido = SENTIDOS.get(r["sentido"], r["sentido"])
        planejadas[r["servico"]][tipo][sentido].append(
            [_hhmm(r["faixa_inicio"]), _hhmm(r["faixa_fim"]), r["partidas_planejadas"]]
        )
    planejadas_final = {
        servico: {
            tipo: {sentido: sorted(faixas) for sentido, faixas in sorted(por_sentido.items())}
            for tipo, por_sentido in sorted(por_tipo.items())
        }
        for servico, por_tipo in planejadas.items()
    }
    periodo = None
    if inicio is not None:
        periodo = _periodo(inicio, fim) | {
            "dias_de_referencia": {t: d.isoformat() for t, d in sorted(ultimo_dia.items())}
        }
    da_manha = [d for (_, _, qual), d in pico.items() if qual == "manha"]
    total = sum(d["intervalos"] for d in da_manha)
    acima = sum(d["acima"] for d in da_manha)
    cidade = (
        {"intervalos": total, "acima_do_dobro": acima, "pct_acima_do_dobro": _razao(acima, total)}
        if total
        else None
    )
    return saida, planejadas_final, periodo, cidade, saida_tarde


def movimento(base: Path, cal: dict[date, str]) -> tuple[dict[str, dict], dict | None, dict, dict]:
    """Média de embarques do Jaé por hora e tipo de dia, nos 28 dias até a última data que tem
    também o calendário da SMTR (para separar feriados). Embarque não é ocupação.

    Devolve o resultado por linha, o período (com quantos dias de cada tipo) e, para a cidade, a
    média de embarques por dia em ônibus em cada tipo de dia e a média de cada hora em cada tipo
    de dia (todas as linhas).
    """
    dias = [d for d in historico.dias_existentes("jae_linha_hora_dia", base) if d in cal]
    if not dias:
        return {}, None, {}, {}
    fim = dias[-1]
    inicio = fim - timedelta(days=DIAS - 1)
    datas = [d for d in dias if d >= inicio]
    tabela = historico.ler_dias(
        "jae_linha_hora_dia",
        inicio,
        fim,
        ["data", "hora", "modo", "servico_jae", "embarques"],
        base,
    )
    tabela = tabela.filter(pc.equal(tabela["modo"], "Ônibus"))
    soma = tabela.group_by(["servico_jae", "data", "hora"]).aggregate([("embarques", "sum")])
    dias_por_tipo = Counter(TIPOS_DIA[cal[d]] for d in datas if cal[d] in TIPOS_DIA)
    horas: dict[str, dict] = defaultdict(lambda: defaultdict(lambda: [0.0] * 24))
    dias_da_linha: dict[str, set] = defaultdict(set)
    for r in soma.to_pylist():
        if r["data"] not in cal:
            continue
        dias_da_linha[r["servico_jae"]].add(r["data"])
        tipo = TIPOS_DIA.get(cal[r["data"]])
        if tipo is not None and 0 <= int(r["hora"]) < 24:
            horas[r["servico_jae"]][tipo][int(r["hora"])] += r["embarques_sum"] or 0
    saida = {}
    cidade: dict[str, float] = defaultdict(float)
    cidade_horas: dict[str, list[float]] = defaultdict(lambda: [0.0] * 24)
    for servico, por_tipo in horas.items():
        for tipo, valores in por_tipo.items():
            cidade[tipo] += sum(valores)
            for h, v in enumerate(valores):
                cidade_horas[tipo][h] += v
        if len(dias_da_linha[servico]) < DIAS_MINIMOS:
            continue
        saida[servico] = {
            "dias_com_embarque": len(dias_da_linha[servico]),
            **{
                tipo: [round(v / dias_por_tipo[tipo], 1) for v in valores]
                for tipo, valores in sorted(por_tipo.items())
                if dias_por_tipo[tipo]
            },
        }
    media_cidade = {
        tipo: round(total / dias_por_tipo[tipo])
        for tipo, total in sorted(cidade.items())
        if dias_por_tipo[tipo]
    }
    horas_cidade = {
        tipo: [round(v / dias_por_tipo[tipo]) for v in valores]
        for tipo, valores in sorted(cidade_horas.items())
        if dias_por_tipo[tipo]
    }
    periodo = _periodo(inicio, fim) | {"dias": dict(sorted(dias_por_tipo.items()))}
    return saida, periodo, media_cidade, horas_cidade


def nota(base: Path) -> tuple[dict[str, dict], str | None, float | None]:
    """Nota do último trimestre do IQT por linha e a média da cidade ponderada pelo km planejado
    (a mesma regra que a SMTR usa para os consórcios)."""
    tabela = _iqt(base)
    if tabela is None or not tabela.num_rows:
        return {}, None, None
    trimestre = tabela["trimestre"][0].as_py()
    saida, soma, peso = {}, 0.0, 0.0
    for r in tabela.to_pylist():
        if r["iqt"] is None:
            continue
        saida[r["servico"]] = {"trimestre": trimestre, "nota": r["iqt"]}
        if r.get("km_planejada"):
            soma += r["iqt"] * r["km_planejada"]
            peso += r["km_planejada"]
    return saida, trimestre, (round(soma / peso, 4) if peso else None)


# ---------------------------------------------------------------- rankings


RANKINGS = {
    "cumprimento": {
        "titulo": "Linhas que rodam o que deviam",
        "indicador": "km",
        "campo": "pct",
        "maior_e_melhor": True,
        "criterio": (
            "Quilômetros rodados ÷ quilômetros previstos, nos últimos 28 dias com dado. Em cada "
            "faixa horária, o que passa de 100% não conta."
        ),
        "amostra_minima": f"{DIAS_MINIMOS} dias com dado",
    },
    "ar": {
        "titulo": "Ar-condicionado funcionando",
        "indicador": "ar",
        "campo": "pct_com_ar",
        "maior_e_melhor": True,
        "criterio": (
            "Viagens em ônibus com ar no cadastro e sem multa pelo ar ('Licenciado com ar e não "
            "autuado', na classificação da Prefeitura) ÷ todas as viagens contadas, nos últimos 28 "
            "dias com dado."
        ),
        "amostra_minima": f"{VIAGENS_MINIMAS_AR} viagens apuradas",
    },
    "intervalo": {
        "titulo": "Tempo entre um ônibus e outro, de manhã",
        "indicador": "intervalo",
        "campo": "razao",
        "maior_e_melhor": False,
        "criterio": (
            "Tempo registrado entre um ônibus e o seguinte, comparado ao tempo programado, nos "
            "dias úteis, das 6h às 8h59 (média da ida e da volta). 0% é igual ao programado; "
            "quanto mais acima de zero, mais os ônibus demoraram."
        ),
        "amostra_minima": f"{INTERVALOS_MINIMOS} intervalos em cada sentido",
    },
}


def rankings(linhas: dict[str, dict], periodos: dict) -> dict:
    """Linhas ordenadas por critério. Empates recebem a mesma posição (1, 2, 2, 4...)."""
    saida = {}
    for chave, r in RANKINGS.items():
        com_valor = [
            (linha[r["indicador"]][r["campo"]], codigo)
            for codigo, linha in linhas.items()
            if linha.get(r["indicador"]) and linha[r["indicador"]].get(r["campo"]) is not None
        ]
        sinal = -1 if r["maior_e_melhor"] else 1
        com_valor.sort(key=lambda x: (sinal * x[0], x[1]))
        ordem, anterior, posicao = [], None, 0
        for i, (valor, codigo) in enumerate(com_valor, start=1):
            if valor != anterior:
                posicao, anterior = i, valor
            linha = linhas[codigo]
            ordem.append([posicao, codigo, linha["nome"], linha["consorcio"], valor])
        saida[chave] = {
            **{k: r[k] for k in ("titulo", "criterio", "amostra_minima", "maior_e_melhor")},
            "periodo": periodos.get(r["indicador"]),
            "linhas_ranqueadas": len(ordem),
            "tamanho": TAMANHO_RANKING,
            "colunas": ["posicao", "codigo", "nome", "consorcio", "valor"],
            "ordem": ordem,
        }
    return saida


# ---------------------------------------------------------------- arquivos do site


def preparar(base: Path) -> dict[str, dict]:
    """Arquivos `landing/*.json`. Sem nenhuma linha no histórico, não gera nada."""
    linhas = universo(base)
    if not linhas:
        return {}
    cal = calendario(base)
    km, periodo_km, km_cidade, faixas_cidade = quilometragem(base)
    ar, periodo_ar, tipos_viagem, ar_cidade, ar_viagens_cidade = ar_condicionado(base)
    intervalo, planejadas, periodo_intervalo, intervalo_cidade, intervalo_tarde = intervalos(base)
    mov, periodo_mov, embarques_cidade, horas_cidade = movimento(base, cal)
    notas, trimestre, nota_cidade = nota(base)

    for codigo, linha in linhas.items():
        linha["km"] = km.get(codigo)
        linha["ar"] = ar.get(codigo)
        linha["intervalo"] = intervalo.get(codigo)
        linha["intervalo_tarde"] = intervalo_tarde.get(codigo)
        linha["movimento"] = mov.get(linha["codigo_jae"]) if linha["codigo_jae"] else None
        linha["nota"] = notas.get(codigo)
        linha["planejado"] = planejadas.get(codigo)

    periodos = {
        "km": periodo_km,
        "ar": periodo_ar,
        "intervalo": periodo_intervalo,
        "movimento": periodo_mov,
        "nota": trimestre,
    }
    criterios = {
        "dias": DIAS,
        "dias_minimos": DIAS_MINIMOS,
        "viagens_minimas_ar": VIAGENS_MINIMAS_AR,
        "intervalos_minimos": INTERVALOS_MINIMOS,
        "intervalo_planejado_maximo_min": INTERVALO_PLANEJADO_MAXIMO,
        "pico_manha": list(PICO_MANHA),
        "pico_tarde": list(PICO_TARDE),
    }

    cidade = {
        "periodos": periodos,
        "total_de_linhas": len(linhas),
        "km_pct": km_cidade,
        "ar_pct_com_ar": ar_cidade,
        "embarques_por_dia_onibus": embarques_cidade or None,
        "nota_media_ponderada_km": nota_cidade,
        # Recortes do dia a dia do passageiro (mesmas janelas e filtros dos indicadores acima).
        "km_faixas": faixas_cidade,
        "ar_viagens": ar_viagens_cidade,
        "intervalo_pico": intervalo_cidade,
        "embarques_por_hora_onibus": horas_cidade or None,
    }
    indice = {
        "colunas": ["codigo", "nome", "consorcio", "sistema"],
        "linhas": [[v["codigo"], v["nome"], v["consorcio"], v["sistema"]] for v in linhas.values()],
    }
    return {
        "landing/indice.json": indice,
        "landing/linhas.json": {
            "periodos": periodos,
            "criterios": criterios,
            "tipos_viagem": tipos_viagem,
            "linhas": linhas,
        },
        "landing/cidade.json": cidade,
        "landing/rankings.json": rankings(linhas, periodos),
    }

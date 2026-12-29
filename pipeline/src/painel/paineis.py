"""Resumos das fontes diárias para as abas do site.

Abas: demanda, gratuidade, BRT, subsídio e fiscalização.

O histórico guarda os dados por dia e com muito detalhe (milhões de linhas). O site recebe só
resumos: totais por mês e, por linha, o período mais recente. Tudo é soma ou média de números das
fontes oficiais; nada é estimado. Cada resumo diz o período que cobre.
"""

from __future__ import annotations

from datetime import date, timedelta
from pathlib import Path

import pyarrow as pa
import pyarrow.compute as pc

from painel import historico, infracoes, lacracoes

# Período "recente" mostrado por linha: os últimos 28 dias com dado (quatro semanas inteiras).
DIAS_RECENTES = 28


def _colunar(tabela: pa.Table) -> dict:
    return {
        "colunas": tabela.column_names,
        "linhas": [list(r.values()) for r in tabela.to_pylist()],
    }


def _ler(fonte: str, base: Path, colunas: list[str] | None = None, desde: date | None = None):
    dias = historico.dias_existentes(fonte, base)
    if not dias:
        return None, None, None
    inicio = max(desde, dias[0]) if desde else dias[0]
    tabela = historico.ler_dias(fonte, inicio, dias[-1], colunas, base)
    return tabela, dias[0], dias[-1]


def _com_mes(tabela: pa.Table) -> pa.Table:
    # Corta o texto "AAAA-MM-DD" em vez de strftime (que é muito lento no Windows).
    texto = pc.cast(tabela["data"], pa.string())
    return tabela.append_column("mes", pc.utf8_slice_codeunits(texto, 0, 7))


def _soma(tabela: pa.Table, grupos: list[str], valores: list[str]) -> pa.Table:
    agregada = tabela.group_by(grupos).aggregate([(v, "sum") for v in valores])
    nomes = {f"{v}_sum": v for v in valores}
    return agregada.rename_columns([nomes.get(c, c) for c in agregada.column_names]).sort_by(
        [(g, "ascending") for g in grupos]
    )


def _janela(tabela: pa.Table, fim: date, dias: int = DIAS_RECENTES) -> pa.Table:
    inicio = fim - timedelta(days=dias - 1)
    return tabela.filter((pc.field("data") >= inicio) & (pc.field("data") <= fim))


def _nome_atual(tabela: pa.Table) -> dict[str, str]:
    """Nome mais recente de cada serviço do Jaé.

    O cadastro às vezes escreve a mesma linha de duas formas ("Da Rainha" e "da Rainha"; com e sem
    "(via Túnel…)"). Como o nome entra na chave das tabelas, a linha aparecia duas vezes e a
    comparação com o período anterior falhava. Vale o nome do dia mais recente.
    """
    melhor: dict[str, tuple] = {}
    for r in (
        tabela.group_by(["servico_jae", "descricao_servico_jae"]).aggregate([("data", "max")])
    ).to_pylist():
        servico, nome = r["servico_jae"], r["descricao_servico_jae"]
        if servico is None or nome is None:
            continue
        candidato = (r["data_max"], nome)
        if servico not in melhor or candidato > melhor[servico]:
            melhor[servico] = candidato
    return {servico: nome for servico, (_, nome) in melhor.items()}


def _com_nome_atual(tabela: pa.Table, nomes: dict[str, str]) -> pa.Table:
    """Troca `descricao_servico_jae` pelo nome atual do serviço (mantém o que não tem nome)."""
    if not nomes or not tabela.num_rows:
        return tabela
    posicao = pc.index_in(tabela["servico_jae"], value_set=pa.array(list(nomes)))
    novo = pc.coalesce(
        pc.take(pa.array(list(nomes.values())), posicao), tabela["descricao_servico_jae"]
    )
    i = tabela.column_names.index("descricao_servico_jae")
    return tabela.set_column(i, "descricao_servico_jae", novo)


def _periodo(inicio: date, fim: date) -> dict:
    return {"inicio": inicio.isoformat(), "fim": fim.isoformat()}


# ---------------------------------------------------------------- demanda e BRT


def demanda(base: Path) -> dict[str, dict]:
    t, inicio, fim = _ler(
        "jae_linha_hora_dia",
        base,
        ["data", "hora", "modo", "consorcio", "servico_jae", "descricao_servico_jae", "embarques"],
    )
    if t is None:
        return {}
    saida: dict[str, dict] = {}
    mensal = _soma(_com_mes(t), ["mes", "modo"], ["embarques"])
    saida["demanda/mensal.json"] = {"periodo": _periodo(inicio, fim), **_colunar(mensal)}

    recente = _janela(t, fim)
    dias = len(set(recente["data"].to_pylist()))
    ini_rec = fim - timedelta(days=DIAS_RECENTES - 1)
    anterior = _janela(t, ini_rec - timedelta(days=1))
    nomes_atuais = _nome_atual(t)
    recente = _com_nome_atual(recente, nomes_atuais)
    anterior = _com_nome_atual(anterior, nomes_atuais)
    chaves = ["modo", "consorcio", "servico_jae", "descricao_servico_jae"]
    atual = _soma(recente, chaves, ["embarques"])
    antes = {
        tuple(r[c] for c in chaves): r["embarques"]
        for r in _soma(anterior, chaves, ["embarques"]).to_pylist()
    }
    por_hora = _soma(recente, [*chaves, "hora"], ["embarques"]).to_pylist()
    perfil: dict[tuple, list[int]] = {}
    for r in por_hora:
        perfil.setdefault(tuple(r[c] for c in chaves), [0] * 24)[int(r["hora"])] = r["embarques"]
    linhas = []
    for r in atual.to_pylist():
        k = tuple(r[c] for c in chaves)
        horas = perfil.get(k, [0] * 24)
        linhas.append(
            [
                *k,
                r["embarques"],
                round(r["embarques"] / dias) if dias else None,
                antes.get(k),
                [round(h / dias) for h in horas] if dias else horas,
            ]
        )
    linhas.sort(key=lambda x: -(x[4] or 0))
    saida["demanda/linhas.json"] = {
        "periodo": _periodo(ini_rec, fim),
        "dias": dias,
        "colunas": [*chaves, "embarques", "media_dia", "embarques_28_dias_antes", "perfil_hora"],
        "linhas": linhas,
    }
    horas_modo = _soma(recente, ["modo", "hora"], ["embarques"]).to_pylist()
    saida["demanda/horas.json"] = {
        "periodo": _periodo(ini_rec, fim),
        "dias": dias,
        "colunas": ["modo", "hora", "media_dia"],
        "linhas": [[r["modo"], int(r["hora"]), round(r["embarques"] / dias)] for r in horas_modo],
    }
    # Dia da semana: média de embarques por dia em cada dia da semana, por modo (12 semanas).
    semanas = _janela(t, fim, 84)
    dia_sem = semanas.append_column("dia_semana", pc.day_of_week(semanas["data"]))
    n_dias = {}
    for d in set(semanas["data"].to_pylist()):
        n_dias[d.weekday()] = n_dias.get(d.weekday(), 0) + 1
    saida["demanda/semana.json"] = {
        "periodo": _periodo(fim - timedelta(days=83), fim),
        "colunas": ["dia_semana", "modo", "media_dia"],
        "linhas": [
            [r["dia_semana"], r["modo"], round(r["embarques"] / n_dias[r["dia_semana"]])]
            for r in _soma(dia_sem, ["dia_semana", "modo"], ["embarques"]).to_pylist()
            if n_dias.get(r["dia_semana"])
        ],
    }
    # Cada linha mês a mês (para o filtro de linhas dos gráficos; o site só baixa quando usado).
    saida["demanda/linhas_mensal.json"] = _serie_mensal_por_linha(
        _soma(_com_mes(t), ["mes", "modo", "servico_jae"], ["embarques"]),
        ["embarques"],
        inicio,
        fim,
    )
    brt = [x for x in linhas if str(x[0]).upper() == "BRT"]
    saida["brt/estacoes.json"] = {
        "periodo": _periodo(ini_rec, fim),
        "dias": dias,
        "colunas": saida["demanda/linhas.json"]["colunas"],
        "linhas": brt,
    }
    # Onde fica cada estação do BRT (coordenadas do cadastro oficial de linhas e estações).
    cadastro = historico.ultimo_retrato("cadastro_servicos", base)
    if cadastro is not None and cadastro.num_rows:
        codigos = {x[2] for x in brt}
        pontos = {}
        for r in cadastro.to_pylist():
            cod = r.get("servico_jae")
            if cod in codigos and r.get("latitude") and r.get("longitude") and cod not in pontos:
                pontos[cod] = [round(r["latitude"], 5), round(r["longitude"], 5)]
        saida["brt/coordenadas.json"] = {"colunas": ["latitude", "longitude"], "estacoes": pontos}
    return saida


def _serie_mensal_por_linha(soma: pa.Table, medidas: list[str], inicio: date, fim: date) -> dict:
    """{meses, medidas, linhas: {"modo|servico": {medida: [valor por mês]}}} a partir de uma soma
    por mes, modo e servico_jae. Mês sem dado = 0 (a linha não teve embarque registrado)."""
    meses = sorted(set(soma["mes"].to_pylist()))
    pos = {m: i for i, m in enumerate(meses)}
    linhas: dict[str, dict[str, list]] = {}
    for r in soma.to_pylist():
        chave = f"{r['modo']}|{r['servico_jae']}"
        d = linhas.setdefault(chave, {m: [0] * len(meses) for m in medidas})
        for m in medidas:
            d[m][pos[r["mes"]]] += r[m] or 0
    return {"periodo": _periodo(inicio, fim), "meses": meses, "medidas": medidas, "linhas": linhas}


# ---------------------------------------------------------------- gratuidade e integração


def gratuidade(base: Path) -> dict[str, dict]:
    t, inicio, fim = _ler("jae_linha_tipo_dia", base)
    if t is None:
        return {}
    # Arquivos antigos podem não ter produto e meio de pagamento: ficam como "não informado".
    for c in ("produto", "meio_pagamento"):
        if c not in t.column_names:
            t = t.append_column(c, pa.nulls(t.num_rows, pa.string()))
    t = t.select(
        [
            "data",
            "modo",
            "consorcio",
            "servico_jae",
            "tipo_transacao",
            "tipo_usuario",
            "produto",
            "meio_pagamento",
            "embarques",
        ]
    )
    com_mes = _com_mes(t)
    saida = {
        "gratuidade/mensal_transacao.json": {
            "periodo": _periodo(inicio, fim),
            **_colunar(_soma(com_mes, ["mes", "tipo_transacao"], ["embarques"])),
        },
        "gratuidade/mensal_usuario.json": {
            "periodo": _periodo(inicio, fim),
            **_colunar(_soma(com_mes, ["mes", "tipo_usuario"], ["embarques"])),
        },
        "gratuidade/mensal_pagamento.json": {
            "periodo": _periodo(inicio, fim),
            **_colunar(_soma(com_mes, ["mes", "meio_pagamento"], ["embarques"])),
        },
    }
    recente = _janela(t, fim)
    ini_rec = fim - timedelta(days=DIAS_RECENTES - 1)
    # Período recente: embarques por produto e meio de pagamento, e por modo e tipo de transação.
    saida["gratuidade/recente_pagamento.json"] = {
        "periodo": _periodo(ini_rec, fim),
        **_colunar(_soma(recente, ["meio_pagamento", "produto"], ["embarques"])),
    }
    saida["gratuidade/recente_modo.json"] = {
        "periodo": _periodo(ini_rec, fim),
        **_colunar(_soma(recente, ["modo", "tipo_transacao", "tipo_usuario"], ["embarques"])),
    }
    # Cada linha mês a mês: total de embarques, gratuidades e integrações (filtro de linhas).
    marcada = com_mes.append_column(
        "gratuidades",
        pc.if_else(pc.equal(com_mes["tipo_transacao"], "Gratuidade"), com_mes["embarques"], 0),
    )
    marcada = marcada.append_column(
        "integracoes",
        pc.if_else(pc.equal(marcada["tipo_transacao"], "Integração"), marcada["embarques"], 0),
    )
    medidas = ["embarques", "gratuidades", "integracoes"]
    saida["gratuidade/linhas_mensal.json"] = _serie_mensal_por_linha(
        _soma(marcada, ["mes", "modo", "servico_jae"], medidas), medidas, inicio, fim
    )
    # Tipo de usuário de cada linha no período recente.
    por_usuario: dict[str, dict[str, int]] = {}
    for r in _soma(recente, ["modo", "servico_jae", "tipo_usuario"], ["embarques"]).to_pylist():
        chave = f"{r['modo']}|{r['servico_jae']}"
        por_usuario.setdefault(chave, {})[r["tipo_usuario"] or "Não informado"] = r["embarques"]
    saida["gratuidade/linhas_usuario.json"] = {
        "periodo": _periodo(ini_rec, fim),
        "linhas": por_usuario,
    }
    chaves = ["modo", "consorcio", "servico_jae"]
    tipos = sorted(set(recente["tipo_transacao"].to_pylist()))
    por_tipo: dict[tuple, dict[str, int]] = {}
    for r in _soma(recente, [*chaves, "tipo_transacao"], ["embarques"]).to_pylist():
        k = tuple(r[c] for c in chaves)
        por_tipo.setdefault(k, {})[r["tipo_transacao"]] = r["embarques"]
    linhas = [[*k, sum(v.values()), *[v.get(tp, 0) for tp in tipos]] for k, v in por_tipo.items()]
    linhas.sort(key=lambda x: -x[3])
    saida["gratuidade/linhas.json"] = {
        "periodo": _periodo(ini_rec, fim),
        "tipos": tipos,
        "colunas": [*chaves, "embarques", *tipos],
        "linhas": linhas,
    }
    return saida


# ---------------------------------------------------------------- subsídio


def subsidio(base: Path) -> dict[str, dict]:
    valor, ini_v, fim_v = _ler("subsidio_valor_servico_dia", base)
    oper, ini_o, fim_o = _ler("subsidio_operacao_servico_dia", base)
    if valor is None and oper is None:
        return {}
    saida: dict[str, dict] = {}
    campos_v = ["viagens_apuradas", "viagens_remuneradas", "km_apurada", "km_remunerada"]
    # O desconto por tecnologia (glosa) fica só no histórico: a fonte só traz valor de jan. a mar.
    # de 2025 e zero no resto, e "R$ 0,00" num arquivo público seria lido como "não houve falha".
    campos_v += ["valor_apurado"]
    campos_o = ["km_planejada", "km_apurada", "faixas", "faixas_pof_abaixo_60"]
    if valor is not None:
        saida["subsidio/mensal_valor.json"] = {
            "periodo": _periodo(ini_v, fim_v),
            **_colunar(_soma(_com_mes(valor), ["mes"], campos_v)),
        }
    if oper is not None:
        saida["subsidio/mensal_operacao.json"] = {
            "periodo": _periodo(ini_o, fim_o),
            **_colunar(_soma(_com_mes(oper), ["mes", "consorcio"], campos_o)),
        }
    # Por linha e mês: valor (viagens remuneradas) + operação (km planejada, faixas abaixo de 60%).
    linhas: dict[tuple, dict] = {}
    if valor is not None:
        for r in _soma(_com_mes(valor), ["mes", "servico"], campos_v).to_pylist():
            linhas.setdefault((r["mes"], r["servico"]), {}).update(r)
    if oper is not None:
        renomes = {"km_apurada": "km_apurada_faixas"}
        for r in _soma(_com_mes(oper), ["mes", "servico", "consorcio"], campos_o).to_pylist():
            d = linhas.setdefault(
                (r["mes"], r["servico"]), {"mes": r["mes"], "servico": r["servico"]}
            )
            d["consorcio"] = r["consorcio"]
            for c in campos_o:
                d[renomes.get(c, c)] = r[c]
    colunas = ["mes", "servico", "consorcio", *campos_v, "km_planejada", "km_apurada_faixas"]
    colunas += ["faixas", "faixas_pof_abaixo_60"]
    saida["subsidio/linhas.json"] = {
        "periodo_valor": _periodo(ini_v, fim_v) if valor is not None else None,
        "periodo_operacao": _periodo(ini_o, fim_o) if oper is not None else None,
        "colunas": colunas,
        "linhas": [[d.get(c) for c in colunas] for _, d in sorted(linhas.items())],
    }
    return saida


# ---------------------------------------------------------------- cumprimento nos picos

# Desde quando a Prefeitura mede 6h–9h e 15h–18h como faixas próprias (Resolução SMTR 3.777/2024).
INICIO_PICOS = date(2024, 11, 1)
CAMPOS_PICO = [
    f"km_{medida}{faixa}"
    for faixa in ("", "_manha", "_tarde")
    for medida in ("planejada", "apurada")
]


def pico(base: Path) -> dict[str, dict]:
    """Km planejado e rodado em dia útil: dia inteiro, 6h–9h e 15h–18h, por mês e consórcio.

    A mesma conta da Nota Técnica: soma do km rodado ÷ soma do km planejado, sem limitar cada
    faixa ao previsto. "Dia útil" é o tipo exato da fonte: ponto facultativo e dias atípicos
    ficam fora."""
    t, _, fim = _ler("subsidio_pico_servico_dia", base, desde=INICIO_PICOS)
    if t is None or t.num_rows == 0:
        return {}
    uteis = t.filter(pc.field("tipo_dia") == "Dia Útil")
    if uteis.num_rows == 0:
        return {}
    por_mes: dict[str, set] = {}
    com_mes = _com_mes(uteis)
    dias = com_mes.select(["mes", "data"]).group_by(["mes", "data"]).aggregate([]).to_pylist()
    for r in dias:
        por_mes.setdefault(r["mes"], set()).add(r["data"])
    inicio = min(r["data"] for r in dias)
    soma = _soma(com_mes, ["mes", "consorcio"], CAMPOS_PICO).to_pylist()
    colunas = ["mes", "consorcio", "dias_uteis", *CAMPOS_PICO]
    return {
        "subsidio/pico.json": {
            "periodo": _periodo(max(INICIO_PICOS, inicio.replace(day=1)), fim),
            "colunas": colunas,
            "linhas": [
                [r["mes"], r["consorcio"], len(por_mes[r["mes"]])]
                + [round(r[c] or 0, 2) for c in CAMPOS_PICO]
                for r in soma
            ],
        }
    }


# ---------------------------------------------------------------- receita das passagens (Jaé)

CAMPOS_RECEITA = ["transacoes", "gratuidades", "integracoes", "valor_bruto"]


def receita(base: Path) -> dict[str, dict]:
    """Valores das passagens repassados pelo Jaé, por mês e, no período recente, por consórcio,
    empresa e linha. A data é a da ordem de pagamento (não a do embarque)."""
    t, inicio, fim = _ler(
        "jae_receita_dia",
        base,
        ["data", "consorcio", "empresa", "servico_jae", "descricao_servico_jae", *CAMPOS_RECEITA],
    )
    if t is None:
        return {}
    recente = _com_nome_atual(_janela(t, fim), _nome_atual(t))
    ini_rec = fim - timedelta(days=DIAS_RECENTES - 1)
    linhas = _soma(
        recente, ["consorcio", "servico_jae", "descricao_servico_jae"], CAMPOS_RECEITA
    ).sort_by([("valor_bruto", "descending")])
    return {
        "receita/mensal.json": {
            "periodo": _periodo(inicio, fim),
            **_colunar(_soma(_com_mes(t), ["mes"], CAMPOS_RECEITA)),
        },
        "receita/consorcio.json": {
            "periodo": _periodo(ini_rec, fim),
            **_colunar(_soma(recente, ["consorcio"], CAMPOS_RECEITA)),
        },
        "receita/empresa.json": {
            "periodo": _periodo(ini_rec, fim),
            **_colunar(
                _soma(recente, ["consorcio", "empresa"], CAMPOS_RECEITA).sort_by(
                    [("valor_bruto", "descending")]
                )
            ),
        },
        "receita/linhas.json": {"periodo": _periodo(ini_rec, fim), **_colunar(linhas)},
    }


# ---------------------------------------------------------------- viagens realizadas


def viagens(base: Path) -> dict[str, dict]:
    """Viagens válidas do monitoramento da SMTR: por mês e sistema, e no período recente por linha
    (média por dia de viagens e de veículos; velocidade média ponderada pelas viagens)."""
    t, inicio, fim = _ler("viagens_servico_dia", base)
    if t is None:
        return {}
    saida: dict[str, dict] = {
        "viagens/mensal.json": {
            "periodo": _periodo(inicio, fim),
            **_colunar(_soma(_com_mes(t), ["mes", "sistema"], ["viagens", "km_planejada_viagens"])),
        }
    }
    recente = _janela(t, fim)
    ini_rec = fim - timedelta(days=DIAS_RECENTES - 1)
    dias = len(set(recente["data"].to_pylist()))
    ponderada = recente.append_column(
        "vel_x_viagens", pc.multiply(recente["velocidade_media"], recente["viagens"])
    )
    chaves = ["sistema", "consorcio", "servico"]
    linhas = []
    for r in _soma(ponderada, chaves, ["viagens", "veiculos", "vel_x_viagens"]).to_pylist():
        linhas.append(
            [
                *[r[c] for c in chaves],
                r["viagens"],
                round(r["viagens"] / dias, 1) if dias else None,
                round(r["veiculos"] / dias, 1) if dias else None,
                round(r["vel_x_viagens"] / r["viagens"], 1) if r["viagens"] else None,
            ]
        )
    linhas.sort(key=lambda x: -(x[3] or 0))
    saida["viagens/linhas.json"] = {
        "periodo": _periodo(ini_rec, fim),
        "dias": dias,
        "colunas": [*chaves, "viagens", "viagens_dia", "veiculos_dia", "velocidade_media"],
        "linhas": linhas,
    }
    tipo = _soma(ponderada, ["tipo_dia", "consorcio"], ["viagens", "vel_x_viagens"]).to_pylist()
    saida["viagens/tipo_dia.json"] = {
        "periodo": _periodo(ini_rec, fim),
        "colunas": ["tipo_dia", "consorcio", "viagens", "velocidade_media"],
        "linhas": [
            [
                r["tipo_dia"],
                r["consorcio"],
                r["viagens"],
                round(r["vel_x_viagens"] / r["viagens"], 1) if r["viagens"] else None,
            ]
            for r in tipo
        ],
    }
    return saida


# ---------------------------------------------------------------- fiscalização


MODOS_TRANSPORTE_PUBLICO = ["ONIBUS", "BRT", "STPL", "COMPLEMENTAR", "ESPECIAL COMPLEMENTA"]


def fiscalizacao(base: Path) -> dict[str, dict]:
    saida: dict[str, dict] = {}
    t, inicio, fim = _ler("autuacoes_servico_dia", base)
    if t is not None:
        # Só transporte público. Arquivos antigos (sem a coluna `modo`) misturavam táxi, frete e
        # escolar: ficam de fora até a fonte devolver o dia já com o modo.
        if "modo" not in t.column_names:
            t = t.append_column("modo", pa.nulls(t.num_rows, pa.string()))
        t = t.filter(pc.is_in(t["modo"], pa.array(MODOS_TRANSPORTE_PUBLICO)))
        com_mes = _com_mes(t)
        valores = ["autuacoes", "valor", "pagas"]
        saida["fiscalizacao/autuacoes_mensal.json"] = {
            "periodo": _periodo(inicio, fim),
            **_colunar(_soma(com_mes, ["mes", "situacao"], valores)),
        }
        ano = _janela(t, fim, 365)
        ini_ano = max(inicio, fim - timedelta(days=364))
        por_servico = _soma(ano, ["servico"], valores).sort_by([("autuacoes", "descending")])
        saida["fiscalizacao/autuacoes_servico.json"] = {
            "periodo": _periodo(ini_ano, fim),
            **_colunar(por_servico),
        }
        por_infracao = _soma(ano, ["infracao"], valores).sort_by([("autuacoes", "descending")])
        # Descrição de cada código (dados/referencia/infracoes.json, gerada por
        # `python -m painel referencia-infracoes`): o código sozinho não diz nada ao leitor.
        ref = infracoes.carregar(base.parent / "referencia")
        codigos = por_infracao["infracao"].to_pylist()
        por_infracao = por_infracao.append_column(
            "descricao", pa.array([ref.get(c, {}).get("descricao") for c in codigos], pa.string())
        )
        por_infracao = por_infracao.append_column(
            "norma", pa.array([ref.get(c, {}).get("norma") for c in codigos], pa.string())
        )
        por_infracao = por_infracao.append_column(
            "variantes", pa.array([ref.get(c, {}).get("variantes") for c in codigos], pa.int64())
        )
        saida["fiscalizacao/autuacoes_infracao.json"] = {
            "periodo": _periodo(ini_ano, fim),
            **_colunar(por_infracao),
        }
    saida.update(_lacres(base))
    return saida


def _lacres(base: Path) -> dict[str, dict]:
    """Lacres do último retrato: registros da tabela e ônibus diferentes (ver lacracoes.py)."""
    retratos = historico.retratos("lacres", base)
    t = historico.ultimo_retrato("lacres", base)
    if not retratos or t is None or not t.num_rows:
        return {}
    registros = t.to_pylist()

    def tabela(nome: str, grupos: dict[str, dict]) -> dict:
        colunas = ["registros", "onibus", "registros_sem_baixa", "onibus_sem_baixa"]
        return {
            "colunas": [nome, *colunas],
            "linhas": [[k, *(v[c] for c in colunas)] for k, v in grupos.items()],
        }

    return {
        "fiscalizacao/lacres_resumo.json": {
            "retrato": retratos[-1].stem,
            **lacracoes.contar(registros),
        },
        "fiscalizacao/lacres_mes.json": tabela(
            "mes", lacracoes.contar_por(registros, lambda r: f"{r['data_inicio_lacre']:%Y-%m}")
        ),
        "fiscalizacao/lacres_consorcio.json": tabela(
            "consorcio",
            lacracoes.contar_por(registros, lambda r: r["consorcio"] or "(não informado)"),
        ),
    }


# ---------------------------------------------------------------- mapa de calor

FAIXAS_DO_DIA = ["madrugada", "pico_manha", "entrepico", "pico_tarde", "noite"]
MODOS_MAPA = ["onibus", "brt", "van", "outros_modos"]

# Linhas guardadas por hexágono no arquivo "linhas que passam aqui" (as de mais embarques).
LINHAS_POR_HEXAGONO = 12


def mapa(base: Path) -> dict[str, dict]:
    """Embarques por hexágono (média por dia no período recente), por faixa do dia e por modo;
    contorno dos bairros; e as linhas com mais embarques em cada hexágono.

    Hexágonos (e combinações hexágono + linha) com menos de 10 embarques no dia já ficam de fora
    na origem (privacidade).
    """
    colunas = ["data", "tile_id", "embarques", *FAIXAS_DO_DIA]
    t, _, fim = _ler("jae_hexagono_dia", base)
    if t is None:
        return {}
    for c in MODOS_MAPA:  # arquivos antigos podem não ter a divisão por modo
        if c not in t.column_names:
            t = t.append_column(c, pa.nulls(t.num_rows, pa.int64()))
    t = t.select([*colunas, *MODOS_MAPA])
    recente = _janela(t, fim)
    dias = len(set(recente["data"].to_pylist()))
    if not dias:
        return {}
    medidas = ["embarques", *FAIXAS_DO_DIA, *MODOS_MAPA]
    soma = _soma(recente, ["tile_id"], medidas)
    linhas = [
        [r["tile_id"], *[None if r[c] is None else round(r[c] / dias, 1) for c in medidas]]
        for r in soma.to_pylist()
    ]
    periodo = _periodo(fim - timedelta(days=DIAS_RECENTES - 1), fim)
    saida = {
        "mapa/hexagonos.json": {
            "periodo": periodo,
            "dias": dias,
            "colunas": ["tile_id", *medidas],
            "linhas": linhas,
        }
    }
    bairros = _bairros(base)
    if bairros:
        saida["mapa/bairros.json"] = bairros
    por_linha = _linhas_por_hexagono(base)
    if por_linha:
        saida["mapa/linhas_hexagono.json"] = por_linha
    return saida


def _linhas_por_hexagono(base: Path) -> dict | None:
    t, _, fim = _ler("jae_hexagono_linha_dia", base)
    if t is None:
        return None
    recente = _janela(t, fim)
    dias = len(set(recente["data"].to_pylist()))
    if not dias:
        return None
    # Nome de cada linha, do mesmo período (o Jaé chama a linha pelo código e pela descrição).
    nomes: dict[str, str] = {}
    desc, _, fim_d = _ler(
        "jae_linha_hora_dia", base, ["data", "servico_jae", "descricao_servico_jae"]
    )
    if desc is not None:
        nomes = _nome_atual(_janela(desc, fim_d))
    soma = _soma(recente, ["tile_id", "modo", "servico_jae"], ["embarques"]).sort_by(
        [("tile_id", "ascending"), ("embarques", "descending")]
    )
    indice: dict[tuple, int] = {}
    catalogo: list[list] = []
    por_hex: dict[str, list] = {}
    for r in soma.to_pylist():
        lista = por_hex.setdefault(r["tile_id"], [])
        if len(lista) >= LINHAS_POR_HEXAGONO:
            continue
        chave = (r["modo"], r["servico_jae"])
        if chave not in indice:
            indice[chave] = len(catalogo)
            catalogo.append([r["servico_jae"], r["modo"], nomes.get(r["servico_jae"])])
        lista.append([indice[chave], round(r["embarques"] / dias, 1)])
    return {
        "periodo": _periodo(fim - timedelta(days=DIAS_RECENTES - 1), fim),
        "dias": dias,
        "linhas": catalogo,
        "colunas_linhas": ["servico_jae", "modo", "descricao"],
        "hexagonos": por_hex,
    }


def _simplificar(pontos: list[tuple[float, float]], tolerancia: float) -> list[tuple[float, float]]:
    """Douglas-Peucker: tira pontos que quase não mudam o contorno (deixa o arquivo leve)."""
    if len(pontos) < 4:
        return pontos
    (x1, y1), (x2, y2) = pontos[0], pontos[-1]
    dx, dy = x2 - x1, y2 - y1
    norma = (dx * dx + dy * dy) ** 0.5
    maior, i_maior = 0.0, 0
    for i in range(1, len(pontos) - 1):
        x0, y0 = pontos[i]
        if norma < 1e-12:  # anel fechado (início = fim): distância até o ponto inicial
            d = ((x0 - x1) ** 2 + (y0 - y1) ** 2) ** 0.5
        else:
            d = abs(dy * x0 - dx * y0 + x2 * y1 - y2 * x1) / norma
        if d > maior:
            maior, i_maior = d, i
    if maior <= tolerancia:
        return [pontos[0], pontos[-1]]
    esquerda = _simplificar(pontos[: i_maior + 1], tolerancia)
    return esquerda[:-1] + _simplificar(pontos[i_maior:], tolerancia)


def _anel(texto: str) -> list[list[float]]:
    pontos = [tuple(float(v) for v in p.split()) for p in texto.split(",") if p.strip()]
    simples = _simplificar(pontos, 0.00015)  # ~15 m
    return [[round(x, 5), round(y, 5)] for x, y in simples]


def _bairros(base: Path) -> dict | None:
    """Contorno de cada bairro (polígonos simplificados) com a região e a subprefeitura."""
    return _contornos(base, simplificar=True)


def bairros_completos(base: Path) -> dict | None:
    """Contorno de cada bairro SEM simplificar (só para ligar hexágono → bairro no build).

    O desenho do mapa usa o contorno leve de `_bairros`; mas qual bairro recebe cada hexágono
    precisa do contorno completo, senão os hexágonos perto da divisa trocam de bairro e os
    totais deixam de bater com a consulta no BigQuery (`ST_CONTAINS`). Este arquivo é grande e
    não vai para o site publicado: fica em site/.cache (ignorado pelo Git).
    """
    return _contornos(base, simplificar=False)


def _contornos(base: Path, simplificar: bool) -> dict | None:
    import re

    tabela = historico.ultimo_retrato("bairros", base)
    if tabela is None or not tabela.num_rows:
        return None
    saida = []
    for r in tabela.to_pylist():
        wkt = r.get("geometry_wkt") or r.get("geometria_wkt") or ""
        poligonos = []
        # Cada polígono do WKT: ((anel externo), (buraco), ...). Só o anel externo é usado.
        for bloco in re.findall(r"\(\(([^()]+)\)", wkt):
            if simplificar:
                anel = _anel(bloco)
            else:
                anel = [
                    [round(float(v), 6) for v in p.split()] for p in bloco.split(",") if p.strip()
                ]
            if len(anel) >= 3:
                poligonos.append(anel)
        if poligonos:
            saida.append(
                {
                    "id": r["id_bairro"],
                    "nome": r["nome"],
                    "regiao": r.get("nome_regiao_planejamento"),
                    "subprefeitura": r.get("subprefeitura"),
                    "poligonos": poligonos,
                }
            )
    return {"bairros": saida}


def preparar(base: Path) -> dict[str, dict]:
    """Todos os resumos, com o caminho relativo de cada arquivo JSON do site."""
    from painel import landing

    saida: dict[str, dict] = {}
    for parte in (demanda, gratuidade, subsidio, pico, receita, viagens, fiscalizacao, mapa):
        saida.update(parte(base))
    saida.update(landing.preparar(base))
    return saida

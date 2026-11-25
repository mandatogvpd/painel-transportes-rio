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

from painel import historico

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
    brt = [x for x in linhas if str(x[0]).upper() == "BRT"]
    saida["brt/estacoes.json"] = {
        "periodo": _periodo(ini_rec, fim),
        "dias": dias,
        "colunas": saida["demanda/linhas.json"]["colunas"],
        "linhas": brt,
    }
    return saida


# ---------------------------------------------------------------- gratuidade e integração


def gratuidade(base: Path) -> dict[str, dict]:
    t, inicio, fim = _ler(
        "jae_linha_tipo_dia",
        base,
        ["data", "modo", "consorcio", "servico_jae", "tipo_transacao", "tipo_usuario", "embarques"],
    )
    if t is None:
        return {}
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
    }
    recente = _janela(t, fim)
    ini_rec = fim - timedelta(days=DIAS_RECENTES - 1)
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
    campos_v += ["valor_apurado", "viagens_com_glosa", "valor_glosado_tecnologia"]
    campos_o = ["km_planejada", "km_apurada", "faixas", "faixas_pof_ate_60"]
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
    colunas += ["faixas", "faixas_pof_ate_60"]
    saida["subsidio/linhas.json"] = {
        "periodo_valor": _periodo(ini_v, fim_v) if valor is not None else None,
        "periodo_operacao": _periodo(ini_o, fim_o) if oper is not None else None,
        "colunas": colunas,
        "linhas": [[d.get(c) for c in colunas] for _, d in sorted(linhas.items())],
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
        saida["fiscalizacao/autuacoes_infracao.json"] = {
            "periodo": _periodo(ini_ano, fim),
            **_colunar(por_infracao),
        }
    lacres = historico.ultimo_retrato("lacres", base)
    if lacres is not None and lacres.num_rows:
        lacres = lacres.append_column(
            "mes", pc.strftime(pc.cast(lacres["data_inicio_lacre"], pa.timestamp("s")), "%Y-%m")
        )
        lacres = lacres.append_column(
            "ativos", pc.cast(pc.is_null(lacres["data_fim_lacre"]), pa.int64())
        )
        lacres = lacres.append_column("lacres", pa.array([1] * lacres.num_rows, pa.int64()))
        saida["fiscalizacao/lacres_mensal.json"] = _colunar(
            _soma(lacres, ["mes", "consorcio"], ["lacres", "ativos"])
        )
    return saida


# ---------------------------------------------------------------- mapa de calor

FAIXAS_DO_DIA = ["madrugada", "pico_manha", "entrepico", "pico_tarde", "noite"]


def mapa(base: Path) -> dict[str, dict]:
    """Embarques por hexágono (média por dia no período recente), por faixa do dia.

    Hexágonos com menos de 10 embarques no dia já ficam de fora na origem (privacidade).
    """
    t, _, fim = _ler("jae_hexagono_dia", base, ["data", "tile_id", "embarques", *FAIXAS_DO_DIA])
    if t is None:
        return {}
    recente = _janela(t, fim)
    dias = len(set(recente["data"].to_pylist()))
    if not dias:
        return {}
    soma = _soma(recente, ["tile_id"], ["embarques", *FAIXAS_DO_DIA])
    linhas = [
        [r["tile_id"], *[round(r[c] / dias, 1) for c in ["embarques", *FAIXAS_DO_DIA]]]
        for r in soma.to_pylist()
    ]
    return {
        "mapa/hexagonos.json": {
            "periodo": _periodo(fim - timedelta(days=DIAS_RECENTES - 1), fim),
            "dias": dias,
            "colunas": ["tile_id", "embarques", *FAIXAS_DO_DIA],
            "linhas": linhas,
        }
    }


def preparar(base: Path) -> dict[str, dict]:
    """Todos os resumos, com o caminho relativo de cada arquivo JSON do site."""
    saida: dict[str, dict] = {}
    for parte in (demanda, gratuidade, subsidio, fiscalizacao, mapa):
        saida.update(parte(base))
    return saida

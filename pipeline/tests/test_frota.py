"""Linha de base da frota com histórico fictício (nenhum número real)."""

import json
from datetime import date, timedelta

import pyarrow as pa

from painel import cli, config, frota, historico

FIM = date(2026, 12, 8)  # terça-feira


def _gravar(base, dia, linhas):
    tabela = pa.Table.from_pylist(
        [{"data": dia, "hora": h, "servico": s, "mediana": m} for s, h, m in linhas]
    )
    historico.gravar_dia("gps_frota_5min", dia, tabela, ("data", "hora", "servico"), base)


def _semanas(base, quantas, valor, hora=10, servico="100"):
    for i in range(quantas):
        _gravar(base, FIM - timedelta(weeks=i), [(servico, hora, valor(i))])


def test_mediana_do_mesmo_dia_da_semana_nas_ultimas_oito_semanas(tmp_path):
    _semanas(tmp_path, 9, lambda i: 10.0 if i < 8 else 999.0)  # a 9ª semana fica fora da janela
    matriz, periodo = frota.habitual(tmp_path)
    assert matriz["100"][1][10] == 10.0  # terça = 1
    assert matriz["100"][0][10] is None  # outro dia da semana, sem dados
    assert periodo["fim"] == "2026-12-08" and periodo["dias"] == 8
    assert periodo["inicio"] == "2026-10-14"


def test_poucos_dias_nao_geram_referencia(tmp_path):
    _semanas(tmp_path, frota.DIAS_MINIMOS - 1, lambda i: 10.0)
    matriz, _ = frota.habitual(tmp_path)
    assert matriz["100"][1][10] is None


def test_a_mediana_ignora_um_dia_atipico(tmp_path):
    _semanas(tmp_path, 7, lambda i: 2.0 if i == 3 else 10.0)
    matriz, _ = frota.habitual(tmp_path)
    assert matriz["100"][1][10] == 10.0


def test_feriado_no_meio_da_semana_fica_fora(tmp_path):
    _semanas(tmp_path, 6, lambda i: 4.0 if i == 2 else 12.0)
    # Calendário da SMTR: a terça de 2 semanas atrás foi feriado (tipo "Domingo").
    for i in range(6):
        d = FIM - timedelta(weeks=i)
        tipo = "Domingo" if i == 2 else "Dia Útil"
        historico.gravar_dia(
            "viagens_servico_dia",
            d,
            pa.Table.from_pylist([{"data": d, "tipo_dia": tipo, "servico": "100", "viagens": 5}]),
            ("data",),
            tmp_path,
        )
    matriz, periodo = frota.habitual(tmp_path)
    assert matriz["100"][1][10] == 12.0
    assert periodo["dias_por_dia_da_semana"][1] == 5


def test_sem_historico_nao_gera_nada(tmp_path):
    assert frota.habitual(tmp_path) == ({}, None)


def test_o_mapa_leva_a_referencia_para_o_arquivo_da_linha(tmp_path, monkeypatch):
    from tests.test_mapa import _gtfs

    base = tmp_path / "historico"
    _semanas(base, 8, lambda i: 7.0, servico="636")
    monkeypatch.setattr(config, "HISTORICO", base)
    gtfs = _gtfs(tmp_path / "g.zip")
    destino = tmp_path / "vivo"
    argumentos = ["preparar-mapa", "--gtfs", str(gtfs), "--so-zip", "--destino", str(destino)]
    assert cli.main(argumentos) == 0
    linha = json.loads((destino / "linhas" / "636.json").read_text(encoding="utf-8"))
    assert linha["habitual"][1][10] == 7.0
    rotas = json.loads((destino / "rotas.json").read_text(encoding="utf-8"))
    assert rotas["periodos"]["frota"]["dias"] == 8


class _CalendarioFalso:
    def __init__(self, linhas):
        self.linhas = linhas

    def consultar(self, sql, parametros):
        assert "@inicio" in sql and "@fim" in sql
        return pa.Table.from_pylist(
            self.linhas, schema=pa.schema([("data", pa.date32()), ("tipo_dia", pa.string())])
        )


def test_dias_especiais_traz_so_os_feriados_do_calendario_da_smtr():
    linhas = [
        {"data": date(2026, 12, 24), "tipo_dia": "Dia Útil"},
        {"data": date(2026, 12, 25), "tipo_dia": "Domingo"},  # sexta com quadro de domingo
        {"data": date(2026, 12, 26), "tipo_dia": "Sabado"},
        {"data": date(2026, 12, 27), "tipo_dia": "Domingo"},
    ]
    assert frota.dias_especiais(_CalendarioFalso(linhas), date(2026, 12, 9)) == {
        "2026-12-25": "domingo"
    }


def test_dias_especiais_sem_cliente_ou_sem_calendario_devolve_none():
    assert frota.dias_especiais(None, date(2026, 12, 9)) is None
    assert frota.dias_especiais(_CalendarioFalso([]), date(2026, 12, 9)) is None

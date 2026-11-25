from datetime import date, timedelta

import pyarrow as pa
import pytest

from painel import validacao


def test_esquema_acusa_coluna_ausente_e_vazio():
    t = pa.table({"data": [date(2026, 1, 1)], "servico": [None]})
    with pytest.raises(validacao.ErroValidacao, match="ausentes"):
        validacao.conferir_esquema(t, ("data", "embarques"), "f")
    with pytest.raises(validacao.ErroValidacao, match="vazio"):
        validacao.conferir_esquema(t, ("servico",), "f")


def test_duplicadas():
    t = pa.table({"a": [1, 1, 2], "b": ["x", "x", "y"]})
    assert validacao.duplicadas(t, ("a", "b")) == 1
    assert validacao.duplicadas(t, ("b",)) == 1
    assert validacao.duplicadas(pa.table({"a": [1, 2]}), ("a",)) == 0


def test_nao_negativos():
    with pytest.raises(validacao.ErroValidacao):
        validacao.conferir_nao_negativos(pa.table({"n": [1, -1]}), ["n"], "f")


def test_volume_compara_com_o_mesmo_dia_da_semana():
    dia = date(2026, 11, 23)  # segunda-feira
    totais = {dia - timedelta(weeks=s): 1000.0 for s in range(1, 5)}
    # fins de semana bem menores não atrapalham a referência de segunda
    totais |= {dia - timedelta(days=d): 300.0 for d in (1, 2, 8, 9)}
    assert validacao.avaliar_volume(dia, 950, totais).anomalo is False
    queda = validacao.avaliar_volume(dia, 100, totais)
    assert queda.anomalo is True
    assert queda.referencia == 1000.0


def test_volume_sem_historico_nao_bloqueia():
    assert validacao.avaliar_volume(date(2026, 1, 1), 5, {}).anomalo is False

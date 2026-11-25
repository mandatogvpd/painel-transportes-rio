from datetime import date
from decimal import Decimal

import pyarrow as pa
import pyarrow.parquet as pq

from painel import historico


def test_mesmo_conteudo_em_outra_ordem_gera_os_mesmos_bytes():
    a = pa.table({"servico": ["b", "a", "c"], "n": [2, 1, 3]})
    b = pa.table({"servico": ["c", "b", "a"], "n": [3, 2, 1]})
    assert historico.para_bytes(a, ("servico",)) == historico.para_bytes(b, ("servico",))


def test_gravar_informa_novo_igual_e_alterado(tmp_path):
    destino = tmp_path / "x.parquet"
    t1 = historico.para_bytes(pa.table({"k": [1]}), ("k",))
    t2 = historico.para_bytes(pa.table({"k": [2]}), ("k",))
    assert historico.gravar(destino, t1) == "novo"
    assert historico.gravar(destino, t1) == "igual"
    assert historico.gravar(destino, t2) == "alterado"
    assert not destino.with_suffix(".parquet.tmp").exists()


def test_dias_existentes_e_leitura_por_intervalo():
    for d in (date(2026, 1, 1), date(2026, 1, 2), date(2025, 12, 31)):
        historico.gravar_dia("f", d, pa.table({"data": [d], "v": [1]}), ("data",))
    assert historico.dias_existentes("f") == [
        date(2025, 12, 31),
        date(2026, 1, 1),
        date(2026, 1, 2),
    ]
    lido = historico.ler_dias("f", date(2026, 1, 1), date(2026, 1, 31))
    assert lido.num_rows == 2
    assert historico.total_do_dia("f", date(2026, 1, 2), "v") == 1


def test_retrato_so_grava_quando_muda():
    t = pa.table({"id": [1, 2], "nome": ["a", "b"]})
    assert historico.gravar_retrato("cad", date(2026, 1, 1), t, ("id",)) == "novo"
    assert historico.gravar_retrato("cad", date(2026, 1, 5), t, ("id",)) == "igual"
    t2 = pa.table({"id": [1, 2], "nome": ["a", "B"]})
    assert historico.gravar_retrato("cad", date(2026, 1, 9), t2, ("id",)) == "alterado"
    assert [p.stem for p in historico.retratos("cad")] == ["2026-01-01", "2026-01-09"]
    assert historico.ultimo_retrato("cad")["nome"].to_pylist() == ["a", "B"]


def test_normalizar_converte_decimal_e_dicionario(tmp_path):
    t = pa.table(
        {
            "valor": pa.array([Decimal("1.50")], pa.decimal128(38, 9)),
            "cat": pa.array(["x"]).dictionary_encode(),
        }
    )
    n = historico.normalizar(t)
    assert n.schema.field("valor").type == pa.float64()
    assert n.schema.field("cat").type == pa.string()
    caminho = tmp_path / "n.parquet"
    caminho.write_bytes(historico.para_bytes(n, ("cat",)))
    assert pq.read_table(caminho)["valor"].to_pylist() == [1.5]

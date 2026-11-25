import json
import re
from datetime import date

import pyarrow as pa
import pytest
import sqlglot

from painel import config, historico, iqt, site
from painel.fontes import FONTES, selecionar


@pytest.mark.parametrize("fonte", FONTES, ids=lambda f: f.nome)
def test_cada_fonte_tem_consulta_valida(fonte):
    sql = fonte.consulta
    # parâmetros @x viram literais só para a checagem de sintaxe
    sql_teste = re.sub(r"@\w+", "DATE '2026-01-01'", sql)
    sqlglot.parse_one(sql_teste, read="bigquery")
    for tabela in fonte.tabelas_origem:
        assert tabela in sql, f"{fonte.nome}: tabela {tabela} não aparece na consulta"
    if fonte.tipo == "diaria":
        assert "@inicio" in sql and "@fim" in sql, "consulta diária precisa filtrar por período"
        assert "data" in fonte.chaves
        assert fonte.inicio is not None


def test_nenhuma_consulta_traz_dados_pessoais():
    proibidas = (
        "placa",
        "documento",
        "cpf",
        "cnpj",
        "operadora_completo",
        "id_cliente",
        "numero_cartao",
        "id_transacao",
    )
    for fonte in FONTES:
        sem_comentarios = re.sub(r"--[^\n]*", "", fonte.consulta.lower())
        selecionado = sem_comentarios.split("from")[0]
        for termo in proibidas:
            assert not re.search(rf"\b{termo}\b", selecionado), f"{fonte.nome} traz {termo}"


def test_selecionar():
    assert len(selecionar("")) == len(FONTES)
    assert [f.nome for f in selecionar("bairros, hexagonos")] == ["bairros", "hexagonos"]
    with pytest.raises(ValueError):
        selecionar("nao_existe")


def test_preparar_site_gera_meta_e_iqt():
    historico.gravar_dia(
        "jae_mapa_resumo_dia",
        date(2026, 11, 1),
        pa.table({"data": [date(2026, 11, 1)], "embarques": [10], "hexagonos": [1]}),
        ("data",),
    )
    rel = iqt.Relatorio(
        "2026T2",
        0,
        "x.pdf",
        "abc",
        linhas=[
            {
                "servico": "100",
                "km_planejada": 1.0,
                **dict.fromkeys(iqt.INDICADORES, 0.5),
                "iqt": 0.5,
            }
        ],
    )
    historico.gravar(
        config.HISTORICO / "iqt" / "2026T2.parquet",
        historico.para_bytes(iqt.para_tabela(rel), ("servico",)),
    )
    feitos = site.preparar()
    assert "meta.json" in feitos
    meta = json.loads((config.SITE_DADOS / "meta.json").read_text())
    resumo = next(f for f in meta["fontes"] if f["nome"] == "jae_mapa_resumo_dia")
    assert resumo["ultima_data"] == "2026-11-01" and resumo["dias"] == 1
    assert meta["iqt"]["ultimo"] == "2026T2"
    servicos = json.loads((config.SITE_DADOS / "iqt" / "servicos.json").read_text())
    assert servicos["colunas"][:2] == ["trimestre", "servico"]
    assert servicos["linhas"][0][1] == "100"

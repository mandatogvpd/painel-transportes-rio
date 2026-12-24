"""Resumo diário em off (Rodada C, 19/12/2026), com histórico fictício (nenhum número real)."""

import json
from datetime import date

import pyarrow as pa

from painel import historico, resumo_diario
from tests.test_landing import FIM, _dias, _gravar, _jae, _viagens


def _multas(base):
    def linha(d, modo, n):
        return {
            "data": d,
            "modo": modo,
            "servico": "100",
            "infracao": "07.I",
            "situacao": "Em Aberto",
            "autuacoes": n,
            "valor": 100.0 * n,
            "pagas": 0,
        }

    _gravar(base, "autuacoes_servico_dia", FIM, [linha(FIM, "ONIBUS", 3), linha(FIM, "TAXI", 50)])
    antigo = date(2026, 11, 1)
    _gravar(base, "autuacoes_servico_dia", antigo, [linha(antigo, "ONIBUS", 9)])


def _lacres(base):
    linhas = [
        {"id_veiculo": "X1", "consorcio": "A", "data_inicio_lacre": FIM, "data_fim_lacre": None},
        {
            "id_veiculo": "X2",
            "consorcio": "A",
            "data_inicio_lacre": date(2026, 1, 1),
            "data_fim_lacre": date(2026, 1, 9),
        },
        {
            "id_veiculo": "X3",
            "consorcio": "B",
            "data_inicio_lacre": date(2026, 5, 1),
            "data_fim_lacre": None,
        },
    ]
    linhas.append({**linhas[-1]})  # o mesmo lacre do X3, com um segundo auto
    for i, r in enumerate(linhas):
        r["id_auto_infracao"] = f"Z{i}"
    tabela = pa.Table.from_pylist(linhas)
    historico.gravar_retrato("lacres", FIM, tabela, ("id_auto_infracao",), base)


def test_extremos_melhores_e_piores():
    ordem = [[i + 1, str(i), f"L{i}", "A", 1 - i / 100] for i in range(25)]
    r = resumo_diario._extremos(
        {"criterio": "c", "periodo": {}, "linhas_ranqueadas": 25, "colunas": [], "ordem": ordem}
    )
    assert [x[1] for x in r["melhores"]] == [str(i) for i in range(10)]
    assert [x[1] for x in r["piores"]] == [str(i) for i in range(24, 14, -1)]  # pior primeiro
    assert resumo_diario._extremos({"ordem": []}) is None


def test_multas_so_transporte_publico_nos_ultimos_7_dias(tmp_path):
    assert resumo_diario.multas(tmp_path) is None
    _multas(tmp_path)
    m = resumo_diario.multas(tmp_path)
    assert m["autuacoes"] == 3 and m["valor"] == 300.0  # táxi e dia antigo ficam fora
    assert m["periodo"]["fim"] == FIM.isoformat()
    assert m["infracoes_mais_comuns"] == [
        {"codigo": "07.I", "autuacoes": 3, "descricao": None, "norma": None}
    ]


def test_lacres_so_totais_sem_veiculo(tmp_path):
    assert resumo_diario.lacres(tmp_path) is None
    _lacres(tmp_path)
    lac = resumo_diario.lacres(tmp_path)
    assert lac["ativos"] == 3 and lac["ativos_por_consorcio"] == {"A": 1, "B": 2}
    assert lac["onibus_sem_baixa"] == 2
    assert lac["onibus_sem_baixa_por_consorcio"] == {"A": 1, "B": 1}
    assert lac["novos_nos_ultimos_dias"] == {"dias": 7, "lacres": 1, "onibus": 1}
    assert "X1" not in json.dumps(lac)


def test_pontos_positivos_contam_linhas_em_100():
    rankings = {
        "cumprimento": {
            "periodo": {"inicio": "a"},
            "ordem": [[1, "1", "", "", 1.0], [2, "2", "", "", 0.9]],
        },
        "ar": {"periodo": {}, "ordem": [[1, "1", "", "", 0.99]]},
    }
    p = resumo_diario.pontos_positivos(rankings)
    assert len(p) == 1 and p[0]["linhas"] == 1
    assert p[0]["texto"] == "1 linhas rodaram 100% dos quilômetros previstos"


def test_gravar_resumo_do_dia_sem_hora_e_sem_dado_pessoal(tmp_path):
    assert resumo_diario.gravar(tmp_path, date(2026, 11, 23)) is None
    _viagens(tmp_path, _dias(28))
    _jae(tmp_path, _dias(28), [("100", 7, 10)])
    _multas(tmp_path)
    _lacres(tmp_path)
    destino = resumo_diario.gravar(tmp_path, date(2026, 11, 23))
    assert destino == tmp_path / "resumos-diarios" / "2026-11-23.json"
    texto = destino.read_text(encoding="utf-8")
    r = json.loads(texto)
    assert r["data"] == "2026-11-23" and "gerado_em" not in r
    assert "revisa" in r["aviso"] and "não publicado" in r["aviso"]
    for bloco in (
        "quilometragem",
        "ar_condicionado",
        "pico_pos_pico",
        "comboio",
        "multas",
        "lacres",
    ):
        assert bloco in r and r[bloco]["fonte"]
    assert "X1" not in texto and "id_veiculo" not in texto
    # Rodar de novo com os mesmos dados não muda o arquivo (o robô não faz commit à toa).
    resumo_diario.gravar(tmp_path, date(2026, 11, 23))
    assert destino.read_text(encoding="utf-8") == texto


def test_multas_trazem_a_descricao_oficial_da_infracao(tmp_path):
    base = tmp_path / "historico"
    base.mkdir()
    _multas(base)
    ref = tmp_path / "referencia"
    ref.mkdir()
    item = {"codigo": "07.I", "descricao": "Texto fictício da infração", "norma": "art. 7, inc. I"}
    (ref / "infracoes.json").write_text(json.dumps({"itens": [item]}), encoding="utf-8")
    m = resumo_diario.multas(base)
    assert m["infracoes_mais_comuns"] == [
        {
            "codigo": "07.I",
            "autuacoes": 3,
            "descricao": "Texto fictício da infração",
            "norma": "art. 7, inc. I",
        }
    ]


def test_iqt_resume_trimestre_media_e_extremos():
    linhas = {
        "linhas": {
            "A": {"nota": {"trimestre": "2026T3", "nota": 0.9}},
            "B": {"nota": {"trimestre": "2026T3", "nota": 0.5}},
            "C": {"nota": None},
        }
    }
    cidade = {"periodos": {"nota": "2026T3"}, "nota_media_ponderada_km": 0.8}
    r = resumo_diario.iqt(linhas, cidade)
    assert r["trimestre"] == "2026T3"
    assert r["linhas_com_nota"] == 2
    assert r["maiores"][0] == ["A", 0.9]
    assert r["menores"][0] == ["B", 0.5]
    assert resumo_diario.iqt({"linhas": {}}, cidade) is None


def test_subsidio_do_mes_soma_a_cidade():
    sub = {
        "periodo": {"mes": "2026-11"},
        "dados_ate": {"valor": "2026-12-11"},
        "fonte": "fictícia",
        "linhas": {
            "A": {"valor_apurado": 100.0, "viagens_apuradas": 90, "viagens_nao_pagas": 9},
            "B": {"valor_apurado": 50.5, "viagens_apuradas": 10, "viagens_nao_pagas": 1},
        },
    }
    r = resumo_diario.subsidio_do_mes(sub)
    assert r["valor_apurado"] == 150.5
    assert r["viagens_nao_pagas"] == 10
    assert r["pct_viagens_nao_pagas"] == 0.1
    assert resumo_diario.subsidio_do_mes(None) is None

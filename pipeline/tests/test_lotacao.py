"""Estudo da lotação (Rodada C) com números fictícios: só a conta e as regras de amostra."""

import re

from painel import lotacao


def test_nivel_usa_os_limites_provisorios():
    assert lotacao.nivel(None) is None
    assert lotacao.nivel(0.49) == "Baixa"
    assert lotacao.nivel(0.5) == "Média"
    assert lotacao.nivel(1.0) == "Média"
    assert lotacao.nivel(1.01) == "Alta"


def _hora(hora, viagens=40, dias=20, com_cap=40, capacidade=80.0):
    return {
        "servico": "100",
        "hora": hora,
        "dias": dias,
        "viagens": viagens,
        "viagens_com_capacidade": com_cap,
        "sentados_medio": 40.0,
        "em_pe_medio": capacidade - 40.0,
        "capacidade_media": capacidade,
        "tipos_de_veiculo": 1,
    }


def test_indice_embarques_por_viagem_por_lugar_e_amostra_minima():
    embarques = {"100": {7: 160.0, 8: 40.0, 9: 10.0}}
    viagens = [
        _hora(7),  # 2 viagens/h; 160 ÷ 2 ÷ 80 = 1,0
        _hora(8),  # 40 ÷ 2 ÷ 80 = 0,25
        _hora(9, viagens=10),  # poucas viagens na janela
        _hora(10),  # sem embarques
        _hora(11, com_cap=10),  # capacidade de só 25% das viagens
    ]
    r = lotacao.calcular(embarques, viagens)["100"]
    assert [h["hora"] for h in r] == [7, 8, 9, 10, 11]
    assert r[0]["indice"] == 1.0 and r[0]["nivel"] == "Média"
    assert r[0]["embarques_por_viagem"] == 80.0
    assert r[1]["indice"] == 0.25 and r[1]["nivel"] == "Baixa"
    assert r[2]["indice"] is None and r[2]["motivo_sem_indice"] == "poucas viagens"
    assert r[3]["motivo_sem_indice"] == "sem embarques do Jaé"
    assert r[4]["motivo_sem_indice"] == "capacidade fora do cadastro"
    resumo = lotacao.resumo_da_linha(r)
    assert resumo["hora_mais_cheia"] == 7 and resumo["horas_por_nivel"] == {"Média": 1, "Baixa": 1}


def test_relatorio_tem_rotulo_e_nenhum_dado_individual():
    r = {
        "gerado_em": "2026-12-19 12:00 UTC",
        "periodo": {"inicio": "2026-11-17", "fim": "2026-12-14", "dias_uteis": 19},
        "linhas_pedidas": ["100", "999"],
        "linhas": lotacao.calcular({"100": {7: 160.0}}, [_hora(7)]),
        "resumo": {},
        "meios_pagamento": {"100": {"Botoeira": 1, "Cartão": 99}},
    }
    r["resumo"] = {k: lotacao.resumo_da_linha(v) for k, v in r["linhas"].items()}
    md = lotacao.markdown(r)
    assert "estimativa experimental" in md
    assert "| 999 | — | — | — | sem índice | — |" in md
    assert "Botoeira: 1 (1.00%)" in md
    sql = lotacao.CONSULTA.read_text(encoding="utf-8").lower()
    selecionado = re.sub(r"--[^\n]*", "", sql).split("from")[0]
    for termo in ("placa", "cpf", "cartao", "cliente", "transacao"):
        assert termo not in selecionado
    assert "id_veiculo" not in sql.split("select\n  v.servico")[-1].split("from viagens")[0]


def test_flag_da_lotacao_comeca_desligada():
    assert lotacao.ROTULO == "estimativa experimental"
    assert 5 <= len(lotacao.LINHAS_DO_ESTUDO) <= 10

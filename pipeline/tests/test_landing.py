"""Dados da landing com histórico fictício (nenhum número real)."""

import json
from datetime import date, timedelta

import pyarrow as pa
import pyarrow.parquet as pq

from painel import historico, landing

FIM = date(2026, 11, 22)  # domingo


def _dias(n: int) -> list[date]:
    return [FIM - timedelta(days=i) for i in range(n)]


def _gravar(base, fonte, dia, linhas, chaves=("data",)):
    historico.gravar_dia(fonte, dia, pa.Table.from_pylist(linhas), chaves, base)


def _tipo(d: date) -> str:
    return {5: "Sabado", 6: "Domingo"}.get(d.weekday(), "Dia Útil")


def _viagens(base, dias, servicos=(("100", "SPPO"), ("804", "RIO")), tipo=_tipo):
    for d in dias:
        _gravar(
            base,
            "viagens_servico_dia",
            d,
            [
                {
                    "data": d,
                    "sistema": sistema,
                    "tipo_dia": tipo(d),
                    "consorcio": "Consórcio A",
                    "servico": servico,
                    "viagens": 10,
                }
                for servico, sistema in servicos
            ],
        )


def _cadastro(base):
    tabela = pa.Table.from_pylist(
        [
            {
                "servico": "100",
                "servico_jae": "100",
                "descricao_servico": "Bairro A - Centro",
                "tabela_origem_gtfs": "routes",
                "data_fim_vigencia": None,
            },
            {
                "servico": "100",
                "servico_jae": "100",
                "descricao_servico": "Nome antigo",
                "tabela_origem_gtfs": "routes",
                "data_fim_vigencia": date(2025, 1, 1),
            },
        ]
    )
    historico.gravar_retrato("cadastro_servicos", FIM, tabela, ("servico",), base)


def _jae(base, dias, linhas):
    for d in dias:
        _gravar(
            base,
            "jae_linha_hora_dia",
            d,
            [
                {
                    "data": d,
                    "hora": hora,
                    "modo": "Ônibus",
                    "consorcio": "Consórcio A",
                    "servico_jae": servico,
                    "descricao_servico_jae": f"Nome Jaé {servico}",
                    "embarques": embarques,
                }
                for servico, hora, embarques in linhas
            ],
        )


def test_universo_so_linhas_oficiais_com_nome_e_codigo_do_jae(tmp_path):
    _viagens(tmp_path, _dias(3))
    _cadastro(tmp_path)
    # 804 (Sistema Rio) aparece no Jaé como 804R; 2110 só existe no Jaé e fica de fora.
    _jae(tmp_path, _dias(3), [("100", 7, 10), ("804R", 7, 5), ("2110", 7, 3)])
    (tmp_path / "iqt").mkdir()
    pq.write_table(
        pa.table({"trimestre": ["2026T3"], "servico": ["999"], "consorcio": ["X"], "iqt": [0.5]}),
        tmp_path / "iqt" / "2026T3.parquet",
    )
    linhas = landing.universo(tmp_path)
    assert list(linhas) == ["100", "804"]
    assert linhas["100"]["nome"] == "Bairro A - Centro"  # cadastro vigente, não o antigo
    assert linhas["804"] == {
        "codigo": "804",
        "nome": "Nome Jaé 804R",
        "consorcio": "Consórcio A",
        "sistema": "RIO",
        "codigo_jae": "804R",
    }


def test_quilometragem_limita_por_faixa_e_exige_14_dias(tmp_path):
    for i, d in enumerate(_dias(20)):
        linhas = [
            {
                "data": d,
                "consorcio": "A",
                "servico": "100",
                "km_planejada": 100.0,
                "km_apurada": 110.0,
                "km_apurada_limitada": 90.0,
                "faixas": 4,
                "faixas_pof_abaixo_60": 1,
            }
        ]
        if i < 10:  # a linha 200 só tem 10 dias: fica sem indicador, mas conta na cidade
            linhas.append({**linhas[0], "servico": "200", "km_apurada_limitada": 50.0})
        _gravar(tmp_path, "subsidio_operacao_servico_dia", d, linhas, ("data", "servico"))
    por_linha, periodo, cidade, faixas = landing.quilometragem(tmp_path)
    assert por_linha["100"]["pct"] == 0.9 and por_linha["100"]["dias"] == 20
    assert por_linha["100"]["faixas_abaixo_60"] == 20
    assert "200" not in por_linha
    assert cidade == round((20 * 90 + 10 * 50) / (30 * 100), 4)
    # faixas da cidade: as duas linhas, inclusive a que não tem amostra para o indicador
    assert faixas == {"faixas": 4 * 30, "abaixo_60": 30, "pct_abaixo_60": 0.25}
    assert periodo["fim"] == FIM.isoformat()


def test_quilometragem_sem_a_coluna_nova_fica_em_construcao(tmp_path):
    for d in _dias(20):
        _gravar(
            tmp_path,
            "subsidio_operacao_servico_dia",
            d,
            [{"data": d, "servico": "100", "km_planejada": 1.0, "km_apurada": 1.0}],
        )
    assert landing.quilometragem(tmp_path) == ({}, None, None, None)


def test_categoria_ar():
    assert landing.categoria_ar("Licenciado com ar e não autuado") == "com_ar"
    assert landing.categoria_ar("Licenciado com ar e autuado (023.II)") == "ar_com_problema"
    assert landing.categoria_ar("Registrado com ar inoperante") == "ar_com_problema"
    assert landing.categoria_ar("Autuado por ar inoperante") == "ar_com_problema"
    assert landing.categoria_ar("Autuado por vista inoperante") == "outros"
    assert landing.categoria_ar("Licenciado sem ar e não autuado") == "sem_ar"
    assert landing.categoria_ar("Não licenciado") == "outros"
    assert landing.categoria_ar(None) == "outros"


def test_ar_condicionado_por_linha_com_amostra_minima(tmp_path):
    for d in _dias(10):
        _gravar(
            tmp_path,
            "viagens_tipo_servico_dia",
            d,
            [
                {
                    "data": d,
                    "servico": "100",
                    "tipo_viagem": "Licenciado com ar e não autuado",
                    "viagens": 9,
                },
                {
                    "data": d,
                    "servico": "100",
                    "tipo_viagem": "Licenciado sem ar e não autuado",
                    "viagens": 1,
                },
                {
                    "data": d,
                    "servico": "200",
                    "tipo_viagem": "Licenciado com ar e não autuado",
                    "viagens": 5,
                },
            ],
            ("data", "servico", "tipo_viagem"),
        )
    por_linha, _, tipos, cidade, categorias = landing.ar_condicionado(tmp_path)
    assert por_linha["100"]["pct_com_ar"] == 0.9 and por_linha["100"]["viagens"] == 100
    assert "200" not in por_linha  # 50 viagens: abaixo do mínimo
    assert tipos["Licenciado sem ar e não autuado"] == {"viagens": 10, "categoria": "sem_ar"}
    assert cidade == round(140 / 150, 4)
    assert categorias == {
        "viagens": 150,
        "com_ar": 140,
        "ar_com_problema": 0,
        "sem_ar": 10,
        "outros": 0,
    }


def _faixa(d, hora, servico="100", sentido="I", **extra):
    return {
        "data": d,
        "tipo_dia": _tipo(d),
        "servico": servico,
        "sentido": sentido,
        "faixa_inicio": f"{d.isoformat()} {hora:02d}:00",
        "faixa_fim": f"{d.isoformat()} {hora + 1:02d}:00",
        "partidas_planejadas": 6,
        "intervalo_planejado_min": 10.0,
        "partidas_registradas": 5,
        "intervalos": 4,
        "intervalo_mediano_min": 12.0,
        "intervalos_acima_do_dobro": 1,
        **extra,
    }


def test_intervalos_no_pico_dos_dias_uteis(tmp_path):
    for d in _dias(28):
        linhas = [
            _faixa(d, 7),
            _faixa(d, 8, sentido="V", intervalo_mediano_min=15.0),
            _faixa(d, 12, intervalo_mediano_min=99.0),  # fora do pico: não entra
            _faixa(d, 7, servico="300", intervalo_planejado_min=40.0),  # menos de 2 por hora
        ]
        _gravar(tmp_path, "regularidade_servico_dia", d, linhas, ("data", "servico", "sentido"))
    _viagens(tmp_path, _dias(28))  # dias aceitos pelo robô nas viagens válidas
    por_linha, planejadas, periodo, cidade, _tarde = landing.intervalos(tmp_path)
    ida = por_linha["100"]["ida"]
    assert ida["registrado_min"] == 12.0 and ida["planejado_min"] == 10.0
    assert ida["intervalos"] == 4 * 20  # 20 dias úteis em 28 dias
    assert ida["pct_acima_do_dobro"] == 0.25
    assert por_linha["100"]["razao"] == round((1.2 + 1.5) / 2, 4)
    # cidade: só as faixas que entram no cálculo (pico, dia útil, até 30 min planejados)
    assert cidade == {
        "intervalos": 2 * 4 * 20,
        "acima_do_dobro": 2 * 20,
        "pct_acima_do_dobro": 0.25,
    }
    assert "300" not in por_linha
    # partidas planejadas do dia mais recente de cada tipo, por sentido
    assert planejadas["100"]["domingo"]["ida"][0] == ["07:00", "08:00", 6]
    assert periodo["dias_de_referencia"]["domingo"] == FIM.isoformat()


def test_intervalos_so_usam_dias_aceitos_pelo_robo(tmp_path):
    dias = _dias(31)
    recentes = set(dias[:3])  # 20 a 22/11: registro ainda incompleto, não aceitos
    retido = date(2026, 11, 11)  # quarta-feira retida pela trava de volume
    for d in dias:
        incompleto = d in recentes or d == retido
        extra = {"intervalo_mediano_min": 99.0, "intervalos": 1} if incompleto else {}
        if d == FIM:
            extra["partidas_planejadas"] = 3
        linhas = [_faixa(d, 7, **extra)]
        _gravar(tmp_path, "regularidade_servico_dia", d, linhas, ("data", "servico", "sentido"))
    _viagens(tmp_path, [d for d in dias if d not in recentes and d != retido])
    por_linha, planejadas, periodo, cidade, _tarde = landing.intervalos(tmp_path)
    assert periodo["inicio"] == "2026-10-23" and periodo["fim"] == "2026-11-19"
    ida = por_linha["100"]["ida"]
    assert ida["registrado_min"] == 12.0  # os 99 minutos dos dias incompletos não entram
    assert ida["intervalos"] == 4 * 19  # 20 dias úteis na janela, menos o dia retido
    # as partidas planejadas não dependem do GPS: seguem o dia mais recente
    assert periodo["dias_de_referencia"]["domingo"] == FIM.isoformat()
    assert planejadas["100"]["domingo"]["ida"][0] == ["07:00", "08:00", 3]


def test_intervalos_da_tarde_usam_o_bloco_das_15h_as_17h59(tmp_path):
    for d in _dias(28):
        linhas = [
            _faixa(d, 7),  # manhã (não muda por causa da tarde)
            _faixa(d, 12, intervalo_mediano_min=99.0),  # entre os picos: não entra em nenhum
            _faixa(d, 18, intervalo_mediano_min=99.0),  # bloco das 18h: fora do pico da tarde
            # linha 100: a tarde tem valores diferentes dos da manhã
            _faixa(
                d,
                15,
                intervalo_mediano_min=4.0,
                intervalo_planejado_min=8.0,
                intervalos_acima_do_dobro=3,
            ),
            _faixa(d, 15, sentido="V", intervalo_mediano_min=6.0, intervalo_planejado_min=6.0),
            # linha 200: só tem manhã
            _faixa(d, 7, servico="200"),
            # linha 300: a tarde tem mais de 30 minutos entre partidas planejadas
            _faixa(d, 15, servico="300", intervalo_planejado_min=40.0),
            # linha 400: a tarde não tem nenhum intervalo registrado
            _faixa(d, 7, servico="400"),
            _faixa(d, 15, servico="400", intervalos=0, intervalo_mediano_min=None),
        ]
        _gravar(tmp_path, "regularidade_servico_dia", d, linhas, ("data", "servico", "sentido"))
    _viagens(tmp_path, _dias(28))
    por_linha, planejadas, periodo, cidade, tarde = landing.intervalos(tmp_path)
    # 20 faixas por sentido (dias úteis em 28 dias), cada uma com 4 intervalos.
    assert tarde["100"]["ida"] == {
        "registrado_min": 4.0,
        "planejado_min": 8.0,
        "intervalos": 4 * 20,
        "pct_acima_do_dobro": 0.75,  # 3 dos 4 intervalos de cada faixa
        "faixas": 20,
        "faixas_sem_partida": 0,
    }
    assert tarde["100"]["volta"]["registrado_min"] == 6.0
    assert tarde["100"]["razao"] == round((4.0 / 8.0 + 6.0 / 6.0) / 2, 4)
    assert set(tarde) == {"100"}  # 200 (sem tarde), 300 (planejado > 30 min) e 400 (sem intervalos)
    # a manhã e a cidade (só manhã) seguem como antes
    assert por_linha["100"]["ida"]["registrado_min"] == 12.0
    assert por_linha["100"]["ida"]["intervalos"] == 4 * 20
    assert set(por_linha) == {"100", "200", "400"}
    assert cidade == {
        "intervalos": 3 * 4 * 20,
        "acima_do_dobro": 3 * 20,
        "pct_acima_do_dobro": 0.25,
    }


def test_intervalos_da_tarde_so_mostram_o_sentido_com_a_amostra_minima(tmp_path):
    for d in _dias(28):
        linhas = [_faixa(d, 15)]  # ida: 4 intervalos por dia útil, 80 no período
        if d.weekday() == 0:  # a volta só tem dado nas 4 segundas-feiras: 16 intervalos (< 20)
            linhas.append(_faixa(d, 15, sentido="V"))
        _gravar(tmp_path, "regularidade_servico_dia", d, linhas, ("data", "servico", "sentido"))
    _viagens(tmp_path, _dias(28))
    _, _, _, _, tarde = landing.intervalos(tmp_path)
    assert set(tarde["100"]) == {"ida", "razao"}


def test_intervalos_sem_dia_aceito_ficam_em_construcao(tmp_path):
    for d in _dias(28):
        _gravar(tmp_path, "regularidade_servico_dia", d, [_faixa(d, 7)], ("data", "servico"))
    por_linha, planejadas, periodo, cidade, _tarde = landing.intervalos(tmp_path)
    assert por_linha == {} and periodo is None and cidade is None
    assert planejadas["100"]["domingo"]["ida"][0] == ["07:00", "08:00", 6]


def test_movimento_usa_o_calendario_da_smtr(tmp_path):
    feriado = date(2026, 11, 20)  # sexta-feira com quadro de domingo

    def tipo(d):
        if d == feriado:
            return "Domingo"
        if d == date(2026, 11, 19):
            return "Ponto Facultativo"
        return _tipo(d)

    dias = _dias(28)
    _viagens(tmp_path, dias, tipo=tipo)
    _jae(tmp_path, dias, [("100", 7, 10), ("100", 8, 20), ("200", 7, 1)])
    _jae(tmp_path, [date(2026, 11, 30)], [("100", 7, 999)])  # depois do calendário: fica de fora
    por_linha, periodo, cidade, horas = landing.movimento(tmp_path, landing.calendario(tmp_path))
    assert periodo["fim"] == FIM.isoformat()
    assert periodo["dias"] == {"dia_util": 18, "domingo": 5, "sabado": 4}
    assert por_linha["100"]["dia_util"][7] == 10.0 and por_linha["100"]["dia_util"][8] == 20.0
    assert por_linha["100"]["domingo"][7] == 10.0
    assert por_linha["100"]["dias_com_embarque"] == 28
    assert cidade["dia_util"] == 31  # 10 + 20 + 1 por dia útil, todas as linhas
    assert horas["dia_util"][7] == 11 and horas["dia_util"][8] == 20
    assert horas["dia_util"][0] == 0 and len(horas["dia_util"]) == 24


def test_sistema_rio_soma_embarques_com_e_sem_r(tmp_path):
    # 809 (Sistema Rio) aparece no Jaé como 809R e, em alguns embarques, também como 809.
    dias = _dias(28)
    _viagens(tmp_path, dias, servicos=(("100", "SPPO"), ("809", "RIO")))
    _jae(tmp_path, dias, [("100", 7, 10), ("809R", 7, 40), ("809", 7, 2), ("809", 8, 1)])
    linhas = landing.universo(tmp_path)
    assert linhas["809"]["codigo_jae"] == "809R"  # o com "R" vence mesmo com os dois no Jaé
    assert linhas["100"]["codigo_jae"] == "100"
    apelidos = landing.apelidos_jae(linhas)
    assert apelidos == {"809": "809R"}
    por_linha, _, cidade, _ = landing.movimento(tmp_path, landing.calendario(tmp_path), apelidos)
    assert por_linha["809R"]["dia_util"][7] == 42.0 and por_linha["809R"]["dia_util"][8] == 1.0
    assert "809" not in por_linha
    assert cidade["dia_util"] == 53  # nada se perde nem conta duas vezes
    dados = landing.preparar(tmp_path)
    assert dados["landing/linhas.json"]["linhas"]["809"]["movimento"]["dia_util"][7] == 42.0


def test_rankings_empates_e_ordem():
    linhas = {
        c: {"codigo": c, "nome": f"L{c}", "consorcio": "A", "km": km, "ar": None, "intervalo": iv}
        for c, km, iv in (
            ("1", {"pct": 0.9}, {"razao": 1.5}),
            ("2", {"pct": 0.95}, {"razao": 1.0}),
            ("3", {"pct": 0.9}, None),
            ("4", None, {"razao": 2.0}),
        )
    }
    saida = landing.rankings(linhas, {"km": {"inicio": "a", "fim": "b"}})
    assert [r[:2] for r in saida["cumprimento"]["ordem"]] == [[1, "2"], [2, "1"], [2, "3"]]
    assert [r[1] for r in saida["intervalo"]["ordem"]] == ["2", "1", "4"]  # menor é melhor
    assert saida["ar"]["linhas_ranqueadas"] == 0
    assert saida["cumprimento"]["periodo"] == {"inicio": "a", "fim": "b"}


def test_preparar_sem_dados_e_com_dados(tmp_path):
    assert landing.preparar(tmp_path) == {}
    _viagens(tmp_path, _dias(28))
    _jae(tmp_path, _dias(28), [("100", 7, 10), ("804R", 7, 5)])
    saida = landing.preparar(tmp_path)
    assert set(saida) == {
        "landing/indice.json",
        "landing/linhas.json",
        "landing/cidade.json",
        "landing/rankings.json",
    }
    assert saida["landing/indice.json"]["linhas"][0][0] == "100"
    linha = saida["landing/linhas.json"]["linhas"]["100"]
    assert linha["km"] is None and linha["ar"] is None and linha["intervalo"] is None
    assert linha["intervalo_tarde"] is None
    criterios = saida["landing/linhas.json"]["criterios"]
    assert criterios["pico_manha"] == [6, 9] and criterios["pico_tarde"] == [15, 18]
    assert linha["movimento"]["dia_util"][7] == 10.0
    json.dumps(saida, ensure_ascii=False)  # tudo serializável, sem datas soltas


# ---------------------------------------------------------------- Rodada C (19/12/2026)


def test_pos_pico_usa_o_bloco_das_9h_as_11h59_e_nao_mexe_na_manha(tmp_path):
    for d in _dias(28):
        linhas = [
            _faixa(d, 7),
            _faixa(d, 9, intervalo_mediano_min=20.0, intervalo_planejado_min=10.0),
            _faixa(d, 11, intervalo_mediano_min=20.0, intervalo_planejado_min=10.0),
            _faixa(d, 12, intervalo_mediano_min=99.0),  # bloco do meio-dia: fora do pós-pico
        ]
        _gravar(tmp_path, "regularidade_servico_dia", d, linhas, ("data", "servico", "sentido"))
    _viagens(tmp_path, _dias(28))
    r = landing.intervalos_completo(tmp_path)
    assert r["pos_pico"]["100"]["ida"]["registrado_min"] == 20.0
    assert r["pos_pico"]["100"]["ida"]["faixas"] == 2 * 20
    assert r["pos_pico"]["100"]["razao"] == 2.0
    assert r["manha"]["100"]["ida"]["registrado_min"] == 12.0  # a manhã segue igual
    assert r["cidade"]["intervalos"] == 4 * 20  # a cidade continua só com a manhã
    # a assinatura antiga continua devolvendo os cinco resultados
    manha, _, _, cidade, tarde = landing.intervalos(tmp_path)
    assert manha == r["manha"] and cidade == r["cidade"] and tarde == r["tarde"]


def test_indicio_de_comboio_mediana_na_metade_sem_saida_a_mais(tmp_path):
    for d in _dias(28):
        linhas = [
            # 100: saídas agrupadas (mediana 4 de 10 programados, 5 de 6 partidas): indício
            _faixa(d, 7, intervalo_mediano_min=4.0),
            # 200: intervalo curto porque saiu MAIS ônibus que o previsto: não é comboio
            _faixa(d, 7, servico="200", intervalo_mediano_min=4.0, partidas_registradas=9),
            # 300: normal
            _faixa(d, 7, servico="300"),
            # 400: só 2 partidas registradas por faixa: não dá para avaliar
            _faixa(d, 7, servico="400", intervalo_mediano_min=4.0, partidas_registradas=2),
            # 100 no pós-pico: não entra no comboio (só manhã e tarde)
            _faixa(d, 10, intervalo_mediano_min=1.0),
        ]
        _gravar(tmp_path, "regularidade_servico_dia", d, linhas, ("data", "servico", "sentido"))
    _viagens(tmp_path, _dias(28))
    comboio = landing.intervalos_completo(tmp_path)["comboio"]
    assert comboio["100"] == {
        "faixas_avaliadas": 20,
        "faixas_com_indicio": 20,
        "pct_faixas": 1.0,
        "recorrente": True,
    }
    assert comboio["200"]["faixas_com_indicio"] == 0 and not comboio["200"]["recorrente"]
    assert comboio["300"]["pct_faixas"] == 0.0
    assert "400" not in comboio  # menos de 10 faixas avaliadas


def test_comparativo_e_resumo_de_comboio():
    linhas = {
        "100": {
            "nome": "A",
            "consorcio": "Intersul",
            "intervalo": {"razao": 1.2},
            "intervalo_pos_pico": {"razao": 0.8},
            "intervalo_tarde": None,
            "comboio": {
                "faixas_avaliadas": 40,
                "faixas_com_indicio": 12,
                "pct_faixas": 0.3,
                "recorrente": True,
            },
        },
        "200": {
            "nome": "B",
            "consorcio": "Internorte",
            "intervalo": {"razao": 1.0},
            "intervalo_pos_pico": None,
            "intervalo_tarde": {"razao": 1.4},
            "comboio": {
                "faixas_avaliadas": 40,
                "faixas_com_indicio": 1,
                "pct_faixas": 0.025,
                "recorrente": False,
            },
        },
    }
    c = landing.comparativo_intervalos(linhas)
    assert c["cidade"]["manha"] == {"linhas": 2, "razao_mediana": 1.1}
    assert c["cidade"]["pos_pico"] == {"linhas": 1, "razao_mediana": 0.8}
    assert c["por_consorcio"]["Internorte"]["pos_pico"] is None
    r = landing.resumo_comboio(linhas)
    assert r["linhas_avaliadas"] == 2 and r["linhas_recorrentes"] == 1
    assert r["linhas"] == [["100", "A", "Intersul", 12, 40, 0.3]]
    assert landing.comparativo_intervalos({"1": {"nome": "x"}}) is None


def test_subsidio_desempenho_no_ultimo_mes_completo(tmp_path):
    outubro = [date(2026, 10, 1) + timedelta(days=i) for i in range(31)]
    novembro = [date(2026, 11, 1) + timedelta(days=i) for i in range(10)]  # mês incompleto
    for d in outubro + novembro:
        _gravar(
            tmp_path,
            "subsidio_valor_servico_dia",
            d,
            [
                {
                    "data": d,
                    "servico": "100",
                    "viagens_apuradas": 10,
                    "viagens_remuneradas": 8,
                    "km_apurada": 100.0,
                    "km_remunerada": 80.0,
                    "valor_apurado": 500.0,
                    "viagens_com_glosa": 1,
                    "valor_glosado_tecnologia": 5.0,
                }
            ],
        )
        _gravar(
            tmp_path,
            "subsidio_operacao_servico_dia",
            d,
            [
                {
                    "data": d,
                    "tipo_dia": _tipo(d),
                    "consorcio": "Intersul",
                    "servico": "100",
                    "viagens": 10,
                    "km_planejada": 200.0,
                    "km_apurada": 150.0,
                    "km_apurada_limitada": 150.0,
                    "faixas": 4,
                    "faixas_pof_abaixo_60": 1,
                }
            ],
        )
    r = landing.subsidio_desempenho(tmp_path, {"100": {"nome": "Linha A", "consorcio": "Intersul"}})
    assert r["periodo"] == {"inicio": "2026-10-01", "fim": "2026-10-31", "mes": "2026-10"}
    assert r["dados_ate"] == {"valor": "2026-11-10", "operacao": "2026-11-10"}
    l100 = r["linhas"]["100"]
    assert l100["valor_apurado"] == 31 * 500.0
    assert l100["viagens_apuradas"] == 310 and l100["viagens_pagas"] == 248
    assert l100["viagens_nao_pagas"] == 62 and l100["pct_viagens_nao_pagas"] == 0.2
    assert not [c for c in l100 if "glosa" in c]  # fica só no histórico
    assert l100["pct_km"] == 0.75 and l100["pct_faixas_abaixo_60"] == 0.25
    assert l100["nome"] == "Linha A"
    assert "Prefeitura do Rio" in r["fonte"]
    assert landing.subsidio_desempenho(tmp_path / "vazio", {}) is None


def test_ultimo_mes_completo_exige_todas_as_fontes():
    out = [date(2026, 10, 1) + timedelta(days=i) for i in range(31)]
    falta = [d for d in out if d.day != 15]
    assert landing._ultimo_mes_completo(out, out) == (date(2026, 10, 1), date(2026, 10, 31))
    assert landing._ultimo_mes_completo(out, falta) is None
    assert landing._ultimo_mes_completo([], out) is None


def test_dia_de_eleicao_so_primeiro_e_ultimo_domingo_de_outubro_de_ano_par():
    sim = [date(2024, 10, 6), date(2024, 10, 27), date(2026, 10, 4), date(2026, 10, 25)]
    nao = [date(2026, 10, 11), date(2026, 10, 18), date(2025, 10, 5), date(2026, 11, 1)]
    assert all(landing.dia_de_eleicao(d) for d in [*sim, date(2028, 10, 1), date(2028, 10, 29)])
    assert not any(landing.dia_de_eleicao(d) for d in [*nao, date(2026, 10, 5)])


def test_eleicao_nao_entra_na_media_de_domingo(tmp_path):
    """Em 04/10 e 25/10/2026 a fonte disse "Domingo", mas a operação foi outra."""
    eleicao = date(2026, 10, 25)
    dias = [eleicao - timedelta(days=i) for i in range(28)]  # 28/09 a 25/10: os dois turnos
    turnos = {date(2026, 10, 4), eleicao}
    _viagens(tmp_path, dias)
    _jae(tmp_path, [d for d in dias if d not in turnos], [("100", 7, 10)])
    _jae(tmp_path, sorted(turnos), [("100", 7, 9999)])
    cal = landing.calendario(tmp_path)
    assert {cal[d] for d in turnos} == {landing.ELEICAO}
    por_linha, periodo, cidade, _ = landing.movimento(tmp_path, cal)
    assert periodo["dias"]["domingo"] == 2
    assert por_linha["100"]["domingo"][7] == 10.0 and cidade["domingo"] == 10


def test_quadro_de_domingo_nao_usa_o_dia_da_eleicao(tmp_path):
    for d, partidas in ((date(2026, 10, 18), 4), (date(2026, 10, 25), 99)):
        _gravar(
            tmp_path,
            "regularidade_servico_dia",
            d,
            [
                {
                    "data": d,
                    "tipo_dia": "Domingo",
                    "servico": "100",
                    "sentido": "I",
                    "faixa_inicio": f"{d} 06:00",
                    "faixa_fim": f"{d} 08:59",
                    "partidas_planejadas": partidas,
                    "partidas_registradas": 0,
                    "intervalo_planejado_min": 45.0,
                    "intervalo_mediano_min": None,
                    "intervalos": 0,
                    "intervalos_acima_do_dobro": 0,
                }
            ],
        )
    _, planejadas, *_ = landing.intervalos(tmp_path)
    assert planejadas["100"]["domingo"]["ida"][0][2] == 4

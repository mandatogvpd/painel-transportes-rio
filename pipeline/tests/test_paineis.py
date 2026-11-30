from datetime import date, timedelta

import pyarrow as pa

from painel import historico, paineis

FIM = date(2026, 11, 20)


def _dias(n: int) -> list[date]:
    return [FIM - timedelta(days=i) for i in range(n)]


def _gravar(base, fonte, dia, linhas: list[dict], chaves=("data",)):
    historico.gravar_dia(fonte, dia, pa.Table.from_pylist(linhas), chaves, base)


def test_demanda_resume_por_mes_linha_e_hora(tmp_path):
    for d in _dias(60):
        _gravar(
            tmp_path,
            "jae_linha_hora_dia",
            d,
            [
                {
                    "data": d,
                    "hora": 7,
                    "modo": "Ônibus",
                    "consorcio": "Intersul",
                    "servico_jae": "100",
                    "descricao_servico_jae": "Centro",
                    "embarques": 10,
                },
                {
                    "data": d,
                    "hora": 18,
                    "modo": "BRT",
                    "consorcio": "Mobi",
                    "servico_jae": "Alvorada",
                    "descricao_servico_jae": "Estação",
                    "embarques": 4,
                },
            ],
        )
    saida = paineis.demanda(tmp_path)
    linhas = saida["demanda/linhas.json"]
    assert linhas["dias"] == 28
    onibus = next(r for r in linhas["linhas"] if r[2] == "100")
    assert onibus[4] == 280 and onibus[5] == 10 and onibus[6] == 280  # 28 dias e os 28 anteriores
    assert onibus[7][7] == 10 and sum(onibus[7]) == 10  # média por dia em cada hora
    assert [r[2] for r in saida["brt/estacoes.json"]["linhas"]] == ["Alvorada"]
    mensal = saida["demanda/mensal.json"]
    assert sum(r[2] for r in mensal["linhas"]) == 60 * 14


def test_gratuidade_separa_tipos_de_transacao(tmp_path):
    for d in _dias(3):
        _gravar(
            tmp_path,
            "jae_linha_tipo_dia",
            d,
            [
                {
                    "data": d,
                    "modo": "Ônibus",
                    "consorcio": "Intersul",
                    "servico_jae": "100",
                    "tipo_transacao": t,
                    "tipo_usuario": u,
                    "embarques": n,
                }
                for t, u, n in [("Débito", "Pagante", 8), ("Gratuidade", "Idoso", 2)]
            ],
        )
    saida = paineis.gratuidade(tmp_path)
    g = saida["gratuidade/linhas.json"]
    assert g["tipos"] == ["Débito", "Gratuidade"]
    assert g["linhas"] == [["Ônibus", "Intersul", "100", 30, 24, 6]]


def test_subsidio_junta_valor_e_operacao_por_linha_e_mes(tmp_path):
    d = FIM
    _gravar(
        tmp_path,
        "subsidio_valor_servico_dia",
        d,
        [
            {
                "data": d,
                "servico": "100",
                "viagens_apuradas": 242,
                "viagens_remuneradas": 155,
                "km_apurada": 3651.21,
                "km_remunerada": 2337.77,
                "valor_apurado": 7153.59,
                "viagens_com_glosa": 0,
                "valor_glosado_tecnologia": 0.0,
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
                "tipo_dia": "Sábado",
                "consorcio": "Intersul",
                "servico": "100",
                "viagens": 242,
                "km_planejada": 2109.0,
                "km_apurada": 3651.21,
                "faixas": 17,
                "faixas_pof_ate_60": 0,
            }
        ],
    )
    saida = paineis.subsidio(tmp_path)
    s = saida["subsidio/linhas.json"]
    linha = dict(zip(s["colunas"], s["linhas"][0], strict=True))
    assert linha["valor_apurado"] == 7153.59 and linha["consorcio"] == "Intersul"
    assert linha["faixas"] == 17 and linha["km_planejada"] == 2109.0


def test_fiscalizacao_resume_autuacoes_e_lacres(tmp_path):
    for d in _dias(2):
        _gravar(
            tmp_path,
            "autuacoes_servico_dia",
            d,
            [
                {
                    "data": d,
                    "modo": modo,
                    "servico": "100",
                    "infracao": "123",
                    "situacao": "Pago",
                    "autuacoes": 2,
                    "valor": 100.0,
                    "pagas": 2,
                }
                for modo in ("ONIBUS", "TAXI")  # táxi não é transporte público: fica de fora
            ],
        )
    # Dia gravado antes da coluna `modo` (misturava táxi): também fica de fora.
    antigo = _dias(3)[2]
    _gravar(
        tmp_path,
        "autuacoes_servico_dia",
        antigo,
        [
            {
                "data": antigo,
                "servico": "100",
                "infracao": "1",
                "situacao": "Pago",
                "autuacoes": 9,
                "valor": 9.0,
                "pagas": 9,
            }
        ],
    )
    historico.gravar_retrato(
        "lacres",
        FIM,
        pa.Table.from_pylist(
            [
                {
                    "id_veiculo": "A1",
                    "consorcio": "Intersul",
                    "data_inicio_lacre": FIM,
                    "data_fim_lacre": None,
                    "id_auto_infracao": "x",
                }
            ]
        ),
        ("id_veiculo",),
        tmp_path,
    )
    saida = paineis.fiscalizacao(tmp_path)
    assert saida["fiscalizacao/autuacoes_servico.json"]["linhas"] == [["100", 4, 200.0, 4]]
    assert saida["fiscalizacao/lacres_mensal.json"]["linhas"] == [["2026-11", "Intersul", 1, 1]]


def test_mapa_media_por_dia_por_hexagono(tmp_path):
    for d in _dias(2):
        _gravar(
            tmp_path,
            "jae_hexagono_dia",
            d,
            [
                {
                    "data": d,
                    "tile_id": "89a8a06a4a3ffff",
                    "embarques": 20,
                    "madrugada": 0,
                    "pico_manha": 10,
                    "entrepico": 5,
                    "pico_tarde": 5,
                    "noite": 0,
                }
            ],
        )
    m = paineis.mapa(tmp_path)["mapa/hexagonos.json"]
    assert m["dias"] == 2
    # Sem a divisão por modo no arquivo (dados antigos), os modos ficam vazios (None), nunca zero.
    assert m["linhas"] == [
        ["89a8a06a4a3ffff", 20.0, 0.0, 10.0, 5.0, 5.0, 0.0, None, None, None, None]
    ]


def test_sem_dados_nao_gera_nada(tmp_path):
    assert paineis.preparar(tmp_path) == {}


def test_demanda_une_os_nomes_de_uma_mesma_linha(tmp_path):
    """A linha escrita de duas formas no cadastro vira uma linha só, com o nome mais recente."""
    for d in _dias(40):
        nome = (
            "Pavuna - Engenho da Rainha"
            if d > FIM - timedelta(days=5)
            else "Pavuna - Engenho Da Rainha"
        )
        _gravar(
            tmp_path,
            "jae_linha_hora_dia",
            d,
            [
                {
                    "data": d,
                    "hora": 7,
                    "modo": "Ônibus",
                    "consorcio": "Internorte",
                    "servico_jae": "946",
                    "descricao_servico_jae": nome,
                    "embarques": 10,
                }
            ],
            ("data", "hora", "servico_jae", "descricao_servico_jae"),
        )
    saida = paineis.demanda(tmp_path)["demanda/linhas.json"]
    linhas = [dict(zip(saida["colunas"], linha, strict=True)) for linha in saida["linhas"]]
    assert len(linhas) == 1
    assert linhas[0]["descricao_servico_jae"] == "Pavuna - Engenho da Rainha"
    assert linhas[0]["embarques"] == 10 * 28
    assert linhas[0]["embarques_28_dias_antes"] == 10 * 12  # o período anterior também entra

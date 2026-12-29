from datetime import date, timedelta
from pathlib import Path

import pyarrow as pa
import pyarrow.parquet as pq

from painel import historico, lacracoes, paineis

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
                "faixas_pof_abaixo_60": 0,
            }
        ],
    )
    saida = paineis.subsidio(tmp_path)
    s = saida["subsidio/linhas.json"]
    linha = dict(zip(s["colunas"], s["linhas"][0], strict=True))
    assert linha["valor_apurado"] == 7153.59 and linha["consorcio"] == "Intersul"
    assert linha["faixas"] == 17 and linha["km_planejada"] == 2109.0
    for nome in ("subsidio/linhas.json", "subsidio/mensal_valor.json"):
        assert not [c for c in saida[nome]["colunas"] if "glosa" in c]


def test_pico_so_dia_util_e_desde_que_a_faixa_existe(tmp_path):
    def linha(d, tipo, consorcio, servico, manha=(100.0, 90.0)):
        return {
            "data": d,
            "tipo_dia": tipo,
            "consorcio": consorcio,
            "servico": servico,
            "km_planejada": 400.0,
            "km_apurada": 420.0,
            "km_planejada_manha": manha[0],
            "km_apurada_manha": manha[1],
            "km_planejada_tarde": 100.0,
            "km_apurada_tarde": 80.0,
        }

    chaves = ("data", "consorcio", "servico")
    util, util2 = date(2026, 11, 19), date(2026, 11, 18)
    casos = {
        date(2024, 10, 31): [linha(date(2024, 10, 31), "Dia Útil", "Intersul", "1", (None, None))],
        util: [
            linha(util, "Dia Útil", "Intersul", "1"),
            linha(util, "Dia Útil", "Internorte", "2"),
        ],
        util2: [linha(util2, "Dia Útil", "Intersul", "1")],
        date(2026, 11, 20): [linha(date(2026, 11, 20), "Ponto Facultativo", "Intersul", "1")],
        date(2026, 11, 21): [linha(date(2026, 11, 21), "Sabado", "Intersul", "1")],
    }
    for d, linhas in casos.items():
        _gravar(tmp_path, "subsidio_pico_servico_dia", d, linhas, chaves)
    r = paineis.pico(tmp_path)["subsidio/pico.json"]
    assert r["periodo"] == {"inicio": "2026-11-01", "fim": "2026-11-21"}
    dados = {x[1]: dict(zip(r["colunas"], x, strict=True)) for x in r["linhas"]}
    assert set(dados) == {"Intersul", "Internorte"}
    assert dados["Intersul"]["dias_uteis"] == 2 and dados["Intersul"]["km_planejada"] == 800.0
    assert dados["Intersul"]["km_apurada_manha"] == 180.0
    assert dados["Intersul"]["km_apurada_tarde"] == 160.0
    assert paineis.pico(tmp_path / "vazio") == {}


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
    assert saida["fiscalizacao/lacres_mes.json"]["linhas"] == [["2026-11", 1, 1, 1, 1]]
    assert "fiscalizacao/lacres_mensal.json" not in saida


def test_lacres_separam_registros_de_onibus(tmp_path):
    def lacre(onibus, consorcio, inicio, fim, auto):
        return {
            "id_veiculo": onibus,
            "consorcio": consorcio,
            "data_inicio_lacre": inicio,
            "data_fim_lacre": fim,
            "id_auto_infracao": auto,
        }

    out, nov = date(2026, 10, 5), date(2026, 11, 3)
    linhas = [
        lacre("A1", "Intersul", nov, None, "1"),
        lacre("A1", "Intersul", nov, None, "2"),  # o mesmo lacre com dois autos
        lacre(" A1", "Intersul", out, date(2026, 10, 6), "3"),  # o mesmo ônibus, com espaço
        lacre("B2", "Intersul", nov, date(2026, 11, 4), "4"),  # já liberado
        lacre("C3", None, nov, None, "5"),
    ]
    tabela = pa.Table.from_pylist(linhas)
    historico.gravar_retrato("lacres", FIM, tabela, ("id_auto_infracao",), tmp_path)
    saida = paineis.fiscalizacao(tmp_path)
    assert saida["fiscalizacao/lacres_resumo.json"] == {
        "retrato": FIM.isoformat(),
        "registros": 5,
        "onibus": 3,
        "registros_sem_baixa": 3,
        "onibus_sem_baixa": 2,
    }
    mes = saida["fiscalizacao/lacres_mes.json"]
    assert mes["colunas"][1:] == ["registros", "onibus", "registros_sem_baixa", "onibus_sem_baixa"]
    assert mes["linhas"] == [["2026-10", 1, 1, 0, 0], ["2026-11", 4, 3, 3, 2]]
    assert saida["fiscalizacao/lacres_consorcio.json"]["linhas"] == [
        ["(não informado)", 1, 1, 1, 1],
        ["Intersul", 4, 2, 2, 1],
    ]
    # Só contagens: nenhum ônibus é identificado nos arquivos da fiscalização.
    assert "A1" not in str(saida)


def test_lacres_do_historico_batem_com_a_nota_tecnica():
    """Retrato de 18/12/2026: 123 ônibus em 217 registros sem baixa (Nota Técnica v2)."""
    arquivo = Path(__file__).parents[2] / "dados/historico/lacres/2026-12-18.parquet"
    conta = lacracoes.contar(pq.read_table(arquivo).to_pylist())
    assert (conta["onibus_sem_baixa"], conta["registros_sem_baixa"]) == (123, 217)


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

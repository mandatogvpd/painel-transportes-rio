"""Dossiê da Etapa 1B com dados fictícios (nenhum número real)."""

import json
from datetime import date
from pathlib import Path

import pyarrow as pa
import pyarrow.parquet as pq
import sqlglot
from sqlglot import exp

from painel import dossie

PROIBIDAS = {"placa", "documento", "cpf", "cnpj", "id_cliente", "numero_cartao", "id_transacao"}
PROIBIDAS |= {"id_veiculo", "id_validador", "latitude", "longitude"}


def _saidas(arvore) -> list[str]:
    if isinstance(arvore, exp.Union):
        return _saidas(arvore.left) + _saidas(arvore.right)
    return [e.alias_or_name.lower() for e in arvore.expressions]


def test_consultas_do_dossie_so_devolvem_contagens():
    for nome in ("jae_gps_cruzamento", "jae_gps_sistema_rio"):
        sql = (dossie.CONSULTAS / f"{nome}.sql").read_text(encoding="utf-8")
        colunas = _saidas(sqlglot.parse_one(sql, read="bigquery"))
        assert colunas, nome
        assert not PROIBIDAS & set(colunas), f"{nome} devolve {PROIBIDAS & set(colunas)}"


def test_formatos_em_portugues():
    assert dossie._n(12345) == "12.345"
    assert dossie._n(15.25) == "15,2"
    assert dossie._pct(0.949) == "94,9%"
    assert dossie._reais(1234.5) == "R$ 1.234,50"
    assert dossie._data_br("2026-12-14") == "14/12/2026"


def test_base_da_variante():
    assert dossie._base_da_variante("SN840") == "840"
    assert dossie._base_da_variante("SV921") == "921"
    assert dossie._base_da_variante("840") is None
    assert dossie._base_da_variante("LECD126") is None


def _linha(lado, codigo, hora=8, **valores):
    base = {"data": date(2026, 1, 5), "hora": hora, "lado": lado, "codigo": codigo}
    base |= {"embarques": None, "viagens_validas": None}
    for c in ("conecta_em_operacao", "conecta_qualquer", "zirix_em_operacao", "zirix_qualquer"):
        base[c] = None
    return base | valores


def test_jae_gps_separa_variante_e_sem_sinal(tmp_path, monkeypatch):
    monkeypatch.setattr(dossie, "PASTA_CACHE", tmp_path)
    principal = [
        _linha("jae", "100", embarques=60),
        _linha("gps", "100", conecta_em_operacao=2, conecta_qualquer=2),
        _linha("jae", "200", embarques=60),  # nenhum sinal em lugar nenhum
        _linha("jae", "SN300", embarques=60),  # sinal só na linha-base 300
        _linha("jae", "400", embarques=10),  # abaixo da amostra
        _linha("viagens", "100", hora=None, viagens_validas=30),
    ]
    pq.write_table(pa.Table.from_pylist(principal), tmp_path / "jae_gps_cruzamento.parquet")
    extra = [
        {"data": date(2026, 1, 5), "hora": 8, "codigo": "300", "cittati_qualquer": 1}
        | {"sistema_rio_qualquer": 0, "maxtrack_qualquer": 0}
    ]
    pq.write_table(pa.Table.from_pylist(extra), tmp_path / "jae_gps_sistema_rio.parquet")
    consulta = {"consulta": "x.sql", "bytes_processados": 2 * 1024**3, "linhas": 1}
    meta = {"inicio": "2026-01-05", "fim": "2026-01-05", "executado_em": "2026-01-06T10:00:00"}
    meta["consultas"] = [consulta]
    (tmp_path / "cruzamento.json").write_text(json.dumps(meta), encoding="utf-8")
    uni = {
        c: {"codigo": c, "nome": f"Linha {c}", "consorcio": "A", "sistema": "SPPO", "codigo_jae": c}
        for c in ("100", "200", "SN300", "400")
    }
    p = dossie.pauta_jae_gps(uni)
    numeros = dict(p["numeros"])
    assert numeros["Linha-horas com embarques relevantes"] == "3"
    assert numeros["Com sinal só sob o código da linha-base (variante)"] == "1"
    assert numeros["Sem sinal em nenhuma das 5 fontes de GPS"].startswith("1 ")
    assert [linha[0] for linha in p["tabelas"][0]["linhas"]] == ["200"]
    assert p["dados"]["gb_processados"] == 2.0
    assert "2,00 GB" in p["ficha"]["limites"][0]


def test_jae_gps_sem_cache_avisa(tmp_path, monkeypatch):
    monkeypatch.setattr(dossie, "PASTA_CACHE", tmp_path)
    assert dossie.pauta_jae_gps({})["sem_dado"] is True


def _intervalo(plan, reg):
    return {"ida": {"planejado_min": plan, "registrado_min": reg}, "razao": reg / plan}


def test_pos_pico_ordena_pelo_salto_alem_do_contrato():
    linhas = {
        # espera sobe 6 min, mas o contrato já previa +6: nada além do contrato
        "A": {
            "consorcio": "C1",
            "intervalo": _intervalo(10, 10),
            "intervalo_pos_pico": _intervalo(16, 16),
        },
        # espera sobe 4 min com o contrato igual: 4 além
        "B": {
            "consorcio": "C1",
            "intervalo": _intervalo(10, 10),
            "intervalo_pos_pico": _intervalo(10, 14),
        },
    }
    dados = {
        "landing/linhas.json": {
            "linhas": linhas,
            "periodos": {"intervalo": {"inicio": "2026-01-01", "fim": "2026-01-28"}},
        },
        "landing/cidade.json": {},
    }
    p = dossie.pauta_pos_pico(dados, {}, {"A": {"regiao": "Zona Sul"}, "B": {"regiao": "Centro"}})
    saltos = p["tabelas"][2]["linhas"]
    assert [s[0] for s in saltos] == ["B", "A"]
    assert saltos[0][-1] == "4,0"
    assert dict(p["numeros"])["Cresce além do que o contrato já prevê"] == "1"


def test_markdown_tem_ficha_de_cada_pauta():
    pauta = {
        "titulo": "Teste",
        "ficha": {
            "periodo": {"inicio": "2026-01-01", "fim": "2026-01-28"},
            "dados_ate": "2026-01-28",
            "fonte": "SMTR",
            "amostra_minima": "100 viagens",
            "limites": ["só um teste"],
        },
        "numeros": [["Viagens", "1.000"]],
        "tabelas": [dossie._tabela("T", ["a", "b"], [[1, "x|y"]])],
    }
    d = {
        "titulo": "Dossiê",
        "gerado_em": "2026-01-29",
        "aviso": "Interno.",
        "regioes": {"metodo": "m", "gtfs": {}, "linhas_por_regiao": {}, "linhas_sem_regiao": 0},
        "pautas": {"1_teste": pauta},
    }
    md = dossie.markdown(d)
    assert "**Período:** 01/01/2026 a 28/01/2026" in md
    assert "**Dados até:** 28/01/2026" in md
    assert "| 1 | x/y |" in md


def test_saida_padrao_fica_fora_do_git():
    assert dossie.PASTA_SAIDA.parts[-2:] == ("dados-sensiveis", "etapa-1b")
    raiz = Path(__file__).resolve().parents[2]
    ignorados = (raiz / ".gitignore").read_text(encoding="utf-8").splitlines()
    assert "dados-sensiveis/etapa-1b/" in ignorados


def test_sistema_rio_casa_codigo_jae_com_e_sem_r():
    uni = {
        "809": {"codigo_jae": "809", "sistema": "RIO"},
        "804": {"codigo_jae": "804R", "sistema": "RIO"},
        "100": {"codigo_jae": "100", "sistema": "SPPO"},
    }
    mapa = dossie._codigos_jae(uni)
    assert mapa["809"] == mapa["809R"] == "809"
    assert mapa["804"] == mapa["804R"] == "804"
    assert "100R" not in mapa


def test_desvio_do_previsto_igual_ao_mapa():
    # ida 50% abaixo e volta 50% acima: desvio médio 50%, não "perfeita"
    iv = {
        "razao": 1.0,
        "ida": {"planejado_min": 10, "registrado_min": 5},
        "volta": {"planejado_min": 10, "registrado_min": 15},
    }
    assert dossie._desvio_do_previsto(iv) == 0.5
    assert dossie._desvio_do_previsto({}) is None


def test_nota_do_intervalo_curto_aponta_comboio():
    nota = dossie._nota_intervalo_curto(
        [["961", 0.4], ["SP343", 0.5], ["100", 0.6]], {"961", "SP343"}
    )
    assert "961, SP343" in nota and "pauta 3" in nota


def test_rotulo_da_zona_norte_inclui_grande_tijuca():
    assert dossie._rotulo_regiao("Zona Norte") == "Zona Norte (inclui Grande Tijuca / AP 2.2)"
    assert dossie._rotulo_regiao("Centro") == "Centro"

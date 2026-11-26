from painel import decretos, infracoes


def test_limpa_citacao_e_acentua():
    norma, texto = infracoes.limpar_texto(
        "ART 024 INC XV DEC 36343/12 INOPERANCIA OU MAU FUNCIONAMENTO DE DISPOSITIVO   00"
    )
    assert norma == "art. 24, inc. XV, Decreto 36343/12"
    assert texto == "Inoperância ou mau funcionamento de dispositivo"


def test_referencia_fica_com_o_texto_mais_frequente_e_marca_corte():
    linhas = [
        {"codigo": "023.II", "texto": "ART 023 INC II DEC 36343/12 AR CONDICIONADO", "autos": 10},
        {"codigo": "023.II", "texto": "ART 023 INC II DEC 37154/13 CARROCERIA", "autos": 2},
        {"codigo": "9", "texto": "X" * 100, "autos": 1},
    ]
    itens = {i["codigo"]: i for i in infracoes.montar_referencia(linhas)}
    assert itens["023.II"]["descricao"] == "Ar condicionado"
    assert itens["023.II"]["variantes"] == 2
    assert itens["9"]["descricao"].endswith("…")


def test_texto_do_decreto_so_vale_se_comecar_igual_ao_trecho():
    oficial = "Inoperância ou mau funcionamento de dispositivo de acessibilidade, conforme ABNT"
    certo = "Inoperância ou mau funcionamento de dispositivo de ac…"
    outro = "Falta de limpeza interna e externa do veículo…"
    assert decretos.texto_completo(certo, oficial)
    assert decretos.texto_completo(outro, oficial) is None
    assert decretos.texto_completo("curto…", oficial) is None  # trecho curto demais para conferir


def test_incisos_do_decreto_por_artigo():
    linhas = [
        "Art. 24. A estrutura dos veículos deve estar em bom estado:",
        "I - Mau funcionamento das portas;",
        "XV - Inoperância de dispositivo de acessibilidade:",
        "Infração - gravíssima",
        "Art. 25. Os dispositivos de segurança devem estar perfeitos:",
        "I - Falta de extintor;",
    ]
    incisos = decretos.incisos_do_texto(linhas)
    assert incisos[(24, "XV")] == "Inoperância de dispositivo de acessibilidade"
    assert incisos[(25, "I")] == "Falta de extintor"
    assert (24, "") in incisos

import pytest

from painel import config, historico, iqt

CABECALHO = """PREFEITURA DA CIDADE DO RIO DE JANEIRO - PCRJ
SECRETARIA MUNICIPAL DE TRANSPORTES - SMTR
ÍNDICE DE QUALIDADE DE TRANSPORTES DO SPPO - 2T/2025 v1
Tabela A1 - IQT por Serviço
Serviço Km
Planejada IA IFPA IMF IR ID IAC ISU IQT
"""

# Linhas reais publicadas pela SMTR (2T/2025 e 4T/2025), usadas como referência de formato.
LINHAS_REAIS = """275 42.210,39 0,93 0,99 0,17 0,84 1,00 1,00 0,27 0,74
463 196.741,82 0,90 0,99 0,00 0,60 0,93 0,92 0,59 0,71
006 26.277,92 1,00 1,00 0,54 0,88 0,95 1,00 0,00 0,77
249 428.810,23 1,00 0,99 0,72 0,58 1,00 1,00 0,42 0,81
"""

OUTRAS_TABELAS = """Tabela 2 - IQT por Empresa
Empresa N° de Serviços IQT
Alpha 11 0,87 2,13
Intersul 120 0,80 45,10
"""


def linhas_sinteticas(n: int) -> str:
    saida = []
    for i in range(n):
        saida.append(f"SP{100 + i} 1.234,56 1,00 0,90 0,80 0,70 N.A. 1,00 0,50 0,82")
    return "\n".join(saida)


def texto_completo(n_extra: int = 210) -> str:
    return CABECALHO + LINHAS_REAIS + linhas_sinteticas(n_extra) + "\n" + OUTRAS_TABELAS


def test_numero_br():
    assert iqt.numero_br("196.741,82") == 196741.82
    assert iqt.numero_br("0,90") == 0.9
    assert iqt.numero_br("N.A.") is None
    assert iqt.numero_br("-") is None


def test_le_linhas_reais_e_ignora_outras_tabelas():
    rel = iqt.ler_texto(texto_completo(), "qualquer.pdf")
    assert rel.trimestre == "2025T2"
    assert rel.versao == 1
    servicos = {r["servico"]: r for r in rel.linhas}
    assert len(servicos) == 4 + 210
    assert "Alpha" not in servicos and "Intersul" not in servicos
    assert servicos["463"]["km_planejada"] == 196741.82
    assert servicos["463"]["isu"] == 0.59
    assert servicos["006"]["iqt"] == 0.77
    assert servicos["SP100"]["id"] is None  # N.A.


def test_media_dentro_da_tolerancia_nao_gera_aviso():
    rel = iqt.ler_texto(texto_completo(), "x.pdf")
    # 463: média dos arredondados 0,704 x IQT 0,71 (arredondamento): dentro da tolerância
    assert not any(a.startswith("463") for a in rel.avisos)
    # SP*: média 0,8167 (sem o N.A.) x 0,82: ok
    assert not any(a.startswith("SP1") for a in rel.avisos)


def test_media_muito_diferente_gera_aviso():
    texto = texto_completo() + "\n999 1.000,00 1,00 1,00 1,00 1,00 1,00 1,00 1,00 0,50\n"
    rel = iqt.ler_texto(texto, "x.pdf")
    assert any(a.startswith("999") for a in rel.avisos)


def test_valor_fora_da_escala_e_erro():
    texto = texto_completo() + "\n998 1.000,00 1,00 1,00 1,00 1,00 1,00 1,00 1,00 1,50\n"
    with pytest.raises(iqt.ErroIQT, match="fora de 0 a 1"):
        iqt.ler_texto(texto, "x.pdf")


def test_poucos_servicos_e_erro():
    with pytest.raises(iqt.ErroIQT, match="serviços lidos"):
        iqt.ler_texto(CABECALHO + LINHAS_REAIS, "x.pdf")


def test_trimestre_pelo_nome_ou_por_extenso():
    corpo = LINHAS_REAIS + linhas_sinteticas(210)
    nome = "SMTR-_-Resultado-do-Indice-de-Qualidade-de-Transportes-do-SPPO-4T_2024-1.pdf"
    assert iqt.ler_texto("NOTA TÉCNICA\n" + corpo, nome).trimestre == "2024T4"
    extenso = "referentes ao último trimestre de 2024 (entre 01 de outubro)\n" + corpo
    assert iqt.ler_texto(extenso, "sem-data.pdf").trimestre == "2024T4"
    with pytest.raises(iqt.ErroIQT, match="trimestre"):
        iqt.ler_texto(corpo, "sem-data.pdf")


def test_versao_pelo_nome_do_arquivo():
    nome = "SMTR-_-Resultado-do-Indice-de-Qualidade-de-Transportes-do-SPPO-4T_2025-v0-1.pdf"
    assert iqt.identificar_versao("sem cabeçalho", nome) == 0
    assert iqt.identificar_versao("", "relatorio-3T_2025-v2.pdf") == 2


def test_processar_pasta_usa_a_versao_mais_nova(monkeypatch):
    pasta = config.FONTES_IQT
    pasta.mkdir(parents=True)
    (pasta / "a-2T_2025-v0.pdf").write_bytes(b"%PDF-falso")
    (pasta / "b-2T_2025-v1.pdf").write_bytes(b"%PDF-falso")
    (pasta / "quebrado.pdf").write_bytes(b"%PDF-falso")

    def ler_pdf_falso(caminho):
        if caminho.name == "quebrado.pdf":
            raise ValueError("PDF ilegível")
        versao = 1 if "v1" in caminho.name else 0
        texto = CABECALHO.replace(" v1", f" v{versao}") + LINHAS_REAIS + linhas_sinteticas(210)
        return iqt.ler_texto(texto, caminho.name, "abc")

    monkeypatch.setattr(iqt, "ler_pdf", ler_pdf_falso)
    mensagens = iqt.processar_pasta()
    assert any(m.startswith("❌ quebrado.pdf") for m in mensagens)
    destino = config.HISTORICO / "iqt" / "2025T2.parquet"
    assert destino.exists()
    tabela = historico.pq.read_table(destino)
    assert set(tabela["versao"].to_pylist()) == {1}
    assert tabela["arquivo_origem"][0].as_py() == "b-2T_2025-v1.pdf"


def test_descobrir_urls_le_a_lista_sem_repetir():
    config.FONTES_IQT.mkdir(parents=True)
    (config.FONTES_IQT / "urls.txt").write_text(
        "# comentário\nhttps://a/x.pdf\n\nhttps://a/x.pdf\nhttps://a/y.pdf\n"
    )
    assert iqt.descobrir_urls(buscar_no_site=False) == ["https://a/x.pdf", "https://a/y.pdf"]


def test_nome_de_arquivo_seguro():
    url = "https://transportes.prefeitura.rio/wp-content/uploads/sites/31/2026/05/SMTR-%C3%8Dndice%20X.pdf"
    assert iqt._nome_arquivo(url) == "SMTR-Indice-X.pdf"


def test_descreve_a_resposta_que_nao_e_pdf():
    class Resposta:
        status_code = 200
        headers = {"content-type": "text/html; charset=UTF-8", "server": "cloudflare"}
        text = "<html><head><title>Just a moment...</title></head></html>"
        content = text.encode()

    descricao = iqt._descrever_resposta(Resposta())
    assert "HTTP 200" in descricao
    assert "text/html" in descricao
    assert "cloudflare" in descricao
    assert "Just a moment" in descricao

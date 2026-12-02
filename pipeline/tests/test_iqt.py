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


def test_valor_fora_da_escala_e_mantido_com_aviso():
    texto = texto_completo() + "\n998 1.000,00 1,00 1,00 1,00 1,01 1,00 1,00 1,00 1,01\n"
    rel = iqt.ler_texto(texto, "x.pdf")
    servico = next(r for r in rel.linhas if r["servico"] == "998")
    assert servico["ir"] == 1.01  # exatamente como na fonte
    assert any("998" in a and "fora de 0 a 1" in a for a in rel.avisos)


def test_tabela_com_coluna_de_consorcio():
    texto = texto_completo() + (
        "\n891 Intersul 23.730,42 1,00 1,00 0,80 0,77 1,00 1,00 0,21 0,82\n"
        "892 Santa Cruz 10.000,00 1,00 1,00 0,80 N.A. 1,00 1,00 0,21 0,80\n"
    )
    servicos = {r["servico"]: r for r in iqt.ler_texto(texto, "x.pdf").linhas}
    assert servicos["891"]["km_planejada"] == 23730.42
    assert servicos["891"]["iqt"] == 0.82
    assert servicos["892"]["ir"] is None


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
        "# comentário\nhttps://a/x.pdf\n\nhttps://a/x.pdf\nhttps://a/y.pdf\n", encoding="utf-8"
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


# ---------------------------------------------------------------- 2026: agregados e página

AGREGADOS = """Tabela 1: IQT por Consórcio
Km Planejada
Consórcio N° de Serviços IQT
(milhões)2
Intersul 1 0,82 0,02
Santa Cruz 1 0,80 0,01
2.3. IQT por Sociedade Consorciada
Tabela 2: IQT por Sociedade Consorciada
Sociedade Km Planejada
N° de Serviços IQT
Consorciada (milhões) 3
Braso Lisboa 33 0,83 2,66
Três Amigos 14 0,75 1,71
3 A coluna “Km Planejada” se refere à quilometragem prevista.
Tabela 3: Atualização da Fase 4 do Acordo de 2025
Internorte 0,83 - ago/28
"""


def texto_2026(agregados: str = AGREGADOS) -> str:
    base = texto_completo().replace("2T/2025 v1", "2T/2026")
    base = base.split("Tabela 2 - IQT por Empresa")[0]
    servicos = (
        "891 Intersul 23.730,42 1,00 1,00 0,80 0,77 1,00 1,00 0,21 0,82\n"
        "892 Santa Cruz 10.000,00 1,00 1,00 0,80 N.A. 1,00 1,00 0,21 0,80\n"
    )
    return base + servicos + agregados


def test_le_tabelas_por_consorcio_e_sociedade():
    cons, soc = iqt.ler_agregados(AGREGADOS)
    assert [c["consorcio"] for c in cons] == ["Intersul", "Santa Cruz"]
    assert cons[0] == {
        "consorcio": "Intersul",
        "n_servicos": 1,
        "iqt": 0.82,
        "km_planejada_milhoes": 0.02,
    }
    assert [s["sociedade"] for s in soc] == ["Braso Lisboa", "Três Amigos"]
    assert soc[1]["n_servicos"] == 14 and soc[1]["km_planejada_milhoes"] == 1.71


def test_relatorio_antigo_nao_tem_agregados():
    assert iqt.ler_agregados(texto_completo()) == ([], [])


def test_agregado_confere_com_media_ponderada_pelo_km():
    # Só 2 serviços têm consórcio; os 214 sem consórcio não entram na conta dos consórcios.
    rel = iqt.ler_texto(texto_2026(), "x.pdf")
    avisos = [a for a in rel.avisos if a.startswith("consórcio")]
    # A soma dos serviços por consórcio (2) não bate com os 216 lidos: o aviso é esperado.
    assert any("somam 2 serviços" in a for a in avisos)
    assert not any("difere da média ponderada" in a for a in avisos)


def test_agregado_com_iqt_diferente_gera_aviso():
    ruim = AGREGADOS.replace("Intersul 1 0,82 0,02", "Intersul 1 0,60 0,02")
    rel = iqt.ler_texto(texto_2026(ruim), "x.pdf")
    assert any("Intersul" in a and "difere da média ponderada" in a for a in rel.avisos)


def test_coluna_consorcio_so_existe_quando_ha_consorcio():
    antigo = iqt.para_tabela(iqt.ler_texto(texto_completo(), "x.pdf"))
    novo = iqt.para_tabela(iqt.ler_texto(texto_2026(), "x.pdf"))
    assert "consorcio" not in antigo.column_names
    assert "consorcio" in novo.column_names


class _Resposta:
    def __init__(self, texto: str):
        self.text = texto

    def raise_for_status(self) -> None:
        pass


RELATORIO_1T = "SMTR-_-Resultado-do-Indice-de-Qualidade-de-Transportes-do-SPPO-1T_2025.pdf"
PAGINA = f"""<a href="/wp-content/uploads/a/{RELATORIO_1T}">1T</a>
<a href="https://transportes.prefeitura.rio/wp-content/uploads/a/Nota-Tecnica-01_2025.pdf">nota</a>
<a href='/wp-content/uploads/a/tabela_indice_qualidade_.pdf?x=1&amp;y=2'>tabela</a>
<a href="/outra-pagina/">sem pdf</a>"""


def test_descobre_relatorios_e_complementares_pela_pagina(monkeypatch):
    import requests

    monkeypatch.setattr(requests, "get", lambda *a, **k: _Resposta(PAGINA))
    relatorios = iqt.descobrir_urls(buscar_no_site=True)
    assert [u.rsplit("/", 1)[-1] for u in relatorios if "1T_2025" in u] == [RELATORIO_1T]
    assert relatorios[-1].startswith("https://transportes.prefeitura.rio/")
    complementares = iqt.descobrir_complementares(buscar_no_site=True)
    assert len(complementares) == 2
    assert any(u.endswith("Nota-Tecnica-01_2025.pdf") for u in complementares)
    assert any("tabela_indice_qualidade_.pdf?x=1&y=2" in u for u in complementares)
    assert iqt.descobrir_complementares(buscar_no_site=False) == []

from painel import sonda


def test_trocar_dominio_mantem_o_caminho():
    url = "https://transportes.prefeitura.rio/wp-content/uploads/sites/31/a.pdf"
    assert sonda.trocar_dominio(url, "prefeitura.rio") == (
        "https://prefeitura.rio/wp-content/uploads/sites/31/a.pdf"
    )


def test_tentar_relata_pdf_e_negacao(monkeypatch):
    import requests

    class Resposta:
        def __init__(self, conteudo, tipo, titulo=""):
            self.content = conteudo
            self.status_code = 200
            self.headers = {"content-type": tipo}
            self.text = f"<title>{titulo}</title>"

    respostas = iter(
        [
            Resposta(b"%PDF-1.7 ...", "application/pdf"),
            Resposta(b"<html>negado</html>", "text/html", "Requisição Negada"),
        ]
    )
    monkeypatch.setattr(requests, "get", lambda *a, **k: next(respostas))
    assert "✅ PDF recebido" in sonda._tentar("a", "https://x/a.pdf")
    assert "Requisição Negada" in sonda._tentar("b", "https://x/b.pdf")


def test_tentar_relata_erro_de_conexao(monkeypatch):
    import requests

    def falha(*_a, **_k):
        raise requests.ConnectionError("sem rede")

    monkeypatch.setattr(requests, "get", falha)
    assert "erro de conexão" in sonda._tentar("a", "https://x/a.pdf")

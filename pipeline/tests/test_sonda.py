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


class _RespostaGps:
    """Resposta fictícia da API de GPS (nenhum dado real)."""

    def __init__(self, status=200, dados=None, cabecalhos=None):
        from datetime import timedelta

        self.status_code = status
        self._dados = dados
        self.headers = cabecalhos or {}
        self.content = b"{}"
        self.elapsed = timedelta(seconds=0.5)

    def json(self):
        if self._dados is None:
            raise ValueError("não é JSON")
        return self._dados


def test_sondar_gps_resume_sem_mostrar_posicoes(monkeypatch):
    from datetime import UTC, datetime

    import requests

    chamadas = []
    dados = {
        "minuto_utc": "2026-01-01T12:00:00Z",
        "data": [{"id_veiculo": "X00001", "latitude": -22.9, "longitude": -43.2}] * 3,
        "next_cursor": "abc",
        "providers_status": {"fornecedor_b": "ok", "fornecedor_a": "erro"},
    }

    def falso_get(url, **kwargs):
        chamadas.append((url, kwargs))
        return _RespostaGps(dados=dados)

    monkeypatch.setattr(requests, "get", falso_get)
    linhas = sonda.sondar_gps(datetime(2026, 1, 1, 12, 1, 30, tzinfo=UTC))
    texto = "\n".join(linhas)
    assert chamadas[0][1]["params"] == {"minuto_utc": "2026-01-01T12:00:00Z", "limit": 500}
    assert "3 posições" in texto and "há mais páginas: sim" in texto
    assert "fornecedor_a = erro, fornecedor_b = ok" in texto
    assert "não liberada" in texto
    assert "X00001" not in texto and "-22.9" not in texto


def test_sondar_gps_relata_cors_erro_http_e_conexao(monkeypatch):
    import requests

    vazio = {"minuto_utc": "m", "data": [], "next_cursor": None, "providers_status": {}}
    respostas = iter(
        [
            _RespostaGps(dados=vazio, cabecalhos={"access-control-allow-origin": "*"}),
            _RespostaGps(status=503),
            _RespostaGps(dados=None, cabecalhos={"content-type": "text/html"}),
        ]
    )
    monkeypatch.setattr(requests, "get", lambda *a, **k: next(respostas))
    assert "liberada (*)" in "\n".join(sonda.sondar_gps())
    assert "HTTP 503" in "\n".join(sonda.sondar_gps())
    assert "não é JSON" in "\n".join(sonda.sondar_gps())

    def falha(*_a, **_k):
        raise requests.ConnectionError("sem rede")

    monkeypatch.setattr(requests, "get", falha)
    assert "erro de conexão" in "\n".join(sonda.sondar_gps())

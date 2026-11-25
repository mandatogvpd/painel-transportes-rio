"""Um site da SMTR e um GitHub de mentira, para testar o coletor do IQT (PowerShell).

Tudo roda num servidor local só:
  /site/...  o site da SMTR (lista de mídia do WordPress e os PDFs)
  /raw/...   raw.githubusercontent.com (urls.txt)
  /api/...   a API de conteúdo do GitHub (listar, ler e gravar arquivos)
"""

from __future__ import annotations

import base64
import hashlib
import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import quote, unquote, urlparse

REPO = "org/painel"
TOKEN = "token-de-teste"
PASTA_IQT = "dados/fontes/iqt"

PDF_2024 = "SMTR-_-Resultado-do-Indice-de-Qualidade-de-Transportes-do-SPPO-4T_2024-1.pdf"
PDF_2026 = "SMTR-_-Resultado-do-Índice-de-Qualidade-de-Transportes-do-SPPO-2T_2026.pdf"
METODOLOGIA = "2025-Calculo-e-Metodologia-do-Indice-de-Qualidade-de-Transportes-do-SPPO.pdf"

PAGINA_NEGADA = (
    "<html><head><title>Requisição Negada</title></head>"
    "<body>Sua requisição foi negada. ID de suporte: 123</body></html>"
).encode()


def _pdf(semente: bytes) -> bytes:
    return b"%PDF-1.7\n" + semente * 70_000  # passa de 50 KB, como um relatório de verdade


class Mundo:
    """O que o servidor falso sabe e o que ele recebeu."""

    def __init__(self) -> None:
        self.porta = 0
        self.negar_site = False
        self.token_valido = True
        self.pdfs = {
            PDF_2024: _pdf(b"2024"),
            PDF_2026: _pdf(b"2026"),
            METODOLOGIA: _pdf(b"meto"),
        }
        self.arquivos: dict[str, bytes] = {
            f"{PASTA_IQT}/urls.txt": b"",  # preenchido quando a porta é conhecida
            f"{PASTA_IQT}/LEIA-ME.md": b"# PDFs do IQT\n",
        }
        self.commits: list[tuple[str, str]] = []

    @property
    def base(self) -> str:
        return f"http://127.0.0.1:{self.porta}"

    def url_do_pdf(self, nome: str) -> str:
        return f"{self.base}/site/files/{quote(nome)}"

    def pdfs_enviados(self) -> set[str]:
        return {c for c in self.arquivos if c.startswith(PASTA_IQT + "/") and c.endswith(".pdf")}


def _sha(conteudo: bytes) -> str:
    return hashlib.sha1(conteudo).hexdigest()  # só imita o formato do GitHub


def _manipulador(mundo: Mundo):
    class Manipulador(BaseHTTPRequestHandler):
        def log_message(self, *_args) -> None:
            pass

        def _enviar(self, status: int, corpo=b"", tipo="application/json", extras=None) -> None:
            if isinstance(corpo, (dict, list)):
                corpo = json.dumps(corpo).encode()
            self.send_response(status)
            self.send_header("Content-Type", tipo)
            self.send_header("Content-Length", str(len(corpo)))
            for chave, valor in (extras or {}).items():
                self.send_header(chave, valor)
            self.end_headers()
            self.wfile.write(corpo)

        def _autorizado(self) -> bool:
            return mundo.token_valido and self.headers.get("Authorization") == f"Bearer {TOKEN}"

        # ------------------------------------------------------------ GET
        def do_GET(self) -> None:
            caminho = unquote(urlparse(self.path).path)
            if caminho.startswith("/site/"):
                return self._site(caminho)
            if caminho.startswith("/raw/"):
                return self._raw(caminho)
            if caminho.startswith("/api/"):
                return self._api_get(caminho[len("/api") :])
            return self._enviar(404, {"message": "Not Found"})

        def _site(self, caminho: str) -> None:
            if mundo.negar_site:
                return self._enviar(200, PAGINA_NEGADA, "text/html; charset=utf-8")
            if caminho == "/site/wp-json/wp/v2/media":  # como o site real: sem login, 401
                return self._enviar(401, {"code": "rest_forbidden"})
            if caminho == "/site/indicequalidadesppo/":
                pagina = (
                    "<html><body>"
                    f'<a href="{mundo.url_do_pdf(PDF_2026)}">2T/2026</a>'
                    f'<a href="/site/files/{quote(METODOLOGIA)}">Nota tecnica</a>'
                    '<a href="/site/outra-pagina/">sem pdf</a>'
                    "</body></html>"
                )
                return self._enviar(200, pagina.encode(), "text/html; charset=utf-8")
            if caminho.startswith("/site/files/"):
                nome = caminho[len("/site/files/") :]
                if nome in mundo.pdfs:
                    return self._enviar(200, mundo.pdfs[nome], "application/pdf")
            return self._enviar(404, b"nao encontrado", "text/plain")

        def _raw(self, caminho: str) -> None:
            if caminho == f"/raw/{REPO}/main/{PASTA_IQT}/urls.txt":
                texto = f"# endereços conhecidos\n{mundo.url_do_pdf(PDF_2024)}\n"
                return self._enviar(200, texto.encode(), "text/plain; charset=utf-8")
            return self._enviar(404, b"404: Not Found", "text/plain")

        def _api_get(self, caminho: str) -> None:
            if not self._autorizado():
                return self._enviar(401, {"message": "Bad credentials"})
            if caminho == f"/repos/{REPO}":
                return self._enviar(
                    200,
                    {"full_name": REPO, "permissions": {"push": True, "pull": True}},
                    extras={"github-authentication-token-expiration": "2099-12-31 00:00:00 UTC"},
                )
            prefixo = f"/repos/{REPO}/contents/"
            if not caminho.startswith(prefixo):
                return self._enviar(404, {"message": "Not Found"})
            alvo = caminho[len(prefixo) :]
            if alvo in mundo.arquivos:
                conteudo = mundo.arquivos[alvo]
                codificado = base64.encodebytes(conteudo).decode()  # com quebras de linha
                return self._enviar(
                    200,
                    {
                        "name": alvo.rsplit("/", 1)[-1],
                        "path": alvo,
                        "sha": _sha(conteudo),
                        "content": codificado,
                        "encoding": "base64",
                    },
                )
            filhos = [c for c in mundo.arquivos if c.startswith(alvo + "/")]
            if filhos:
                return self._enviar(
                    200,
                    [
                        {"name": c.rsplit("/", 1)[-1], "path": c, "type": "file"}
                        for c in sorted(filhos)
                        if "/" not in c[len(alvo) + 1 :]
                    ],
                )
            return self._enviar(404, {"message": "Not Found"})

        # ------------------------------------------------------------ PUT
        def do_PUT(self) -> None:
            tamanho = int(self.headers.get("Content-Length", "0"))
            corpo = self.rfile.read(tamanho)
            if not self._autorizado():
                return self._enviar(401, {"message": "Bad credentials"})
            caminho = unquote(urlparse(self.path).path)[len("/api") :]
            prefixo = f"/repos/{REPO}/contents/"
            if not caminho.startswith(prefixo):
                return self._enviar(404, {"message": "Not Found"})
            alvo = caminho[len(prefixo) :]
            dados = json.loads(corpo.decode("utf-8"))
            if alvo in mundo.arquivos and dados.get("sha") != _sha(mundo.arquivos[alvo]):
                return self._enviar(422, {"message": 'Invalid request. "sha" wasn\'t supplied.'})
            novo = alvo not in mundo.arquivos
            mundo.arquivos[alvo] = base64.b64decode(dados["content"])
            mundo.commits.append((alvo, dados.get("message", "")))
            return self._enviar(201 if novo else 200, {"content": {"path": alvo}})

    return Manipulador


def iniciar(mundo: Mundo) -> ThreadingHTTPServer:
    servidor = ThreadingHTTPServer(("127.0.0.1", 0), _manipulador(mundo))
    mundo.porta = servidor.server_address[1]
    mundo.arquivos[f"{PASTA_IQT}/urls.txt"] = b"# lista de enderecos\n"
    threading.Thread(target=servidor.serve_forever, daemon=True).start()
    return servidor

"""Sonda do site da SMTR: descobre se (e de que jeito) ele aceita o robô.

O site da SMTR recusa downloads feitos de servidores ("Requisição Negada"). Esta sonda roda
poucas requisições, com a identificação honesta do robô, e relata o que cada uma devolveu.
Serve para diagnosticar a causa do bloqueio e para saber quando ele for liberado.
"""

from __future__ import annotations

from urllib.parse import urlparse

from painel import config, iqt

HOME = "https://transportes.prefeitura.rio/"
API_MIDIA = "https://transportes.prefeitura.rio/wp-json/wp/v2/media?per_page=1"


def _tentar(rotulo: str, url: str, cabecalhos: dict[str, str] | None = None) -> str:
    import requests

    base = {"User-Agent": config.AGENTE_HTTP, "Accept-Language": "pt-BR,pt;q=0.9"}
    base.update(cabecalhos or {})
    try:
        resposta = requests.get(url, headers=base, timeout=60)
    except Exception as erro:  # noqa: BLE001 - a sonda relata qualquer falha
        return f"- **{rotulo}**: erro de conexão ({type(erro).__name__}: {str(erro)[:120]})"
    if resposta.content.startswith(b"%PDF"):
        return f"- **{rotulo}**: ✅ PDF recebido ({len(resposta.content)} bytes)"
    return f"- **{rotulo}**: ❌ {iqt._descrever_resposta(resposta)}"


def _origem_do_servidor() -> str:
    """País e provedor do endereço de onde a sonda sai (sem registrar o número do IP)."""
    import requests

    try:
        dados = requests.get("https://ipinfo.io/json", timeout=20).json()
        return f"{dados.get('country', '?')} / {dados.get('region', '?')} / {dados.get('org', '?')}"
    except Exception:  # noqa: BLE001
        return "não consegui descobrir"


def trocar_dominio(url: str, novo_dominio: str) -> str:
    partes = urlparse(url)
    return partes._replace(netloc=novo_dominio).geturl()


def sondar(url_pdf: str) -> list[str]:
    return [
        f"Origem da sonda: {_origem_do_servidor()}",
        _tentar("Página inicial da SMTR", HOME),
        _tentar("API de mídia do site (wp-json)", API_MIDIA),
        _tentar("PDF direto", url_pdf),
        _tentar("PDF informando a página de origem", url_pdf, {"Referer": HOME}),
        _tentar("PDF no domínio prefeitura.rio", trocar_dominio(url_pdf, "prefeitura.rio")),
    ]

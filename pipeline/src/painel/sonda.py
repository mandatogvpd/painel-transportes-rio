"""Sonda do site da SMTR: descobre se (e de que jeito) ele aceita o robô.

O site da SMTR recusa downloads feitos de servidores ("Requisição Negada"). Esta sonda roda
poucas requisições, com a identificação honesta do robô, e relata o que cada uma devolveu.
Serve para diagnosticar a causa do bloqueio e para saber quando ele for liberado.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from urllib.parse import urlparse

from painel import config, iqt

HOME = "https://transportes.prefeitura.rio/"
API_MIDIA = "https://transportes.prefeitura.rio/wp-json/wp/v2/media?per_page=1"

# API pública de GPS da Prefeitura (documentação em https://its.mobilidade.rio/docs).
API_GPS = "https://its.mobilidade.rio/v1/geolocalizacao/veiculos"
# Identificação genérica: a sonda só testa o acesso. Um endereço qualquer no Origin serve para
# ver se a API libera a chamada direta do navegador (CORS).
AGENTE_SONDA_GPS = "Mozilla/5.0 (compatible; sonda-gps/0.1)"
ORIGEM_TESTE_CORS = "https://example.com"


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


def sondar_gps(agora: datetime | None = None) -> list[str]:
    """Testa a API de GPS a partir de onde a sonda roda (uma página do minuto anterior).

    Não guarda nem mostra nenhuma posição: só relata se abriu, quanto demorou, quantas posições
    vieram, a situação de cada fornecedor e se a API libera a chamada direta do navegador.
    """
    import requests

    agora = agora or datetime.now(UTC)
    minuto = (agora - timedelta(minutes=1)).strftime("%Y-%m-%dT%H:%M:00Z")
    try:
        resposta = requests.get(
            API_GPS,
            params={"minuto_utc": minuto, "limit": 500},
            headers={"User-Agent": AGENTE_SONDA_GPS, "Origin": ORIGEM_TESTE_CORS},
            timeout=60,
        )
    except Exception as erro:  # noqa: BLE001 - a sonda relata qualquer falha
        return [f"- **API de GPS**: erro de conexão ({type(erro).__name__}: {str(erro)[:120]})"]
    segundos = resposta.elapsed.total_seconds()
    if resposta.status_code != 200:
        return [f"- **API de GPS**: ❌ HTTP {resposta.status_code} em {segundos:.1f} s"]
    try:
        dados = resposta.json()
    except ValueError:
        tipo = resposta.headers.get("content-type", "?")
        return [f"- **API de GPS**: ❌ resposta não é JSON ({tipo}, {len(resposta.content)} bytes)"]
    posicoes = dados.get("data") or []
    fornecedores = dados.get("providers_status") or {}
    cors = resposta.headers.get("access-control-allow-origin")
    return [
        f"- **API de GPS** (minuto {dados.get('minuto_utc', minuto)}): ✅ {len(posicoes)} posições "
        f"na 1ª página em {segundos:.1f} s; há mais páginas: "
        f"{'sim' if dados.get('next_cursor') else 'não'}",
        "- **Fornecedores do GPS**: "
        + (", ".join(f"{k} = {v}" for k, v in sorted(fornecedores.items())) or "não informado"),
        "- **Chamada direta do navegador (CORS)**: "
        + (f"liberada ({cors})" if cors else "não liberada (sem Access-Control-Allow-Origin)"),
    ]

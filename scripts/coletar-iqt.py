#!/usr/bin/env python3
"""Baixa os relatórios do IQT (PDF) do site da SMTR para a sua cópia do projeto.

Para quem não programa: veja o passo a passo em infra/coletor-iqt/LEIA-ME-PYTHON.md.

Uso, de dentro da pasta do projeto:

    python scripts/coletar-iqt.py              só baixa para a sua cópia (nada vai ao GitHub)
    python scripts/coletar-iqt.py --enviar     baixa e já envia ao GitHub (git pull, commit, push)
    python scripts/coletar-iqt.py --so-verificar   só mostra o que seria baixado

Por que existe: o site da SMTR recusa downloads feitos por servidores (como os do GitHub), mas
aceita um computador comum, como o do gabinete. Este script roda nesse computador. O resto
(ler o PDF, conferir as notas, atualizar o painel) continua automático no GitHub.

Usa só o que já vem com o Python (3.9 ou mais novo), sem instalar nada.
As regras de escolha dos PDFs são as mesmas de pipeline/src/painel/iqt.py e do coletor do
PowerShell (infra/coletor-iqt/coletar-iqt.ps1): mude as três juntas.
"""

from __future__ import annotations

import argparse
import contextlib
import hashlib
import json
import posixpath
import re
import subprocess
import sys
import unicodedata
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import quote, unquote, urlencode, urlparse
from urllib.request import Request, urlopen

VERSAO = "python-1.0"
RAIZ = Path(__file__).resolve().parent.parent
SITE_PADRAO = "https://transportes.prefeitura.rio"
AGENTE_HTTP = (
    "Mozilla/5.0 (compatible; PainelTransportesRio/0.1; "
    "+https://github.com/mandatogvpd/painel-transportes-rio)"
)
TAMANHO_MINIMO = 50 * 1024  # um relatório de verdade passa disso
ATUALIZAR_SINAL_APOS_HORAS = 40

_TRIMESTRE_NO_NOME = re.compile(r"(^|[^0-9])[1-4]t[_-]?20\d{2}")


# ---------------------------------------------------------------- regras de escolha dos PDFs


def nome_arquivo(url: str) -> str:
    """Nome do PDF na pasta: sem acentos e só com letras, números, ponto, _ e - (igual ao robô)."""
    nome = unquote(posixpath.basename(urlparse(url).path))
    nome = unicodedata.normalize("NFKD", nome).encode("ascii", "ignore").decode()
    return re.sub(r"[^A-Za-z0-9._-]+", "-", nome)


def eh_relatorio_de_resultado(url: str) -> bool:
    """Só os relatórios de RESULTADO do IQT (ex.: ...-SPPO-4T_2024.pdf), sem a metodologia."""
    nome = nome_arquivo(url).lower()
    return (
        nome.endswith(".pdf")
        and "resultado" in nome
        and "sppo" in nome
        and bool(_TRIMESTRE_NO_NOME.search(nome))
    )


# ---------------------------------------------------------------- rede


class ErroDeDownload(Exception):
    pass


def _pedir(url: str, aceita: str, tempo: int = 120) -> tuple[bytes, str]:
    pedido = Request(
        url,
        headers={
            "User-Agent": AGENTE_HTTP,
            "Accept": aceita,
            "Accept-Language": "pt-BR,pt;q=0.9",
        },
    )
    try:
        with urlopen(pedido, timeout=tempo) as resposta:  # noqa: S310 - endereço http(s) fixo
            return resposta.read(), resposta.headers.get("Content-Type", "?")
    except HTTPError as erro:
        raise ErroDeDownload(f"o site respondeu HTTP {erro.code}") from erro
    except URLError as erro:
        raise ErroDeDownload(f"não consegui conectar ({erro.reason})") from erro
    except TimeoutError as erro:
        raise ErroDeDownload("o site demorou demais para responder") from erro


def baixar_pdf(url: str) -> bytes:
    conteudo, tipo = _pedir(url, "application/pdf,*/*;q=0.8")
    if not conteudo.startswith(b"%PDF-"):
        achado = re.search(
            r"<title[^>]*>(.*?)</title>", conteudo[:5000].decode("utf-8", "replace"), re.I | re.S
        )
        titulo = re.sub(r"\s+", " ", achado.group(1)).strip()[:120] if achado else "sem título"
        raise ErroDeDownload(
            f"o site não entregou um PDF (tipo {tipo.split(';')[0]}, {len(conteudo)} bytes, "
            f"página recebida: {titulo!r}). Este computador pode estar sendo bloqueado."
        )
    if len(conteudo) < TAMANHO_MINIMO:
        raise ErroDeDownload(
            f"arquivo pequeno demais para ser um relatório ({len(conteudo)} bytes)"
        )
    return conteudo


def urls_do_site(site: str) -> tuple[list[str], list[str]]:
    """O site da SMTR é WordPress: a API pública de mídia lista os PDFs publicados."""
    achadas: list[str] = []
    avisos: list[str] = []
    for termo in ("Qualidade de Transportes do SPPO", "Indice de Qualidade de Transportes"):
        consulta = urlencode(
            {"search": termo, "per_page": 100, "mime_type": "application/pdf"}, quote_via=quote
        )
        try:
            conteudo, _ = _pedir(f"{site}/wp-json/wp/v2/media?{consulta}", "application/json", 30)
            for item in json.loads(conteudo.decode("utf-8")):
                url = item.get("source_url", "")
                if url and eh_relatorio_de_resultado(url):
                    achadas.append(url)
        except (ErroDeDownload, ValueError) as erro:
            avisos.append(f"a busca de relatórios novos no site falhou ({termo}): {erro}")
    return achadas, avisos


def urls_conhecidas(pasta: Path) -> list[str]:
    lista = pasta / "urls.txt"
    if not lista.exists():
        return []
    linhas = (linha.strip() for linha in lista.read_text(encoding="utf-8").splitlines())
    return [linha for linha in linhas if linha and not linha.startswith("#")]


# ---------------------------------------------------------------- registros


def _agora() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")  # noqa: UP017


def _ler_json(caminho: Path) -> dict:
    try:
        dados = json.loads(caminho.read_text(encoding="utf-8"))
        return dados if isinstance(dados, dict) else {}
    except (OSError, ValueError):
        return {}


def _gravar_json(caminho: Path, dados: dict) -> None:
    caminho.write_text(json.dumps(dados, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def atualizar_origem(pasta: Path, entradas: dict[str, dict]) -> None:
    """origem.json: de onde veio cada PDF, quando foi baixado e o hash SHA-256."""
    caminho = pasta / "origem.json"
    todos = dict(_ler_json(caminho).get("arquivos") or {})
    todos.update(entradas)
    _gravar_json(
        caminho,
        {
            "comentario": (
                "Registro de origem dos PDFs do IQT (coletor do gabinete): "
                "de onde veio cada um, quando foi baixado e o hash SHA-256."
            ),
            "arquivos": dict(sorted(todos.items())),
        },
    )


def atualizar_sinal(pasta: Path, conhecidos: int, novos: int, falhas: int) -> bool:
    """coletor.json: sinal de vida. O robô avisa se ele ficar muito tempo sem atualizar."""
    caminho = pasta.parent / "coletor.json"
    anterior = _ler_json(caminho)
    registrar = novos > 0 or falhas > 0 or not anterior
    if not registrar:
        try:
            ultima = datetime.fromisoformat(anterior["ultima_verificacao"].replace("Z", "+00:00"))
            agora = datetime.now(timezone.utc)  # noqa: UP017
            registrar = (agora - ultima).total_seconds() / 3600 >= ATUALIZAR_SINAL_APOS_HORAS
        except (KeyError, ValueError, AttributeError):
            registrar = True
    if registrar:
        _gravar_json(
            caminho,
            {
                "ultima_verificacao": _agora(),
                "versao_do_coletor": VERSAO,
                "relatorios_conhecidos": conhecidos,
                "novos_na_ultima_execucao": novos,
                "falhas_na_ultima_execucao": falhas,
                # Se o coletor do PowerShell (com token) também roda, a validade dele é mantida.
                "token_expira_em": anterior.get("token_expira_em"),
            },
        )
    return registrar


# ---------------------------------------------------------------- git


def _git(*args: str, raiz: Path) -> subprocess.CompletedProcess:
    return subprocess.run(
        ["git", *args],
        cwd=raiz,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )


def _git_ou_erro(*args: str, raiz: Path) -> str:
    r = _git(*args, raiz=raiz)
    if r.returncode != 0:
        detalhe = (r.stderr or r.stdout).strip()
        raise RuntimeError(f"git {' '.join(args)}: {detalhe}")
    return r.stdout


def atualizar_copia(raiz: Path) -> None:
    """git pull antes de mexer: o robô de dados também grava na main."""
    if _git("rev-parse", "--is-inside-work-tree", raiz=raiz).returncode != 0:
        raise RuntimeError(
            "esta pasta não é uma cópia do projeto no Git (use --enviar só dentro dela)."
        )
    _git_ou_erro("pull", "--rebase", "--autostash", raiz=raiz)


def enviar_ao_github(raiz: Path, novos: list[str], pastas: list[str]) -> str:
    """Faz o commit só dos arquivos do coletor e envia para a main (nunca com --force)."""
    _git_ou_erro("add", "--", *pastas, raiz=raiz)
    if _git("diff", "--cached", "--quiet", "--", *pastas, raiz=raiz).returncode == 0:
        return "Nada novo para enviar ao GitHub."
    if novos:
        mensagem = "Adiciona relatório do IQT: " + ", ".join(novos) + " (coletado pelo gabinete)"
    else:
        mensagem = "Atualiza o sinal de vida do coletor do IQT"
    # Com caminhos explícitos, o commit leva só esses arquivos, mesmo que haja outros na fila.
    _git_ou_erro("commit", "-m", mensagem, "--", *pastas, raiz=raiz)
    envio = _git("push", "origin", "HEAD", raiz=raiz)
    if envio.returncode != 0:  # alguém (o robô) enviou antes: atualiza e tenta mais uma vez
        _git_ou_erro("pull", "--rebase", "--autostash", raiz=raiz)
        _git_ou_erro("push", "origin", "HEAD", raiz=raiz)
    return "Enviado ao GitHub. O fluxo IQT roda sozinho e atualiza o painel (aba Actions)."


# ---------------------------------------------------------------- programa


def coletar(pasta: Path, site: str, so_verificar: bool, dizer=print) -> tuple[list[str], int]:
    """Baixa o que falta. Devolve (nomes dos PDFs novos, quantidade de falhas)."""
    pasta.mkdir(parents=True, exist_ok=True)
    do_site, avisos = urls_do_site(site)
    for aviso in avisos:
        dizer(f"AVISO: {aviso}")
    urls = list(dict.fromkeys(urls_conhecidas(pasta) + do_site))
    existentes = {p.name for p in pasta.glob("*.pdf")}
    pendentes = [(u, nome_arquivo(u)) for u in urls if nome_arquivo(u) not in existentes]
    dizer(
        f"Relatórios conhecidos: {len(urls)}; já na pasta: {len(urls) - len(pendentes)}; "
        f"a baixar: {len(pendentes)}."
    )

    novos: list[str] = []
    entradas: dict[str, dict] = {}
    falhas = 0
    for url, nome in pendentes:
        if not nome.lower().endswith(".pdf"):
            dizer(f"Ignorado (não é PDF): {url}")
            continue
        try:
            dizer(f"Baixando {nome} ...")
            conteudo = baixar_pdf(url)
        except ErroDeDownload as erro:
            falhas += 1
            dizer(f"ERRO em {nome}: {erro}")
            continue
        if so_verificar:
            dizer(f"(só verificação) baixaria {nome}: {len(conteudo)} bytes.")
            continue
        (pasta / nome).write_bytes(conteudo)
        hash_pdf = hashlib.sha256(conteudo).hexdigest()
        dizer(f"OK: {nome} ({len(conteudo)} bytes, sha256 {hash_pdf[:16]}...)")
        novos.append(nome)
        entradas[nome] = {
            "url": url,
            "baixado_em": _agora(),
            "sha256": hash_pdf,
            "bytes": len(conteudo),
        }

    if entradas:
        atualizar_origem(pasta, entradas)
    if not so_verificar:
        atualizar_sinal(pasta, len(urls), len(novos), falhas)
    return novos, falhas


def main(argv: list[str] | None = None) -> int:
    for fluxo in (sys.stdout, sys.stderr):  # o console do Windows nem sempre aceita acentos
        with contextlib.suppress(AttributeError, ValueError, OSError):
            fluxo.reconfigure(encoding="utf-8", errors="replace")

    parser = argparse.ArgumentParser(description="Baixa os relatórios do IQT da SMTR.")
    parser.add_argument("--enviar", action="store_true", help="git pull, commit e push ao final")
    parser.add_argument("--so-verificar", action="store_true", help="não grava nada")
    parser.add_argument("--site", default=SITE_PADRAO, help=argparse.SUPPRESS)
    parser.add_argument("--raiz", default=str(RAIZ), help=argparse.SUPPRESS)
    args = parser.parse_args(argv)
    if args.enviar and args.so_verificar:
        parser.error("--enviar e --so-verificar não combinam: o segundo não grava nada.")

    raiz = Path(args.raiz)
    pasta = raiz / "dados" / "fontes" / "iqt"
    print(f"Coletor do IQT {VERSAO}. Pasta de destino: {pasta}")

    try:
        if args.enviar:
            print("Atualizando a sua cópia do projeto (git pull) ...")
            atualizar_copia(raiz)
        novos, falhas = coletar(pasta, args.site.rstrip("/"), args.so_verificar)
        if args.enviar:
            print(enviar_ao_github(raiz, novos, ["dados/fontes/iqt", "dados/fontes/coletor.json"]))
    except RuntimeError as erro:
        print(f"ERRO: {erro}")
        return 1

    if not args.so_verificar and not any(pasta.glob("*.pdf")):
        print("ERRO: nenhum PDF do IQT na pasta.")
        return 1
    if novos and not args.enviar:
        print(
            "Baixado para a sua cópia. Para enviar ao GitHub, rode de novo com --enviar "
            "(ou faça o commit e o push como de costume)."
        )
    print("Concluído com falhas." if falhas else "Concluído.")
    return 1 if falhas else 0


if __name__ == "__main__":
    sys.exit(main())

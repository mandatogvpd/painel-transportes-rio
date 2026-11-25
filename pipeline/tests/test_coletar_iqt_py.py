"""Roda `scripts/coletar-iqt.py` (o coletor em Python) contra um site da SMTR de mentira.

O script é executado como a pessoa do gabinete faria (`python scripts/coletar-iqt.py`), num
projeto de mentira em pasta temporária. O teste com --enviar usa um repositório Git local e um
"GitHub" local (repositório sem pasta de trabalho), para conferir o commit e o push de verdade.
"""

from __future__ import annotations

import importlib.util
import json
import os
import shutil
import subprocess
import sys
from datetime import datetime
from hashlib import sha256
from pathlib import Path

import pytest

from painel import iqt

from . import servidor_falso as falso

SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "coletar-iqt.py"
URLS_REAIS = Path(__file__).resolve().parents[2] / "dados" / "fontes" / "iqt" / "urls.txt"

_GIT = {
    "GIT_AUTHOR_NAME": "Teste",
    "GIT_AUTHOR_EMAIL": "teste@example.com",
    "GIT_COMMITTER_NAME": "Teste",
    "GIT_COMMITTER_EMAIL": "teste@example.com",
}


@pytest.fixture
def mundo():
    m = falso.Mundo()
    servidor = falso.iniciar(m)
    yield m
    servidor.shutdown()
    servidor.server_close()


@pytest.fixture
def raiz(mundo, tmp_path):
    """Um projeto de mentira, só com a pasta do IQT e a lista de endereços conhecidos."""
    pasta = tmp_path / "projeto" / "dados" / "fontes" / "iqt"
    pasta.mkdir(parents=True)
    (pasta / "urls.txt").write_text(
        f"# endereços conhecidos\n{mundo.url_do_pdf(falso.PDF_2024)}\n", encoding="utf-8"
    )
    return tmp_path / "projeto"


def _rodar(mundo, raiz: Path, *extras: str) -> subprocess.CompletedProcess:
    # sem PYTHONIOENCODING/PYTHONUTF8 de propósito: o console do Windows não é UTF-8
    ambiente = {k: v for k, v in os.environ.items() if k not in ("PYTHONIOENCODING", "PYTHONUTF8")}
    ambiente.update(_GIT)
    return subprocess.run(
        [
            sys.executable,
            str(SCRIPT),
            "--site",
            f"{mundo.base}/site",
            "--raiz",
            str(raiz),
            *extras,
        ],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=120,
        env=ambiente,
        check=False,
    )


def _saida(r: subprocess.CompletedProcess) -> str:
    return f"código {r.returncode}\n--- stdout ---\n{r.stdout}\n--- stderr ---\n{r.stderr}"


def _pasta(raiz: Path) -> Path:
    return raiz / "dados" / "fontes" / "iqt"


def _carregar_script():
    spec = importlib.util.spec_from_file_location("coletar_iqt_script", SCRIPT)
    modulo = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modulo)
    return modulo


def test_mesmas_regras_do_robo():
    """Nome de arquivo e filtro de relatórios têm de ser idênticos aos de iqt.py."""
    script = _carregar_script()
    reais = [
        linha.strip()
        for linha in URLS_REAIS.read_text(encoding="utf-8").splitlines()
        if linha.strip() and not linha.startswith("#")
    ]
    exemplos = reais + [
        f"http://x/site/files/{falso.PDF_2024}",
        f"http://x/site/files/{falso.PDF_2026}",
        f"http://x/site/files/{falso.METODOLOGIA}",
        "http://x/wp-content/uploads/Resultado%20SPPO%203T%202025.pdf",
        "http://x/wp-content/uploads/qualquer-coisa.docx",
        "http://x/wp-content/uploads/Resultado-SPPO-5T_2025.pdf",
    ]
    for url in exemplos:
        assert script.nome_arquivo(url) == iqt._nome_arquivo(url), url
        assert script.eh_relatorio_de_resultado(url) == iqt.eh_relatorio_de_resultado(url), url
    assert not script.eh_relatorio_de_resultado(f"http://x/{falso.METODOLOGIA}")


def test_baixa_todos_os_pdfs_da_pagina_e_separa_os_complementares(mundo, raiz, tmp_path):
    r = _rodar(mundo, raiz)
    assert r.returncode == 0, _saida(r)

    pasta = _pasta(raiz)
    nome_2024 = iqt._nome_arquivo(mundo.url_do_pdf(falso.PDF_2024))
    nome_2026 = iqt._nome_arquivo(mundo.url_do_pdf(falso.PDF_2026))
    nome_meto = iqt._nome_arquivo(mundo.url_do_pdf(falso.METODOLOGIA))
    # relatórios de resultado na pasta principal; os demais PDFs em complementares/
    assert {p.name for p in pasta.glob("*.pdf")} == {nome_2024, nome_2026}, _saida(r)
    assert {p.name for p in (pasta / "complementares").glob("*.pdf")} == {nome_meto}
    assert (pasta / "complementares" / nome_meto).read_bytes() == mundo.pdfs[falso.METODOLOGIA]
    assert (pasta / nome_2024).read_bytes() == mundo.pdfs[falso.PDF_2024]
    assert (pasta / nome_2026).read_bytes() == mundo.pdfs[falso.PDF_2026]

    origem = json.loads((pasta / "origem.json").read_text(encoding="utf-8"))["arquivos"]
    assert set(origem) == {nome_2024, nome_2026, f"complementares/{nome_meto}"}
    assert origem[nome_2024]["sha256"] == sha256(mundo.pdfs[falso.PDF_2024]).hexdigest()
    assert origem[nome_2024]["bytes"] == len(mundo.pdfs[falso.PDF_2024])
    assert origem[nome_2024]["url"] == mundo.url_do_pdf(falso.PDF_2024)

    # o sinal de vida está no formato que o robô do GitHub lê
    sinal_arquivo = pasta.parent / "coletor.json"
    sinal = json.loads(sinal_arquivo.read_text(encoding="utf-8"))
    assert sinal["novos_na_ultima_execucao"] == 3
    assert sinal["falhas_na_ultima_execucao"] == 0
    agora = datetime.fromisoformat(sinal["ultima_verificacao"].replace("Z", "+00:00"))
    mensagens, configurado = iqt.verificar_coletor(sinal_arquivo, agora)
    assert configurado is True
    assert mensagens[0].startswith("✅")

    # o robô consegue ler o que o script baixou (PDFs de mentira não têm tabela: sem erro de leitura
    # do arquivo em si, só o aviso normal de que não achou serviços)
    assert not (pasta / "urls.txt.tmp").exists()


def test_segunda_execucao_nao_repete_nem_reescreve(mundo, raiz):
    assert _rodar(mundo, raiz).returncode == 0
    pasta = _pasta(raiz)
    origem_antes = (pasta / "origem.json").read_bytes()
    sinal_antes = (pasta.parent / "coletor.json").read_bytes()

    r = _rodar(mundo, raiz)
    assert r.returncode == 0, _saida(r)
    assert "a baixar: 0" in r.stdout, _saida(r)
    assert (pasta / "origem.json").read_bytes() == origem_antes
    assert (pasta.parent / "coletor.json").read_bytes() == sinal_antes


def test_pdf_ja_na_pasta_nao_e_baixado_de_novo(mundo, raiz):
    nome_2024 = iqt._nome_arquivo(mundo.url_do_pdf(falso.PDF_2024))
    (_pasta(raiz) / nome_2024).write_bytes(b"%PDF-enviado-a-mao")

    r = _rodar(mundo, raiz)
    assert r.returncode == 0, _saida(r)
    assert (_pasta(raiz) / nome_2024).read_bytes() == b"%PDF-enviado-a-mao"
    assert (
        nome_2024 not in json.loads((_pasta(raiz) / "origem.json").read_text("utf-8"))["arquivos"]
    )


def test_site_que_recusa_da_erro_claro_e_nao_grava_pdf(mundo, raiz):
    mundo.negar_site = True
    r = _rodar(mundo, raiz)
    assert r.returncode == 1, _saida(r)
    assert "não entregou um PDF" in r.stdout, _saida(r)
    assert "Negada" in r.stdout, _saida(r)  # o título da página recebida no lugar do PDF
    assert not list(_pasta(raiz).glob("*.pdf"))
    sinal = json.loads((_pasta(raiz).parent / "coletor.json").read_text("utf-8"))
    assert sinal["falhas_na_ultima_execucao"] == 1


def test_so_verificar_nao_grava_nada(mundo, raiz):
    r = _rodar(mundo, raiz, "--so-verificar")
    assert r.returncode == 0, _saida(r)
    assert "só verificação" in r.stdout, _saida(r)
    assert not list(_pasta(raiz).glob("*.pdf"))
    assert not (_pasta(raiz) / "origem.json").exists()
    assert not (_pasta(raiz).parent / "coletor.json").exists()


def test_mantem_a_validade_do_token_do_outro_coletor(mundo, raiz):
    sinal = _pasta(raiz).parent / "coletor.json"
    sinal.write_text(
        json.dumps({"ultima_verificacao": "2020-01-01T00:00:00Z", "token_expira_em": "2099-12-31"}),
        encoding="utf-8",
    )
    assert _rodar(mundo, raiz).returncode == 0
    assert json.loads(sinal.read_text("utf-8"))["token_expira_em"] == "2099-12-31"


# ---------------------------------------------------------------- --enviar (git de verdade)


def _git(pasta: Path, *args: str) -> str:
    r = subprocess.run(
        ["git", *args],
        cwd=pasta,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        env={**os.environ, **_GIT},
        check=False,
    )
    assert r.returncode == 0, f"git {' '.join(args)}: {r.stderr}"
    return r.stdout


@pytest.mark.skipif(shutil.which("git") is None, reason="git não instalado")
def test_enviar_faz_commit_so_dos_arquivos_do_coletor_e_push(mundo, raiz, tmp_path):
    remoto = tmp_path / "github.git"
    _git(tmp_path, "init", "--bare", str(remoto))
    _git(raiz, "init")
    _git(raiz, "checkout", "-b", "main")
    (raiz / "README.md").write_text("projeto\n", encoding="utf-8")
    (raiz / "outro.txt").write_text("original\n", encoding="utf-8")
    _git(raiz, "add", "-A")
    _git(raiz, "commit", "-m", "Primeiro commit")
    _git(raiz, "remote", "add", "origin", str(remoto))
    _git(raiz, "push", "-u", "origin", "main")

    # trabalho da pessoa que NÃO pode ir junto: um arquivo alterado e um novo na fila
    (raiz / "outro.txt").write_text("alterado pela pessoa\n", encoding="utf-8")
    (raiz / "rascunho.txt").write_text("não é do coletor\n", encoding="utf-8")
    _git(raiz, "add", "rascunho.txt")

    r = _rodar(mundo, raiz, "--enviar")
    assert r.returncode == 0, _saida(r)
    assert "Enviado ao GitHub" in r.stdout, _saida(r)

    commits = _git(remoto, "log", "main", "--format=%s").splitlines()
    assert commits[0].startswith("Adiciona PDF do IQT:"), commits
    assert commits[1] == "Primeiro commit"
    arquivos = set(_git(remoto, "show", "main", "--name-only", "--format=").split())
    assert "dados/fontes/coletor.json" in arquivos
    assert "dados/fontes/iqt/origem.json" in arquivos
    assert sum(a.endswith(".pdf") for a in arquivos) == 3
    assert "outro.txt" not in arquivos and "rascunho.txt" not in arquivos, arquivos
    assert (raiz / "outro.txt").read_text(encoding="utf-8").startswith("alterado"), (
        "perdeu trabalho"
    )

    # rodar de novo não cria commit nenhum
    r = _rodar(mundo, raiz, "--enviar")
    assert r.returncode == 0, _saida(r)
    assert _git(remoto, "log", "main", "--format=%s").splitlines() == commits


@pytest.mark.skipif(shutil.which("git") is None, reason="git não instalado")
def test_enviar_fora_de_um_repositorio_git_explica(mundo, raiz):
    r = _rodar(mundo, raiz, "--enviar")
    assert r.returncode == 1, _saida(r)
    assert "ERRO" in r.stdout and "Git" in r.stdout, _saida(r)

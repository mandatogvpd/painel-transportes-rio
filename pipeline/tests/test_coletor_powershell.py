"""Roda o coletor do IQT (PowerShell) contra um site e um GitHub de mentira.

No Linux usa o `pwsh` (PowerShell 7), que já vem nos servidores do GitHub; sem ele os testes são
pulados. No fluxo Verificar há também uma rodada no Windows com o Windows PowerShell 5.1 (o que
roda de verdade no computador do gabinete): lá `PAINEL_POWERSHELL=powershell`, e os testes
exclusivos do Windows (token criptografado, tarefa agendada) também rodam.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
from datetime import datetime
from hashlib import sha256
from pathlib import Path

import pytest

from painel import iqt

from . import servidor_falso as falso

POWERSHELL = os.environ.get("PAINEL_POWERSHELL", "pwsh")
NO_WINDOWS = os.name == "nt"

pytestmark = pytest.mark.skipif(
    shutil.which(POWERSHELL) is None, reason=f"{POWERSHELL} não instalado"
)

PASTA_COLETOR = Path(__file__).resolve().parents[2] / "infra" / "coletor-iqt"
SCRIPT = PASTA_COLETOR / "coletar-iqt.ps1"
INSTALADOR = PASTA_COLETOR / "instalar.ps1"


@pytest.fixture
def mundo():
    m = falso.Mundo()
    servidor = falso.iniciar(m)
    yield m
    servidor.shutdown()
    servidor.server_close()


def _ambiente(**extras: str) -> dict[str, str]:
    """Ambiente como o do Agendador de Tarefas do Windows: limpo.

    O Windows PowerShell 5.1 aberto de dentro do PowerShell 7 (como no CI) herda o PSModulePath
    dele e perde comandos básicos; no computador do gabinete isso não acontece.
    """
    # No Windows o Python guarda os nomes das variáveis em MAIÚSCULAS ("PSMODULEPATH"),
    # por isso a comparação ignora maiúsculas e minúsculas.
    ambiente = {
        k: v for k, v in os.environ.items() if k.upper() not in ("PSMODULEPATH", "PAINEL_TOKEN")
    }
    ambiente.update(extras)
    return ambiente


def _rodar(mundo, pasta: Path, *extras: str, env=None) -> subprocess.CompletedProcess:
    base = mundo.base
    return subprocess.run(
        [
            POWERSHELL,
            "-NoProfile",
            "-NonInteractive",
            *(["-ExecutionPolicy", "Bypass"] if NO_WINDOWS else []),
            "-File",
            str(SCRIPT),
            "-Repo",
            falso.REPO,
            "-SiteBase",
            f"{base}/site",
            "-ApiBase",
            f"{base}/api",
            "-RawBase",
            f"{base}/raw",
            "-Pasta",
            str(pasta),
            *extras,
        ],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=180,
        env=env if env is not None else _ambiente(PAINEL_TOKEN=falso.TOKEN),
        check=False,
    )


def _saida(r: subprocess.CompletedProcess) -> str:
    return f"código {r.returncode}\n--- stdout ---\n{r.stdout}\n--- stderr ---\n{r.stderr}"


def _nome(mundo, arquivo: str) -> str:
    """O nome que o robô (Python) daria ao arquivo: o coletor precisa dar o mesmo."""
    return iqt._nome_arquivo(mundo.url_do_pdf(arquivo))


def test_primeira_execucao_guarda_todos_os_pdfs_da_pagina(mundo, tmp_path):
    r = _rodar(mundo, tmp_path / "coletor")
    assert r.returncode == 0, _saida(r)

    nome_2024 = _nome(mundo, falso.PDF_2024)
    nome_2026 = _nome(mundo, falso.PDF_2026)
    nome_meto = _nome(mundo, falso.METODOLOGIA)
    assert "Indice" in nome_2026  # o acento saiu, como no robô
    # relatórios de resultado na pasta principal; os demais PDFs em complementares/
    assert mundo.pdfs_enviados() == {
        f"{falso.PASTA_IQT}/{nome_2024}",
        f"{falso.PASTA_IQT}/{nome_2026}",
        f"{falso.PASTA_IQT}/complementares/{nome_meto}",
    }, _saida(r)
    assert (
        mundo.arquivos[f"{falso.PASTA_IQT}/complementares/{nome_meto}"]
        == (mundo.pdfs[falso.METODOLOGIA])
    )

    # os PDFs chegam idênticos aos do site
    assert mundo.arquivos[f"{falso.PASTA_IQT}/{nome_2024}"] == mundo.pdfs[falso.PDF_2024]
    assert mundo.arquivos[f"{falso.PASTA_IQT}/{nome_2026}"] == mundo.pdfs[falso.PDF_2026]

    # origem: de onde veio cada PDF, quando, e o hash
    origem = json.loads(mundo.arquivos[f"{falso.PASTA_IQT}/origem.json"])["arquivos"]
    assert set(origem) == {nome_2024, nome_2026, f"complementares/{nome_meto}"}
    assert origem[nome_2024]["sha256"] == sha256(mundo.pdfs[falso.PDF_2024]).hexdigest()
    assert origem[nome_2024]["bytes"] == len(mundo.pdfs[falso.PDF_2024])
    assert origem[nome_2024]["url"] == mundo.url_do_pdf(falso.PDF_2024)

    # sinal de vida, no formato que o robô lê
    texto = mundo.arquivos["dados/fontes/coletor.json"].decode("utf-8")
    sinal = json.loads(texto)
    assert sinal["novos_na_ultima_execucao"] == 3
    assert sinal["falhas_na_ultima_execucao"] == 0
    assert sinal["token_expira_em"] == "2099-12-31"
    arquivo = tmp_path / "sinal.json"
    arquivo.write_text(texto, encoding="utf-8")
    agora = datetime.fromisoformat(sinal["ultima_verificacao"].replace("Z", "+00:00"))
    mensagens, configurado = iqt.verificar_coletor(arquivo, agora)
    assert configurado is True
    assert mensagens[0].startswith("✅")

    assert all("coletado automaticamente" in m for c, m in mundo.commits if c.endswith(".pdf"))


def test_segunda_execucao_nao_repete_nada(mundo, tmp_path):
    pasta = tmp_path / "coletor"
    assert _rodar(mundo, pasta).returncode == 0
    commits = len(mundo.commits)

    r = _rodar(mundo, pasta)
    assert r.returncode == 0, _saida(r)
    assert "a coletar: 0" in r.stdout, _saida(r)
    assert len(mundo.commits) == commits, "não deveria enviar nada de novo"


def test_pdf_enviado_a_mao_nao_e_baixado_de_novo(mundo, tmp_path):
    nome_2024 = _nome(mundo, falso.PDF_2024)
    mundo.arquivos[f"{falso.PASTA_IQT}/{nome_2024}"] = b"%PDF-enviado-a-mao"

    r = _rodar(mundo, tmp_path / "coletor")
    assert r.returncode == 0, _saida(r)
    assert mundo.arquivos[f"{falso.PASTA_IQT}/{nome_2024}"] == b"%PDF-enviado-a-mao"
    assert mundo.pdfs_enviados() == {
        f"{falso.PASTA_IQT}/{nome_2024}",
        f"{falso.PASTA_IQT}/{_nome(mundo, falso.PDF_2026)}",
        f"{falso.PASTA_IQT}/complementares/{_nome(mundo, falso.METODOLOGIA)}",
    }


def test_site_que_recusa_gera_falha_e_nao_envia_pdf(mundo, tmp_path):
    mundo.negar_site = True
    r = _rodar(mundo, tmp_path / "coletor")
    assert r.returncode == 1, _saida(r)
    assert "nao entregou um PDF" in r.stdout, _saida(r)
    assert "Negada" in r.stdout, _saida(r)  # título da página recebida no lugar do PDF
    assert mundo.pdfs_enviados() == set()

    # mesmo falhando, o coletor avisa que está vivo e quantas falhas teve
    sinal = json.loads(mundo.arquivos["dados/fontes/coletor.json"])
    assert sinal["falhas_na_ultima_execucao"] == 1
    assert sinal["novos_na_ultima_execucao"] == 0


def test_token_recusado_para_sem_enviar_nada(mundo, tmp_path):
    mundo.token_valido = False
    r = _rodar(mundo, tmp_path / "coletor")
    assert r.returncode == 1, _saida(r)
    assert "recusou o token" in r.stdout, _saida(r)
    assert mundo.commits == []


def test_so_verificar_nao_envia_nada(mundo, tmp_path):
    r = _rodar(mundo, tmp_path / "coletor", "-SoVerificar")
    assert r.returncode == 0, _saida(r)
    assert "somente verificacao" in r.stdout, _saida(r)
    assert mundo.commits == []


# ---------------------------------------------------------------- só no Windows


def _powershell_no_windows(comando: str, env=None) -> subprocess.CompletedProcess:
    return subprocess.run(
        [
            POWERSHELL,
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-Command",
            comando,
        ],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=180,
        env=env if env is not None else _ambiente(),
        check=False,
    )


def _carregar_instalador() -> str:
    # Igual ao `irm ... | iex` do passo a passo: o texto entra na memória como UTF-8.
    return (
        "$ErrorActionPreference='Stop'; $env:PAINEL_NAO_EXECUTAR='1'; "
        f"Invoke-Expression ([IO.File]::ReadAllText('{INSTALADOR}', [Text.Encoding]::UTF8)); "
    )


@pytest.mark.skipif(not NO_WINDOWS, reason="criptografia e tarefas agendadas são do Windows")
def test_token_criptografado_e_lido_pelo_coletor(mundo, tmp_path):
    pasta = tmp_path / "coletor"
    pasta.mkdir()
    r = _powershell_no_windows(
        _carregar_instalador() + f"Save-TokenCriptografado '{falso.TOKEN}' '{pasta}'"
    )
    assert r.returncode == 0, _saida(r)
    guardado = (pasta / "token.dat").read_text(encoding="ascii")
    assert falso.TOKEN not in guardado, "o token não pode ficar legível no arquivo"

    r = _rodar(mundo, pasta, env=_ambiente())  # sem PAINEL_TOKEN: o token vem do token.dat
    assert r.returncode == 0, _saida(r)
    assert len(mundo.pdfs_enviados()) == 3


@pytest.mark.skipif(not NO_WINDOWS, reason="criptografia e tarefas agendadas são do Windows")
def test_tarefa_agendada_e_registrada_como_o_instalador_faz():
    nome = "Teste automatico - coletor do IQT"
    comando = (
        _carregar_instalador()
        + f"try {{ Register-TarefaDoColetor 'C:\\falso\\coletar-iqt.ps1' '{nome}'; "
        + f"$t = Get-ScheduledTask -TaskName '{nome}'; "
        + "'inicia-ao-ligar=' + $t.Settings.StartWhenAvailable; "
        + "'gatilhos=' + @($t.Triggers).Count; "
        + "'argumentos=' + $t.Actions[0].Arguments "
        + f"}} finally {{ Unregister-ScheduledTask -TaskName '{nome}' -Confirm:$false "
        + "-ErrorAction SilentlyContinue }"
    )
    r = _powershell_no_windows(comando)
    assert r.returncode == 0, _saida(r)
    assert "inicia-ao-ligar=True" in r.stdout, _saida(r)
    assert "gatilhos=1" in r.stdout, _saida(r)
    assert "-File" in r.stdout and "coletar-iqt.ps1" in r.stdout, _saida(r)

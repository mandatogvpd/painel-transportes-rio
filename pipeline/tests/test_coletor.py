"""Filtro de relatórios do IQT e monitor do coletor do gabinete."""

import json
import os
import shutil
from datetime import UTC, datetime
from pathlib import Path

import pytest

from painel import iqt

RAIZ_REPO = Path(__file__).resolve().parents[2]
BASE = "https://transportes.prefeitura.rio/wp-content/uploads/sites/31"


@pytest.mark.skipif(not os.environ.get("CI"), reason="só no GitHub Actions")
def test_no_github_o_powershell_existe():
    """Nos servidores do GitHub o PowerShell existe. Se sumir, os testes do coletor
    (test_coletor_powershell.py) seriam pulados em silêncio; aqui isso vira falha."""
    executavel = os.environ.get("PAINEL_POWERSHELL", "pwsh")
    assert shutil.which(executavel), f"{executavel} não encontrado nos servidores do GitHub"


def test_aceita_os_relatorios_de_resultado_conhecidos():
    urls = (RAIZ_REPO / "dados/fontes/iqt/urls.txt").read_text(encoding="utf-8").splitlines()
    urls = [u for u in urls if u.strip() and not u.startswith("#")]
    assert len(urls) >= 5
    for url in urls:
        assert iqt.eh_relatorio_de_resultado(url), url


@pytest.mark.parametrize(
    "arquivo",
    [
        "2025/04/2025-Calculo-e-Metodologia-do-Indice-de-Qualidade-de-Transportes-do-SPPO.pdf",
        "2025/09/Nota-Tecnica-01_2025-Calculo-e-Metodologia-do-Indice-de-Qualidade-de-Transportes-do-SPPO.pdf",
        "2025/07/ANEXO-I.7-Indice-de-Desempenho-de-Transporte-IDT.pdf",
        "2025/05/Resultado-do-Indice-de-Qualidade-de-Transportes-do-SPPO.pdf",
        "2025/05/Resultado-do-Indice-de-Qualidade-de-Transportes-do-SPPO-4T_2024.html",
    ],
)
def test_rejeita_o_que_nao_e_relatorio_de_resultado(arquivo):
    assert not iqt.eh_relatorio_de_resultado(f"{BASE}/{arquivo}")


# ---------------------------------------------------------------- monitor do coletor

AGORA = datetime(2026, 12, 1, 12, 0, tzinfo=UTC)


def _sinal(tmp_path, **campos):
    dados = {
        "ultima_verificacao": "2026-12-01T09:07:00Z",
        "versao_do_coletor": "1.0",
        "relatorios_conhecidos": 5,
        "novos_na_ultima_execucao": 0,
        "falhas_na_ultima_execucao": 0,
        "token_expira_em": "2027-10-01",
    }
    dados.update(campos)
    caminho = tmp_path / "coletor.json"
    caminho.write_text(json.dumps(dados), encoding="utf-8")
    return caminho


def test_sem_arquivo_o_coletor_nao_esta_configurado(tmp_path):
    mensagens, configurado = iqt.verificar_coletor(tmp_path / "nao-existe.json", AGORA)
    assert configurado is False
    assert mensagens[0].startswith("⚠️")
    assert "ainda não foi configurado" in mensagens[0]


def test_coletor_em_dia_nao_gera_alerta(tmp_path):
    mensagens, configurado = iqt.verificar_coletor(_sinal(tmp_path), AGORA)
    assert configurado is True
    assert len(mensagens) == 1
    assert mensagens[0].startswith("✅")
    assert "01/12/2026" in mensagens[0]


def test_coletor_parado_ha_alguns_dias_vira_aviso(tmp_path):
    sinal = _sinal(tmp_path, ultima_verificacao="2026-11-17T09:07:00Z")
    mensagens, _ = iqt.verificar_coletor(sinal, AGORA)
    assert mensagens[0].startswith("⚠️")
    assert "14 dias" in mensagens[0]


def test_coletor_parado_ha_muito_tempo_vira_erro(tmp_path):
    sinal = _sinal(tmp_path, ultima_verificacao="2026-11-03T09:07:00Z")
    mensagens, _ = iqt.verificar_coletor(sinal, AGORA)
    assert mensagens[0].startswith("❌")
    assert "28 dias" in mensagens[0]


def test_falhas_na_ultima_execucao_viram_aviso(tmp_path):
    mensagens, _ = iqt.verificar_coletor(_sinal(tmp_path, falhas_na_ultima_execucao=2), AGORA)
    assert any(m.startswith("⚠️") and "2 falha(s)" in m for m in mensagens)


@pytest.mark.parametrize(
    ("validade", "inicio_da_mensagem", "trecho"),
    [
        ("2026-11-30", "❌", "expirou em 30/11/2026"),
        ("2026-12-10", "❌", "expira em 9 dia(s)"),
        ("2026-12-21", "⚠️", "expira em 20 dias"),
    ],
)
def test_validade_do_token(tmp_path, validade, inicio_da_mensagem, trecho):
    mensagens, _ = iqt.verificar_coletor(_sinal(tmp_path, token_expira_em=validade), AGORA)
    token = [m for m in mensagens if "token" in m]
    assert len(token) == 1
    assert token[0].startswith(inicio_da_mensagem)
    assert trecho in token[0]


def test_sinal_ilegivel_nao_derruba_o_fluxo(tmp_path):
    caminho = tmp_path / "coletor.json"
    caminho.write_text("{isto não é json", encoding="utf-8")
    mensagens, configurado = iqt.verificar_coletor(caminho, AGORA)
    assert configurado is True
    assert "ilegível" in mensagens[0]

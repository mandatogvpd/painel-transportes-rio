"""Saída do robô nas rotinas do GitHub Actions e falha quando não há PDFs do IQT."""

import argparse

from painel import cli, config, iqt


def test_anotacao_escapa_quebras_de_linha_e_porcentagem():
    texto = cli._anotacao("notice", "Título: com, vírgula", "linha 1\nlinha 2 100%")
    assert texto == "::notice title=Título%3A com%2C vírgula::linha 1%0Alinha 2 100%25"


def test_resumo_vira_anotacao_no_github_actions(monkeypatch, capsys):
    monkeypatch.setenv("GITHUB_ACTIONS", "true")
    monkeypatch.delenv("GITHUB_STEP_SUMMARY", raising=False)
    cli._escrever_resumo("tudo certo", None, "Teste")
    assert "::notice title=Teste::tudo certo" in capsys.readouterr().out


def test_resumo_nao_vira_anotacao_fora_do_github(monkeypatch, capsys):
    monkeypatch.delenv("GITHUB_ACTIONS", raising=False)
    monkeypatch.delenv("GITHUB_STEP_SUMMARY", raising=False)
    cli._escrever_resumo("tudo certo", None, "Teste")
    assert "::notice" not in capsys.readouterr().out


def test_iqt_sem_nenhum_pdf_falha_e_explica(monkeypatch, tmp_path, capsys):
    monkeypatch.setattr(config, "FONTES_IQT", tmp_path / "iqt")
    monkeypatch.setattr(config, "HISTORICO", tmp_path / "historico")
    monkeypatch.setattr(
        iqt, "baixar_faltantes", lambda **_: ["⚠️ não consegui baixar https://x/a.pdf: 403"]
    )
    args = argparse.Namespace(sem_download=False, sem_busca=True, resumo=None)
    assert cli.cmd_iqt(args) == 1
    saida = capsys.readouterr().out
    assert "Nenhum relatório do IQT disponível" in saida
    assert "não consegui baixar" in saida

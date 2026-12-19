"""Frota por veículo: dados por veículo (placa, permissão, autos de infração).

São dados abertos da Prefeitura sobre veículos do transporte público. Desde 17/12/2026 o gabinete
trata essa camada como dado público, publicada no site como as outras abas:

- por decisão do gabinete (01/12/2026), a pasta `dados-sensiveis/` sobe normalmente para o
  repositório, que é público (ela não está no `.gitignore`; ver CLAUDE.md);
- o build da publicação copia a pasta e a aba "Frota" é publicada;
- no GitHub Actions, o fluxo "Dados internos" (só roda com o repositório privado) entrega o
  resultado como artefato temporário, e `python -m painel baixar-interno` traz para o computador.
"""

from __future__ import annotations

import json
import subprocess
from datetime import datetime, timedelta
from pathlib import Path

from painel import config

PASTA_CONSULTAS = Path(__file__).parent / "consultas_internas"
PASTA_LOCAL = config.RAIZ / "dados-sensiveis" / "frota"
ARTEFATO = "dados-internos"

# Janela de cada consulta, em dias até ontem.
JANELAS = {
    "frota": 15,
    "autuacoes_veiculo": 365,
    "lacres_veiculo": 730,
    "viagens_veiculo": 30,
}


def consulta(nome: str) -> str:
    return (PASTA_CONSULTAS / f"{nome}.sql").read_text(encoding="utf-8")


def _valor(v: object) -> object:
    if isinstance(v, float) and v != v:  # NaN
        return None
    if hasattr(v, "isoformat"):
        return v.isoformat()
    return v


def coletar(cliente, destino: Path) -> list[str]:
    """Roda cada consulta interna e grava `<nome>.json` (formato colunar) em `destino`."""
    destino.mkdir(parents=True, exist_ok=True)
    hoje = datetime.now(config.FUSO).date()
    feitos = []
    for nome, dias in JANELAS.items():
        inicio, fim = hoje - timedelta(days=dias), hoje - timedelta(days=1)
        try:
            tabela = cliente.consultar(consulta(nome), {"inicio": inicio, "fim": fim})
        except Exception as erro:  # noqa: BLE001
            feitos.append(f"❌ {nome}: {type(erro).__name__}: {str(erro)[:300]}")
            continue
        dados = {
            "colunas": tabela.column_names,
            "linhas": [[_valor(v) for v in r.values()] for r in tabela.to_pylist()],
            "periodo": {"inicio": inicio.isoformat(), "fim": fim.isoformat()},
        }
        (destino / f"{nome}.json").write_text(
            json.dumps(dados, ensure_ascii=False, separators=(",", ":"), default=str),
            encoding="utf-8",
        )
        feitos.append(f"✅ {nome}: {tabela.num_rows} linhas ({inicio} a {fim})")
    (destino / "coleta.json").write_text(
        json.dumps({"coletado_em": datetime.now(config.FUSO).isoformat(), "itens": feitos}),
        encoding="utf-8",
    )
    return feitos


def baixar(destino: Path = PASTA_LOCAL) -> str:
    """Baixa o artefato mais recente do fluxo "Dados internos" com o `gh` já logado."""
    execucao = subprocess.run(
        [
            "gh",
            "run",
            "list",
            "--workflow",
            "interno.yml",
            "--status",
            "success",
            "--limit",
            "1",
            "--json",
            "databaseId",
            "--jq",
            ".[0].databaseId",
        ],
        capture_output=True,
        text=True,
        check=True,
        cwd=config.RAIZ,
    ).stdout.strip()
    if not execucao:
        raise RuntimeError("Nenhuma execução concluída do fluxo 'Dados internos' ainda.")
    destino.mkdir(parents=True, exist_ok=True)
    for antigo in destino.glob("*.json"):
        antigo.unlink()
    subprocess.run(
        ["gh", "run", "download", execucao, "--name", ARTEFATO, "--dir", str(destino)],
        check=True,
        cwd=config.RAIZ,
    )
    return execucao

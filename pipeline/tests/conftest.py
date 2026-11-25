from __future__ import annotations

from collections.abc import Callable
from datetime import date

import pyarrow as pa
import pytest

from painel import config


@pytest.fixture(autouse=True)
def raiz_temporaria(tmp_path, monkeypatch):
    """Cada teste escreve numa cópia vazia de dados/, nunca no repositório."""
    monkeypatch.setattr(config, "RAIZ", tmp_path)
    monkeypatch.setattr(config, "DADOS", tmp_path / "dados")
    monkeypatch.setattr(config, "HISTORICO", tmp_path / "dados" / "historico")
    monkeypatch.setattr(config, "EXECUCOES", tmp_path / "dados" / "execucoes")
    monkeypatch.setattr(config, "FONTES_IQT", tmp_path / "dados" / "fontes" / "iqt")
    monkeypatch.setattr(config, "SITE_DADOS", tmp_path / "site" / "public" / "dados")
    return tmp_path


class ConsultorFalso:
    """Simula o BigQuery: chama `gerador(sql, parametros)` e conta as consultas."""

    def __init__(self, gerador: Callable[[str, dict], pa.Table]):
        self.gerador = gerador
        self.chamadas: list[dict] = []
        self.bytes_lidos = 0

    def consultar(self, sql: str, parametros: dict) -> pa.Table:
        self.chamadas.append(parametros)
        self.bytes_lidos += 1024
        return self.gerador(sql, parametros)

    def estimar(self, sql: str, parametros: dict) -> int:
        return 1024

    def descrever_tabela(self, tabela: str) -> dict:
        return {"colunas": [], "linhas": 0, "tamanho_gb": 0, "particao": None, "tipo": "TABLE"}


def tabela_diaria(dias: list[date], linhas_por_dia: int = 3, base: int = 100) -> pa.Table:
    datas, servicos, embarques = [], [], []
    for d in dias:
        for i in range(linhas_por_dia):
            datas.append(d)
            servicos.append(f"{i:03d}")
            embarques.append(base + i)
    return pa.table(
        {
            "data": pa.array(datas, pa.date32()),
            "servico": pa.array(servicos),
            "embarques": pa.array(embarques, pa.int64()),
        }
    )

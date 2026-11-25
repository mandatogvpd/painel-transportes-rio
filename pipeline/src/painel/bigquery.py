"""Acesso ao BigQuery com freios de custo.

Cada consulta é primeiro simulada (dry run) para saber quantos bytes vai ler. Se passar do
limite por consulta ou do limite da execução, ela não roda. A consulta real também leva
`maximum_bytes_billed`, que faz o próprio BigQuery recusar qualquer excesso.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import date
from typing import Protocol

import pyarrow as pa

from painel import config

GB = 1024**3


class LimiteDeCusto(Exception):
    """A consulta leria mais dados do que o permitido."""


class Consultor(Protocol):
    bytes_lidos: int

    def consultar(self, sql: str, parametros: dict[str, object]) -> pa.Table: ...

    def estimar(self, sql: str, parametros: dict[str, object]) -> int: ...

    def descrever_tabela(self, tabela: str) -> dict[str, object]: ...


def parametros_usados(sql: str, parametros: dict[str, object]) -> dict[str, object]:
    """Só envia ao BigQuery os parâmetros que a consulta realmente usa."""
    usados = set(re.findall(r"@(\w+)", sql))
    return {k: v for k, v in parametros.items() if k in usados}


@dataclass
class ClienteBigQuery:
    projeto: str = field(default_factory=lambda: config.PROJETO_GCP)
    limite_consulta: int = field(default_factory=lambda: int(config.LIMITE_GB_POR_CONSULTA * GB))
    limite_execucao: int = field(default_factory=lambda: int(config.LIMITE_GB_POR_EXECUCAO * GB))
    bytes_lidos: int = 0

    def __post_init__(self) -> None:
        if not self.projeto:
            raise RuntimeError(
                "Defina GCP_PROJECT com o projeto do Google Cloud que paga as consultas."
            )
        from google.cloud import bigquery

        self._bq = bigquery
        self._cliente = bigquery.Client(project=self.projeto)

    def _configuracao(self, parametros: dict[str, object], **extra):
        bq = self._bq
        lista = []
        for nome, valor in parametros.items():
            if isinstance(valor, date):
                lista.append(bq.ScalarQueryParameter(nome, "DATE", valor))
            elif isinstance(valor, bool):
                lista.append(bq.ScalarQueryParameter(nome, "BOOL", valor))
            elif isinstance(valor, int):
                lista.append(bq.ScalarQueryParameter(nome, "INT64", valor))
            else:
                lista.append(bq.ScalarQueryParameter(nome, "STRING", str(valor)))
        return bq.QueryJobConfig(query_parameters=lista, **extra)

    def estimar(self, sql: str, parametros: dict[str, object]) -> int:
        parametros = parametros_usados(sql, parametros)
        cfg = self._configuracao(parametros, dry_run=True, use_query_cache=False)
        return int(self._cliente.query(sql, job_config=cfg).total_bytes_processed or 0)

    def consultar(self, sql: str, parametros: dict[str, object]) -> pa.Table:
        parametros = parametros_usados(sql, parametros)
        estimado = self.estimar(sql, parametros)
        if estimado > self.limite_consulta:
            raise LimiteDeCusto(
                f"consulta leria {estimado / GB:.1f} GB; limite por consulta é "
                f"{self.limite_consulta / GB:.1f} GB"
            )
        if self.bytes_lidos + estimado > self.limite_execucao:
            raise LimiteDeCusto(
                f"execução passaria de {self.limite_execucao / GB:.1f} GB "
                f"(já lidos {self.bytes_lidos / GB:.1f} GB)"
            )
        cfg = self._configuracao(parametros, maximum_bytes_billed=self.limite_consulta)
        trabalho = self._cliente.query(sql, job_config=cfg)
        tabela = trabalho.result().to_arrow(create_bqstorage_client=False)
        self.bytes_lidos += int(trabalho.total_bytes_billed or trabalho.total_bytes_processed or 0)
        return tabela

    def listar_datasets(self, projeto: str) -> list[str]:
        return sorted(d.dataset_id for d in self._cliente.list_datasets(project=projeto))

    def listar_tabelas(self, projeto: str, dataset: str) -> list[tuple[str, str]]:
        tabelas = self._cliente.list_tables(f"{projeto}.{dataset}")
        return sorted((t.table_id, t.table_type) for t in tabelas)

    def descrever_tabela(self, tabela: str) -> dict[str, object]:
        t = self._cliente.get_table(tabela)
        particao = t.time_partitioning.field if t.time_partitioning else None
        return {
            "colunas": [c.name for c in t.schema],
            "linhas": t.num_rows,
            "tamanho_gb": round((t.num_bytes or 0) / GB, 2),
            "particao": particao,
            "tipo": t.table_type,
        }

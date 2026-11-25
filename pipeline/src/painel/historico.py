"""Histórico em arquivos Parquet: nada é apagado, e o Git guarda todas as versões.

Os arquivos são gravados de forma determinística (linhas ordenadas, mesma compressão,
sem carimbo de data dentro do arquivo). Assim, reprocessar um dia que não mudou gera
exatamente os mesmos bytes, e o Git não registra mudança falsa.
"""

from __future__ import annotations

import re
from datetime import date
from pathlib import Path
from typing import Literal

import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.parquet as pq

from painel import config

Estado = Literal["novo", "alterado", "igual"]

_PADRAO_DATA = re.compile(r"^(\d{4}-\d{2}-\d{2})\.parquet$")


def pasta(fonte: str, raiz: Path | None = None) -> Path:
    return (raiz or config.HISTORICO) / fonte


def normalizar(tabela: pa.Table) -> pa.Table:
    """Tipos estáveis: decimais viram float64, datas ficam date32, horários em UTC."""
    campos = []
    colunas = []
    for nome, coluna in zip(tabela.column_names, tabela.columns, strict=True):
        tipo = coluna.type
        if pa.types.is_decimal(tipo):
            coluna = pc.cast(coluna, pa.float64())
        elif pa.types.is_date64(tipo):
            coluna = pc.cast(coluna, pa.date32())
        elif pa.types.is_timestamp(tipo):
            coluna = pc.cast(coluna, pa.timestamp("us", tz="UTC"))
        elif pa.types.is_large_string(tipo):
            coluna = pc.cast(coluna, pa.string())
        elif pa.types.is_dictionary(tipo):
            coluna = pc.cast(coluna, tipo.value_type)
        campos.append(pa.field(nome, coluna.type))
        colunas.append(coluna)
    return pa.Table.from_arrays(colunas, schema=pa.schema(campos))


def para_bytes(tabela: pa.Table, ordenar_por: tuple[str, ...]) -> bytes:
    chaves = [c for c in ordenar_por if c in tabela.column_names]
    restantes = [c for c in tabela.column_names if c not in chaves]
    # Ordena pelas chaves e, para desempate, pelas demais colunas: ordem sempre igual.
    ordem = [(c, "ascending") for c in chaves + restantes]
    tabela = tabela.sort_by(ordem).replace_schema_metadata(None)
    buffer = pa.BufferOutputStream()
    pq.write_table(
        tabela,
        buffer,
        compression="zstd",
        compression_level=9,
        write_statistics=True,
        row_group_size=1_000_000,
    )
    return buffer.getvalue().to_pybytes()


def gravar(destino: Path, conteudo: bytes) -> Estado:
    if destino.exists():
        if destino.read_bytes() == conteudo:
            return "igual"
        estado: Estado = "alterado"
    else:
        estado = "novo"
    destino.parent.mkdir(parents=True, exist_ok=True)
    temporario = destino.with_suffix(".parquet.tmp")
    temporario.write_bytes(conteudo)
    temporario.replace(destino)
    return estado


# ---------------------------------------------------------------- fontes diárias


def arquivo_do_dia(fonte: str, dia: date, raiz: Path | None = None) -> Path:
    return pasta(fonte, raiz) / f"{dia:%Y}" / f"{dia.isoformat()}.parquet"


def dias_existentes(fonte: str, raiz: Path | None = None) -> list[date]:
    base = pasta(fonte, raiz)
    if not base.exists():
        return []
    dias = []
    for arquivo in base.glob("*/*.parquet"):
        achado = _PADRAO_DATA.match(arquivo.name)
        if achado:
            dias.append(date.fromisoformat(achado.group(1)))
    return sorted(dias)


def gravar_dia(
    fonte: str, dia: date, tabela: pa.Table, chaves: tuple[str, ...], raiz: Path | None = None
) -> Estado:
    return gravar(arquivo_do_dia(fonte, dia, raiz), para_bytes(tabela, chaves))


def ler_dias(
    fonte: str,
    inicio: date,
    fim: date,
    colunas: list[str] | None = None,
    raiz: Path | None = None,
) -> pa.Table | None:
    arquivos = [
        arquivo_do_dia(fonte, d, raiz) for d in dias_existentes(fonte, raiz) if inicio <= d <= fim
    ]
    if not arquivos:
        return None
    tabelas = [pq.read_table(a, columns=colunas) for a in arquivos]
    return pa.concat_tables(tabelas, promote_options="default")


def total_do_dia(fonte: str, dia: date, coluna: str, raiz: Path | None = None) -> float | None:
    arquivo = arquivo_do_dia(fonte, dia, raiz)
    if not arquivo.exists():
        return None
    valor = pc.sum(pq.read_table(arquivo, columns=[coluna])[coluna]).as_py()
    return float(valor or 0)


# ---------------------------------------------------------------- retratos


def retratos(fonte: str, raiz: Path | None = None) -> list[Path]:
    base = pasta(fonte, raiz)
    if not base.exists():
        return []
    return sorted(a for a in base.glob("*.parquet") if _PADRAO_DATA.match(a.name))


def gravar_retrato(
    fonte: str, dia: date, tabela: pa.Table, chaves: tuple[str, ...], raiz: Path | None = None
) -> Estado:
    """Grava um retrato novo só se o conteúdo for diferente do último."""
    conteudo = para_bytes(tabela, chaves)
    anteriores = retratos(fonte, raiz)
    if anteriores and anteriores[-1].read_bytes() == conteudo:
        return "igual"
    destino = pasta(fonte, raiz) / f"{dia.isoformat()}.parquet"
    estado = gravar(destino, conteudo)
    return "alterado" if anteriores and estado == "novo" else estado


def ultimo_retrato(fonte: str, raiz: Path | None = None) -> pa.Table | None:
    anteriores = retratos(fonte, raiz)
    return pq.read_table(anteriores[-1]) if anteriores else None

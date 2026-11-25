"""Conferências feitas antes de gravar qualquer dado."""

from __future__ import annotations

import statistics
from dataclasses import dataclass
from datetime import date, timedelta

import pyarrow as pa
import pyarrow.compute as pc

from painel import config


class ErroValidacao(Exception):
    """O dado veio num formato que o painel não sabe tratar: nada é gravado."""


def conferir_esquema(tabela: pa.Table, obrigatorias: tuple[str, ...], fonte: str) -> None:
    faltando = [c for c in obrigatorias if c not in tabela.column_names]
    if faltando:
        raise ErroValidacao(f"{fonte}: colunas ausentes na resposta: {', '.join(faltando)}")
    for coluna in obrigatorias:
        nulos = tabela[coluna].null_count
        if nulos:
            raise ErroValidacao(f"{fonte}: {nulos} valor(es) vazio(s) na coluna {coluna}")


def duplicadas(tabela: pa.Table, chaves: tuple[str, ...]) -> int:
    """Quantas combinações de chave aparecem mais de uma vez."""
    chaves_presentes = [c for c in chaves if c in tabela.column_names]
    if not chaves_presentes or tabela.num_rows == 0:
        return 0
    contagem = tabela.group_by(chaves_presentes).aggregate([([], "count_all")])
    return int(pc.sum(pc.greater(contagem["count_all"], 1)).as_py() or 0)


def conferir_nao_negativos(tabela: pa.Table, colunas: list[str], fonte: str) -> None:
    for coluna in colunas:
        if coluna in tabela.column_names and tabela.num_rows:
            minimo = pc.min(tabela[coluna]).as_py()
            if minimo is not None and minimo < 0:
                raise ErroValidacao(f"{fonte}: valor negativo em {coluna} ({minimo})")


@dataclass(frozen=True)
class Volume:
    total: float
    referencia: float | None
    razao: float | None
    anomalo: bool

    def descrever(self) -> str:
        if self.referencia is None:
            return f"total {self.total:,.0f} (sem referência ainda)"
        return f"total {self.total:,.0f}; referência {self.referencia:,.0f}; razão {self.razao:.2f}"


def referencia_volume(dia: date, totais: dict[date, float]) -> float | None:
    """Mediana do mesmo dia da semana nas 8 semanas anteriores (mínimo de 3 amostras).

    Sem amostras suficientes, usa a mediana dos 28 dias anteriores (mínimo de 7).
    """
    mesmo_dia = [totais[d] for s in range(1, 9) if (d := dia - timedelta(weeks=s)) in totais]
    if len(mesmo_dia) >= 3:
        return statistics.median(mesmo_dia)
    recentes = [totais[d] for i in range(1, 29) if (d := dia - timedelta(days=i)) in totais]
    if len(recentes) >= 7:
        return statistics.median(recentes)
    return None


def avaliar_volume(dia: date, total: float, totais: dict[date, float]) -> Volume:
    referencia = referencia_volume(dia, totais)
    if not referencia:
        return Volume(total, None, None, False)
    razao = total / referencia
    anomalo = razao < config.ANOMALIA_RAZAO_MINIMA or razao > config.ANOMALIA_RAZAO_MAXIMA
    return Volume(total, referencia, razao, anomalo)

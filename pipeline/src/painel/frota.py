"""Linha de base da frota com sinal de GPS (alerta "frota abaixo do normal" do mapa).

Lê o histórico `gps_frota_5min` (mediana, por dia, hora e linha, dos ônibus "em operação" com
sinal em cada janela de 5 minutos) e devolve, por linha, a mediana habitual de cada hora de cada
dia da semana nas últimas 8 semanas. Regras e limites em docs/METODOLOGIA-MAPA.md.
"""

from __future__ import annotations

from collections import Counter, defaultdict
from datetime import date, timedelta
from pathlib import Path
from statistics import median

from painel import config, historico, landing

FONTE = "gps_frota_5min"
SEMANAS = 8
DIAS_MINIMOS = 4  # dias do mesmo dia da semana para a mediana valer (de até 8)


def _dias_normais(dias: list[date], cal: dict[date, str]) -> list[date]:
    """Tira feriados e pontos facultativos: dias cujo tipo no calendário da SMTR não é o que o
    dia da semana costuma ter (uma quarta com cara de domingo contaminaria a mediana das quartas).
    Dias sem calendário (os mais recentes) ficam."""
    comum: dict[int, str] = {}
    for d in range(7):
        tipos = Counter(cal[x] for x in dias if x.weekday() == d and x in cal)
        if tipos:
            comum[d] = tipos.most_common(1)[0][0]
    return [x for x in dias if x not in cal or cal[x] == comum.get(x.weekday(), cal[x])]


def habitual(base: Path | None = None) -> tuple[dict[str, list[list[float | None]]], dict | None]:
    """Devolve `{linha: matriz 7 x 24}` (segunda = 0; `None` onde há poucos dias) e o período.

    O valor de cada célula é a mediana, entre os dias do mesmo dia da semana, da mediana das 12
    janelas de 5 minutos daquela hora. Sem histórico, devolve `({}, None)`.
    """
    base = base or config.HISTORICO
    dias = historico.dias_existentes(FONTE, base)
    if not dias:
        return {}, None
    fim = dias[-1]
    inicio = fim - timedelta(weeks=SEMANAS) + timedelta(days=1)
    dias = [d for d in dias if d >= inicio]
    normais = set(_dias_normais(dias, landing.calendario(base)))
    tabela = historico.ler_dias(FONTE, inicio, fim, ["data", "hora", "servico", "mediana"], base)
    valores: dict[tuple[str, int, int], list[float]] = defaultdict(list)
    dias_vistos: Counter = Counter(d.weekday() for d in normais)
    for r in tabela.to_pylist():
        if r["data"] in normais and r["mediana"] is not None and 0 <= int(r["hora"]) < 24:
            valores[(r["servico"], r["data"].weekday(), int(r["hora"]))].append(float(r["mediana"]))
    saida: dict[str, list[list[float | None]]] = {}
    for (servico, dow, hora), lista in valores.items():
        matriz = saida.setdefault(servico, [[None] * 24 for _ in range(7)])
        if len(lista) >= DIAS_MINIMOS:
            matriz[dow][hora] = round(median(lista), 1)
    periodo = {
        "inicio": inicio.isoformat(),
        "fim": fim.isoformat(),
        "dias": len(normais),
        "dias_por_dia_da_semana": [dias_vistos.get(d, 0) for d in range(7)],
        "dias_minimos": DIAS_MINIMOS,
        "semanas": SEMANAS,
    }
    return saida, periodo

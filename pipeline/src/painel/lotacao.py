"""Estudo da estimativa de lotação (Etapa 4, Rodada C, 19/12/2026). NÃO vai para o site público.

Método proposto no plano (docs/ESTUDO-LOTACAO.md):

    índice = embarques do Jaé na hora ÷ viagens na hora ÷ capacidade média dos ônibus que rodaram

por linha e hora, nos dias úteis de uma janela de 28 dias. Escala provisória Baixa / Média / Alta,
sempre com o rótulo "estimativa experimental". O Jaé registra quem ENTRA, não quem sai: o índice
mede a procura por lugar oferecido, não quantas pessoas estão a bordo ao mesmo tempo. Por isso os
limites da escala precisam ser calibrados pela equipe nas linhas que ela conhece antes de qualquer
coisa ir ao ar (flag PUBLIC_EXIBIR_LOTACAO, desligada).

Dados: embarques e meios de pagamento vêm do histórico local (`jae_linha_hora_dia`,
`jae_linha_tipo_dia`, só agregados); viagens e capacidade vêm do BigQuery
(`consultas_estudo/capacidade_viagens_hora.sql`, agregada por linha e hora). Nenhum dado individual
de cartão, cliente ou transação é lido.

Rodar (de dentro de `pipeline/`, com acesso ao Google Cloud): `python -m painel estudo-lotacao`.
"""

from __future__ import annotations

import json
from collections import defaultdict
from datetime import UTC, date, timedelta
from pathlib import Path

from painel import config, historico, landing

LINHAS_DO_ESTUDO = ["232", "474", "371", "457", "483", "397", "309", "100", "355", "SP805"]
DIAS = 28
# Limites PROVISÓRIOS do índice (embarques por lugar oferecido por viagem, na hora). Ponto de
# partida para a calibração com a equipe, não regra: abaixo de 0,5 = Baixa; de 0,5 a 1,0 = Média;
# acima de 1,0 = Alta.
LIMITE_MEDIA = 0.5
LIMITE_ALTA = 1.0
VIAGENS_MINIMAS_NA_HORA = (
    20  # na janela inteira (cerca de 1 por dia útil): menos que isso, a hora fica sem índice
)
COBERTURA_MINIMA_CAPACIDADE = 0.8  # parcela das viagens com capacidade no cadastro
ROTULO = "estimativa experimental"
CONSULTA = Path(__file__).parent / "consultas_estudo" / "capacidade_viagens_hora.sql"
PASTA_SAIDA = config.RAIZ / "docs" / "estudo-lotacao"


def nivel(indice: float | None) -> str | None:
    if indice is None:
        return None
    if indice < LIMITE_MEDIA:
        return "Baixa"
    return "Média" if indice <= LIMITE_ALTA else "Alta"


def janela(base: Path) -> tuple[date, date] | None:
    """Os 28 dias até o último dia aceito nas viagens válidas que também tem embarques do Jaé."""
    aceitos = set(historico.dias_existentes("viagens_servico_dia", base))
    comuns = sorted(aceitos & set(historico.dias_existentes("jae_linha_hora_dia", base)))
    if not comuns:
        return None
    fim = comuns[-1]
    return fim - timedelta(days=DIAS - 1), fim


def embarques_por_hora(base: Path, inicio: date, fim: date, codigos_jae: dict[str, str]) -> dict:
    """Média de embarques por hora nos dias úteis (calendário da SMTR), por linha. -> {linha: {hora:
    média}}
    """
    cal = landing.calendario(base)
    uteis = [d for d in historico.dias_existentes("jae_linha_hora_dia", base) if inicio <= d <= fim]
    uteis = [d for d in uteis if cal.get(d) == "Dia Útil"]
    if not uteis:
        return {}
    por_jae = {v: k for k, v in codigos_jae.items() if v}
    tabela = historico.ler_dias(
        "jae_linha_hora_dia",
        inicio,
        fim,
        ["data", "hora", "modo", "servico_jae", "embarques"],
        base,
    )
    soma: dict[str, dict[int, float]] = defaultdict(lambda: defaultdict(float))
    dias_uteis = set(uteis)
    for r in tabela.to_pylist():
        linha = por_jae.get(r["servico_jae"])
        if linha and r["data"] in dias_uteis and r["modo"] == "Ônibus":
            soma[linha][int(r["hora"])] += r["embarques"] or 0
    n = len(uteis)
    return {linha: {h: v / n for h, v in horas.items()} for linha, horas in soma.items()}


def meios_de_pagamento(base: Path, inicio: date, fim: date, codigos_jae: dict[str, str]) -> dict:
    """Embarques por meio de pagamento na janela, por linha (para ver se há registro de dinheiro, a
    "Botoeira").
    """
    por_jae = {v: k for k, v in codigos_jae.items() if v}
    tabela = historico.ler_dias(
        "jae_linha_tipo_dia", inicio, fim, ["servico_jae", "meio_pagamento", "embarques"], base
    )
    soma: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    for r in tabela.to_pylist():
        linha = por_jae.get(r["servico_jae"])
        if linha:
            soma[linha][r["meio_pagamento"] or "(sem meio)"] += r["embarques"] or 0
    return {linha: dict(sorted(m.items())) for linha, m in soma.items()}


def calcular(embarques: dict, viagens: list[dict]) -> dict:
    """Junta embarques (médias por hora) e viagens/capacidade (linhas da consulta).

    -> {linha: [hora, ...]}
    """
    saida: dict[str, list[dict]] = defaultdict(list)
    for v in sorted(viagens, key=lambda x: (x["servico"], x["hora"])):
        linha, hora = v["servico"], int(v["hora"])
        dias = v["dias"] or 0
        viagens_hora = (v["viagens"] / dias) if dias else None
        cobertura = (v["viagens_com_capacidade"] / v["viagens"]) if v["viagens"] else 0
        emb = embarques.get(linha, {}).get(hora)
        indice = None
        motivo = None
        if v["viagens"] < VIAGENS_MINIMAS_NA_HORA:
            motivo = "poucas viagens"
        elif cobertura < COBERTURA_MINIMA_CAPACIDADE or not v["capacidade_media"]:
            motivo = "capacidade fora do cadastro"
        elif emb is None:
            motivo = "sem embarques do Jaé"
        else:
            indice = round(emb / viagens_hora / v["capacidade_media"], 3)
        saida[linha].append(
            {
                "hora": hora,
                "embarques_hora": round(emb, 1) if emb is not None else None,
                "viagens_hora": round(viagens_hora, 2) if viagens_hora else None,
                "embarques_por_viagem": round(emb / viagens_hora, 1)
                if emb is not None and viagens_hora
                else None,
                "capacidade_media": v["capacidade_media"],
                "sentados_medio": v["sentados_medio"],
                "em_pe_medio": v["em_pe_medio"],
                "cobertura_capacidade": round(cobertura, 3),
                "indice": indice,
                "nivel": nivel(indice),
                "motivo_sem_indice": motivo,
            }
        )
    return dict(saida)


def resumo_da_linha(horas: list[dict]) -> dict:
    com = [h for h in horas if h["indice"] is not None]
    if not com:
        return {"horas_com_indice": 0}
    pico = max(com, key=lambda h: h["indice"])
    contagem = defaultdict(int)
    for h in com:
        contagem[h["nivel"]] += 1
    return {
        "horas_com_indice": len(com),
        "hora_mais_cheia": pico["hora"],
        "indice_maximo": pico["indice"],
        "nivel_maximo": pico["nivel"],
        "horas_por_nivel": dict(contagem),
        "capacidade_media": round(sum(h["capacidade_media"] for h in com) / len(com), 1),
    }


def markdown(resultado: dict) -> str:
    """Relatório legível (docs/estudo-lotacao/resultado.md), gerado pelo script.

    Não editar à mão.
    """
    p = resultado["periodo"]
    lin = [
        "# Estudo de lotação: resultado gerado",
        "",
        f"Gerado por `python -m painel estudo-lotacao` em {resultado['gerado_em']}. "
        "Não editar à mão.",
        f"Dias úteis de {p['inicio']} a {p['fim']} ({p['dias_uteis']} dias úteis). "
        f'Rótulo obrigatório: "{ROTULO}". Limites provisórios: Baixa < {LIMITE_MEDIA}; '
        f"Média de {LIMITE_MEDIA} a {LIMITE_ALTA}; Alta > {LIMITE_ALTA} "
        "(embarques por lugar oferecido, por viagem, na hora).",
        "",
        "| Linha | Capacidade média | Hora mais cheia | Índice máximo | Nível máximo "
        "| Horas B/M/A |",
        "|---|---|---|---|---|---|",
    ]
    for linha in resultado["linhas_pedidas"]:
        r = resultado["resumo"].get(linha)
        if not r or not r.get("horas_com_indice"):
            lin.append(f"| {linha} | — | — | — | sem índice | — |")
            continue
        n = r["horas_por_nivel"]
        lin.append(
            f"| {linha} | {r['capacidade_media']} | {r['hora_mais_cheia']}h | "
            f"{r['indice_maximo']} | {r['nivel_maximo']} | "
            f"{n.get('Baixa', 0)}/{n.get('Média', 0)}/{n.get('Alta', 0)} |"
        )
    lin += ["", "## Por hora", ""]
    for linha in resultado["linhas_pedidas"]:
        horas = resultado["linhas"].get(linha) or []
        lin += [f"### Linha {linha}", ""]
        if not horas:
            lin += ["Sem viagens no período.", ""]
            continue
        lin += [
            "| Hora | Embarques/h | Viagens/h | Embarques/viagem | Capacidade | Índice | Nível |",
            "|---|---|---|---|---|---|---|",
        ]
        for h in horas:
            emb = h["embarques_hora"] if h["embarques_hora"] is not None else "—"
            ind = h["indice"] if h["indice"] is not None else "—"
            lin.append(
                f"| {h['hora']}h | {emb} | "
                f"{h['viagens_hora'] or '—'} | {h['embarques_por_viagem'] or '—'} | "
                f"{h['capacidade_media'] or '—'} | {ind} | "
                f"{h['nivel'] or h['motivo_sem_indice']} |"
            )
        lin.append("")
    lin += ["## Meios de pagamento no Jaé (embarques na janela)", ""]
    for linha in resultado["linhas_pedidas"]:
        m = resultado["meios_pagamento"].get(linha)
        if m:
            total = sum(m.values()) or 1
            partes = ", ".join(f"{k}: {v} ({v / total:.2%})" for k, v in m.items())
            lin.append(f"- **{linha}**: {partes}")
    return "\n".join(lin) + "\n"


def executar(base: Path | None = None, consultor=None, linhas: list[str] | None = None) -> dict:
    """Roda o estudo e grava `docs/estudo-lotacao/resultado.json` e `resultado.md`."""
    from datetime import datetime

    base = base or config.RAIZ / "dados" / "historico"
    linhas = linhas or LINHAS_DO_ESTUDO
    jan = janela(base)
    if jan is None:
        raise RuntimeError("Sem dias com viagens aceitas e embarques do Jaé no histórico.")
    inicio, fim = jan
    universo = landing.universo(base)
    codigos_jae = {c: (universo.get(c) or {}).get("codigo_jae") for c in linhas}
    if consultor is None:
        from painel.bigquery import ClienteBigQuery

        consultor = ClienteBigQuery()
    sql = CONSULTA.read_text(encoding="utf-8")
    viagens = consultor.consultar(
        sql, {"inicio": inicio, "fim": fim, "servicos": ",".join(linhas)}
    ).to_pylist()
    emb = embarques_por_hora(base, inicio, fim, codigos_jae)
    por_linha = calcular(emb, viagens)
    cal = landing.calendario(base)
    dias_uteis = sum(1 for i in range(DIAS) if cal.get(inicio + timedelta(days=i)) == "Dia Útil")
    resultado = {
        "gerado_em": datetime.now(UTC).strftime("%Y-%m-%d %H:%M UTC"),
        "rotulo": ROTULO,
        "periodo": {"inicio": inicio.isoformat(), "fim": fim.isoformat(), "dias_uteis": dias_uteis},
        "limites": {"media": LIMITE_MEDIA, "alta": LIMITE_ALTA},
        "linhas_pedidas": linhas,
        "codigos_jae": codigos_jae,
        "linhas": por_linha,
        "resumo": {linha: resumo_da_linha(h) for linha, h in por_linha.items()},
        "meios_pagamento": meios_de_pagamento(base, inicio, fim, codigos_jae),
    }
    PASTA_SAIDA.mkdir(parents=True, exist_ok=True)
    (PASTA_SAIDA / "resultado.json").write_text(
        json.dumps(resultado, ensure_ascii=False, indent=1), encoding="utf-8"
    )
    (PASTA_SAIDA / "resultado.md").write_text(markdown(resultado), encoding="utf-8")
    return resultado

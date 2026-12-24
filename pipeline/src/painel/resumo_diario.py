"""Resumo diário "em off" (Etapa 6, Rodada C, 19/12/2026). NÃO vai para o site.

Um arquivo por dia em `dados/historico/resumos-diarios/AAAA-MM-DD.json`, gerado pelo robô depois
de buscar os dados novos (`python -m painel resumo-diario`). Serve para a equipe acompanhar a
evolução e, no futuro, para o histórico do painel e da newsletter. Junta, com período e fonte em
cada bloco, só números que já estão no histórico oficial:

- as 10 melhores e as 10 piores linhas em quilometragem rodada e em ar-condicionado;
- ar-condicionado da cidade; multas aplicadas (transporte público) nos últimos 7 dias com dado;
- lacres sem baixa (ônibus e registros) e novos no último retrato;
- pico x pós-pico x contrato; indícios de comboio;
- pontos positivos (contagens de linhas que cumpriram 100%);
- desde o polimento da Rodada C: a descrição oficial de cada infração
  (`dados/referencia/infracoes.json`, lida de `rj-smtr.veiculo.infracao`), o resumo do último IQT
  e o subsídio do mês, para o 1º relatório mensal (janeiro de 2027) já sair completo.

A Prefeitura revisa estes dados de 10 a 90 dias para trás: o resumo de um dia é um retrato do que
havia naquele dia, não um número final. Sem dado pessoal (lacres e multas só em totais).
"""

from __future__ import annotations

import json
from collections import Counter
from datetime import date, datetime, timedelta
from pathlib import Path

from painel import config, historico, infracoes, lacracoes, landing

PASTA = "resumos-diarios"
TAMANHO = 10
TAMANHO_IQT = 5
DIAS_MULTAS = 7
DIAS_LACRES_NOVOS = 7
MODOS_TRANSPORTE_PUBLICO = ["ONIBUS", "BRT", "STPL", "COMPLEMENTAR", "ESPECIAL COMPLEMENTA"]
AVISO = (
    "Resumo interno (em off), não publicado. A Prefeitura revisa estes dados de 10 a 90 dias "
    "para trás: os números deste dia podem mudar nas próximas versões."
)
FONTES = {
    "km": "Prefeitura do Rio (SMTR), apuração do subsídio por faixa horária (data.rio / BigQuery)",
    "ar": "Prefeitura do Rio (SMTR), classificação das viagens do subsídio",
    "intervalo": "Prefeitura do Rio (SMTR), viagens registradas e quadro de horários programado",
    "multas": "Prefeitura do Rio (SMTR), autuações por serviço (data.rio / BigQuery)",
    "lacres": "Prefeitura do Rio (SMTR), veículos lacrados (data.rio / BigQuery)",
    "iqt": (
        "Prefeitura do Rio (SMTR), relatórios trimestrais do Índice de Qualidade do Transporte"
    ),
}


def _extremos(ranking: dict | None) -> dict | None:
    """Melhores e piores de um ranking da landing (a `ordem` vem do melhor para o pior)."""
    if not ranking or not ranking.get("ordem"):
        return None
    ordem = ranking["ordem"]
    return {
        "criterio": ranking["criterio"],
        "periodo": ranking["periodo"],
        "linhas_ranqueadas": ranking["linhas_ranqueadas"],
        "colunas": ranking["colunas"],
        "melhores": ordem[:TAMANHO],
        "piores": list(reversed(ordem[-TAMANHO:])),
    }


def multas(base: Path) -> dict | None:
    """Autuações de transporte público nos últimos DIAS_MULTAS dias com dado.

    Cada infração mais comum leva o código e, quando existe na referência oficial
    (`dados/referencia/infracoes.json`, ao lado de `historico/`), a descrição e a norma.
    """
    dias = historico.dias_existentes("autuacoes_servico_dia", base)
    if not dias:
        return None
    fim = dias[-1]
    inicio = fim - timedelta(days=DIAS_MULTAS - 1)
    t = historico.ler_dias("autuacoes_servico_dia", inicio, fim, None, base)
    if t is None or "modo" not in t.column_names:
        return None
    linhas = [r for r in t.to_pylist() if r["modo"] in MODOS_TRANSPORTE_PUBLICO]
    por_modo: Counter = Counter()
    por_infracao: Counter = Counter()
    valor = 0.0
    for r in linhas:
        por_modo[r["modo"]] += r["autuacoes"] or 0
        por_infracao[r["infracao"]] += r["autuacoes"] or 0
        valor += r["valor"] or 0
    return {
        "periodo": landing._periodo(inicio, fim),
        "fonte": FONTES["multas"],
        "autuacoes": sum(por_modo.values()),
        "valor": round(valor, 2),
        "por_modo": dict(sorted(por_modo.items())),
        "infracoes_mais_comuns": _com_descricao(por_infracao.most_common(5), base),
    }


def _com_descricao(contagem: list[tuple[str, int]], base: Path) -> list[dict]:
    """[(código, autuações)] -> [{codigo, autuacoes, descricao, norma}] (None sem referência)."""
    referencia = infracoes.carregar(base.parent / "referencia")
    saida = []
    for codigo, n in contagem:
        item = referencia.get(codigo) or {}
        saida.append(
            {
                "codigo": codigo,
                "autuacoes": n,
                "descricao": item.get("descricao"),
                "norma": item.get("norma"),
            }
        )
    return saida


def iqt(linhas: dict, cidade: dict) -> dict | None:
    """Último IQT: trimestre, média da cidade (ponderada pela km) e as 5 maiores e menores notas."""
    notas = [
        (codigo, r["nota"]["nota"])
        for codigo, r in (linhas.get("linhas") or {}).items()
        if (r.get("nota") or {}).get("nota") is not None
    ]
    if not notas:
        return None
    notas.sort(key=lambda x: (-x[1], x[0]))
    return {
        "trimestre": cidade.get("periodos", {}).get("nota"),
        "fonte": FONTES["iqt"],
        "media_ponderada_km": cidade.get("nota_media_ponderada_km"),
        "linhas_com_nota": len(notas),
        "maiores": [[c, n] for c, n in notas[:TAMANHO_IQT]],
        "menores": [[c, n] for c, n in reversed(notas[-TAMANHO_IQT:])],
    }


def subsidio_do_mes(sub: dict | None) -> dict | None:
    """Subsídio do último mês fechado: totais da cidade, de `subsidio_desempenho` da landing."""
    if not sub or not sub.get("linhas"):
        return None
    ls = list(sub["linhas"].values())
    apuradas = sum(r.get("viagens_apuradas") or 0 for r in ls)
    nao_pagas = sum(r.get("viagens_nao_pagas") or 0 for r in ls)
    return {
        "periodo": sub.get("periodo"),
        "dados_ate": sub.get("dados_ate"),
        "fonte": sub.get("fonte"),
        "linhas": len(ls),
        "valor_apurado": round(sum(r.get("valor_apurado") or 0 for r in ls), 2),
        "viagens_apuradas": apuradas,
        "viagens_nao_pagas": nao_pagas,
        "pct_viagens_nao_pagas": round(nao_pagas / apuradas, 4) if apuradas else None,
    }


def lacres(base: Path) -> dict | None:
    """Lacres sem baixa e novos no último retrato (só totais, sem veículo nem auto de infração).

    `ativos` e `lacres` contam registros da tabela; `onibus_sem_baixa` e `onibus`, ônibus
    diferentes (ver lacracoes.py).
    """
    retratos = historico.retratos("lacres", base)
    t = historico.ultimo_retrato("lacres", base)
    if not retratos or t is None or not t.num_rows:
        return None
    data_retrato = date.fromisoformat(retratos[-1].stem)
    desde = data_retrato - timedelta(days=DIAS_LACRES_NOVOS - 1)
    registros = t.to_pylist()
    ativos = lacracoes.contar_por(
        filter(lacracoes.sem_baixa, registros), lambda r: r["consorcio"] or "(não informado)"
    )
    total = lacracoes.contar(registros)
    novos = lacracoes.contar(
        r for r in registros if r["data_inicio_lacre"] and r["data_inicio_lacre"] >= desde
    )
    return {
        "retrato": data_retrato.isoformat(),
        "fonte": FONTES["lacres"],
        "conta": "ativos e lacres = registros; onibus = ônibus diferentes",
        "ativos": total["registros_sem_baixa"],
        "onibus_sem_baixa": total["onibus_sem_baixa"],
        "ativos_por_consorcio": {c: n["registros"] for c, n in ativos.items()},
        "onibus_sem_baixa_por_consorcio": {c: n["onibus"] for c, n in ativos.items()},
        "novos_nos_ultimos_dias": {
            "dias": DIAS_LACRES_NOVOS,
            "lacres": novos["registros"],
            "onibus": novos["onibus"],
        },
    }


def pontos_positivos(rankings: dict) -> list[dict]:
    """Contagens factuais de linhas que chegaram a 100% (sem adjetivo nem estimativa)."""
    saida = []
    textos = {
        "cumprimento": "linhas rodaram 100% dos quilômetros previstos",
        "ar": "linhas tiveram 100% das viagens com ar-condicionado funcionando",
    }
    for chave, texto in textos.items():
        r = rankings.get(chave)
        if not r:
            continue
        n = sum(1 for linha in r["ordem"] if linha[-1] is not None and linha[-1] >= 1.0)
        if n:
            saida.append({"texto": f"{n} {texto}", "linhas": n, "periodo": r["periodo"]})
    return saida


def montar(base: Path, hoje: date | None = None) -> dict | None:
    """O resumo do dia (data do Rio). Sem linhas no histórico, None."""
    saida = landing.preparar(base)
    if not saida:
        return None
    hoje = hoje or datetime.now(config.FUSO).date()
    rankings = saida["landing/rankings.json"]
    cidade = saida["landing/cidade.json"]
    resumo = {
        "data": hoje.isoformat(),
        "aviso": AVISO,
        "quilometragem": {
            "cidade_pct": cidade.get("km_pct"),
            "fonte": FONTES["km"],
            **(_extremos(rankings.get("cumprimento")) or {}),
        },
        "ar_condicionado": {
            "cidade_pct_com_ar": cidade.get("ar_pct_com_ar"),
            "viagens": cidade.get("ar_viagens"),
            "fonte": FONTES["ar"],
            **(_extremos(rankings.get("ar")) or {}),
        },
        "pico_pos_pico": {
            "periodo": cidade["periodos"].get("intervalo"),
            "fonte": FONTES["intervalo"],
            **(cidade.get("intervalo_faixas") or {}),
        },
        "comboio": {
            "periodo": cidade["periodos"].get("intervalo"),
            "fonte": FONTES["intervalo"],
            **(cidade.get("comboio") or {}),
        },
        "multas": multas(base),
        "lacres": lacres(base),
        "pontos_positivos": pontos_positivos(rankings),
        "iqt": iqt(saida["landing/linhas.json"], cidade),
        "subsidio": subsidio_do_mes(saida.get("landing/subsidio_desempenho.json")),
    }
    return resumo


def gravar(base: Path, hoje: date | None = None) -> Path | None:
    """Grava `dados/historico/resumos-diarios/AAAA-MM-DD.json` (refazer no mesmo dia substitui).

    Sem hora de geração no arquivo: rodar de novo com os mesmos dados não muda nada, e o robô não
    faz commit (nem publica o site) à toa.
    """
    resumo = montar(base, hoje)
    if resumo is None:
        return None
    destino = base / PASTA / f"{resumo['data']}.json"
    destino.parent.mkdir(parents=True, exist_ok=True)
    texto = json.dumps(resumo, ensure_ascii=False, indent=1, sort_keys=False) + "\n"
    destino.write_text(texto, encoding="utf-8")
    return destino

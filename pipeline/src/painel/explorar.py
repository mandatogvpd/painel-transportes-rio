"""Exploração do data lake (rode à mão: Actions → Explorar data lake).

1. Auditoria: tenta ler cada tabela de `rj-smtr` e `datario` (simulação, custo zero) e mostra
   se abre, o tipo, as linhas, a partição e as colunas.
2. Subsídio: o valor total pago por linha só está numa tabela fechada. Aqui se testam fórmulas
   com a tabela pública `viagens_remuneradas` contra um valor oficial do Painel Subsídios da SMTR,
   para saber se é possível reconstruí-lo. Nada disso é gravado no histórico.
"""

from __future__ import annotations

from painel.bigquery import GB

# Datasets que existem mas não aparecem na listagem (a listagem do Google não é completa).
EXTRAS = {"rj-smtr": ("financeiro", "dashboard_subsidio_sppo_v2", "subsidio_v2")}

# Valor oficial do Painel Subsídios (SMTR, Power BI público), visto em 25/11/2026:
# serviço 100, 31/10/2026: 242 viagens apuradas, 3.651,21 km apurados, R$ 7.153,59.
REFERENCIA = {
    "servico": "100",
    "data": "2026-10-31",
    "viagens": 242,
    "km": 3651.21,
    "valor": 7153.59,
}


def _celula(texto: object) -> str:
    return str(texto).replace("|", "/").replace("\n", " ")


def auditoria(cliente) -> list[str]:
    linhas = [
        "## Auditoria de todas as tabelas",
        "",
        "| Tabela | Abre? | Tipo | Linhas | Partição | Leitura (simulada) | Colunas |",
        "|---|---|---|---|---|---|---|",
    ]
    for projeto in ("rj-smtr", "datario"):
        try:
            datasets = cliente.listar_datasets(projeto)
        except Exception as erro:  # noqa: BLE001
            linhas.append(f"| `{projeto}` | ❌ listagem: {_celula(erro)[:120]} | | | | | |")
            datasets = []
        for dataset in sorted(set(datasets) | set(EXTRAS.get(projeto, ()))):
            try:
                tabelas = cliente.listar_tabelas(projeto, dataset)
            except Exception as erro:  # noqa: BLE001
                linhas.append(f"| `{projeto}.{dataset}.*` | ❌ {_celula(erro)[:140]} | | | | | |")
                continue
            for nome, _ in tabelas:
                linhas.append(_linha_tabela(cliente, f"{projeto}.{dataset}.{nome}"))
    return linhas


def _linha_tabela(cliente, tabela: str) -> str:
    try:
        d = cliente.descrever_tabela(tabela)
    except Exception as erro:  # noqa: BLE001
        return f"| `{tabela}` | ❌ {type(erro).__name__} | | | | | |"
    try:
        gb = cliente.estimar(f"SELECT * FROM `{tabela}`", {}) / GB
        leitura = f"✅ {gb:.2f} GB"
    except Exception as erro:  # noqa: BLE001
        leitura = f"❌ {_celula(erro)[:120]}"
    colunas = ", ".join(d["colunas"])
    return (
        f"| `{tabela}` | ✅ | {d['tipo']} | {d['linhas'] or '—'} | {d['particao'] or '—'} | "
        f"{leitura} | {_celula(colunas)} |"
    )


def _tabela_markdown(titulo: str, tabela) -> list[str]:
    dados = tabela.to_pylist()
    if not dados:
        return [f"**{titulo}:** sem linhas", ""]
    cab = list(dados[0].keys())
    saida = [f"**{titulo}**", "", "| " + " | ".join(cab) + " |", "|" + "---|" * len(cab)]
    saida += ["| " + " | ".join(_celula(r[c]) for c in cab) + " |" for r in dados[:60]]
    return [*saida, ""]


def subsidio(cliente) -> list[str]:
    r = REFERENCIA
    linhas = [
        "## Subsídio: dá para reconstruir o valor oficial?",
        "",
        f"Referência oficial (Painel Subsídios, SMTR): serviço {r['servico']} em {r['data']}: "
        f"{r['viagens']} viagens, {r['km']} km, R$ {r['valor']}.",
        "",
    ]
    filtro = f"data = DATE '{r['data']}' AND servico = '{r['servico']}'"
    consultas = {
        "Totais e fórmulas candidatas (viagens_remuneradas)": f"""
            SELECT
              COUNT(*) AS viagens,
              COUNTIF(indicador_viagem_dentro_limite) AS viagens_dentro_limite,
              ROUND(SUM(distancia_planejada), 2) AS km,
              ROUND(SUM(IF(indicador_viagem_dentro_limite, distancia_planejada, 0)), 2)
                AS km_dentro,
              ROUND(SUM(distancia_planejada * subsidio_km), 2) AS f1_km_x_subsidio,
              ROUND(SUM(IF(indicador_viagem_dentro_limite,
                distancia_planejada * subsidio_km, 0)), 2)
                AS f2_so_dentro_limite,
              ROUND(SUM(distancia_planejada * subsidio_km_teto), 2) AS f3_km_x_teto,
              ROUND(SUM(IF(indicador_viagem_dentro_limite, distancia_planejada * subsidio_km,
                distancia_planejada * subsidio_km_teto)), 2) AS f4_dentro_cheio_fora_teto,
              ROUND(SUM(distancia_planejada * subsidio_km) - SUM(valor_glosado_tecnologia), 2)
                AS f5_f1_menos_glosa,
              ROUND(SUM(valor_glosado_tecnologia), 2) AS glosa
            FROM `rj-smtr.dashboard_subsidio_sppo.viagens_remuneradas`
            WHERE {filtro}""",
        "Viagens agrupadas por tipo, tecnologia e valor por km": f"""
            SELECT tipo_viagem, tecnologia_apurada, tecnologia_remunerada, subsidio_km,
              subsidio_km_teto, indicador_viagem_dentro_limite, indicador_penalidade_tecnologia,
              indicador_penalidade_judicial, COUNT(*) AS viagens,
              ROUND(SUM(distancia_planejada), 2) AS km,
              ROUND(SUM(valor_glosado_tecnologia), 2) AS glosa
            FROM `rj-smtr.dashboard_subsidio_sppo.viagens_remuneradas`
            WHERE {filtro}
            GROUP BY 1, 2, 3, 4, 5, 6, 7, 8 ORDER BY viagens DESC""",
        "Faixas horárias do dia (POF)": f"""
            SELECT faixa_horaria_inicio, sentido, viagens_faixa, km_planejada_faixa,
              km_apurada_faixa, pof
            FROM `rj-smtr.subsidio.percentual_operacao_faixa_horaria`
            WHERE {filtro} ORDER BY faixa_horaria_inicio, sentido""",
        "Parâmetros de valor por km vigentes": f"""
            SELECT * FROM `rj-smtr.subsidio.valor_km_tipo_viagem`
            WHERE DATE '{r["data"]}' BETWEEN data_inicio AND IFNULL(data_fim, DATE '2100-01-01')""",
        "Recursos pagos (cobertura)": """
            SELECT MIN(data) AS primeira, MAX(data) AS ultima, COUNT(*) AS linhas,
              ROUND(SUM(valor_pago), 2) AS valor_pago_total
            FROM `rj-smtr.br_rj_riodejaneiro_recursos.recursos_sppo_servico_dia_pago`""",
        "View sumario_dia (cobertura)": """
            SELECT MIN(data) AS primeira, MAX(data) AS ultima
            FROM `rj-smtr.dashboard_subsidio_sppo.sumario_dia`""",
        "View sumario_servico_dia_tipo_sem_glosa (cobertura)": """
            SELECT MIN(data) AS primeira, MAX(data) AS ultima
            FROM `rj-smtr.dashboard_subsidio_sppo.sumario_servico_dia_tipo_sem_glosa`""",
    }
    for titulo, sql in consultas.items():
        try:
            gb = cliente.estimar(sql, {}) / GB
            if gb > 20:
                linhas += [f"**{titulo}:** não rodei (leria {gb:.1f} GB)", ""]
                continue
            linhas += _tabela_markdown(f"{titulo} ({gb:.2f} GB)", cliente.consultar(sql, {}))
        except Exception as erro:  # noqa: BLE001
            linhas += [f"**{titulo}:** ❌ {_celula(erro)[:300]}", ""]
    return linhas

"""Dossiê numérico interno da Etapa 1B (Relatório de achados para a imprensa + Nota Técnica).

Gera `dados-sensiveis/etapa-1b/dossie-imprensa.md` e `.json` (fora do Git) a partir do histórico em
`dados/historico/` (as mesmas contas da landing, em `painel.landing`), do GTFS da SMTR (para dizer
em que região da cidade fica cada linha) e de um cruzamento Jaé x GPS lido no BigQuery e guardado
em `.cache/etapa-1b/`.

Regras: nenhum número digitado; todo indicador traz período, "dados até", fonte, amostra mínima e
limites; nada de placa, cartão ou outro identificador individual (o cruzamento só traz contagens).
Não é publicado no site: é material de trabalho do gabinete, que confere antes de usar.
"""

from __future__ import annotations

import json
import re
import zipfile
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
from pathlib import Path
from statistics import median

import pyarrow.parquet as pq

from painel import config, fontes, historico, infracoes, lacracoes, landing
from painel.mapa import CACHE_GTFS, _escolher_viagens, _ler, _paradas_das_viagens, _versao

PASTA_SAIDA = config.RAIZ / "dados-sensiveis" / "etapa-1b"  # fora do Git (ver .gitignore)
PASTA_CACHE = config.RAIZ / ".cache" / "etapa-1b"
CONSULTAS = Path(__file__).parent / "consultas_estudo"
DIAS_CRUZAMENTO = 14  # janela do Jaé x GPS (custo: ~11 GB no BigQuery)
EMBARQUES_MINIMOS_HORA = 50  # linha-hora "com embarques relevantes" no Jaé
EMBARQUES_MINIMOS_DIA = 500  # linha-dia "com embarques relevantes" no Jaé
TAMANHO = 10
CORTES_IQT = (0.65, 0.80)
MODOS_PUBLICOS = ["ONIBUS", "BRT", "STPL", "COMPLEMENTAR", "ESPECIAL COMPLEMENTA"]
FONTES_GPS = ["conecta", "zirix", "cittati", "sistema_rio", "maxtrack"]

# Região da cidade pela Área de Planejamento (AP) do bairro, no cadastro oficial de bairros do
# data.rio. A Grande Tijuca (região de planejamento 2.2, na AP 2) entra na Zona Norte, como no uso
# comum; a Zona Sul é a região de planejamento 2.1.
REGIOES = ["Centro", "Zona Sul", "Zona Norte", "Barra/Jacarepaguá", "Zona Oeste"]
REGIAO_DA_AP = {"1": "Centro", "3": "Zona Norte", "4": "Barra/Jacarepaguá", "5": "Zona Oeste"}
REGIAO_DA_RP = {"2.1": "Zona Sul", "2.2": "Zona Norte"}

RESSALVA_IQT = (
    "Os marcos contratuais (0,65 e 0,80) e a situação judicial do contrato ainda serão conferidos "
    "pelo gabinete no contrato oficial antes de qualquer publicação. Aqui é só a contagem das "
    "notas."
)

EXPLICACOES_GPS = [
    "Sistema Rio x SPPO: as linhas do Sistema Rio (consórcios GTU e TUSE, Campo Grande e Santa "
    "Cruz) não mandam sinal para as tabelas de GPS do SPPO (conecta e zirix); o sinal delas chega "
    "por outras APIs da SMTR (cittati, conecta do Sistema Rio e maxtrack). Olhar só a tabela do "
    "SPPO "
    "dá a falsa impressão de ônibus rodando sem GPS.",
    "Casamento de código: variantes como SN840 (mesmo itinerário da 840) podem aparecer no GPS com "
    "o código da linha-base; a hora sem sinal na variante pode ter sinal na linha-base.",
    "Validador vinculado a outra linha: o Jaé registra o embarque na linha cadastrada no "
    "validador; "
    "se o ônibus troca de linha sem atualizar o cadastro, o embarque e o GPS ficam em linhas "
    "diferentes.",
    "Atraso de processamento da SMTR: as tabelas de GPS e de viagens válidas são tratadas no dia "
    "seguinte e revistas por até 15 dias; um dia recente pode estar incompleto.",
    "Hora da transação x hora do sinal: o Jaé conta o embarque pela hora da transação; perto da "
    "virada da hora, embarque e sinal caem em horas diferentes.",
    "Falha de transmissão ou equipamento: só se confirma com a SMTR, cruzando o GPS do próprio "
    "validador (`rj-smtr.monitoramento.gps_validador`) e a tabela oficial de transações por viagem "
    "(`rj-smtr.monitoramento.monitoramento_viagem_transacao`). Sem isso, não se afirma que houve "
    "ônibus rodando com GPS desligado.",
]


# ---------------------------------------------------------------- formatação


def _n(v) -> str:
    if v is None:
        return "—"
    if isinstance(v, float) and not v.is_integer():
        return f"{v:,.1f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return f"{int(v):,}".replace(",", ".")


def _pct(v, casas: int = 1) -> str:
    return "—" if v is None else f"{v * 100:.{casas}f}%".replace(".", ",")


def _dec(v, casas: int = 2) -> str:
    return "—" if v is None else f"{v:.{casas}f}".replace(".", ",")


def _reais(v) -> str:
    if v is None:
        return "—"
    return "R$ " + f"{v:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")


def _data_br(texto: str | date | None) -> str:
    if texto is None:
        return "—"
    d = date.fromisoformat(texto) if isinstance(texto, str) else texto
    return d.strftime("%d/%m/%Y")


def _periodo_br(p: dict | None) -> str:
    return f"{_data_br(p['inicio'])} a {_data_br(p['fim'])}" if p else "—"


def _tabela(titulo: str, colunas: list[str], linhas: list[list], nota: str | None = None) -> dict:
    return {"titulo": titulo, "colunas": colunas, "linhas": linhas, "nota": nota}


def _razao(a, b):
    return round(a / b, 4) if b else None


# ---------------------------------------------------------------- região de cada linha

ROTULO_ZONA_NORTE = "Zona Norte (inclui Grande Tijuca / AP 2.2)"


def _rotulo_regiao(regiao: str) -> str:
    """Nome da região nas tabelas agrupadas (a Zona Norte deixa explícito que inclui a AP 2.2)."""
    return ROTULO_ZONA_NORTE if regiao == "Zona Norte" else regiao


def registrar_copia_gtfs(caminho: Path, info: dict) -> dict:
    """Guarda ao lado da cópia do BigQuery quanto ela custou para montar, e repete esse valor
    quando a cópia é reaproveitada (a leitura do dia, então, é só a consulta da versão)."""
    if info.get("fonte") != "bigquery":
        return info
    nota = Path(caminho).with_suffix(".json")
    if info.get("motivo", "").startswith("cópia do BigQuery já guardada") and nota.exists():
        anterior = json.loads(nota.read_text(encoding="utf-8"))
        info["bytes_da_copia"] = anterior.get("bytes_lidos")
        info["copia_montada_em"] = anterior.get("montada_em")
    else:
        info["bytes_da_copia"] = info.get("bytes_lidos")
        info["copia_montada_em"] = date.today().isoformat()
        nota.write_text(
            json.dumps(
                {
                    "bigquery_inicio": info.get("bigquery_inicio"),
                    "bytes_lidos": info.get("bytes_lidos"),
                    "montada_em": info["copia_montada_em"],
                }
            ),
            encoding="utf-8",
        )
    return info


def gtfs_vigente(cliente=None, zip_local: Path = CACHE_GTFS) -> tuple[Path, dict]:
    """GTFS mais novo da SMTR: a mesma escolha do `preparar-mapa` (BigQuery `rj-smtr.gtfs.*`,
    filtrado por `feed_start_date = @feed`), com o ZIP local só como reserva.

    Se a cópia do BigQuery já guardada em `.cache/gtfs-bigquery.zip` for da versão mais nova, ela
    é reaproveitada (só a consulta da data da versão vai ao BigQuery).
    """
    from painel.mapa import CACHE_GTFS_BQ, _inicio_do_zip, escolher_gtfs, ultima_versao_bigquery

    if cliente is not None and CACHE_GTFS_BQ.exists():
        try:
            novo = ultima_versao_bigquery(cliente)
            if novo and novo == _inicio_do_zip(CACHE_GTFS_BQ):
                return CACHE_GTFS_BQ, {
                    "fonte": "bigquery",
                    "bigquery_inicio": novo,
                    "motivo": "cópia do BigQuery já guardada é a versão mais nova",
                }
        except Exception:  # noqa: BLE001 - cai na escolha completa abaixo
            pass
    if not Path(zip_local).exists():
        if cliente is None:
            return zip_local, {"fonte": None, "motivo": "sem ZIP e sem BigQuery"}
        from painel.mapa import gtfs_do_bigquery

        novo = ultima_versao_bigquery(cliente)
        return gtfs_do_bigquery(cliente, novo), {"fonte": "bigquery", "bigquery_inicio": novo}
    return escolher_gtfs(zip_local, cliente)


def regioes_das_linhas(base: Path, gtfs_zip: Path = CACHE_GTFS) -> dict:
    """Região de cada linha: a região onde fica a maior parte dos seus pontos (GTFS da SMTR), com
    cada ponto ligado ao bairro oficial (data.rio) que o contém.
    """
    from shapely import STRtree
    from shapely import wkt as shp_wkt
    from shapely.geometry import Point

    tabela = historico.ultimo_retrato("bairros", base)
    if tabela is None or not Path(gtfs_zip).exists():
        return {"linhas": {}, "metodo": None, "gtfs": None, "nomes": {}}
    poligonos, regiao_do_poligono = [], []
    for r in tabela.to_pylist():
        texto = r.get("geometry_wkt") or r.get("geometria_wkt")
        if not texto:
            continue
        rp, ap = r.get("id_regiao_planejamento"), r.get("id_area_planejamento")
        regiao = REGIAO_DA_RP.get(rp) or REGIAO_DA_AP.get(ap)
        if regiao:
            poligonos.append(shp_wkt.loads(texto))
            regiao_do_poligono.append(regiao)
    arvore = STRtree(poligonos)

    with zipfile.ZipFile(gtfs_zip) as zf:
        versao = _versao(zf)
        rotas_gtfs = list(_ler(zf, "routes.txt"))
        rotas = {r["route_id"]: r["route_short_name"].strip() for r in rotas_gtfs}
        nomes = {
            r["route_short_name"].strip(): (r.get("route_long_name") or "").strip()
            for r in rotas_gtfs
        }
        escolhidas = _escolher_viagens(zf)
        sequencias = _paradas_das_viagens(zf, {v["trip_id"] for v in escolhidas.values()})
        paradas = {
            s["stop_id"]: (float(s["stop_lon"]), float(s["stop_lat"]))
            for s in _ler(zf, "stops.txt")
            if s.get("stop_lat") and s.get("stop_lon")
        }
    pontos_da_linha: dict[str, set] = defaultdict(set)
    for (route_id, _), viagem in escolhidas.items():
        for stop_id in sequencias.get(viagem["trip_id"], []):
            if stop_id in paradas:
                pontos_da_linha[rotas.get(route_id, "")].add(stop_id)
    regiao_do_ponto: dict[str, str | None] = {}

    def achar(stop_id: str) -> str | None:
        if stop_id not in regiao_do_ponto:
            p = Point(paradas[stop_id])
            achado = None
            for i in arvore.query(p):
                if poligonos[i].contains(p):
                    achado = regiao_do_poligono[i]
                    break
            regiao_do_ponto[stop_id] = achado
        return regiao_do_ponto[stop_id]

    saida = {}
    for codigo, pontos in pontos_da_linha.items():
        contagem = Counter(r for r in (achar(s) for s in pontos) if r)
        if not codigo or not contagem:
            continue
        regiao, n = contagem.most_common(1)[0]
        total = sum(contagem.values())
        saida[codigo] = {
            "regiao": regiao,
            "parcela": round(n / total, 4),
            "pontos": total,
            "por_regiao": dict(contagem),
        }
    return {
        "linhas": saida,
        "metodo": (
            "Região onde fica a maior parte dos pontos da linha (os dois sentidos, viagem mais "
            "comum de cada sentido no GTFS da SMTR), com cada ponto ligado ao bairro oficial que o "
            "contém (datario.dados_mestres.bairro). Área de Planejamento 1 = Centro; região 2.1 = "
            "Zona Sul; região 2.2 (Grande Tijuca) e AP 3 = Zona Norte; AP 4 = Barra/Jacarepaguá; "
            "AP 5 = Zona Oeste. Linhas que cruzam regiões ficam na região da maioria dos pontos."
        ),
        "gtfs": versao,
        "nomes": nomes,
    }


# ---------------------------------------------------------------- pauta 1: ar-condicionado


def pauta_ar(base: Path, uni: dict, reg: dict) -> dict:
    tabela, inicio, fim = landing._janela("viagens_tipo_servico_dia", base)
    if tabela is None:
        return {"titulo": "Ar-condicionado", "sem_dado": True}
    cats = ("com_ar", "ar_com_problema", "sem_ar", "outros")
    por_linha: dict[str, Counter] = defaultdict(Counter)
    tipos_outros: Counter = Counter()
    for r in tabela.to_pylist():
        c = landing.categoria_ar(r["tipo_viagem"])
        por_linha[r["servico"]][c] += r["viagens"] or 0
        if c == "outros":
            tipos_outros[r["tipo_viagem"]] += r["viagens"] or 0

    def somar(grupos: dict[str, list[str]]) -> list[list]:
        linhas = []
        for nome, codigos in grupos.items():
            c = Counter()
            for s in codigos:
                c.update(por_linha[s])
            total = sum(c.values())
            if total:
                linhas.append(
                    [nome, len(codigos), _n(total)] + [_pct(_razao(c[k], total)) for k in cats]
                )
        return sorted(linhas, key=lambda x: x[0])

    total = Counter()
    for c in por_linha.values():
        total.update(c)
    viagens = sum(total.values())
    por_consorcio, por_regiao = defaultdict(list), defaultdict(list)
    for s in por_linha:
        por_consorcio[(uni.get(s) or {}).get("consorcio") or "(sem consórcio)"].append(s)
        por_regiao[
            _rotulo_regiao((reg.get(s) or {}).get("regiao") or "(sem região: fora do GTFS)")
        ].append(s)

    elegiveis = []
    for s, c in por_linha.items():
        t = sum(c.values())
        if t >= landing.VIAGENS_MINIMAS_AR:
            elegiveis.append((s, _razao(c["com_ar"], t), t, c))

    def linha(i, s, pct, t, c):
        u = uni.get(s) or {}
        return [
            i,
            s,
            u.get("nome") or "—",
            u.get("consorcio") or "—",
            (reg.get(s) or {}).get("regiao") or "—",
            _n(t),
            _pct(pct),
            _n(c["ar_com_problema"]),
            _n(c["sem_ar"]),
        ]

    piores = sorted(elegiveis, key=lambda x: (x[1], -x[2], x[0]))[:TAMANHO]
    melhores = sorted(elegiveis, key=lambda x: (-x[1], -x[2], x[0]))[:TAMANHO]
    cem = [e for e in elegiveis if e[1] == 1.0]
    col = ["#", "Linha", "Nome", "Consórcio", "Região", "Viagens", "% com ar"]
    col += ["Ar com problema", "Sem ar"]
    col_grupo = ["Grupo", "Linhas", "Viagens", "% com ar", "% ar com problema", "% sem ar"]
    col_grupo += ["% outros"]
    return {
        "titulo": "Ar-condicionado (pauta de início de janeiro)",
        "ficha": {
            "periodo": landing._periodo(inicio, fim),
            "dados_ate": fim.isoformat(),
            "fonte": (
                "Prefeitura do Rio (SMTR), classificação oficial do tipo de viagem do subsídio "
                "(rj-smtr.dashboard_subsidio_sppo.viagens_remuneradas)"
            ),
            "amostra_minima": f"{landing.VIAGENS_MINIMAS_AR} viagens apuradas por linha (ranking)",
            "limites": [
                "Conta viagens, não passageiros. 'Com ar' = 'Licenciado com ar e não autuado'.",
                "'Ar com problema' = viagens com ar no cadastro e autuadas, com ar inoperante ou "
                "autuadas por ar inoperante.",
                "'Outros' = viagens sem classificação de ar (ver tipos no JSON).",
                "Só linhas do subsídio (SPPO). A SMTR revisa o subsídio de 10 a 90 dias para trás.",
            ],
        },
        "numeros": [
            ["Viagens apuradas", _n(viagens)],
            ["Com ar funcionando", _pct(_razao(total["com_ar"], viagens))],
            [
                "Ar com problema (autuado ou inoperante)",
                f"{_n(total['ar_com_problema'])} "
                f"({_pct(_razao(total['ar_com_problema'], viagens))})",
            ],
            ["Sem ar", f"{_n(total['sem_ar'])} ({_pct(_razao(total['sem_ar'], viagens))})"],
            ["Outros", f"{_n(total['outros'])} ({_pct(_razao(total['outros'], viagens))})"],
            ["Linhas com a amostra mínima", _n(len(elegiveis))],
            ["Linhas com 100% das viagens com ar", _n(len(cem))],
        ],
        "tabelas": [
            _tabela("Por consórcio", col_grupo, somar(por_consorcio)),
            _tabela(
                "Por região da cidade",
                col_grupo,
                somar(por_regiao),
                "Região da linha: ver 'Como a região de cada linha foi definida'.",
            ),
            _tabela(
                "As 10 piores linhas",
                col,
                [linha(i, *e) for i, e in enumerate(piores, 1)],
                "Empate no percentual: mais viagens primeiro.",
            ),
            _tabela(
                "As 10 melhores linhas",
                col,
                [linha(i, *e) for i, e in enumerate(melhores, 1)],
                f"{len(cem)} linhas empatam em 100%; a lista mostra as de mais viagens. "
                "Todas no JSON.",
            ),
        ],
        "dados": {
            "linhas_com_100": sorted(e[0] for e in cem),
            "tipos_outros": dict(tipos_outros.most_common()),
        },
    }


# ---------------------------------------------------------------- pauta 2: 10 piores e melhores


def _iqt_trimestres(base: Path) -> list:
    return [pq.read_table(a) for a in sorted((base / "iqt").glob("*.parquet"))]


NOTA_CONSORCIO_IQT = (
    "O relatório do IQT da SMTR agrupa as linhas do Sistema Rio (operadores GTU e TUSE no "
    "cadastro de serviços) dentro do Consórcio Santa Cruz: por isso a mesma linha aparece como "
    "GTU/TUSE no cadastro e como Santa Cruz no IQT (pauta 5)."
)


def _nota_intervalo_curto(melhores: list, recorrentes: set) -> str:
    """Avisa quando as primeiras do 'menor intervalo' são as linhas com indício de comboio."""
    topo = [cod for cod, _ in melhores]
    com = [cod for cod in topo[:2] if cod in recorrentes]
    base = (
        "Atenção: intervalo registrado bem abaixo do programado não é, por si, regularidade. "
        "Pode ser ônibus extra ou ônibus saindo juntos (comboio)."
    )
    if com:
        base += (
            f" As {'duas primeiras' if len(com) == 2 else 'primeira'} desta lista "
            f"({', '.join(com)}) {'são justamente as linhas' if len(com) == 2 else 'é linha'} "
            "com indício recorrente de comboio (pauta 3)."
        )
    outras = [cod for cod in topo[2:] if cod in recorrentes]
    if outras:
        base += f" Também com indício recorrente: {', '.join(outras)}."
    return base + " Para regularidade, use a tabela 'As 10 mais regulares'."


def _desvio_do_previsto(intervalo: dict | None) -> float | None:
    """Média, entre os sentidos, de |registrado ÷ programado − 1| (igual a `desvioDoPrevisto` do
    ranking 'Mais regulares' do /mapa/, em site/src/lib/mapa-rankings.js)."""
    sent = [
        v
        for _, v in _sentidos(intervalo)
        if v.get("registrado_min") is not None and (v.get("planejado_min") or 0) > 0
    ]
    if not sent:
        return None
    return sum(abs(v["registrado_min"] / v["planejado_min"] - 1) for v in sent) / len(sent)


def _tabela_regulares(dados: dict, uni: dict) -> dict:
    linhas = dados["landing/linhas.json"]["linhas"]
    lista = []
    for cod, g in linhas.items():
        iv = g.get("intervalo") or {}
        razao = iv.get("razao")
        desvio = _desvio_do_previsto(iv)
        if razao and razao > 0 and desvio is not None:
            lista.append((desvio, cod, razao))
    lista.sort(key=lambda x: (x[0], x[1]))
    return _tabela(
        "Espera manhã: as 10 mais regulares (mais perto do programado)",
        ["#", "Linha", "Nome", "Consórcio", "Diferença média do programado", "Razão"],
        [
            [
                i,
                cod,
                (uni.get(cod) or {}).get("nome") or "—",
                (uni.get(cod) or {}).get("consorcio") or "—",
                _pct(d, 1),
                _dec(r),
            ]
            for i, (d, cod, r) in enumerate(lista[:TAMANHO], 1)
        ],
        "Mesmo critério do ranking 'Mais regulares' do /mapa/: média, entre ida e volta, de "
        "|registrado ÷ programado − 1| (0% = igual ao programado, para cima ou para baixo). "
        f"Linhas avaliadas: {len(lista)}. Mesma janela e amostra mínima da espera manhã.",
    )


def pauta_rankings(base: Path, dados: dict, uni: dict) -> dict:
    rk = dados["landing/rankings.json"]
    iqt = _iqt_trimestres(base)[-1].to_pylist()
    consorcio_iqt = {r["servico"]: r["consorcio"] for r in iqt}
    recorrentes = {
        x[0] for x in (dados["landing/cidade.json"].get("comboio") or {}).get("linhas", [])
    }
    tri = iqt[0]["trimestre"]
    ordem_iqt = sorted((r["iqt"], r["servico"]) for r in iqt if r["iqt"] is not None)
    criterios = {}
    for chave, r in rk.items():
        lista = [[c, v] for _, c, _, _, v in r["ordem"]]
        criterios[chave] = {
            "titulo": r["titulo"],
            "periodo": _periodo_br(r["periodo"]),
            "criterio": r["criterio"],
            "amostra": r["amostra_minima"],
            "maior_e_melhor": r["maior_e_melhor"],
            "lista": lista,
        }
    criterios["iqt"] = {
        "titulo": "Nota IQT",
        "periodo": tri,
        "criterio": "Índice de Qualidade do Transporte (SMTR), último trimestre publicado.",
        "amostra": "linhas com nota no relatório da SMTR",
        "maior_e_melhor": True,
        "lista": [[c, v] for v, c in sorted(ordem_iqt, key=lambda x: (-x[0], x[1]))],
    }

    def fmt(chave, v):
        if chave == "intervalo":
            return (
                f"{_pct(v - 1, 0)} acima do programado"
                if v >= 1
                else f"{_pct(1 - v, 0)} abaixo do programado"
            )
        return _dec(v) if chave == "iqt" else _pct(v)

    tabelas, piores_por = [], {}
    for chave, c in criterios.items():
        lista = c["lista"]
        melhores, piores = lista[:TAMANHO], lista[::-1][:TAMANHO]
        piores_por[chave] = [x[0] for x in lista[::-1]]
        topo = lista[0][1] if lista else None
        empatados = [x[0] for x in lista if x[1] == topo]

        def montar(sel, chave=chave):
            return [
                [
                    i,
                    cod,
                    (uni.get(cod) or {}).get("nome") or "—",
                    (uni.get(cod) or {}).get("consorcio") or "—",
                    *([consorcio_iqt.get(cod) or "—"] if chave == "iqt" else []),
                    fmt(chave, v),
                ]
                for i, (cod, v) in enumerate(sel, 1)
            ]

        nota = f"Período: {c['periodo']}. Critério: {c['criterio']} Amostra mínima: {c['amostra']}."
        nota += f" Linhas ranqueadas: {len(lista)}."
        if len(empatados) > 1:
            nota += f" {len(empatados)} linhas empatam no primeiro lugar (todas no JSON)."
        col = ["#", "Linha", "Nome", "Consórcio"]
        nota_melhores = None
        if chave == "iqt":
            col = ["#", "Linha", "Nome", "Operador no cadastro", "Consórcio no IQT"]
            nota += " " + NOTA_CONSORCIO_IQT
        if chave == "intervalo":
            nota_melhores = _nota_intervalo_curto(melhores, recorrentes)
        col = [*col, "Valor"]
        tabelas.append(_tabela(f"{c['titulo']}: 10 piores", col, montar(piores), nota))
        tabelas.append(_tabela(f"{c['titulo']}: 10 melhores", col, montar(melhores), nota_melhores))
        if chave == "intervalo":
            tabelas.append(_tabela_regulares(dados, uni))

    nomes = {"cumprimento": "km", "intervalo": "espera manhã", "ar": "ar", "iqt": "IQT"}
    vezes10: Counter = Counter()
    vezes25: Counter = Counter()
    em_quais: dict[str, list[str]] = defaultdict(list)
    for chave, lista in piores_por.items():
        for cod in lista[:TAMANHO]:
            vezes10[cod] += 1
            em_quais[cod].append(nomes[chave])
        for cod in lista[:25]:
            vezes25[cod] += 1
    repetidas = sorted((c for c, n in vezes10.items() if n >= 2), key=lambda c: (-vezes10[c], c))
    largas = sorted((c for c, n in vezes25.items() if n >= 3), key=lambda c: (-vezes25[c], c))
    tabelas.append(
        _tabela(
            "Linhas em mais de uma lista das 10 piores",
            ["Linha", "Nome", "Consórcio", "Listas"],
            [
                [
                    c,
                    (uni.get(c) or {}).get("nome") or "—",
                    (uni.get(c) or {}).get("consorcio") or "—",
                    ", ".join(em_quais[c]),
                ]
                for c in repetidas
            ],
            "Linhas em 3 ou mais das 25 piores de cada critério: "
            + (", ".join(largas) if largas else "nenhuma")
            + ".",
        )
    )
    return {
        "titulo": "As 10 piores e as 10 melhores linhas (visão geral)",
        "ficha": {
            "periodo": "28 dias com dado de cada fonte (km, ar e espera); IQT do último trimestre",
            "dados_ate": {k: c["periodo"] for k, c in criterios.items()},
            "fonte": (
                "SMTR: percentual de operação por faixa horária (km), viagens remuneradas (ar), "
                "serviço planejado + viagens válidas (espera), relatório trimestral do IQT"
            ),
            "amostra_minima": {k: c["amostra"] for k, c in criterios.items()},
            "limites": [
                "Mesmos critérios e janelas dos rankings publicados na plataforma.",
                "Espera: dias úteis, 6h às 8h59, média da ida e da volta; medida pela saída "
                "registrada no terminal, não no ponto.",
                "Empates recebem a mesma posição no site; aqui a ordem de empate é pelo código.",
            ],
        },
        "numeros": [
            [f"Linhas ranqueadas em {c['titulo']}", _n(len(c["lista"]))] for c in criterios.values()
        ]
        + [["Linhas em 2 ou mais listas das 10 piores", _n(len(repetidas))]],
        "tabelas": tabelas,
        "dados": {
            "listas_completas": {k: c["lista"] for k, c in criterios.items()},
            "em_duas_ou_mais_piores_10": repetidas,
            "em_tres_ou_mais_piores_25": largas,
        },
    }


# ---------------------------------------------------------------- pauta 3: comboio


def _sentidos(d: dict | None) -> list[tuple[str, dict]]:
    return [(k, v) for k, v in (d or {}).items() if isinstance(v, dict)]


def pauta_comboio(dados: dict, uni: dict) -> dict:
    cidade = dados["landing/cidade.json"]
    linhas = dados["landing/linhas.json"]["linhas"]
    periodo = dados["landing/linhas.json"]["periodos"]["intervalo"]
    com = cidade.get("comboio") or {"linhas": [], "linhas_avaliadas": 0, "linhas_recorrentes": 0}
    quedas = []
    for cod, g in linhas.items():
        for campo, nome in (("intervalo", "manhã"), ("intervalo_tarde", "tarde")):
            for sentido, v in _sentidos(g.get(campo)):
                razao = v["registrado_min"] / v["planejado_min"]
                if razao < 1:
                    quedas.append((1 - razao, cod, nome, sentido, v))
    quedas.sort(key=lambda x: (-x[0], x[1]))
    rec = [
        [
            c,
            n or "—",
            cons or "—",
            _n(fi),
            _n(fa),
            _pct(p),
        ]
        for c, n, cons, fi, fa, p in com["linhas"]
    ]
    return {
        "titulo": "Possível comboio no pico",
        "ficha": {
            "periodo": periodo and {"inicio": periodo["inicio"], "fim": periodo["fim"]},
            "dados_ate": periodo and periodo["fim"],
            "fonte": (
                "SMTR: serviço planejado por faixa horária (rj-smtr.planejamento."
                "servico_planejado_faixa_horaria) e viagens válidas (rj-smtr.monitoramento."
                "viagem_valida)"
            ),
            "amostra_minima": (
                f"faixa com {landing.COMBOIO_PARTIDAS_MINIMAS} partidas registradas; linha com "
                f"{landing.COMBOIO_FAIXAS_MINIMAS} faixas avaliadas; {landing.INTERVALOS_MINIMOS} "
                "intervalos por sentido para a lista de quedas"
            ),
            "limites": [
                "É indício, não prova, e não atribui causa.",
                "Medido pela SAÍDA registrada do ônibus (início da viagem válida), não pela "
                "passagem no ponto: ônibus que saem juntos podem se espalhar no caminho, e "
                "ônibus que saem espaçados podem se juntar depois.",
                "Indício na faixa: mediana do intervalo registrado ≤ 50% do programado sem sair "
                "mais ônibus que o previsto. Recorrente: em 25% ou mais das faixas avaliadas "
                "(manhã e tarde dos dias úteis, os dois sentidos).",
                "A lista de quedas não exige o mesmo número de saídas: intervalo menor também pode "
                "vir de ônibus extras. Use-a só junto da coluna de comboio.",
            ],
        },
        "numeros": [
            ["Linhas avaliadas no critério de comboio", _n(com["linhas_avaliadas"])],
            ["Linhas com indício recorrente", _n(com["linhas_recorrentes"])],
        ],
        "tabelas": [
            _tabela(
                "Linhas com indício recorrente de comboio",
                ["Linha", "Nome", "Consórcio", "Faixas com indício", "Faixas avaliadas", "Parcela"],
                rec,
            ),
            _tabela(
                "Maior queda do intervalo no pico (registrado abaixo do programado)",
                [
                    "Linha",
                    "Nome",
                    "Pico",
                    "Sentido",
                    "Programado (min)",
                    "Registrado (min)",
                    "Queda",
                    "Indício recorrente?",
                ],
                [
                    [
                        cod,
                        (uni.get(cod) or {}).get("nome") or "—",
                        nome,
                        sentido,
                        _dec(v["planejado_min"], 1),
                        _dec(v["registrado_min"], 1),
                        _pct(q, 0),
                        "sim" if ((linhas[cod].get("comboio") or {}).get("recorrente")) else "não",
                    ]
                    for q, cod, nome, sentido, v in quedas[:15]
                ],
                "Mediana, entre as faixas de pico dos dias úteis, da mediana diária dos "
                "intervalos.",
            ),
        ],
        "dados": {"quedas": [[c, p, s, round(q, 4)] for q, c, p, s, _ in quedas]},
    }


# ---------------------------------------------------------------- pauta 4: pico x pós-pico


def _media_dos_sentidos(d: dict | None) -> tuple[float, float] | None:
    s = _sentidos(d)
    if not s:
        return None
    return (
        sum(v["planejado_min"] for _, v in s) / len(s),
        sum(v["registrado_min"] for _, v in s) / len(s),
    )


def pauta_pos_pico(dados: dict, uni: dict, reg: dict) -> dict:
    linhas = dados["landing/linhas.json"]["linhas"]
    periodo = dados["landing/linhas.json"]["periodos"]["intervalo"]
    faixas = dados["landing/cidade.json"].get("intervalo_faixas") or {}
    campos = {"manhã (6h–9h)": "intervalo", "pós-pico (9h–12h)": "intervalo_pos_pico"}
    campos["tarde (15h–18h)"] = "intervalo_tarde"

    def resumo(codigos: list[str]) -> list:
        saida = []
        for campo in campos.values():
            vals = [m for c in codigos if (m := _media_dos_sentidos(linhas[c].get(campo)))]
            if vals:
                plan = median(v[0] for v in vals)
                regis = median(v[1] for v in vals)
                saida += [len(vals), _dec(plan, 1), _dec(regis, 1), _dec(regis - plan, 1)]
            else:
                saida += [0, "—", "—", "—"]
        return saida

    grupos_reg, grupos_cons = defaultdict(list), defaultdict(list)
    for c, g in linhas.items():
        grupos_reg[_rotulo_regiao((reg.get(c) or {}).get("regiao") or "(sem região)")].append(c)
        grupos_cons[g.get("consorcio") or "(sem consórcio)"].append(c)
    col = ["Grupo"]
    for nome in campos:
        col += [f"{nome}: linhas", "programado", "registrado", "diferença"]
    rotulos = [_rotulo_regiao(r) for r in REGIOES]
    ordem_reg = [r for r in rotulos if r in grupos_reg] + sorted(
        r for r in grupos_reg if r not in rotulos
    )

    saltos = []
    for c, g in linhas.items():
        m, p = (
            _media_dos_sentidos(g.get("intervalo")),
            _media_dos_sentidos(g.get("intervalo_pos_pico")),
        )
        if m and p:
            salto_reg, salto_plan = p[1] - m[1], p[0] - m[0]
            saltos.append((salto_reg - salto_plan, c, m, p, salto_reg, salto_plan))
    saltos.sort(key=lambda x: (-x[0], x[1]))
    cresce = sum(1 for s in saltos if s[4] > 0)
    alem = sum(1 for s in saltos if s[0] > 0)
    razoes = {k: (v or {}).get("razao_mediana") for k, v in (faixas.get("cidade") or {}).items()}
    return {
        "titulo": "Pico x pós-pico (9h–12h) x contrato, por região e por consórcio",
        "ficha": {
            "periodo": periodo and {"inicio": periodo["inicio"], "fim": periodo["fim"]},
            "dados_ate": periodo and periodo["fim"],
            "fonte": "SMTR: serviço planejado por faixa horária e viagens válidas",
            "amostra_minima": f"{landing.INTERVALOS_MINIMOS} intervalos por sentido no período",
            "limites": [
                "Minutos = mediana, entre as linhas do grupo, do intervalo típico de cada linha "
                "(média da ida e da volta). 'Programado' é o contrato (plano da SMTR).",
                "Dias úteis. A SMTR planeja em blocos de 3 horas; os períodos seguem os blocos.",
                "Medido pela saída registrada no terminal, não pela passagem no ponto.",
                "Só entram faixas com pelo menos 2 partidas programadas por hora.",
            ],
        },
        "numeros": [
            ["Razão registrado ÷ programado, mediana da cidade, manhã", _dec(razoes.get("manha"))],
            ["Idem, pós-pico 9h–12h", _dec(razoes.get("pos_pico"))],
            ["Idem, tarde", _dec(razoes.get("tarde"))],
            ["Linhas com manhã e pós-pico medidos", _n(len(saltos))],
            ["Nelas, a espera registrada cresce depois das 9h", _n(cresce)],
            ["Cresce além do que o contrato já prevê", _n(alem)],
        ],
        "tabelas": [
            _tabela(
                "Por região da cidade (minutos)",
                col,
                [[r, *resumo(grupos_reg[r])] for r in ordem_reg]
                + [["Cidade", *resumo(list(linhas))]],
            ),
            _tabela(
                "Por consórcio (minutos)",
                col,
                [[k, *resumo(v)] for k, v in sorted(grupos_cons.items())],
            ),
            _tabela(
                "Linhas em que a espera mais cresce depois das 9h, além do contrato",
                [
                    "Linha",
                    "Nome",
                    "Consórcio",
                    "Região",
                    "Manhã prog.",
                    "Manhã reg.",
                    "Pós prog.",
                    "Pós reg.",
                    "Salto registrado",
                    "Salto programado",
                    "Além do contrato",
                ],
                [
                    [
                        c,
                        (uni.get(c) or {}).get("nome") or "—",
                        (uni.get(c) or {}).get("consorcio") or "—",
                        (reg.get(c) or {}).get("regiao") or "—",
                        _dec(m[0], 1),
                        _dec(m[1], 1),
                        _dec(p[0], 1),
                        _dec(p[1], 1),
                        _dec(sr, 1),
                        _dec(sp, 1),
                        _dec(x, 1),
                    ]
                    for x, c, m, p, sr, sp in saltos[:15]
                ],
                "Minutos. 'Além do contrato' = salto registrado − salto programado.",
            ),
        ],
        "dados": {"razao_mediana_cidade": razoes},
    }


# ---------------------------------------------------------------- pauta 5: IQT


def _frota_e_embarques(base: Path, uni: dict) -> tuple[dict, dict, dict | None]:
    """Média diária de veículos com viagem válida e embarques do Jaé (28 dias), por linha."""
    frota: dict[str, float] = {}
    t, ini, fim = landing._janela("viagens_servico_dia", base)
    if t is not None:
        soma, dias = defaultdict(float), set()
        for r in t.to_pylist():
            soma[r["servico"]] += r.get("veiculos") or 0
            dias.add(r["data"])
        frota = {s: v / len(dias) for s, v in soma.items()}
    emb: dict[str, float] = {}
    tj, _, _ = landing._janela("jae_linha_hora_dia", base, ["modo", "servico_jae", "embarques"])
    if tj is not None:
        por_jae = {d["codigo_jae"]: c for c, d in uni.items() if d["codigo_jae"]}
        for r in tj.to_pylist():
            if r["modo"] == "Ônibus" and r["servico_jae"] in por_jae:
                emb[por_jae[r["servico_jae"]]] = emb.get(por_jae[r["servico_jae"]], 0) + (
                    r["embarques"] or 0
                )
    return frota, emb, (landing._periodo(ini, fim) if ini else None)


def pauta_iqt(base: Path, uni: dict) -> dict:
    tris = _iqt_trimestres(base)
    ultimo = tris[-1].to_pylist()
    tri = ultimo[0]["trimestre"]
    frota, emb, per_frota = _frota_e_embarques(base, uni)
    com_nota = [r for r in ultimo if r["iqt"] is not None]
    km_total = sum(r["km_planejada"] or 0 for r in com_nota)
    fr_total = sum(frota.get(r["servico"], 0) for r in com_nota)
    em_total = sum(emb.get(r["servico"], 0) for r in com_nota)
    cortes = []
    for corte in CORTES_IQT:
        abaixo = [r for r in com_nota if r["iqt"] < corte]
        cortes.append(
            [
                f"abaixo de {_dec(corte)}",
                _n(len(abaixo)),
                _pct(_razao(len(abaixo), len(com_nota))),
                _pct(_razao(sum(r["km_planejada"] or 0 for r in abaixo), km_total)),
                _pct(_razao(sum(frota.get(r["servico"], 0) for r in abaixo), fr_total)),
                _pct(_razao(sum(emb.get(r["servico"], 0) for r in abaixo), em_total)),
            ]
        )
    por_cons: dict[str, list] = defaultdict(list)
    por_cons_oper: dict[tuple[str, str], list] = defaultdict(list)
    for r in com_nota:
        por_cons[r["consorcio"] or "(sem consórcio)"].append(r["iqt"])
        oper = (uni.get(r["servico"]) or {}).get("consorcio_cadastro") or "(fora do cadastro)"
        por_cons_oper[(r["consorcio"] or "(sem consórcio)", oper)].append(r["iqt"])
    evolucao = []
    for t in tris:
        rs = [r for r in t.to_pylist() if r["iqt"] is not None]
        peso = sum(r["km_planejada"] or 0 for r in rs)
        media = sum(r["iqt"] * (r["km_planejada"] or 0) for r in rs) / peso if peso else None
        evolucao.append(
            [
                rs[0]["trimestre"] if rs else "—",
                _n(len(rs)),
                _dec(media),
                _n(sum(r["iqt"] < CORTES_IQT[0] for r in rs)),
                _n(sum(r["iqt"] < CORTES_IQT[1] for r in rs)),
            ]
        )

    def agregados(pasta: str, chave: str):
        arqs = sorted((base / pasta).glob("*.parquet"))
        tabelas = [pq.read_table(a).to_pylist() for a in arqs]
        trims = [t[0]["trimestre"] for t in tabelas if t]
        valores: dict[str, dict] = defaultdict(dict)
        servicos: dict[str, int] = {}
        for t in tabelas:
            for r in t:
                valores[r[chave]][r["trimestre"]] = r["iqt"]
                servicos[r[chave]] = r["n_servicos"]
        return trims, [
            [k, _n(servicos[k]), *[_dec(v.get(t)) for t in trims]]
            for k, v in sorted(valores.items())
        ]

    trims_c, linhas_c = agregados("iqt_consorcio", "consorcio")
    trims_s, linhas_s = agregados("iqt_sociedade", "sociedade")
    return {
        "titulo": "IQT por consórcio e simulação das fases de corte (0,65 e 0,80)",
        "ficha": {
            "periodo": f"trimestres {tris[0].to_pylist()[0]['trimestre']} a {tri}",
            "dados_ate": tri,
            "fonte": (
                "Relatórios trimestrais de resultados do IQT publicados pela SMTR (PDFs lidos "
                "pelo robô, com o arquivo e o hash de origem no histórico); frota: viagens "
                "válidas; embarques: Jaé (rj-smtr.bilhetagem.passageiro_hora)"
            ),
            "amostra_minima": "linhas com nota no relatório; frota e embarques em 28 dias",
            "limites": [
                RESSALVA_IQT,
                "'Abaixo' é estritamente menor que o corte.",
                "Frota = média diária de veículos distintos com viagem válida "
                f"({_periodo_br(per_frota)}); um veículo que roda em duas linhas conta nas duas.",
                "Embarques: só linhas com código casado no Jaé; km planejada vem do próprio IQT.",
                "Média da cidade por trimestre: calculada aqui, ponderada pelo km planejado "
                "(regra da SMTR para consórcios). Notas de consórcio e sociedade: as publicadas.",
                "Agregados por consórcio e sociedade só existem a partir de 2026T1 no histórico; "
                "'—' = a sociedade não aparece no relatório daquele trimestre.",
            ],
        },
        "numeros": [["Linhas com nota no último trimestre", _n(len(com_nota))]]
        + [[f"Linhas {c[0]}", f"{c[1]} ({c[2]})"] for c in cortes],
        "tabelas": [
            _tabela(
                f"Simulação dos cortes no {tri}",
                ["Corte", "Linhas", "% das linhas", "% km planejada", "% frota", "% embarques"],
                cortes,
                RESSALVA_IQT,
            ),
            _tabela(
                "Notas publicadas por consórcio",
                ["Consórcio", "Linhas (último)", *trims_c],
                linhas_c,
            ),
            _tabela(
                "Linhas abaixo dos cortes por consórcio (último trimestre)",
                ["Consórcio", "Linhas", "Abaixo de 0,65", "Abaixo de 0,80", "Menor nota"],
                [
                    [
                        k,
                        _n(len(v)),
                        _n(sum(x < CORTES_IQT[0] for x in v)),
                        _n(sum(x < CORTES_IQT[1] for x in v)),
                        _dec(min(v)),
                    ]
                    for k, v in sorted(por_cons.items())
                ],
                NOTA_CONSORCIO_IQT,
            ),
            _tabela(
                "Abaixo dos cortes: consórcio no IQT x operador no cadastro (último trimestre)",
                [
                    "Consórcio no IQT",
                    "Operador no cadastro",
                    "Linhas",
                    "Abaixo de 0,65",
                    "Abaixo de 0,80",
                ],
                [
                    [
                        ci,
                        oc,
                        _n(len(v)),
                        _n(sum(x < CORTES_IQT[0] for x in v)),
                        _n(sum(x < CORTES_IQT[1] for x in v)),
                    ]
                    for (ci, oc), v in sorted(por_cons_oper.items())
                ],
                "Liga as duas leituras: a pauta 2 mostra o operador do cadastro de serviços "
                "(GTU, TUSE...), a pauta 5 o consórcio do relatório do IQT.",
            ),
            _tabela(
                "Notas publicadas por sociedade consorciada",
                ["Sociedade", "Linhas (último)", *trims_s],
                linhas_s,
            ),
            _tabela(
                "Evolução por trimestre (todas as linhas)",
                ["Trimestre", "Linhas", "Média ponderada (km)", "Abaixo de 0,65", "Abaixo de 0,80"],
                evolucao,
            ),
        ],
    }


# ---------------------------------------------------------------- pauta 6: multas


CODIGOS_VISTORIA = ("07.I", "4.1", "020.IX", "015.V")  # falta de vistoria (pedido do gabinete)


def pauta_multas(base: Path, uni: dict) -> dict:
    dias = historico.dias_existentes("autuacoes_servico_dia", base)
    fim = dias[-1]
    inicio_ano = date(fim.year, 1, 1)
    t = historico.ler_dias("autuacoes_servico_dia", inicio_ano, fim, None, base).to_pylist()
    publicos = [r for r in t if r.get("modo") in MODOS_PUBLICOS]
    sem_modo = sum(r["autuacoes"] or 0 for r in t if r.get("modo") is None)
    ref = infracoes.carregar(base.parent / "referencia")
    janelas = {"30 dias": fim - timedelta(days=29), str(fim.year): inicio_ano}
    tabelas, numeros = [], []
    for nome, ini in janelas.items():
        rs = [r for r in publicos if r["data"] >= ini]
        total = sum(r["autuacoes"] or 0 for r in rs)
        valor = sum(r["valor"] or 0 for r in rs)
        numeros += [
            [f"Autuações ({nome}: {_data_br(ini)} a {_data_br(fim)})", _n(total)],
            [f"Valor das autuações ({nome})", _reais(valor)],
        ]
        por_inf: dict[str, list] = defaultdict(lambda: [0, 0.0])
        por_modo: dict[str, list] = defaultdict(lambda: [0, 0.0])
        por_serv: dict[tuple, list] = defaultdict(lambda: [0, 0.0])
        for r in rs:
            for d, k in ((por_inf, r["infracao"]), (por_modo, r["modo"])):
                d[k][0] += r["autuacoes"] or 0
                d[k][1] += r["valor"] or 0
            por_serv[(r["modo"], r["servico"])][0] += r["autuacoes"] or 0
            por_serv[(r["modo"], r["servico"])][1] += r["valor"] or 0
        top = sorted(por_inf.items(), key=lambda x: (-x[1][0], x[0]))[:15]
        tabelas.append(
            _tabela(
                f"Tipos de infração mais frequentes ({nome})",
                ["Código", "Descrição oficial", "Norma", "Autuações", "Valor", "% das autuações"],
                [
                    [
                        cod,
                        (ref.get(cod) or {}).get("descricao") or "(sem descrição na referência)",
                        (ref.get(cod) or {}).get("norma") or "—",
                        _n(n),
                        _reais(v),
                        _pct(_razao(n, total)),
                    ]
                    for cod, (n, v) in top
                ],
            )
        )
        tabelas.append(
            _tabela(
                f"Por modo ({nome})",
                ["Modo", "Autuações", "Valor", "%"],
                [
                    [m, _n(n), _reais(v), _pct(_razao(n, total))]
                    for m, (n, v) in sorted(por_modo.items(), key=lambda x: -x[1][0])
                ],
            )
        )
        sem_linha = sum(n for (_, s), (n, _) in por_serv.items() if s == landing.SEM_INFORMACAO)
        tabelas.append(
            _tabela(
                f"Linhas mais autuadas ({nome})",
                ["Modo", "Linha", "Nome", "Autuações", "Valor"],
                [
                    [m, s, (uni.get(s) or {}).get("nome") or "—", _n(n), _reais(v)]
                    for (m, s), (n, v) in sorted(por_serv.items(), key=lambda x: -x[1][0])
                    if s != landing.SEM_INFORMACAO
                ][:TAMANHO],
                f"Autuações sem linha informada: {_n(sem_linha)} "
                f"({_pct(_razao(sem_linha, total))}); quebra por modo na tabela seguinte.",
            )
        )
        sem_por_modo = Counter()
        tot_por_modo = Counter()
        for (m, srv), (n, _) in por_serv.items():
            tot_por_modo[m] += n
            if srv == landing.SEM_INFORMACAO:
                sem_por_modo[m] += n
        tabelas.append(
            _tabela(
                f"Autuações sem linha informada, por modo ({nome})",
                [
                    "Modo",
                    "Sem linha",
                    "% das sem linha",
                    "Autuações do modo",
                    "% do modo sem linha",
                ],
                [
                    [
                        m,
                        _n(n),
                        _pct(_razao(n, sem_linha)),
                        _n(tot_por_modo[m]),
                        _pct(_razao(n, tot_por_modo[m])),
                    ]
                    for m, n in sorted(sem_por_modo.items(), key=lambda x: (-x[1], x[0]))
                ],
                "Linha 'sem informação' no registro oficial da autuação.",
            )
        )
        vist = [(cod, *por_inf[cod]) for cod in CODIGOS_VISTORIA if cod in por_inf]
        n_vist = sum(x[1] for x in vist)
        tabelas.append(
            _tabela(
                f"Falta de vistoria: códigos agrupados ({nome})",
                ["Código", "Descrição oficial", "Autuações", "Valor", "% das autuações"],
                [
                    [
                        cod,
                        (ref.get(cod) or {}).get("descricao") or "(sem descrição na referência)",
                        _n(n),
                        _reais(v),
                        _pct(_razao(n, total)),
                    ]
                    for cod, n, v in vist
                ]
                + [
                    [
                        "Total",
                        "falta de vistoria (soma dos códigos acima)",
                        _n(n_vist),
                        _reais(sum(x[2] for x in vist)),
                        _pct(_razao(n_vist, total)),
                    ]
                ],
                "Agrupamento pedido pelo gabinete: " + ", ".join(CODIGOS_VISTORIA) + ". São "
                "códigos de normas diferentes para o mesmo fato; conferir a redação oficial de "
                "cada um antes de somar em texto público.",
            )
        )
        numeros.append(
            [
                f"Falta de vistoria, códigos agrupados ({nome})",
                f"{_n(n_vist)} ({_pct(_razao(n_vist, total))})",
            ]
        )
        numeros.append(
            [
                f"Sem linha informada, só ônibus ({nome})",
                f"{_n(sem_por_modo.get('ONIBUS', 0))} "
                f"de {_n(tot_por_modo.get('ONIBUS', 0))} autuações de ônibus "
                f"({_pct(_razao(sem_por_modo.get('ONIBUS', 0), tot_por_modo.get('ONIBUS', 0)))})",
            ]
        )
    lacres = historico.retratos("lacres", base)
    ret = historico.ultimo_retrato("lacres", base)
    if ret is not None and lacres:
        rs = ret.to_pylist()
        data_ret = date.fromisoformat(lacres[-1].stem)
        ativos = [r for r in rs if lacracoes.sem_baixa(r)]
        conta = lacracoes.contar(rs)
        recentes = [
            r
            for r in rs
            if r["data_inicio_lacre"] and r["data_inicio_lacre"] >= data_ret - timedelta(days=29)
        ]
        numeros += [
            [f"Registros de lacre no retrato de {_data_br(data_ret)}", _n(len(rs))],
            ["Ônibus com lacre sem baixa (sem data de fim)", _n(conta["onibus_sem_baixa"])],
            ["Registros de lacre sem baixa", _n(conta["registros_sem_baixa"])],
            ["Registros de lacre iniciados nos 30 dias até o retrato", _n(len(recentes))],
        ]
        por_c = lacracoes.contar_por(ativos, lambda r: r["consorcio"] or "—")
        tabelas.append(
            _tabela(
                "Lacres sem baixa por consórcio",
                ["Consórcio", "Ônibus", "Registros"],
                [
                    [c, _n(n["onibus"]), _n(n["registros"])]
                    for c, n in sorted(por_c.items(), key=lambda x: -x[1]["onibus"])
                ],
                "Só contagens: nenhum veículo é identificado neste dossiê. Um ônibus pode ter "
                "vários registros. O registro pode estar sem baixa, então isto não prova que o "
                "ônibus siga lacrado nem que rode lacrado.",
            )
        )
    return {
        "titulo": "Tipos de multa mais comuns (e linhas, modos e lacres)",
        "ficha": {
            "periodo": landing._periodo(inicio_ano, fim),
            "dados_ate": fim.isoformat(),
            "fonte": (
                "SMTR: autuações disciplinares (rj-smtr.monitoramento.autuacao_disciplinar_"
                "historico); descrição oficial dos códigos: rj-smtr.veiculo.infracao (texto mais "
                "frequente de cada código, dados/referencia/infracoes.json); lacres: rj-smtr."
                "monitoramento.veiculo_fiscalizacao_lacre"
            ),
            "amostra_minima": "todas as autuações dos modos de transporte público",
            "limites": [
                "Só transporte público (ônibus, BRT, vans STPL, complementar e especial "
                "complementar); táxi, frete e escolar ficam de fora.",
                f"Autuações sem modo informado ficam de fora ({sem_modo} no ano).",
                "'Valor' é o valor das autuações registradas, não o valor pago.",
                "A SMTR revisa as autuações por até 90 dias: o fim da janela ainda pode mudar.",
                "Um código pode ter redação diferente conforme o decreto (ver 'variantes' na "
                "referência).",
            ],
        },
        "numeros": numeros,
        "tabelas": tabelas,
    }


# ---------------------------------------------------------------- pauta 7: Jaé x GPS


def executar_cruzamento(cliente, fim: date, dias: int = DIAS_CRUZAMENTO) -> Path:
    """Roda as duas consultas do cruzamento (estimativa antes, como sempre) e guarda o resultado e
    os bytes lidos em `.cache/etapa-1b/`."""
    inicio = fim - timedelta(days=dias - 1)
    parametros = {"inicio": inicio, "fim": fim}
    PASTA_CACHE.mkdir(parents=True, exist_ok=True)
    meta = {"inicio": inicio.isoformat(), "fim": fim.isoformat(), "consultas": []}
    for nome in ("jae_gps_cruzamento", "jae_gps_sistema_rio"):
        sql = (CONSULTAS / f"{nome}.sql").read_text(encoding="utf-8")
        estimado = cliente.estimar(sql, parametros)
        antes = cliente.bytes_lidos
        tabela = cliente.consultar(sql, parametros)
        pq.write_table(tabela, PASTA_CACHE / f"{nome}.parquet")
        meta["consultas"].append(
            {
                "consulta": f"consultas_estudo/{nome}.sql",
                "bytes_processados": estimado,
                "bytes_faturados_nesta_execucao": cliente.bytes_lidos - antes,
                "linhas": tabela.num_rows,
            }
        )
    meta["executado_em"] = datetime.now().isoformat(timespec="seconds")
    destino = PASTA_CACHE / "cruzamento.json"
    destino.write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding="utf-8")
    return destino


def _base_da_variante(codigo: str) -> str | None:
    m = re.match(r"^S[NVPA-Z]?([0-9]+)$", codigo)
    return m.group(1) if m and not codigo.isdigit() else None


def _codigos_jae(uni: dict) -> dict[str, str]:
    """Código do Jaé -> linha. No Jaé, as linhas do Sistema Rio levam um "R" no fim (809 vira
    809R), mas alguns embarques aparecem também sem o "R". Como no site (`landing.apelidos_jae`),
    as linhas do Sistema Rio casam com os dois códigos, e os embarques de ambos são somados."""
    mapa: dict[str, str] = {}
    for c, d in uni.items():
        if d.get("codigo_jae"):
            mapa.setdefault(d["codigo_jae"], c)
    for c, d in uni.items():
        if d.get("sistema") == "RIO":
            for cj in (c, f"{c}R"):
                mapa.setdefault(cj, c)
    return mapa


def pauta_jae_gps(uni: dict) -> dict:
    meta_arq = PASTA_CACHE / "cruzamento.json"
    if not meta_arq.exists():
        return {
            "titulo": "Jaé x GPS",
            "sem_dado": True,
            "aviso": "Rode `python -m painel dossie --cruzamento` para ler o BigQuery.",
        }
    meta = json.loads(meta_arq.read_text(encoding="utf-8"))
    principal = pq.read_table(PASTA_CACHE / "jae_gps_cruzamento.parquet").to_pylist()
    extra = pq.read_table(PASTA_CACHE / "jae_gps_sistema_rio.parquet").to_pylist()
    jae, sinal, conecta_op, viagens = {}, Counter(), Counter(), {}
    for r in principal:
        if r["lado"] == "jae":
            jae[(r["data"], r["hora"], r["codigo"])] = r["embarques"] or 0
        elif r["lado"] == "gps":
            k = (r["data"], r["hora"], r["codigo"])
            sinal[k] += (r["conecta_qualquer"] or 0) + (r["zirix_qualquer"] or 0)
            conecta_op[k] += r["conecta_em_operacao"] or 0
        else:
            viagens[(r["data"], r["codigo"])] = r["viagens_validas"] or 0
    for r in extra:
        k = (r["data"], r["hora"], r["codigo"])
        sinal[k] += sum(r[f"{f}_qualquer"] or 0 for f in ("cittati", "sistema_rio", "maxtrack"))

    por_jae = _codigos_jae(uni)
    nao_casados: Counter = Counter()
    horas = sem_spo = sem_todas = 0
    variante = 0
    zero_por: dict[str, list] = defaultdict(lambda: [0, 0])
    emb_dia: dict[tuple, int] = defaultdict(int)
    emb_hora: Counter = Counter()
    for (d, h, cj), e in jae.items():
        s = por_jae.get(cj)
        if s is None:
            nao_casados[cj] += e
            continue
        emb_hora[(d, h, s)] += e  # Sistema Rio: soma "809" e "809R" na mesma linha
    for (d, h, s), e in emb_hora.items():
        emb_dia[(d, s)] += e
        if e < EMBARQUES_MINIMOS_HORA:
            continue
        horas += 1
        if not conecta_op[(d, h, s)]:
            sem_spo += 1
        if sinal[(d, h, s)]:
            continue
        b = _base_da_variante(s)
        if b and sinal[(d, h, b)]:
            variante += 1
            continue
        sem_todas += 1
        zero_por[s][0] += 1
        zero_por[s][1] += e
    dias_sem_viagem = [
        (d, s, e)
        for (d, s), e in emb_dia.items()
        if e >= EMBARQUES_MINIMOS_DIA and not viagens.get((d, s))
    ]
    gb = sum(c["bytes_processados"] for c in meta["consultas"]) / 1024**3
    sistema = Counter()
    for s, (n, _) in zero_por.items():
        sistema[(uni.get(s) or {}).get("sistema") or "—"] += n
    return {
        "titulo": "Está rodando com o GPS desligado? (cruzamento Jaé x GPS)",
        "ficha": {
            "periodo": {"inicio": meta["inicio"], "fim": meta["fim"]},
            "dados_ate": meta["fim"],
            "fonte": (
                "BigQuery da SMTR: rj-smtr.bilhetagem.passageiro_hora (embarques), "
                "rj-smtr.monitoramento.gps_onibus_conecta, gps_onibus_zirix, gps_onibus_cittati, "
                "gps_v2_onibus_conecta_sistema_rio e gps_v2_onibus_maxtrack (sinal), "
                "rj-smtr.monitoramento.viagem_valida (viagens)"
            ),
            "amostra_minima": (
                f"linha-hora com {EMBARQUES_MINIMOS_HORA} embarques ou mais; linha-dia com "
                f"{EMBARQUES_MINIMOS_DIA} ou mais"
            ),
            "limites": [
                f"Consultas no BigQuery: {_dec(gb)} GB processados ("
                + "; ".join(
                    f"{c['consulta']}: {_dec(c['bytes_processados'] / 1024**3)} GB"
                    for c in meta["consultas"]
                )
                + f"). Executado em {meta['executado_em'][:10]}.",
                "Sinal = pelo menos um veículo com posição na hora, em qualquer situação "
                "(em operação, garagem ou fora do trajeto), em qualquer das 5 fontes.",
                "Só contagens: o id do veículo fica dentro da consulta, nada de cartão ou cliente.",
                "Linhas do Jaé sem código casado no cadastro (executivos e outras) ficam de fora "
                "(ver JSON).",
                "Sistema Rio: os embarques que o Jaé registra com e sem o 'R' final (809R e 809) "
                "são somados na mesma linha.",
                "Janela fechada no último dia com viagens válidas já processadas.",
            ],
        },
        "numeros": [
            ["Linha-horas com embarques relevantes", _n(horas)],
            [
                "Sem ônibus 'em operação' na tabela de GPS do SPPO (conecta), só ela",
                f"{_n(sem_spo)} ({_pct(_razao(sem_spo, horas), 2)})",
            ],
            ["Com sinal só sob o código da linha-base (variante)", _n(variante)],
            [
                "Sem sinal em nenhuma das 5 fontes de GPS",
                f"{_n(sem_todas)} ({_pct(sem_todas / horas if horas else None, 3)})",
            ],
            ["Linhas com ao menos uma dessas horas", _n(len(zero_por))],
            ["Dessas horas, no Sistema Rio", _n(sistema.get("RIO", 0))],
            ["Dessas horas, no SPPO", _n(sistema.get("SPPO", 0))],
            ["Linha-dias com embarques relevantes e zero viagem válida", _n(len(dias_sem_viagem))],
        ],
        "tabelas": [
            _tabela(
                "Linhas com horas de embarque e nenhum sinal nas 5 fontes",
                ["Linha", "Nome", "Sistema", "Consórcio", "Horas", "Embarques nessas horas"],
                [
                    [
                        s,
                        (uni.get(s) or {}).get("nome") or "—",
                        (uni.get(s) or {}).get("sistema") or "—",
                        (uni.get(s) or {}).get("consorcio") or "—",
                        _n(n),
                        _n(e),
                    ]
                    for s, (n, e) in sorted(zero_por.items(), key=lambda x: (-x[1][0], x[0]))
                ],
                "Não é prova de GPS desligado: ver as explicações técnicas a checar.",
            ),
            _tabela(
                "Linha-dias com embarques relevantes e nenhuma viagem válida",
                ["Data", "Linha", "Nome", "Embarques no dia"],
                [
                    [_data_br(d), s, (uni.get(s) or {}).get("nome") or "—", _n(e)]
                    for d, s, e in sorted(dias_sem_viagem, key=lambda x: (-x[2], x[0]))[:20]
                ],
            ),
        ],
        "explicacoes": EXPLICACOES_GPS,
        "dados": {
            "codigos_jae_nao_casados": dict(nao_casados.most_common(30)),
            "consultas": meta["consultas"],
            "gb_processados": round(gb, 3),
        },
    }


# ---------------------------------------------------------------- pauta 8: pontos positivos


def pauta_positivos(base: Path, dados: dict, uni: dict) -> dict:
    linhas = dados["landing/linhas.json"]["linhas"]
    periodos = dados["landing/linhas.json"]["periodos"]
    km100 = sorted(c for c, g in linhas.items() if (g.get("km") or {}).get("pct") == 1.0)
    ar100 = sorted(c for c, g in linhas.items() if (g.get("ar") or {}).get("pct_com_ar") == 1.0)
    ambos = sorted(set(km100) & set(ar100))
    tris = _iqt_trimestres(base)
    ult = {r["servico"]: r for r in tris[-1].to_pylist() if r["iqt"] is not None}
    ant = {r["servico"]: r for r in tris[-2].to_pylist() if r["iqt"] is not None}
    melhores = sorted(ult.values(), key=lambda r: (-r["iqt"], r["servico"]))[:TAMANHO]
    altas = sorted(
        ((ult[s]["iqt"] - ant[s]["iqt"], s) for s in ult if s in ant), key=lambda x: (-x[0], x[1])
    )
    tabelas_bq = sorted(
        {t for f in fontes.FONTES for t in f.tabelas_origem if t.startswith("rj-smtr.")}
    )
    abertura = [
        f"Data lake da SMTR no BigQuery (projeto público rj-smtr): este projeto lê "
        f"{len(tabelas_bq)} tabelas dele nas fontes cadastradas (lista no JSON), com histórico "
        "diário desde 01/10/2024, por SQL.",
        "GTFS-RT (posição dos ônibus e do BRT a cada ~30 s): dados.mobilidade.rio, licença CC BY "
        "4.0 "
        "segundo o catálogo data.rio (beta).",
        "API Centralizada its.mobilidade.rio (ônibus, BRT e VLT), documentada em /docs, beta.",
        "GTFS estático da SMTR (ônibus e BRT), também no data lake (rj-smtr.gtfs).",
        "Base de bairros e camadas de transporte da Prefeitura (data.rio e pgeo3).",
        "Fonte das afirmações: docs/FONTES.md e docs/PLANO-MAPA-AO-VIVO.md (testes de 01 e "
        "08/12/2026).",
    ]
    return {
        "titulo": "Pontos positivos",
        "ficha": {
            "periodo": {k: v for k, v in periodos.items() if k in ("km", "ar", "nota")},
            "dados_ate": {k: v for k, v in periodos.items() if k in ("km", "ar", "nota")},
            "fonte": "As mesmas das pautas 1, 2 e 5",
            "amostra_minima": "a mesma dos rankings (14 dias com dado; 100 viagens)",
            "limites": [
                "100% de km = toda faixa horária rodou o planejado (o que passa de 100% não "
                "conta).",
                "Evolução: só a variação da nota IQT entre os dois últimos trimestres publicados.",
            ],
        },
        "numeros": [
            ["Linhas com 100% da quilometragem", _n(len(km100))],
            ["Linhas com 100% das viagens com ar", _n(len(ar100))],
            ["Linhas com as duas coisas", _n(len(ambos))],
            [
                f"Linhas que subiram a nota IQT de {tris[-2].to_pylist()[0]['trimestre']} para "
                f"{tris[-1].to_pylist()[0]['trimestre']}",
                _n(sum(1 for d, _ in altas if d > 0)),
            ],
        ],
        "tabelas": [
            _tabela(
                "Linhas com 100% de km e 100% de ar",
                ["Linha", "Nome", "Consórcio"],
                [
                    [
                        c,
                        (uni.get(c) or {}).get("nome") or "—",
                        (uni.get(c) or {}).get("consorcio") or "—",
                    ]
                    for c in ambos
                ],
            ),
            _tabela(
                "Melhores notas IQT",
                ["Linha", "Nome", "Consórcio", "Nota"],
                [
                    [
                        r["servico"],
                        (uni.get(r["servico"]) or {}).get("nome") or "—",
                        r["consorcio"] or "—",
                        _dec(r["iqt"]),
                    ]
                    for r in melhores
                ],
            ),
            _tabela(
                "Maiores altas da nota IQT",
                ["Linha", "Nome", "Anterior", "Último", "Alta"],
                [
                    [
                        s,
                        (uni.get(s) or {}).get("nome") or "—",
                        _dec(ant[s]["iqt"]),
                        _dec(ult[s]["iqt"]),
                        _dec(d),
                    ]
                    for d, s in altas[:TAMANHO]
                ],
            ),
        ],
        "abertura_de_dados": abertura,
        "dados": {"km_100": km100, "ar_100": ar100, "tabelas_bigquery": tabelas_bq},
    }


# ---------------------------------------------------------------- montagem


def gerar(
    base: Path | None = None, gtfs_zip: Path = CACHE_GTFS, gtfs_info: dict | None = None
) -> dict:
    base = base or config.HISTORICO
    dados = landing.preparar(base)
    # Cópia com o nome do cadastro (e o consórcio do IQT) para as linhas que só aparecem no IQT.
    uni = {c: dict(v) for c, v in dados["landing/linhas.json"]["linhas"].items()}
    for d in uni.values():
        d["consorcio_cadastro"] = d.get("consorcio")  # viagens válidas/subsídio (GTU, TUSE...)
    consorcio_iqt = {r["servico"]: r["consorcio"] for r in _iqt_trimestres(base)[-1].to_pylist()}
    for cod, nome in landing._nomes(base).items():
        uni.setdefault(cod, {"codigo": cod, "nome": nome, "consorcio": consorcio_iqt.get(cod)})
    for cod, cons in consorcio_iqt.items():
        uni.setdefault(cod, {"codigo": cod, "nome": None, "consorcio": cons})
    for d in uni.values():
        d.setdefault("sistema", None)
        d.setdefault("codigo_jae", None)
    reg = regioes_das_linhas(base, gtfs_zip)
    r = reg["linhas"]
    for cod, nome in (reg.get("nomes") or {}).items():
        if cod in uni and not uni[cod].get("nome") and nome:
            uni[cod]["nome"] = nome
            uni[cod]["nome_fonte"] = "GTFS vigente"
    # Reserva: nome numa versão antiga do GTFS (ZIP local), sempre com a versão no texto.
    if Path(gtfs_zip) != Path(CACHE_GTFS) and Path(CACHE_GTFS).exists():
        with zipfile.ZipFile(CACHE_GTFS) as zf:
            antiga = _md_valor(_versao(zf).get("inicio"))
            for rota in _ler(zf, "routes.txt"):
                cod = rota["route_short_name"].strip()
                nome = (rota.get("route_long_name") or "").strip()
                if cod in uni and not uni[cod].get("nome") and nome:
                    uni[cod]["nome"] = f"{nome} (nome no GTFS de {antiga})"
                    uni[cod]["nome_fonte"] = f"GTFS de {antiga}"
    sem_nome = sorted(c for c, v in uni.items() if not v.get("nome") and c in consorcio_iqt)
    monitoradas = dados["landing/linhas.json"]["linhas"]
    contagem = Counter(v["regiao"] for c, v in r.items() if c in monitoradas)
    return {
        "titulo": "Dossiê numérico interno da Etapa 1B",
        "gerado_em": date.today().isoformat(),
        "aviso": (
            "Material interno de trabalho, não publicado. Todo número sai do histórico oficial "
            "e deve ser conferido pelo gabinete antes de ir para a imprensa."
        ),
        "regioes": {
            "metodo": reg["metodo"],
            "gtfs": reg["gtfs"],
            "gtfs_fonte": gtfs_info or {"fonte": "zip"},
            "linhas_por_regiao": dict(contagem),
            "linhas_sem_regiao": len([c for c in monitoradas if c not in r]),
            "codigos_sem_regiao": sorted(c for c in monitoradas if c not in r),
            "linhas_do_iqt_sem_nome": sem_nome,
            "por_linha": r,
        },
        "pautas": {
            "1_ar_condicionado": pauta_ar(base, uni, r),
            "2_piores_e_melhores": pauta_rankings(base, dados, uni),
            "3_comboio": pauta_comboio(dados, uni),
            "4_pico_pos_pico": pauta_pos_pico(dados, uni, r),
            "5_iqt": pauta_iqt(base, uni),
            "6_multas": pauta_multas(base, uni),
            "7_jae_gps": pauta_jae_gps(uni),
            "8_positivos": pauta_positivos(base, dados, uni),
        },
    }


def _md_fonte_gtfs(r: dict) -> str:
    info = r.get("gtfs_fonte") or {}
    versao = (r.get("gtfs") or {}).get("inicio")
    if info.get("fonte") == "bigquery":
        texto = (
            "GTFS estático da SMTR lido do BigQuery (rj-smtr.gtfs.*, filtrado por "
            f"feed_start_date = {_md_valor(versao)}), a versão mais nova, a mesma escolha do "
            "preparar-mapa"
        )
    else:
        texto = (
            "GTFS estático da SMTR (cópia local de .cache/gtfs-smtr.zip, versão "
            f"{_md_valor(versao)}); motivo: {info.get('motivo') or 'BigQuery não consultado'}"
        )
    if info.get("bytes_da_copia") is not None:
        texto += (
            f"; montar a cópia leu {_dec(info['bytes_da_copia'] / 1024**2, 1)} MB faturados no "
            f"BigQuery (em {_md_valor(info.get('copia_montada_em'))})"
        )
    return texto + "."


def _md_tabela(t: dict) -> list[str]:
    saida = [f"#### {t['titulo']}", ""]
    if not t["linhas"]:
        saida += ["Nenhuma linha neste recorte.", ""]
    else:
        saida.append("| " + " | ".join(t["colunas"]) + " |")
        saida.append("|" + "---|" * len(t["colunas"]))
        for linha in t["linhas"]:
            saida.append("| " + " | ".join(str(x).replace("|", "/") for x in linha) + " |")
        saida.append("")
    if t.get("nota"):
        saida += [f"_{t['nota']}_", ""]
    return saida


def _md_valor(v) -> str:
    if isinstance(v, dict) and set(v) == {"inicio", "fim"}:
        return _periodo_br(v)
    if isinstance(v, dict):
        return "; ".join(f"{k}: {_md_valor(x)}" for k, x in v.items())
    if isinstance(v, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", v):
        return _data_br(v)
    if isinstance(v, str) and re.fullmatch(r"\d{8}", v):
        return f"{v[6:]}/{v[4:6]}/{v[:4]}"
    return str(v)


def markdown(d: dict) -> str:
    s = [
        f"# {d['titulo']}",
        "",
        f"Gerado em {_data_br(d['gerado_em'])} por `python -m painel dossie` (branch "
        f"`etapa-1b-dossie`). {d['aviso']}",
        "",
        "## Como a região de cada linha foi definida",
        "",
        d["regioes"]["metodo"] or "Sem GTFS no computador: regiões não calculadas.",
        "",
        "Linhas por região: "
        + ", ".join(f"{k} {v}" for k, v in sorted(d["regioes"]["linhas_por_regiao"].items()))
        + f"; sem região (fora do GTFS): {d['regioes']['linhas_sem_regiao']}"
        + (
            f" ({', '.join(d['regioes']['codigos_sem_regiao'])})"
            if d["regioes"].get("codigos_sem_regiao")
            else ""
        )
        + f". Zona Norte = {ROTULO_ZONA_NORTE}. {_md_fonte_gtfs(d['regioes'])}",
        "",
    ]
    for chave, p in d["pautas"].items():
        s += [f"## {chave.split('_')[0]}. {p['titulo']}", ""]
        if p.get("sem_dado"):
            s += [p.get("aviso", "Sem dado no histórico."), ""]
            continue
        f = p["ficha"]
        s += [
            f"- **Período:** {_md_valor(f['periodo'])}",
            f"- **Dados até:** {_md_valor(f['dados_ate'])}",
            f"- **Fonte:** {f['fonte']}",
            f"- **Amostra mínima:** {_md_valor(f['amostra_minima'])}",
            "- **Limites:**",
            *[f"  - {x}" for x in f["limites"]],
            "",
            "| Indicador | Valor |",
            "|---|---|",
            *[f"| {a} | {b} |" for a, b in p["numeros"]],
            "",
        ]
        for t in p["tabelas"]:
            s += _md_tabela(t)
        if p.get("explicacoes"):
            s += ["#### Explicações técnicas legítimas a checar antes de qualquer afirmação", ""]
            s += [f"{i}. {x}" for i, x in enumerate(p["explicacoes"], 1)] + [""]
        if p.get("abertura_de_dados"):
            s += ["#### Abertura de dados da Prefeitura (para a Nota Técnica)", ""]
            s += [f"- {x}" for x in p["abertura_de_dados"]] + [""]
    return "\n".join(s)


def gravar(
    base: Path | None = None,
    destino: Path = PASTA_SAIDA,
    gtfs_zip: Path = CACHE_GTFS,
    gtfs_info: dict | None = None,
) -> dict:
    d = gerar(base, gtfs_zip, gtfs_info)
    destino.mkdir(parents=True, exist_ok=True)
    (destino / "dossie-imprensa.json").write_text(
        json.dumps(d, ensure_ascii=False, indent=1, default=str) + "\n", encoding="utf-8"
    )
    (destino / "dossie-imprensa.md").write_text(markdown(d) + "\n", encoding="utf-8")
    (destino / "insumos-nota-tecnica.md").write_text(insumos_markdown(base), encoding="utf-8")
    return d


# ---------------------------------------------------------------- insumos da Nota Técnica

FONTES_FORA_DO_BIGQUERY = [
    [
        "GTFS-RT ônibus (SPPO + Sistema Rio), beta",
        "dados.mobilidade.rio/gtfs/realtime/onibus/vehicle-positions",
        "a cada ~30 s (max-age=30)",
        "idade mediana do sinal 54 s (08/12/2026)",
        "não se aplica (só a posição atual)",
    ],
    [
        "GTFS-RT BRT, beta",
        "dados.mobilidade.rio/gtfs/realtime/brt/vehicle-positions",
        "a cada ~30 s",
        "idade mediana do sinal 36 s (08/12/2026)",
        "não se aplica",
    ],
    [
        "API Centralizada (ônibus, BRT, VLT), beta",
        "its.mobilidade.rio/v1/geolocalizacao/veiculos",
        "por minuto (~4 posições por minuto por veículo)",
        "~1 min",
        "não se aplica",
    ],
    [
        "GTFS estático da SMTR (ônibus e BRT)",
        "dados.mobilidade.rio/gtfs/schedule e rj-smtr.gtfs.* (BigQuery)",
        "irregular (Last-Modified 10/06/2026 no teste de 08/12/2026)",
        "—",
        "novas versões substituem as antigas",
    ],
    [
        "Relatórios do IQT (PDF)",
        "transportes.prefeitura.rio (coletor do gabinete, dados/fontes/iqt/)",
        "trimestral",
        "publicação depois do fim do trimestre",
        "versões corrigidas entram como versão nova",
    ],
    [
        "Camadas de transporte da Prefeitura (metrô, trem, VLT, barcas: traçado e estações)",
        "pgeo3.rio.rj.gov.br/arcgis/rest/services/Transporte_Trafego/Transporte_publico/MapServer",
        "estático (2024)",
        "—",
        "—",
    ],
]

VERIFICACAO_ESTADUAL = [
    [
        "dadosabertos.rj.gov.br (portal de dados abertos do Estado, CKAN)",
        "abriu",
        "cerca de 1.163 conjuntos; nenhum em formato GTFS nos filtros da primeira página; a busca "
        "por palavra-chave não foi feita",
    ],
    [
        "dadosabertos.rj.gov.br, conjuntos da Agetransp",
        "abriu (1ª página de 46)",
        "planilhas e PDFs de tarifa, passageiros e receita das concessionárias (SuperVia, "
        "MetrôRio, "
        "Via Lagos...); nada de horário programado ou posição; 2ª página não lida",
    ],
    ["data.rj.gov.br e dados.rj.gov.br", "não abriram (endereço inexistente)", "—"],
    [
        "detro.rj.gov.br/transparencia/dados-abertos",
        "abriu",
        "só dois decretos e um link para o portal do Estado; nenhum conjunto",
    ],
    [
        "agetransp.rj.gov.br/transparencia/dados-abertos",
        "abriu",
        "quatro documentos de política, link para o portal do Estado",
    ],
    ["setrans.rj.gov.br", "não abriu (endereço inexistente)", "—"],
    ["metrorio.com.br", "abriu", "planejador de viagem e mapa; nenhuma API, GTFS ou dados abertos"],
    ["supervia.com.br", "recusou o acesso automático (HTTP 403)", "não verificado"],
    [
        "grupoccr.com.br/barcas (endereço antigo)",
        "redireciona para motiva.com.br/barcas, que deu 404",
        "a operadora atual das Barcas mudou (não é mais CCR/Motiva, segundo o gabinete): "
        "conferir o site oficial da operadora atual num navegador",
    ],
    ["dados.gov.br (federal)", "abriu, mas a página depende de JavaScript", "não verificado"],
    [
        "mobilitydatabase.org e transit.land (catálogos de feeds)",
        "recusaram o acesso (HTTP 403)",
        "não verificado",
    ],
]


def insumos_markdown(base: Path | None = None, hoje: date | None = None) -> str:
    base = base or config.HISTORICO
    hoje = hoje or date.today()
    linhas = []
    for f in fontes.FONTES:
        if f.tipo == "diaria":
            dias = historico.dias_existentes(f.nome, base)
            ate = dias[-1] if dias else None
        else:
            retratos = historico.retratos(f.nome, base)
            ate = date.fromisoformat(retratos[-1].stem) if retratos else None
        atraso = (
            (f"{(hoje - ate).days} dia" + ("" if (hoje - ate).days == 1 else "s")) if ate else "—"
        )
        linhas.append(
            [
                f"`{f.nome}`",
                ", ".join(f"`{t}`" for t in f.tabelas_origem),
                f.frequencia if f.tipo == "diaria" else f"retrato ({f.frequencia})",
                f"{_data_br(ate)} ({atraso})" if ate else "—",
                f"{f.janela_revisao_dias} dias" if f.tipo == "diaria" else "novo retrato substitui",
                "; ".join(f.observacoes) or "—",
            ]
        )
    s = [
        "# Insumos para a Nota Técnica (Etapa 1B)",
        "",
        f"Gerado em {_data_br(hoje)} por `python -m painel dossie` (branch `etapa-1b-dossie`). "
        "Material interno de apoio; não publicado.",
        "",
        "## 1. Fontes oficiais usadas pela plataforma",
        "",
        "### 1.1 Data lake da Prefeitura (BigQuery), lido pelo robô",
        "",
        "Tabela gerada do cadastro do robô (`pipeline/src/painel/fontes.py`). 'Dados até' é o "
        "último "
        "dia guardado no histórico (`dados/historico/`) e o atraso é contado até a data de "
        "geração: é "
        "o atraso típico observado, que inclui o processamento da SMTR. 'Revisão' é quantos dias "
        "para trás o robô relê a cada execução, porque a SMTR corrige o dado depois.",
        "",
        "| Fonte | Tabela de origem | Frequência | Último dia ou retrato (dias até a geração) | "
        "Revisão | Observação |",
        "|---|---|---|---|---|---|",
        *["| " + " | ".join(x) + " |" for x in linhas],
        "",
        "Para o dossiê também foram lidas, uma vez, as tabelas de GPS `rj-smtr.monitoramento."
        "gps_onibus_conecta`, `gps_onibus_zirix`, `gps_onibus_cittati`, "
        "`gps_v2_onibus_conecta_sistema_rio` e `gps_v2_onibus_maxtrack` (pauta 7).",
        "",
        "### 1.2 Fontes fora do BigQuery",
        "",
        "Valores dos testes registrados em `docs/FONTES.md` e `docs/PLANO-MAPA-AO-VIVO.md` "
        "(01 e 08/12/2026).",
        "",
        "| Fonte | Endereço | Frequência | Atraso típico | Revisão retroativa |",
        "|---|---|---|---|---|",
        *["| " + " | ".join(x) + " |" for x in FONTES_FORA_DO_BIGQUERY],
        "",
        "Metodologia de cada indicador: `docs/METODOLOGIA-LANDING.md` (rankings, km, ar, espera, "
        "nota) e `docs/METODOLOGIA-MAPA.md` (mapa ao vivo, previsto x real, comboio, radar).",
        "",
        "### 1.3 Limites oficiais do IQT que a plataforma complementa",
        "",
        "Registrados pelo gabinete na leitura da Nota Técnica SMTR/SUBTOP nº 001/2025 (metodologia "
        "do IQT). Páginas indicadas na leitura; conferir a citação no PDF oficial antes de "
        "publicar.",
        "",
        "1. **IAC (ar-condicionado) mede frota equipada, não ar funcionando** (p. 7, nota 5): o "
        "índice olha o cadastro do veículo. A plataforma mostra a classificação de cada viagem "
        "no subsídio (com ar, ar com problema ou autuado, sem ar): pauta 1 do dossiê.",
        "2. **IR (regularidade) não penaliza intervalo menor que o programado** (p. 5): ônibus "
        "saindo juntos (comboio na partida) não baixam a nota. A plataforma mede o indício de "
        "comboio pela saída registrada e o desvio do programado para cima e para baixo: pautas 2 "
        "e 3 do dossiê.",
        "",
        "## 2. Por que não há modais estaduais ao vivo",
        "",
        "MetrôRio, SuperVia, Barcas e ônibus intermunicipais são concessões do Estado (reguladas "
        "pela Agetransp e, nos ônibus intermunicipais, pelo Detro-RJ), fora do data lake da "
        "Prefeitura. O que a plataforma tem deles é só o que a Prefeitura publica: traçados e "
        "estações dentro do município (camadas pgeo3, estáticas, de 2024). A camada de estações "
        "das Barcas traz só Praça XV, Cocotá e Paquetá; os pontos de Niterói e os trajetos na água "
        "são aproximados e marcados assim no mapa. A posição das Barcas, quando entrar, virá do "
        "sinal marítimo aberto AIS, não do Estado (`docs/FLUIDEZ-E-BARCAS.md`).",
        "",
        "### 2.1 O que já estava registrado",
        "",
        "- `docs/PLANO-MAPA-AO-VIVO.md` (08/12/2026): 'MetrôRio, SuperVia, CCR Barcas: sem GTFS "
        "nem "
        "posição aberta', marcado como [D], documentado por terceiros e não testado pelo gabinete.",
        "- `docs/FONTES.md`: 'metrô, trem e barcas não têm posição aberta'; vans: nenhum GPS "
        "aberto.",
        "",
        f"### 2.2 Verificação nos portais públicos ({_data_br(hoje)}, leitura automática das "
        "páginas)",
        "",
        "| Portal ou base | Resultado | O que existe |",
        "|---|---|---|",
        *["| " + " | ".join(x) + " |" for x in VERIFICACAO_ESTADUAL],
        "",
        "Conclusão possível hoje: **nas páginas que abriram, não há GTFS, GTFS-RT nem API de "
        "posição de nenhum modal estadual**. A verificação não é completa (sites que recusaram "
        "acesso automático, busca por palavra-chave não feita nos portais, catálogos de feeds não "
        "lidos): antes de publicar, alguém do gabinete deve repetir a checagem num navegador e "
        "guardar prints com data.",
        "",
        "### 2.3 O que formalizar por pedido de acesso à informação (LAI)",
        "",
        "Para provar documentalmente a ausência de dado aberto, um pedido pela Lei de Acesso à "
        "Informação (Lei 12.527/2011) a cada órgão, pelo canal oficial de acesso à informação do "
        "Estado "
        "ou do próprio órgão (confirmar o canal antes de enviar), perguntando:",
        "",
        "1. **Setrans-RJ e Detro-RJ:** se existe base pública (GTFS, GTFS-RT ou API) com horários "
        "e "
        "posição em tempo real dos ônibus intermunicipais; se não, se há previsão e por que não.",
        "2. **Agetransp:** se os contratos de MetrôRio, SuperVia e Barcas obrigam a "
        "concessionária a "
        "abrir horários programados e posição dos trens e embarcações; se recebe esses dados e se "
        "pode publicá-los.",
        "3. **Concessionárias (via poder concedente):** se há feed GTFS ou GTFS-RT oficial e em "
        "que "
        "termos de uso.",
        "4. **Todos:** cópia dos atos que tratam de dados abertos de transporte no Estado.",
        "",
        "Guardar protocolo, data e resposta de cada pedido junto desta pasta antes de afirmar a "
        "ausência na Nota Técnica.",
        "",
        "## 3. Contraste com a Prefeitura (ver pauta 8 do dossiê)",
        "",
        "A Prefeitura publica o data lake da SMTR no BigQuery (histórico diário por SQL), o GTFS, "
        "o GTFS-RT e a API Centralizada, todos abertos. É isso que permite ao gabinete medir "
        "quilometragem, ar-condicionado, espera, multas e IQT linha a linha; para os modais do "
        "Estado nada disso é possível hoje com dado público.",
        "",
    ]
    return "\n".join(s)

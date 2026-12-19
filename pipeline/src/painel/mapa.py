"""Dados fixos do mapa ao vivo: traçado, pontos e correspondência de linhas (GTFS da SMTR).

Lê o ZIP público do GTFS (https://dados.mobilidade.rio/gtfs/schedule, licença CC BY 4.0) e gera, em
`site/public/dados/vivo/`:

- `rotas.json`: `route_id` do GTFS (o que o feed ao vivo usa) -> código da linha no painel, a versão
  do GTFS e a cobertura (linhas do painel sem traçado no GTFS);
- `linhas/<código>.json`: destino e traçado de cada sentido, os pontos em ordem e o quadro
  previsto (`previsto`: faixas de `frequencies.txt` com o intervalo entre saídas e a duração da
  viagem de `stop_times.txt`), que o mapa usa no "previsto × real" e nos ônibus previstos
  (estimativa rotulada).

Nenhum número é estimado: tudo vem do GTFS. Linha do painel sem par no GTFS fica sem traçado e é
listada na cobertura (o GTFS pode estar atrasado em relação ao Sistema RIO). Nada daqui entra no
Git: os arquivos são gerados no build, como o resto de `site/public/dados/`.
"""

from __future__ import annotations

import csv
import io
import json
import re
import zipfile
from collections import Counter, defaultdict
from datetime import time as dt_time
from datetime import timedelta
from pathlib import Path

import requests
from shapely.geometry import LineString

from painel import config

URL_GTFS = "https://dados.mobilidade.rio/gtfs/schedule"
TOLERANCIA_GRAUS = 0.00003  # ~3 m: simplifica o traçado sem mudar a forma para o olho
CACHE_GTFS = config.RAIZ / ".cache" / "gtfs-smtr.zip"
TEMPO_LIMITE_S = 120


def _polilinha(pontos: list[tuple[float, float]]) -> str:
    """Codifica (lat, lon) no formato "encoded polyline" (precisão 5): ~6 bytes por ponto."""
    saida: list[str] = []
    ant_lat = ant_lon = 0
    for lat, lon in pontos:
        ilat, ilon = round(lat * 1e5), round(lon * 1e5)
        for delta in (ilat - ant_lat, ilon - ant_lon):
            valor = ~(delta << 1) if delta < 0 else delta << 1
            while valor >= 0x20:
                saida.append(chr((0x20 | (valor & 0x1F)) + 63))
                valor >>= 5
            saida.append(chr(valor + 63))
        ant_lat, ant_lon = ilat, ilon
    return "".join(saida)


def _ler(zf: zipfile.ZipFile, nome: str):
    """Linhas de um arquivo do GTFS como dicionários, sem carregar tudo na memória."""
    with zf.open(nome) as bruto:
        yield from csv.DictReader(io.TextIOWrapper(bruto, encoding="utf-8-sig", newline=""))


def baixar_gtfs(destino: Path = CACHE_GTFS) -> Path:
    """Baixa o ZIP do GTFS para `destino` (fora do Git) e devolve o caminho."""
    destino.parent.mkdir(parents=True, exist_ok=True)
    resposta = requests.get(
        URL_GTFS, headers={"User-Agent": config.AGENTE_HTTP}, timeout=TEMPO_LIMITE_S, stream=True
    )
    resposta.raise_for_status()
    temporario = destino.with_suffix(".parcial")
    with temporario.open("wb") as arquivo:
        for bloco in resposta.iter_content(1 << 20):
            arquivo.write(bloco)
    if not zipfile.is_zipfile(temporario):
        temporario.unlink(missing_ok=True)
        raise ValueError("o GTFS baixado não é um ZIP válido")
    temporario.replace(destino)
    return destino


# --- GTFS pelo BigQuery (rj-smtr.gtfs.*) ---------------------------------------------------------
CACHE_GTFS_BQ = config.RAIZ / ".cache" / "gtfs-bigquery.zip"

# Cada consulta lê UMA versão do feed: o filtro por `feed_start_date` (coluna de partição) é
# obrigatório e mantém a leitura em poucas dezenas de MB.
_SQL_GTFS = {
    "feed_info.txt": "SELECT @feed AS feed_start_date, CAST(NULL AS STRING) AS feed_end_date, "
    "MAX(feed_version) AS feed_version FROM `rj-smtr.gtfs.feed_info` "
    "WHERE feed_start_date = @feed",
    "routes.txt": "SELECT route_id, route_short_name, route_long_name, "
    "route_color, route_text_color "
    "FROM `rj-smtr.gtfs.routes` WHERE feed_start_date = @feed",
    "trips.txt": "SELECT trip_id, route_id, service_id, trip_headsign, direction_id, shape_id "
    "FROM `rj-smtr.gtfs.trips` WHERE feed_start_date = @feed",
    "shapes.txt": "SELECT shape_id, shape_pt_sequence, shape_pt_lat, shape_pt_lon "
    "FROM `rj-smtr.gtfs.shapes` WHERE feed_start_date = @feed",
    "stops.txt": "SELECT stop_id, stop_name, stop_lat, stop_lon "
    "FROM `rj-smtr.gtfs.stops` WHERE feed_start_date = @feed",
    # Horários de chegada e saída: a duração da viagem dos ônibus previstos (Rodada B, 18/12/2026).
    "stop_times.txt": "SELECT trip_id, stop_sequence, stop_id, arrival_time, departure_time "
    "FROM `rj-smtr.gtfs.stop_times` WHERE feed_start_date = @feed",
    "frequencies.txt": "SELECT trip_id, start_time, end_time, headway_secs "
    "FROM `rj-smtr.gtfs.frequencies` WHERE feed_start_date = @feed",
}


def _hora_gtfs(segundos: int) -> str:
    """Segundos desde a meia-noite -> "H:MM:SS" do GTFS (pode passar de 24h)."""
    return f"{segundos // 3600}:{segundos // 60 % 60:02d}:{segundos % 60:02d}"


def _valor_csv(v):
    """Valor do BigQuery -> célula do CSV no formato do GTFS.

    Datas viram AAAAMMDD; horários que venham como duração (TIME/INTERVAL) viram "H:MM:SS".
    """
    if v is None:
        return ""
    if isinstance(v, timedelta):
        return _hora_gtfs(int(v.total_seconds()))
    if hasattr(v, "nanoseconds") and hasattr(v, "days"):  # INTERVAL do pyarrow (MonthDayNano)
        return _hora_gtfs(int(v.days) * 86400 + int(v.nanoseconds) // 1_000_000_000)
    if isinstance(v, dt_time):
        return _hora_gtfs(v.hour * 3600 + v.minute * 60 + v.second)
    if hasattr(v, "strftime"):
        return v.strftime("%Y%m%d")
    return v


def ultima_versao_bigquery(cliente) -> str | None:
    """Data (AAAA-MM-DD) do `feed_start_date` mais novo no BigQuery, ou None se não houver."""
    tabela = cliente.consultar(
        "SELECT MAX(feed_start_date) AS inicio FROM `rj-smtr.gtfs.feed_info`", {}
    )
    valor = tabela.column("inicio")[0].as_py()
    return valor.isoformat() if valor else None


def _inicio_do_zip(caminho: Path) -> str | None:
    """`feed_start_date` do ZIP, normalizado para AAAA-MM-DD (o ZIP traz AAAAMMDD)."""
    with zipfile.ZipFile(caminho) as zf:
        bruto = _versao(zf).get("inicio")
    if bruto and len(bruto) == 8 and bruto.isdigit():
        return f"{bruto[:4]}-{bruto[4:6]}-{bruto[6:]}"
    return bruto


def gtfs_do_bigquery(cliente, inicio: str, destino: Path = CACHE_GTFS_BQ) -> Path:
    """Monta um ZIP no formato GTFS com a versão `inicio` do BigQuery (sempre filtrada por data)."""
    from datetime import date

    feed = date.fromisoformat(inicio)
    destino.parent.mkdir(parents=True, exist_ok=True)
    temporario = destino.with_suffix(".parcial")
    with zipfile.ZipFile(temporario, "w", zipfile.ZIP_DEFLATED) as zf:
        for nome, sql in _SQL_GTFS.items():
            tabela = cliente.consultar(sql, {"feed": feed})
            saida = io.StringIO(newline="")
            escritor = csv.writer(saida)
            escritor.writerow(tabela.column_names)
            colunas = [c.to_pylist() for c in tabela.columns]
            for linha in zip(*colunas, strict=True):
                escritor.writerow(_valor_csv(v) for v in linha)
            zf.writestr(nome, saida.getvalue())
    temporario.replace(destino)
    return destino


def escolher_gtfs(zip_local: Path, cliente=None) -> tuple[Path, dict]:
    """Escolhe a fonte do GTFS: BigQuery se tiver versão mais nova que o ZIP, senão o ZIP.

    Devolve o caminho e um relatório (`fonte`, `zip_inicio`, `bigquery_inicio`, `motivo`).
    Qualquer falha do BigQuery mantém o ZIP, sem derrubar o build.
    """
    relatorio: dict = {"fonte": "zip", "zip_inicio": _inicio_do_zip(zip_local)}
    if cliente is None:
        relatorio["motivo"] = "sem acesso ao BigQuery (GCP_PROJECT vazio): ZIP mantido"
        return zip_local, relatorio
    try:
        novo = ultima_versao_bigquery(cliente)
        relatorio["bigquery_inicio"] = novo
        if novo and (relatorio["zip_inicio"] is None or novo > relatorio["zip_inicio"]):
            caminho = gtfs_do_bigquery(cliente, novo)
            relatorio.update(fonte="bigquery", motivo="BigQuery tem versão mais nova que o ZIP")
            return caminho, relatorio
        relatorio["motivo"] = "o ZIP está tão atual quanto o BigQuery"
    except Exception as erro:  # noqa: BLE001 - rede, permissão ou limite de custo
        relatorio["motivo"] = f"BigQuery falhou ({type(erro).__name__}: {erro}); ZIP mantido"
    return zip_local, relatorio


def _versao(zf: zipfile.ZipFile) -> dict:
    try:
        info = next(iter(_ler(zf, "feed_info.txt")))
    except (KeyError, StopIteration):
        return {}
    return {
        "inicio": info.get("feed_start_date") or None,
        "fim": info.get("feed_end_date") or None,
        "versao": info.get("feed_version") or None,
    }


def _escolher_viagens(zf: zipfile.ZipFile) -> dict[tuple[str, int], dict]:
    """Uma viagem representativa por (rota, sentido): a do traçado mais usado."""
    por_grupo: dict[tuple[str, int], Counter] = defaultdict(Counter)
    exemplo: dict[tuple[str, int, str], dict] = {}
    for v in _ler(zf, "trips.txt"):
        if not v.get("shape_id") or v.get("direction_id") not in ("0", "1"):
            continue
        grupo = (v["route_id"], int(v["direction_id"]))
        por_grupo[grupo][v["shape_id"]] += 1
        exemplo.setdefault((*grupo, v["shape_id"]), v)
    return {
        grupo: exemplo[(*grupo, contagem.most_common(1)[0][0])]
        for grupo, contagem in por_grupo.items()
    }


def _tracados(zf: zipfile.ZipFile, necessarios: set[str]) -> dict[str, list[tuple[float, float]]]:
    pontos: dict[str, list[tuple[int, float, float]]] = defaultdict(list)
    for p in _ler(zf, "shapes.txt"):
        if p["shape_id"] in necessarios:
            pontos[p["shape_id"]].append(
                (int(p["shape_pt_sequence"]), float(p["shape_pt_lat"]), float(p["shape_pt_lon"]))
            )
    saida = {}
    for shape_id, lista in pontos.items():
        lista.sort()
        coordenadas = [(lon, lat) for _, lat, lon in lista]
        if len(coordenadas) > 2:
            coordenadas = list(
                LineString(coordenadas).simplify(TOLERANCIA_GRAUS, preserve_topology=False).coords
            )
        saida[shape_id] = [(lat, lon) for lon, lat in coordenadas]
    return saida


def _paradas_das_viagens(zf: zipfile.ZipFile, viagens: set[str]) -> dict[str, list[str]]:
    sequencia: dict[str, list[tuple[int, str]]] = defaultdict(list)
    for st in _ler(zf, "stop_times.txt"):
        if st["trip_id"] in viagens:
            sequencia[st["trip_id"]].append((int(st["stop_sequence"]), st["stop_id"]))
    return {t: [s for _, s in sorted(lista)] for t, lista in sequencia.items()}


def _minutos(hora: str) -> int | None:
    """ ""HH:MM:SS" do GTFS (pode passar de 24h) -> minutos desde a meia-noite."""
    m = re.match(r"^(\d{1,3}):(\d{2})", (hora or "").strip())
    return int(m.group(1)) * 60 + int(m.group(2)) if m else None


# Dia útil, sábado e domingo (service_id U_REG, S_REG, D_REG).
_TIPO_DE_DIA = {"U": "u", "S": "s", "D": "d"}


def horarios_por_rota(zf: zipfile.ZipFile, rotas: set[str]) -> dict[str, dict[str, list[int]]]:
    """Primeira e última saída de cada rota por tipo de dia: rota -> {u|s|d: [início, fim]}.

    Vem de `frequencies.txt` (faixas de saída) ligado às viagens (`service_id`) do próprio GTFS.
    Os valores são minutos desde a meia-noite e podem passar de 1440 (madrugada do dia seguinte).
    Se o GTFS não trouxer esses arquivos (a cópia do BigQuery não traz), devolve vazio e o mapa
    não mostra o horário.
    """
    try:
        viagens = {
            v["trip_id"]: (v["route_id"], _TIPO_DE_DIA.get((v.get("service_id") or "")[:1].upper()))
            for v in _ler(zf, "trips.txt")
            if v["route_id"] in rotas and v.get("service_id")
        }
        saida: dict[str, dict[str, list[int]]] = {}
        for f in _ler(zf, "frequencies.txt"):
            rota, dia = viagens.get(f["trip_id"], (None, None))
            ini, fim = _minutos(f.get("start_time", "")), _minutos(f.get("end_time", ""))
            if not rota or not dia or ini is None or fim is None:
                continue
            atual = saida.setdefault(rota, {}).setdefault(dia, [ini, fim])
            atual[0], atual[1] = min(atual[0], ini), max(atual[1], fim)
        return saida
    except KeyError:
        return {}


# Duração aceita para uma viagem-modelo (minutos): fora disso é erro de cadastro e a faixa sai.
DURACAO_MAXIMA_MIN = 300


def _segundos(hora: str) -> int | None:
    """ ""HH:MM:SS" do GTFS (pode passar de 24h) -> segundos desde a meia-noite."""
    m = re.match(r"^(\d{1,3}):(\d{2}):(\d{2})", (hora or "").strip())
    return int(m.group(1)) * 3600 + int(m.group(2)) * 60 + int(m.group(3)) if m else None


def quadro_previsto(zf: zipfile.ZipFile, rotas: set[str]) -> dict[str, dict[str, list[list[int]]]]:
    """Quadro previsto de cada rota.

    rota -> {u|s|d: [[sentido, início, fim, intervalo_s, duração_min], ...]}.

    Cada faixa de `frequencies.txt` aponta para uma viagem-modelo; a duração é a dela em
    `stop_times.txt` (chegada no último ponto menos saída do primeiro). Início e fim em minutos
    desde a meia-noite (podem passar de 1440). Sem `frequencies.txt` ou sem os horários em
    `stop_times.txt` (a cópia do BigQuery
    não traz), devolve vazio: o mapa então não mostra o previsto e não inventa nada.
    """
    try:
        viagens = {}
        for v in _ler(zf, "trips.txt"):
            dia = _TIPO_DE_DIA.get((v.get("service_id") or "")[:1].upper())
            if v["route_id"] in rotas and dia and v.get("direction_id") in ("0", "1"):
                viagens[v["trip_id"]] = (v["route_id"], dia, int(v["direction_id"]))
        faixas = [f for f in _ler(zf, "frequencies.txt") if f["trip_id"] in viagens]
        modelos = {f["trip_id"] for f in faixas}
        primeiro: dict[str, tuple[int, int]] = {}
        ultimo: dict[str, tuple[int, int]] = {}
        for st in _ler(zf, "stop_times.txt"):
            t = st["trip_id"]
            if t not in modelos:
                continue
            seq = int(st["stop_sequence"])
            saida = _segundos(st.get("departure_time") or st.get("arrival_time") or "")
            chegada = _segundos(st.get("arrival_time") or st.get("departure_time") or "")
            if saida is not None and (t not in primeiro or seq < primeiro[t][0]):
                primeiro[t] = (seq, saida)
            if chegada is not None and (t not in ultimo or seq > ultimo[t][0]):
                ultimo[t] = (seq, chegada)
    except KeyError:
        return {}
    saida: dict[str, dict[str, list[list[int]]]] = {}
    for f in faixas:
        t = f["trip_id"]
        rota, dia, sentido = viagens[t]
        ini, fim = _minutos(f.get("start_time", "")), _minutos(f.get("end_time", ""))
        try:
            intervalo = int(float(f.get("headway_secs") or 0))
        except ValueError:
            continue
        if (
            t not in primeiro
            or t not in ultimo
            or ini is None
            or fim is None
            or fim <= ini
            or intervalo <= 0
        ):
            continue
        duracao = round((ultimo[t][1] - primeiro[t][1]) / 60)
        if not 0 < duracao <= DURACAO_MAXIMA_MIN:
            continue
        saida.setdefault(rota, {}).setdefault(dia, []).append(
            [sentido, ini, fim, intervalo, duracao]
        )
    for por_dia in saida.values():
        for lista in por_dia.values():
            lista.sort()
    return saida


def _juntar_previsto(
    quadros: list[dict[str, list[list[int]]]],
) -> dict[str, list[list[int]]] | None:
    """Junta o quadro das variantes (route_id) de um mesmo código de linha, em ordem."""
    junto: dict[str, list[list[int]]] = {}
    for q in quadros:
        for dia, lista in q.items():
            junto.setdefault(dia, []).extend(lista)
    for lista in junto.values():
        lista.sort()
    return junto or None


_BRT_ID = re.compile(r"^2000")
_COD_NUMERICO = re.compile(r"^\d+$")


def e_brt(route_id: str, codigo: str) -> bool:
    """Rota do BRT: `route_id` começa em 2000 e o código é só número (sem o ESP01)."""
    return bool(_BRT_ID.match(route_id)) and bool(_COD_NUMERICO.match(codigo))


_COR_HEX = re.compile(r"^[0-9A-Fa-f]{6}$")


def cores_das_linhas(rotas: dict[str, dict]) -> dict[str, str]:
    """Cor oficial de cada linha (`route_color` do GTFS da SMTR): código -> "rrggbb" em minúsculas.

    O código é o `route_short_name`. Se duas rotas do mesmo código tiverem cores diferentes, vale a
    mais frequente. Rota sem cor válida fica de fora (o mapa usa a cor padrão do modal).
    """
    votos: dict[str, Counter] = defaultdict(Counter)
    for rota in rotas.values():
        cor = (rota.get("route_color") or "").strip().lstrip("#")
        codigo = (rota.get("route_short_name") or "").strip()
        if codigo and _COR_HEX.match(cor):
            votos[codigo][cor.lower()] += 1
    return {c: v.most_common(1)[0][0] for c, v in sorted(votos.items())}


def _escrever(caminho: Path, dados: object) -> None:
    caminho.parent.mkdir(parents=True, exist_ok=True)
    caminho.write_text(
        json.dumps(dados, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )


# Do registro de cada linha em `landing/linhas.json`, só o que o cartão do mapa mostra.
# Rodada C: o pós-pico (9h-12h) e o indício de comboio também vão para o cartão do mapa; no
# polimento, a tarde (15h-18h) também, para o placar "Previsto × real" ter o real nas três faixas.
CAMPOS_DO_CARTAO = ("consorcio", "sistema", "nota", "ar", "km", "intervalo", "planejado")
CAMPOS_DO_CARTAO += ("intervalo_pos_pico", "intervalo_tarde", "comboio")


def _cartao(registro: dict | None) -> dict | None:
    if not registro:
        return None
    return {c: registro[c] for c in CAMPOS_DO_CARTAO if registro.get(c) is not None}


def gerar(
    destino: Path,
    gtfs_zip: Path,
    codigos_painel: list[str] | None = None,
    cartoes: dict[str, dict] | None = None,
    periodos: dict | None = None,
    frota: dict[str, list] | None = None,
    gtfs_previsto: Path | None = None,
) -> dict:
    """Gera `rotas.json` e `linhas/<código>.json` em `destino`. Devolve um resumo.

    `cartoes` (código -> registro de `landing/linhas.json`) leva a nota, o ar-condicionado e o
    planejado para dentro de cada arquivo de linha, para o mapa não baixar a lista inteira.
    `frota` (código -> matriz 7 x 24 de `painel.frota.habitual`) entra como `habitual`.
    `gtfs_previsto`: ZIP de onde sai o quadro previsto quando `gtfs_zip` não traz
    `frequencies.txt` nem os
    horários de `stop_times.txt` (caso da cópia do BigQuery); casado pelo código da linha.
    """
    with zipfile.ZipFile(gtfs_zip) as zf:
        versao = _versao(zf)
        rotas = {r["route_id"]: r for r in _ler(zf, "routes.txt")}
        escolhidas = _escolher_viagens(zf)
        tracados = _tracados(zf, {v["shape_id"] for v in escolhidas.values()})
        sequencias = _paradas_das_viagens(zf, {v["trip_id"] for v in escolhidas.values()})
        paradas = {
            s["stop_id"]: s
            for s in _ler(zf, "stops.txt")
            if s.get("stop_lat") and s.get("stop_lon")
        }
        ids_brt = {
            rid for rid, r in rotas.items() if e_brt(rid, (r.get("route_short_name") or "").strip())
        }
        horarios_brt = horarios_por_rota(zf, ids_brt) if ids_brt else {}
        previsto_por_rota = quadro_previsto(zf, set(rotas))
        previsto_fonte = versao if previsto_por_rota else None

    # Quadro previsto por código de linha (variantes juntas). Se o GTFS escolhido não traz
    # horários, vem do ZIP público.
    previsto: dict[str, dict] = {}
    if not previsto_por_rota and gtfs_previsto and Path(gtfs_previsto) != Path(gtfs_zip):
        with zipfile.ZipFile(gtfs_previsto) as zp:
            rotas_p = {r["route_id"]: r for r in _ler(zp, "routes.txt")}
            previsto_por_rota = quadro_previsto(zp, set(rotas_p))
            previsto_fonte = _versao(zp) if previsto_por_rota else None
        codigo_da_rota = {rid: r["route_short_name"].strip() for rid, r in rotas_p.items()}
    else:
        codigo_da_rota = {rid: r["route_short_name"].strip() for rid, r in rotas.items()}
    por_codigo_previsto: dict[str, list] = defaultdict(list)
    for rid, q in previsto_por_rota.items():
        por_codigo_previsto[codigo_da_rota.get(rid, "")].append(q)
    for codigo, quadros in por_codigo_previsto.items():
        if codigo:
            previsto[codigo] = _juntar_previsto(quadros)

    # Código do painel = route_short_name do GTFS (os zeros à esquerda vêm do próprio GTFS).
    por_codigo: dict[str, list[str]] = defaultdict(list)
    for route_id, rota in rotas.items():
        por_codigo[rota["route_short_name"].strip()].append(route_id)

    escritas = 0
    com_tracado: set[str] = set()
    for codigo, ids in por_codigo.items():
        sentidos = []
        pontos: dict[str, dict] = {}
        for route_id in ids:
            for direcao in (0, 1):
                viagem = escolhidas.get((route_id, direcao))
                if not viagem or viagem["shape_id"] not in tracados:
                    continue
                ordem = []
                for stop_id in sequencias.get(viagem["trip_id"], []):
                    p = paradas.get(stop_id)
                    if not p:
                        continue
                    pontos.setdefault(
                        stop_id,
                        {
                            "id": stop_id,
                            "nome": p["stop_name"],
                            "lat": round(float(p["stop_lat"]), 5),
                            "lon": round(float(p["stop_lon"]), 5),
                        },
                    )
                    ordem.append(stop_id)
                sentidos.append(
                    {
                        "id": direcao,
                        "destino": viagem.get("trip_headsign") or None,
                        "tracado": _polilinha(tracados[viagem["shape_id"]]),
                        "pontos": ordem,
                    }
                )
        if not sentidos:
            continue
        com_tracado.add(codigo)
        _escrever(
            destino / "linhas" / f"{codigo}.json",
            {
                "codigo": codigo,
                "nome": rotas[ids[0]]["route_long_name"],
                "sentidos": sentidos,
                "pontos": list(pontos.values()),
                "cartao": _cartao((cartoes or {}).get(codigo)),
                "habitual": (frota or {}).get(codigo),
                "previsto": previsto.get(codigo),
            },
        )
        escritas += 1

    # Lista do BRT (tela "BRT" do mapa): código, trajeto, tipo (Expresso, Parador...) e horário.
    linhas_brt = []
    for rid in sorted(ids_brt, key=lambda r: int(rotas[r]["route_short_name"])):
        r = rotas[rid]
        codigo = r["route_short_name"].strip()
        linhas_brt.append(
            {
                "codigo": codigo,
                "nome": r["route_long_name"],
                "tipo": (r.get("route_desc") or "").strip() or None,
                "horario": horarios_brt.get(rid) or None,
            }
        )
    _escrever(destino / "brt.json", {"gtfs": versao, "linhas": linhas_brt})

    sem_tracado = sorted(set(codigos_painel) - com_tracado) if codigos_painel is not None else None
    cores = cores_das_linhas(rotas)
    # Só `route_color` do GTFS (cor oficial da SMTR por linha). Arquivo pequeno e à parte:
    # o mapa o lê uma vez e pinta cada pílula e cada ponto com a cor da linha.
    _escrever(destino / "cores.json", {"gtfs": versao, "cores": cores})
    _escrever(
        destino / "rotas.json",
        {
            "gtfs": versao,
            "previsto_gtfs": previsto_fonte,
            "periodos": periodos,
            "rotas": {rid: r["route_short_name"].strip() for rid, r in rotas.items()},
            "cobertura": {
                "linhas_com_tracado": len(com_tracado),
                "linhas_do_painel": len(codigos_painel) if codigos_painel is not None else None,
                "painel_sem_tracado": sem_tracado,
            },
        },
    )
    return {"linhas": escritas, "gtfs": versao, "painel_sem_tracado": sem_tracado}

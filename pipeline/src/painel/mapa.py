"""Dados fixos do mapa ao vivo: traçado, pontos e correspondência de linhas (GTFS da SMTR).

Lê o ZIP público do GTFS (https://dados.mobilidade.rio/gtfs/schedule, licença CC BY 4.0) e gera, em
`site/public/dados/vivo/`:

- `rotas.json`: `route_id` do GTFS (o que o feed ao vivo usa) -> código da linha no painel, a versão
  do GTFS e a cobertura (linhas do painel sem traçado no GTFS);
- `linhas/<código>.json`: destino e traçado de cada sentido e os pontos em ordem.

Nenhum número é estimado: tudo vem do GTFS. Linha do painel sem par no GTFS fica sem traçado e é
listada na cobertura (o GTFS pode estar atrasado em relação ao Sistema RIO). Nada daqui entra no
Git: os arquivos são gerados no build, como o resto de `site/public/dados/`.
"""

from __future__ import annotations

import csv
import io
import json
import zipfile
from collections import Counter, defaultdict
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


def _escrever(caminho: Path, dados: object) -> None:
    caminho.parent.mkdir(parents=True, exist_ok=True)
    caminho.write_text(
        json.dumps(dados, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )


# Do registro de cada linha em `landing/linhas.json`, só o que o cartão do mapa mostra.
CAMPOS_DO_CARTAO = ("consorcio", "sistema", "nota", "ar", "km", "intervalo", "planejado")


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
) -> dict:
    """Gera `rotas.json` e `linhas/<código>.json` em `destino`. Devolve um resumo.

    `cartoes` (código -> registro de `landing/linhas.json`) leva a nota, o ar-condicionado e o
    planejado para dentro de cada arquivo de linha, para o mapa não baixar a lista inteira.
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
            },
        )
        escritas += 1

    sem_tracado = sorted(set(codigos_painel) - com_tracado) if codigos_painel is not None else None
    _escrever(
        destino / "rotas.json",
        {
            "gtfs": versao,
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

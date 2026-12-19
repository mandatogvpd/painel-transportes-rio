"""Dados fixos do mapa ao vivo (GTFS -> traçados, pontos e correspondência de linhas)."""

from __future__ import annotations

import json
import zipfile
from pathlib import Path

import pytest

from painel import cli, config, mapa


def _gtfs(caminho: Path) -> Path:
    """GTFS fictício: a linha 636 (ida e volta), a 006 só de ida e a 999 sem viagens com traçado."""
    arquivos = {
        "feed_info.txt": "feed_start_date,feed_end_date,feed_version\n20260101,20261231,v1\n",
        "routes.txt": (
            "route_id,route_short_name,route_long_name\n"
            "O0636AAA0A,636,Alfa - Beta\n"
            "O0006AAA0A,006,Gama - Delta\n"
            "O0999AAA0A,999,Sem traçado\n"
        ),
        "trips.txt": (
            "trip_id,route_id,service_id,trip_headsign,direction_id,shape_id\n"
            "t1,O0636AAA0A,U,Beta,0,s1\n"
            "t2,O0636AAA0A,U,Beta,0,s1\n"
            "t3,O0636AAA0A,U,Beta,0,s1b\n"
            "t4,O0636AAA0A,U,Alfa,1,s2\n"
            "t5,O0006AAA0A,U,Delta,0,s3\n"
            "t6,O0999AAA0A,U,Nada,0,\n"
        ),
        "shapes.txt": (
            "shape_id,shape_pt_sequence,shape_pt_lat,shape_pt_lon\n"
            "s1,1,-22.90000,-43.20000\ns1,0,-22.90100,-43.20100\ns1,2,-22.89900,-43.19900\n"
            "s1b,0,-22.0,-43.0\ns1b,1,-22.1,-43.1\n"
            "s2,0,-22.89900,-43.19900\ns2,1,-22.90100,-43.20100\n"
            "s3,0,-22.80000,-43.10000\ns3,1,-22.80100,-43.10100\n"
        ),
        "stops.txt": (
            "stop_id,stop_name,stop_lat,stop_lon\n"
            "p1,Ponto Um,-22.90100,-43.20100\n"
            "p2,Ponto Dois,-22.89900,-43.19900\n"
            "p3,Ponto Três,-22.80000,-43.10000\n"
        ),
        "stop_times.txt": (
            "trip_id,stop_sequence,stop_id\nt1,2,p2\nt1,1,p1\nt4,1,p2\nt4,2,p1\nt5,1,p3\n"
        ),
    }
    with zipfile.ZipFile(caminho, "w") as zf:
        for nome, texto in arquivos.items():
            zf.writestr(nome, texto)
    return caminho


def test_polilinha_bate_com_o_exemplo_publico_do_formato():
    pontos = [(38.5, -120.2), (40.7, -120.95), (43.252, -126.453)]
    assert mapa._polilinha(pontos) == "_p~iF~ps|U_ulLnnqC_mqNvxq`@"


def test_gera_linhas_com_tracado_pontos_em_ordem_e_destino(tmp_path):
    destino = tmp_path / "vivo"
    resumo = mapa.gerar(destino, _gtfs(tmp_path / "g.zip"))

    assert resumo["linhas"] == 2  # a 999 não tem traçado
    assert resumo["gtfs"]["versao"] == "v1"
    linha = json.loads((destino / "linhas" / "636.json").read_text(encoding="utf-8"))
    assert linha["nome"] == "Alfa - Beta"
    ida, volta = linha["sentidos"]
    assert (ida["id"], ida["destino"], volta["id"], volta["destino"]) == (0, "Beta", 1, "Alfa")
    # Pontos na ordem de stop_sequence, e não na ordem do arquivo.
    assert ida["pontos"] == ["p1", "p2"]
    assert volta["pontos"] == ["p2", "p1"]
    assert {p["id"] for p in linha["pontos"]} == {"p1", "p2"}
    assert isinstance(ida["tracado"], str) and ida["tracado"]
    # Traçado mais usado vence (s1 tem 2 viagens; s1b, 1): longe do Rio seria o s1b.
    assert "-22.0" not in json.dumps(linha)


def test_zeros_a_esquerda_do_codigo_vem_do_gtfs(tmp_path):
    destino = tmp_path / "vivo"
    mapa.gerar(destino, _gtfs(tmp_path / "g.zip"))
    assert (destino / "linhas" / "006.json").exists()
    rotas = json.loads((destino / "rotas.json").read_text(encoding="utf-8"))
    assert rotas["rotas"]["O0006AAA0A"] == "006"
    assert rotas["rotas"]["O0636AAA0A"] == "636"


def test_cobertura_lista_linhas_do_painel_sem_tracado(tmp_path):
    destino = tmp_path / "vivo"
    mapa.gerar(destino, _gtfs(tmp_path / "g.zip"), ["636", "006", "999", "014"])
    cobertura = json.loads((destino / "rotas.json").read_text(encoding="utf-8"))["cobertura"]
    assert cobertura["painel_sem_tracado"] == ["014", "999"]
    assert cobertura["linhas_com_tracado"] == 2
    assert cobertura["linhas_do_painel"] == 4


def test_comando_nao_derruba_o_build_quando_o_gtfs_nao_baixa(monkeypatch, capsys):
    def falha():
        raise ConnectionError("sem rede")

    monkeypatch.setattr(mapa, "baixar_gtfs", falha)
    assert cli.main(["preparar-mapa"]) == 0
    assert "AVISO: mapa sem traçados" in capsys.readouterr().out


def test_comando_obrigatorio_falha_quando_o_gtfs_nao_baixa(monkeypatch):
    def falha():
        raise ConnectionError("sem rede")

    monkeypatch.setattr(mapa, "baixar_gtfs", falha)
    assert cli.main(["preparar-mapa", "--obrigatorio"]) == 1


def test_comando_le_os_codigos_do_painel_e_avisa_quem_ficou_sem_tracado(tmp_path, capsys):
    indice = config.SITE_DADOS / "landing" / "indice.json"
    indice.parent.mkdir(parents=True)
    indice.write_text(
        json.dumps({"colunas": ["codigo", "nome"], "linhas": [["636", "x"], ["014", "y"]]}),
        encoding="utf-8",
    )
    gtfs = _gtfs(tmp_path / "g.zip")
    assert cli.main(["preparar-mapa", "--gtfs", str(gtfs), "--obrigatorio"]) == 0
    saida = capsys.readouterr().out
    assert "1 linhas do painel sem traçado: 014" in saida
    assert (config.SITE_DADOS / "vivo" / "linhas" / "636.json").exists()


def test_gtfs_que_nao_e_zip_e_recusado(tmp_path, monkeypatch):
    class Resposta:
        def raise_for_status(self):
            pass

        def iter_content(self, _tamanho):
            yield b"<html>Requisicao Negada</html>"

    monkeypatch.setattr(mapa.requests, "get", lambda *a, **k: Resposta())
    with pytest.raises(ValueError, match="ZIP"):
        mapa.baixar_gtfs(tmp_path / "x.zip")
    assert not (tmp_path / "x.zip").exists()


def test_cartao_da_linha_leva_so_os_campos_do_mapa(tmp_path):
    destino = tmp_path / "vivo"
    registro = {
        "codigo": "636",
        "nome": "Alfa - Beta",
        "consorcio": "Transcarioca",
        "sistema": "SPPO",
        "nota": {"trimestre": "2026T3", "nota": 0.74},
        "ar": {"pct_com_ar": 0.9, "viagens": 100},
        "movimento": {"dia_util": [1] * 24},  # pesado e inútil para o mapa: não entra
    }
    mapa.gerar(
        destino,
        _gtfs(tmp_path / "g.zip"),
        cartoes={"636": registro},
        periodos={"nota": "2026T3"},
    )
    linha = json.loads((destino / "linhas" / "636.json").read_text(encoding="utf-8"))
    assert linha["cartao"]["nota"] == {"trimestre": "2026T3", "nota": 0.74}
    assert linha["cartao"]["consorcio"] == "Transcarioca"
    assert "movimento" not in linha["cartao"]
    assert (
        json.loads((destino / "linhas" / "006.json").read_text(encoding="utf-8"))["cartao"] is None
    )
    rotas = json.loads((destino / "rotas.json").read_text(encoding="utf-8"))
    assert rotas["periodos"] == {"nota": "2026T3"}


class _ClienteFalso:
    """Cliente de BigQuery de mentira: devolve a data mais nova ou falha."""

    def __init__(self, inicio=None, erro=None):
        self.inicio, self.erro = inicio, erro

    def consultar(self, sql, parametros):
        import pyarrow as pa

        if self.erro:
            raise self.erro
        from datetime import date

        return pa.table({"inicio": [date.fromisoformat(self.inicio) if self.inicio else None]})


def test_escolher_gtfs_sem_bigquery_mantem_o_zip(tmp_path):
    zip_local = _gtfs(tmp_path / "g.zip")
    caminho, rel = mapa.escolher_gtfs(zip_local, None)
    assert caminho == zip_local and rel["fonte"] == "zip" and rel["zip_inicio"] == "2026-01-01"


def test_escolher_gtfs_bigquery_igual_ou_mais_velho_mantem_o_zip(tmp_path):
    zip_local = _gtfs(tmp_path / "g.zip")
    caminho, rel = mapa.escolher_gtfs(zip_local, _ClienteFalso("2026-01-01"))
    assert caminho == zip_local and rel["fonte"] == "zip"


def test_escolher_gtfs_falha_do_bigquery_mantem_o_zip(tmp_path):
    zip_local = _gtfs(tmp_path / "g.zip")
    caminho, rel = mapa.escolher_gtfs(zip_local, _ClienteFalso(erro=RuntimeError("sem acesso")))
    assert caminho == zip_local and "falhou" in rel["motivo"]


def test_escolher_gtfs_bigquery_mais_novo_e_usado(tmp_path, monkeypatch):
    zip_local = _gtfs(tmp_path / "g.zip")
    novo = _gtfs(tmp_path / "bq.zip")
    pedidos = []
    monkeypatch.setattr(mapa, "gtfs_do_bigquery", lambda c, i, *a: pedidos.append(i) or novo)
    caminho, rel = mapa.escolher_gtfs(zip_local, _ClienteFalso("2026-12-05"))
    assert caminho == novo and pedidos == ["2026-12-05"] and rel["fonte"] == "bigquery"


def test_toda_consulta_de_gtfs_filtra_por_feed_start_date():
    for sql in mapa._SQL_GTFS.values():
        assert "feed_start_date = @feed" in sql


def test_exigir_bigquery_falha_quando_o_zip_foi_usado(tmp_path, monkeypatch, capsys):
    gtfs = _gtfs(tmp_path / "g.zip")
    monkeypatch.setattr(config, "PROJETO_GCP", "")
    assert cli.main(["preparar-mapa", "--gtfs", str(gtfs), "--exigir-bigquery"]) == 1
    assert "o BigQuery era obrigatório" in capsys.readouterr().out
    # Sem a exigência (emergência), o ZIP segue valendo.
    assert cli.main(["preparar-mapa", "--gtfs", str(gtfs)]) == 0


def test_cores_das_linhas_usa_route_color_oficial_e_ignora_cor_invalida():
    rotas = {
        "a": {"route_short_name": "636", "route_color": "1B47B9"},
        "b": {"route_short_name": "636", "route_color": "1b47b9"},
        "c": {"route_short_name": "636", "route_color": "FF7600"},
        "d": {"route_short_name": "006", "route_color": "#EA0A2A"},
        "e": {"route_short_name": "999", "route_color": ""},
        "f": {"route_short_name": "888", "route_color": "zzz"},
        "g": {"route_short_name": "777"},
    }
    assert mapa.cores_das_linhas(rotas) == {"006": "ea0a2a", "636": "1b47b9"}


def test_gerar_escreve_cores_json_com_a_cor_do_gtfs(tmp_path):
    gtfs = _gtfs(tmp_path / "g.zip")
    with zipfile.ZipFile(gtfs) as zf:
        arquivos = {n: zf.read(n) for n in zf.namelist()}
    arquivos["routes.txt"] = (
        "route_id,route_short_name,route_long_name,route_color,route_text_color\n"
        "O0636AAA0A,636,Alfa - Beta,1DA527,FFFFFF\n"
        "O0006AAA0A,006,Gama - Delta,,\n"
        "O0999AAA0A,999,Sem traçado,B1B1B1,000000\n"
    ).encode()
    with zipfile.ZipFile(gtfs, "w") as zf:
        for nome, conteudo in arquivos.items():
            zf.writestr(nome, conteudo)
    destino = tmp_path / "vivo"
    mapa.gerar(destino, gtfs)
    cores = json.loads((destino / "cores.json").read_text(encoding="utf-8"))
    assert cores["cores"] == {"636": "1da527", "999": "b1b1b1"}


def test_gerar_escreve_brt_json_com_horario_por_tipo_de_dia(tmp_path):
    arquivos = {
        "feed_info.txt": "feed_start_date,feed_end_date,feed_version\n20260101,20261231,v1\n",
        "routes.txt": (
            "route_id,route_short_name,route_long_name,route_desc\n"
            "20000101130,10,Santa Cruz - Alvorada,Expresso\n"
            "20000EXEC1110,ESP01,Galeão - Gentileza,Direto\n"
            "O0636AAA0A,636,Alfa - Beta,\n"
        ),
        "trips.txt": (
            "trip_id,route_id,service_id,trip_headsign,direction_id,shape_id\n"
            "a,20000101130,U_REG,Alvorada,0,s1\nb,20000101130,U_REG,Santa Cruz,1,s1\n"
            "c,20000101130,S_REG,Alvorada,0,s1\n"
        ),
        "frequencies.txt": (
            "trip_id,start_time,end_time,headway_secs\n"
            "a,04:40:00,10:00:00,600\nb,22:00:00,29:00:00,3600\nc,06:00:00,20:00:00,900\n"
        ),
        "shapes.txt": (
            "shape_id,shape_pt_sequence,shape_pt_lat,shape_pt_lon\ns1,0,-22.9,-43.2\ns1,1,-22.8,-43.1\n"
        ),
        "stops.txt": "stop_id,stop_name,stop_lat,stop_lon\n",
        "stop_times.txt": "trip_id,stop_sequence,stop_id\n",
    }
    zip_gtfs = tmp_path / "g.zip"
    with zipfile.ZipFile(zip_gtfs, "w") as zf:
        for nome, texto in arquivos.items():
            zf.writestr(nome, texto)
    mapa.gerar(tmp_path / "vivo", zip_gtfs)
    brt = json.loads((tmp_path / "vivo" / "brt.json").read_text(encoding="utf-8"))
    assert [x["codigo"] for x in brt["linhas"]] == ["10"]  # ESP01 e ônibus comum ficam de fora
    x = brt["linhas"][0]
    assert x["tipo"] == "Expresso"
    assert x["horario"] == {"u": [280, 1740], "s": [360, 1200]}


def _gtfs_com_horarios(caminho: Path, *, com_horarios: bool = True) -> Path:
    """GTFS com frequencies.txt e horários em stop_times.txt (linha 232 com duas variantes)."""
    arquivos = {
        "feed_info.txt": "feed_start_date,feed_end_date,feed_version\n20261201,20271231,v9\n",
        "routes.txt": (
            "route_id,route_short_name,route_long_name\n"
            "O0232AAA0A,232,Lins - Castelo\nO0232AAB0A,232,Lins - Castelo (variante)\n"
        ),
        "trips.txt": (
            "trip_id,route_id,service_id,trip_headsign,direction_id,shape_id\n"
            "m1,O0232AAA0A,U_REG,Castelo,0,s1\nm2,O0232AAA0A,U_REG,Castelo,0,s1\n"
            "m3,O0232AAA0A,D_REG,Lins,1,s2\nm4,O0232AAB0A,U_REG,Castelo,0,s1\n"
            "m5,O0232AAA0A,U_REG,Castelo,0,s1\n"
        ),
        "frequencies.txt": (
            "trip_id,start_time,end_time,headway_secs,exact_times\n"
            "m1,06:00:00,08:00:00,120,0\nm2,22:00:00,25:00:00,1800,0\n"
            "m3,05:00:00,06:00:00,1800,0\nm4,06:00:00,07:00:00,600,0\n"
            "m5,09:00:00,10:00:00,600,0\n"
        ),
        "shapes.txt": (
            "shape_id,shape_pt_sequence,shape_pt_lat,shape_pt_lon\n"
            "s1,0,-22.90,-43.20\ns1,1,-22.91,-43.19\ns2,0,-22.91,-43.19\ns2,1,-22.90,-43.20\n"
        ),
        "stops.txt": (
            "stop_id,stop_name,stop_lat,stop_lon\np1,Um,-22.90,-43.20\np2,Dois,-22.91,-43.19\n"
        ),
        "stop_times.txt": (
            "trip_id,stop_sequence,stop_id,arrival_time,departure_time\n"
            "m1,1,p1,06:00:00,06:00:00\nm1,2,p2,06:58:00,06:58:00\n"
            "m2,1,p1,22:00:00,22:00:00\nm2,2,p2,22:45:30,22:45:30\n"
            "m3,2,p1,05:36:00,05:36:00\nm3,1,p2,05:00:00,05:00:00\n"
            "m4,1,p1,06:00:00,06:00:00\nm4,2,p2,06:50:00,06:50:00\n"
            "m5,1,p1,09:00:00,09:00:00\nm5,2,p2,15:00:00,15:00:00\n"
        )
        if com_horarios
        else "trip_id,stop_sequence,stop_id\nm1,1,p1\nm1,2,p2\nm3,1,p2\nm3,2,p1\n",
    }
    if not com_horarios:
        del arquivos["frequencies.txt"]
    with zipfile.ZipFile(caminho, "w") as zf:
        for nome, texto in arquivos.items():
            zf.writestr(nome, texto)
    return caminho


def test_quadro_previsto_traz_intervalo_e_duracao_por_faixa_sentido_e_dia(tmp_path):
    destino = tmp_path / "vivo"
    mapa.gerar(destino, _gtfs_com_horarios(tmp_path / "g.zip"))
    linha = json.loads((destino / "linhas" / "232.json").read_text(encoding="utf-8"))
    # [sentido, início (min), fim (min), intervalo (s), duração (min)]; variantes do mesmo código
    # juntas, em ordem.
    assert linha["previsto"] == {
        "u": [[0, 360, 420, 600, 50], [0, 360, 480, 120, 58], [0, 1320, 1500, 1800, 46]],
        "d": [[1, 300, 360, 1800, 36]],
    }
    # m5 (viagem de 6 h) é erro de cadastro: fica de fora.
    rotas = json.loads((destino / "rotas.json").read_text(encoding="utf-8"))
    assert rotas["previsto_gtfs"]["versao"] == "v9"


def test_quadro_previsto_sem_horarios_nao_inventa_e_usa_o_zip_publico(tmp_path):
    sem = _gtfs_com_horarios(tmp_path / "bq.zip", com_horarios=False)
    destino = tmp_path / "vivo"
    mapa.gerar(destino, sem)
    linha = json.loads((destino / "linhas" / "232.json").read_text(encoding="utf-8"))
    assert linha["previsto"] is None
    publico = _gtfs_com_horarios(tmp_path / "publico.zip")
    mapa.gerar(destino, sem, gtfs_previsto=publico)
    linha = json.loads((destino / "linhas" / "232.json").read_text(encoding="utf-8"))
    assert linha["previsto"]["d"] == [[1, 300, 360, 1800, 36]]


class _BigQueryDoZip:
    """Cliente falso: responde às consultas de `_SQL_GTFS` com as tabelas de um ZIP de teste.

    Os horários de `stop_times` voltam como duração (como o TIME/INTERVAL do BigQuery), para
    conferir que viram "H:MM:SS" no ZIP montado.
    """

    def __init__(self, zip_origem: Path):
        self.zip = zip_origem

    def consultar(self, sql, params):
        import csv
        import io
        import re
        from datetime import timedelta

        import pyarrow as pa

        tabela = re.search(r"rj-smtr\.gtfs\.(\w+)", sql).group(1)
        if tabela == "feed_info":
            return pa.table(
                {
                    "feed_start_date": [params["feed"]],
                    "feed_end_date": [None],
                    "feed_version": ["v"],
                }
            )
        colunas = [c.strip() for c in re.search(r"SELECT (.+?) FROM", sql).group(1).split(",")]
        with zipfile.ZipFile(self.zip) as zf:
            linhas = list(csv.DictReader(io.StringIO(zf.read(f"{tabela}.txt").decode("utf-8"))))
        dados = {c: [linha.get(c) for linha in linhas] for c in colunas}
        if tabela == "stop_times":
            for c in ("arrival_time", "departure_time"):
                dados[c] = [timedelta(seconds=mapa._segundos(v)) if v else None for v in dados[c]]
        return pa.table(dados)


def test_bigquery_traz_horarios_e_frequencias_para_os_previstos(tmp_path):
    """Rodada B (18/12/2026): a duração dos ônibus previstos sai do BigQuery, não só do ZIP."""
    origem = _gtfs_com_horarios(tmp_path / "origem.zip")
    montado = mapa.gtfs_do_bigquery(_BigQueryDoZip(origem), "2026-12-01", tmp_path / "bq.zip")
    with zipfile.ZipFile(montado) as zf:
        assert "frequencies.txt" in zf.namelist()
        assert "m1,2,p2,6:58:00,6:58:00" in zf.read("stop_times.txt").decode("utf-8")
    destino = tmp_path / "vivo"
    mapa.gerar(destino, montado)  # sem ZIP público de reserva
    linha = json.loads((destino / "linhas" / "232.json").read_text(encoding="utf-8"))
    assert linha["previsto"]["d"] == [[1, 300, 360, 1800, 36]]
    assert len(linha["previsto"]["u"]) == 3

import json
import re
import subprocess
from datetime import date
from pathlib import Path

import pyarrow as pa
import pytest
import sqlglot

from painel import interno, site


@pytest.mark.parametrize("nome", interno.JANELAS)
def test_consultas_internas_validas(nome):
    sql = interno.consulta(nome)
    assert "@inicio" in sql and "@fim" in sql
    sqlglot.parse_one(re.sub(r"@\w+", "DATE '2026-01-01'", sql), read="bigquery")


class Falso:
    bytes_lidos = 0

    def __init__(self):
        self.chamadas = []

    def consultar(self, sql, parametros):
        self.chamadas.append(parametros)
        if "lacre" in sql:
            raise RuntimeError("403 negado")
        return pa.table({"placa": ["XXX0A00"], "data": [date(2026, 1, 2)], "v": [float("nan")]})


def test_coletar_grava_json_e_registra_falhas(tmp_path):
    cliente = Falso()
    itens = interno.coletar(cliente, tmp_path)
    assert len(cliente.chamadas) == len(interno.JANELAS)
    assert any(i.startswith("❌ lacres_veiculo") for i in itens)
    dados = json.loads((tmp_path / "frota.json").read_text(encoding="utf-8"))
    assert dados["linhas"] == [["XXX0A00", "2026-01-02", None]]
    assert not (tmp_path / "lacres_veiculo.json").exists()
    assert (tmp_path / "coleta.json").exists()


def test_pasta_interna_esta_fora_do_git():
    raiz = Path(interno.__file__).resolve().parents[3]
    caminho = "dados-sensiveis/frota/teste.json"
    r = subprocess.run(["git", "check-ignore", "-q", caminho], cwd=raiz, check=False)
    if r.returncode == 128:
        pytest.skip("fora de um repositório git")
    assert r.returncode == 0, "dados-sensiveis/ precisa estar no .gitignore"


def test_site_so_copia_internos_fora_do_github(tmp_path, monkeypatch):
    pasta = tmp_path / "dados-sensiveis" / "frota"
    pasta.mkdir(parents=True)
    (pasta / "frota.json").write_text('{"colunas":[],"linhas":[]}', encoding="utf-8")
    destino = tmp_path / "saida"

    monkeypatch.setenv("GITHUB_ACTIONS", "true")
    site.preparar(raiz=tmp_path, destino=destino)
    assert not (destino / "interno").exists()

    monkeypatch.delenv("GITHUB_ACTIONS")
    site.preparar(raiz=tmp_path, destino=destino)
    assert (destino / "interno" / "frota.json").exists()


def test_cli_recusa_saida_dentro_de_dados(tmp_path, monkeypatch):
    from painel import cli

    assert cli.main(["interno", "--saida", str(interno.config.DADOS / "x")]) == 1

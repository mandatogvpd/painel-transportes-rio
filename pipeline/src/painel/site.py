"""Gera os arquivos que o site lê, a partir do histórico em dados/historico.

Roda no build do site (scripts/construir-site.sh). A pasta site/public/dados não vai para o
Git: é sempre refeita a partir do histórico, que é a fonte da verdade.
"""

from __future__ import annotations

import json
import os
import re
import shutil
from datetime import datetime
from pathlib import Path

import pyarrow as pa
import pyarrow.parquet as pq

from painel import config, historico
from painel.fontes import FONTES
from painel.iqt import INDICADORES, NOME_INDICADORES


def _json(destino: Path, dados: object) -> None:
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_text(
        json.dumps(dados, ensure_ascii=False, separators=(",", ":"), default=str),
        encoding="utf-8",
    )


def _colunar(tabela: pa.Table) -> dict:
    """JSON compacto: nomes das colunas uma vez e as linhas como listas."""
    return {
        "colunas": tabela.column_names,
        "linhas": [list(r.values()) for r in tabela.to_pylist()],
    }


_SUFIXOS_JURIDICOS = re.compile(r"[\s,]+(LTDA\.?|S\.?\s?/?\s?A\.?|ME|EPP|EIRELI)\s*$", re.I)
_PALAVRAS_MIUDAS = {"de", "da", "do", "das", "dos", "e"}
_ACENTOS = {"viacao": "Viação", "gracas": "Graças", "maritimos": "Marítimos"}
# Empresa de bilhetagem (Jaé): aparece em quase toda linha do cadastro, mas não opera ônibus.
_NAO_OPERA = "BILHETE DIGITAL"


def nome_curto_empresa(nome: str) -> str:
    """'AUTO VIACAO JABOUR LTDA.' -> 'Auto Viação Jabour' (sem sufixo jurídico, caixa de título)."""
    texto = " ".join(nome.split())
    anterior = None
    while anterior != texto:
        anterior = texto
        texto = _SUFIXOS_JURIDICOS.sub("", texto)
    palavras = []
    for i, palavra in enumerate(texto.split(" ")):
        chave = palavra.lower()
        if chave in _ACENTOS:
            palavras.append(_ACENTOS[chave])
        elif i > 0 and chave in _PALAVRAS_MIUDAS:
            palavras.append(chave)
        else:
            palavras.append(palavra.capitalize())
    return " ".join(palavras)


def empresas_por_servico(base: Path) -> dict[str, str]:
    """Empresas que operam cada serviço hoje, pelo cadastro da SMTR (versão mais recente).

    Só vínculos vigentes (sem data de fim). O código do serviço na Jaé é o mesmo do IQT.
    Serviços com mais de uma empresa trazem todas, em ordem alfabética, separadas por "; ".
    """
    arquivos = historico.retratos("cadastro_servico_operadora", base)
    if not arquivos:
        return {}
    tabela = pq.read_table(arquivos[-1], columns=["servico_jae", "empresa", "data_fim_validade"])
    por_servico: dict[str, set[str]] = {}
    for linha in tabela.to_pylist():
        empresa = linha["empresa"]
        if linha["data_fim_validade"] is not None or not empresa or not linha["servico_jae"]:
            continue
        if _NAO_OPERA in empresa.upper():
            continue
        por_servico.setdefault(linha["servico_jae"], set()).add(nome_curto_empresa(empresa))
    return {s: "; ".join(sorted(e)) for s, e in por_servico.items()}


def _ultima_execucao(raiz: Path) -> dict | None:
    arquivos = sorted((raiz / "dados" / "execucoes").glob("*/*.json"))
    if not arquivos:
        return None
    registro = json.loads(arquivos[-1].read_text(encoding="utf-8"))
    return {
        "inicio": registro["inicio"],
        "fim": registro["fim"],
        "situacoes": {f["fonte"]: f["situacao"] for f in registro["fontes"]},
    }


def meta(raiz: Path | None = None) -> dict:
    raiz = raiz or config.RAIZ
    base = raiz / "dados" / "historico"
    fontes = []
    for f in FONTES:
        item = {
            "nome": f.nome,
            "descricao": f.descricao,
            "tipo": f.tipo,
            "frequencia": f.frequencia,
            "tabelas_origem": list(f.tabelas_origem),
            "observacoes": list(f.observacoes),
        }
        if f.tipo == "diaria":
            dias = historico.dias_existentes(f.nome, base)
            item |= {
                "primeira_data": dias[0].isoformat() if dias else None,
                "ultima_data": dias[-1].isoformat() if dias else None,
                "dias": len(dias),
            }
        else:
            arquivos = historico.retratos(f.nome, base)
            item |= {
                "versao_de": arquivos[-1].stem if arquivos else None,
                "versoes": len(arquivos),
            }
        fontes.append(item)
    trimestres = sorted(a.stem for a in (base / "iqt").glob("*.parquet"))
    return {
        "gerado_em": datetime.now(config.FUSO).isoformat(timespec="seconds"),
        "fontes": fontes,
        "iqt": {
            "trimestres": trimestres,
            "ultimo": trimestres[-1] if trimestres else None,
            "trimestres_com_agregados": sorted(
                a.stem for a in (base / "iqt_consorcio").glob("*.parquet")
            ),
        },
        "ultima_execucao": _ultima_execucao(raiz),
    }


def preparar(raiz: Path | None = None, destino: Path | None = None) -> list[str]:
    raiz = raiz or config.RAIZ
    destino = destino or config.SITE_DADOS
    if destino.exists():
        shutil.rmtree(destino)
    destino.mkdir(parents=True)
    feitos = []

    informacoes = meta(raiz)
    _json(destino / "meta.json", informacoes)
    feitos.append("meta.json")

    arquivos_iqt = sorted((raiz / "dados" / "historico" / "iqt").glob("*.parquet"))
    if arquivos_iqt:
        # Só os trimestres de 2026 em diante têm a coluna "consorcio": nos demais fica vazia.
        tabela = pa.concat_tables(
            [pq.read_table(a) for a in arquivos_iqt], promote_options="default"
        )
        colunas = ["trimestre", "servico"]
        if "consorcio" in tabela.column_names:
            colunas.append("consorcio")
        tabela = tabela.select([*colunas, "km_planejada", *INDICADORES, "iqt"])
        # Empresa de cada serviço (cadastro da SMTR, situação atual): não vem do relatório do IQT.
        empresas = empresas_por_servico(raiz / "dados" / "historico")
        tabela = tabela.append_column(
            "empresas",
            pa.array([empresas.get(s) for s in tabela["servico"].to_pylist()], pa.string()),
        )
        _json(destino / "iqt" / "servicos.json", _colunar(tabela))
        _json(destino / "iqt" / "indicadores.json", NOME_INDICADORES)
        feitos.append(f"iqt/servicos.json ({tabela.num_rows} linhas)")
    for tipo in ("consorcio", "sociedade"):
        arquivos = sorted((raiz / "dados" / "historico" / f"iqt_{tipo}").glob("*.parquet"))
        if not arquivos:
            continue
        agregada = pa.concat_tables([pq.read_table(a) for a in arquivos])
        agregada = agregada.select(["trimestre", tipo, "n_servicos", "iqt", "km_planejada_milhoes"])
        _json(destino / "iqt" / f"por_{tipo}.json", _colunar(agregada))
        feitos.append(f"iqt/por_{tipo}.json ({agregada.num_rows} linhas)")

    from painel import paineis

    for caminho, dados in paineis.preparar(raiz / "dados" / "historico").items():
        _json(destino / caminho, dados)
        feitos.append(f"{caminho} ({len(dados.get('linhas', []))} linhas)")

    # Contorno completo dos bairros: só para o build ligar cada hexágono ao seu bairro.
    # Fica fora de site/public (não é publicado) e fora do Git (.cache/).
    cache_build = raiz / "site" / ".cache"
    completos = paineis.bairros_completos(raiz / "dados" / "historico")
    arquivo_completo = cache_build / "bairros_completo.json"
    if completos:
        _json(arquivo_completo, completos)
        feitos.append("site/.cache/bairros_completo.json (só para o build, não publicado)")
    elif arquivo_completo.exists():
        arquivo_completo.unlink()

    # USO INTERNO: só no computador do gabinete, nunca no build da publicação (GitHub).
    pasta_interna = raiz / "dados-sensiveis" / "frota"
    if pasta_interna.is_dir() and os.environ.get("GITHUB_ACTIONS") != "true":
        for arquivo in sorted(pasta_interna.glob("*.json")):
            (destino / "interno").mkdir(exist_ok=True)
            shutil.copy2(arquivo, (destino / "interno").joinpath(arquivo.name))
            feitos.append(f"interno/{arquivo.name} (uso interno, fora do Git)")
    return feitos

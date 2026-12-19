"""Gera os arquivos que o site lê, a partir do histórico em dados/historico.

Roda no build do site (scripts/construir-site.sh). A pasta site/public/dados não vai para o
Git: é sempre refeita a partir do histórico, que é a fonte da verdade.
"""

from __future__ import annotations

import json
import re
import shutil
from datetime import date, datetime, timedelta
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
_SEM_NOME = "(NÃO INFORMADO)"  # o que a consulta de receita grava quando a operadora vem vazia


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


# Corte para achar a empresa de um serviço pela receita (ver empresas_pela_receita).
PARTE_MINIMA_EMPRESA = 0.05


def _datas_do_trimestre(trimestre: str) -> tuple[date, date]:
    """ "2026T3" -> (01/07/2026, 30/09/2026)."""
    ano, tri = int(trimestre[:4]), int(trimestre[5])
    inicio = date(ano, 3 * (tri - 1) + 1, 1)
    proximo = date(ano + (tri == 4), 1 if tri == 4 else 3 * tri + 1, 1)
    return inicio, proximo - timedelta(days=1)


def empresas_pela_receita(base: Path, trimestres: list[str]) -> dict[tuple[str, str], str]:
    """Empresas que receberam pelas passagens de cada serviço, em cada trimestre do IQT.

    Serve de reserva para os serviços que o cadastro de operadoras não resolve (linhas em teste,
    LECDs, serviços que já deixaram de operar, e serviços cujo único vínculo é a "CBD Bilhete
    Digital", que não opera ônibus). Vem da tabela de pagamentos do Jaé (jae_receita_dia), que
    traz a empresa de cada linha. Só entram empresas com pelo menos 5% das transações do serviço
    no trimestre, para não listar quem aparece por engano. Ordem alfabética, separadas por "; ".
    A chave é (trimestre, serviço).
    """
    resultado: dict[tuple[str, str], str] = {}
    for trimestre in trimestres:
        inicio, fim = _datas_do_trimestre(trimestre)
        tabela = historico.ler_dias(
            "jae_receita_dia", inicio, fim, ["servico_jae", "empresa", "transacoes"], base
        )
        if tabela is None:
            continue
        soma = tabela.group_by(["servico_jae", "empresa"]).aggregate([("transacoes", "sum")])
        transacoes: dict[str, dict[str, int]] = {}
        for linha in soma.to_pylist():
            empresa, servico = linha["empresa"], linha["servico_jae"]
            if not empresa or not servico or empresa.upper() == _SEM_NOME:
                continue
            if _NAO_OPERA in empresa.upper():
                continue
            transacoes.setdefault(servico, {})[empresa] = linha["transacoes_sum"] or 0
        for servico, por_empresa in transacoes.items():
            total = sum(por_empresa.values())
            if total <= 0:
                continue
            escolhidas = {
                nome_curto_empresa(e)
                for e, n in por_empresa.items()
                if n / total >= PARTE_MINIMA_EMPRESA
            }
            if escolhidas:
                resultado[(trimestre, servico)] = "; ".join(sorted(escolhidas))
    return resultado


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
        # Quando o cadastro não resolve o serviço, vale a empresa que recebeu pelas passagens da
        # linha naquele trimestre (`empresas_fonte` diz de onde veio cada uma).
        cadastro = empresas_por_servico(raiz / "dados" / "historico")
        servicos = tabela["servico"].to_pylist()
        trimestres = tabela["trimestre"].to_pylist()
        pela_receita = empresas_pela_receita(raiz / "dados" / "historico", sorted(set(trimestres)))
        chaves = list(zip(trimestres, servicos, strict=True))
        tabela = tabela.append_column(
            "empresas",
            pa.array([cadastro.get(s) or pela_receita.get((t, s)) for t, s in chaves], pa.string()),
        )
        tabela = tabela.append_column(
            "empresas_fonte",
            pa.array(
                [
                    "cadastro" if s in cadastro else "receita" if (t, s) in pela_receita else None
                    for t, s in chaves
                ],
                pa.string(),
            ),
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

    # Frota por veículo: dado público da Prefeitura (decisão do gabinete em 17/12/2026), entra no
    # site publicado como qualquer outra aba. A pasta mantém o nome antigo `dados-sensiveis/`.
    pasta_interna = raiz / "dados-sensiveis" / "frota"
    if pasta_interna.is_dir():
        for arquivo in sorted(pasta_interna.glob("*.json")):
            (destino / "interno").mkdir(exist_ok=True)
            shutil.copy2(arquivo, (destino / "interno").joinpath(arquivo.name))
            feitos.append(f"interno/{arquivo.name} (frota por veículo)")
    return feitos

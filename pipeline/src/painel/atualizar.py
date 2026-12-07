"""Atualização incremental de cada fonte."""

from __future__ import annotations

import json
from dataclasses import asdict, dataclass, field
from datetime import date, datetime, timedelta
from pathlib import Path

import pyarrow as pa
import pyarrow.compute as pc

from painel import config, historico, validacao
from painel.bigquery import Consultor, LimiteDeCusto
from painel.fontes import Fonte


@dataclass
class Resultado:
    fonte: str
    tipo: str
    situacao: str = "ok"  # ok | sem_novidade | aviso | erro
    periodo: str = ""
    novos: int = 0
    alterados: int = 0
    iguais: int = 0
    sem_dados: list[str] = field(default_factory=list)
    retidos: list[str] = field(default_factory=list)
    mensagens: list[str] = field(default_factory=list)
    linhas: int = 0

    def resumo(self) -> str:
        partes = [f"{self.novos} novo(s)", f"{self.alterados} corrigido(s)"]
        if self.retidos:
            partes.append(f"{len(self.retidos)} retido(s)")
        if self.sem_dados:
            partes.append(f"{len(self.sem_dados)} sem dados na fonte")
        return ", ".join(partes)


def _lotes(inicio: date, fim: date, tamanho: int):
    atual = inicio
    while atual <= fim:
        ultimo = min(fim, atual + timedelta(days=tamanho - 1))
        yield atual, ultimo
        atual = ultimo + timedelta(days=1)


def _por_dia(tabela: pa.Table) -> dict[date, pa.Table]:
    if tabela.num_rows == 0:
        return {}
    dias = pc.unique(tabela["data"]).to_pylist()
    return {
        d: tabela.filter(pc.equal(tabela["data"], pa.scalar(d, tabela["data"].type))) for d in dias
    }


def _totais_existentes(fonte: Fonte, dias: list[date], ate: date) -> dict[date, float]:
    """Totais diários já gravados, das 8 semanas anteriores a `ate` (para a checagem)."""
    if not fonte.coluna_volume:
        return {}
    desde = ate - timedelta(weeks=9)
    totais = {}
    for d in dias:
        if desde <= d < ate:
            total = historico.total_do_dia(fonte.nome, d, fonte.coluna_volume)
            if total is not None:
                totais[d] = total
    return totais


def atualizar_diaria(
    fonte: Fonte,
    consultor: Consultor,
    hoje: date,
    inicio: date | None = None,
    fim: date | None = None,
    aceitar_anomalias: bool = False,
) -> Resultado:
    resultado = Resultado(fonte.nome, fonte.tipo)
    existentes = historico.dias_existentes(fonte.nome)
    if inicio is None:
        if existentes:
            inicio = existentes[-1] - timedelta(days=fonte.janela_revisao_dias - 1)
        else:
            inicio = fonte.inicio or hoje - timedelta(days=fonte.janela_revisao_dias)
    fim = fim or hoje - timedelta(days=fonte.defasagem_dias)
    if inicio > fim:
        resultado.situacao = "sem_novidade"
        return resultado
    resultado.periodo = f"{inicio.isoformat()} a {fim.isoformat()}"
    conjunto_existentes = set(existentes)
    retidos_por_falta: set[str] = set()  # retidos porque a fonte veio muito abaixo do normal
    totais = _totais_existentes(fonte, existentes, inicio)

    for lote_inicio, lote_fim in _lotes(inicio, fim, fonte.lote_dias):
        tabela = consultor.consultar(
            fonte.consulta,
            {"inicio": lote_inicio, "fim": lote_fim, "limiar": config.LIMIAR_SUPRESSAO},
        )
        tabela = historico.normalizar(tabela)
        validacao.conferir_esquema(tabela, fonte.obrigatorias, fonte.nome)
        repetidas = validacao.duplicadas(tabela, fonte.chaves)
        if repetidas:
            raise validacao.ErroValidacao(
                f"{fonte.nome}: {repetidas} combinação(ões) de chave repetida(s) "
                f"entre {lote_inicio} e {lote_fim}"
            )
        resultado.linhas += tabela.num_rows
        dias = _por_dia(tabela)

        dia = lote_inicio
        while dia <= lote_fim:
            parte = dias.get(dia)
            if parte is None or parte.num_rows == 0:
                if dia in conjunto_existentes:
                    resultado.mensagens.append(
                        f"{dia}: a fonte não devolveu dados para um dia já guardado; "
                        "o arquivo anterior foi mantido"
                    )
                resultado.sem_dados.append(dia.isoformat())
                dia += timedelta(days=1)
                continue

            if fonte.coluna_volume:
                total = float(pc.sum(parte[fonte.coluna_volume]).as_py() or 0)
                volume = validacao.avaliar_volume(dia, total, totais)
                if volume.anomalo and not aceitar_anomalias:
                    resultado.retidos.append(dia.isoformat())
                    if volume.razao is not None and volume.razao < config.ANOMALIA_RAZAO_MINIMA:
                        retidos_por_falta.add(dia.isoformat())
                    resultado.mensagens.append(
                        f"{dia}: volume fora do normal ({volume.descrever()})"
                    )
                    dia += timedelta(days=1)
                    continue
                totais[dia] = total

            estado = historico.gravar_dia(fonte.nome, dia, parte, fonte.chaves)
            if estado == "novo":
                resultado.novos += 1
            elif estado == "alterado":
                resultado.alterados += 1
            else:
                resultado.iguais += 1
            dia += timedelta(days=1)

    # Retido num dia que não será relido amanhã: precisa de alguém olhando, a menos que a causa seja
    # a fonte vir incompleta (volume muito abaixo do normal, como a SMTR fez em novembro de 2026).
    # Isso não é defeito do robô e não se resolve mexendo nele: vira aviso (a execução não fica
    # vermelha todo dia) e o dia é lido de novo sozinho enquanto estiver na janela de releitura.
    limite_releitura = fim - timedelta(days=fonte.janela_revisao_dias - 1)
    fora = sorted(d for d in resultado.retidos if date.fromisoformat(d) < limite_releitura)
    if fora and all(d in retidos_por_falta for d in fora):
        resultado.situacao = "aviso"
        resultado.mensagens.append(
            f"a fonte está incompleta em {len(fora)} dia(s) fora da janela de releitura "
            f"({fora[0]} a {fora[-1]}): o volume veio muito abaixo do normal e o robô não gravou. "
            "Se a fonte corrigir, rode de novo com --inicio para esses dias."
        )
    elif fora:
        resultado.situacao = "erro"
        resultado.mensagens.append(
            "há dias retidos fora da janela de releitura: confira e rode de novo com "
            "--aceitar-anomalias se os números estiverem certos"
        )
    elif resultado.retidos:
        resultado.situacao = "aviso"
    elif resultado.novos == 0 and resultado.alterados == 0:
        resultado.situacao = "sem_novidade"
    return resultado


def atualizar_retrato(fonte: Fonte, consultor: Consultor, hoje: date) -> Resultado:
    resultado = Resultado(fonte.nome, fonte.tipo)
    tabela = consultor.consultar(fonte.consulta, {"inicio": fonte.inicio or date(2000, 1, 1)})
    tabela = historico.normalizar(tabela)
    validacao.conferir_esquema(tabela, fonte.obrigatorias, fonte.nome)
    if tabela.num_rows < fonte.minimo_linhas:
        raise validacao.ErroValidacao(
            f"{fonte.nome}: só {tabela.num_rows} linha(s); o mínimo esperado é "
            f"{fonte.minimo_linhas}"
        )
    repetidas = validacao.duplicadas(tabela, fonte.chaves)
    if repetidas:
        resultado.mensagens.append(f"{repetidas} combinação(ões) de chave repetida(s) na origem")
    resultado.linhas = tabela.num_rows
    estado = historico.gravar_retrato(fonte.nome, hoje, tabela, fonte.chaves)
    if estado == "igual":
        resultado.situacao = "sem_novidade"
        resultado.iguais = 1
    elif estado == "novo":
        resultado.novos = 1
    else:
        resultado.alterados = 1
    if resultado.mensagens and resultado.situacao == "ok":
        resultado.situacao = "aviso"
    return resultado


def atualizar(
    fontes: list[Fonte],
    consultor: Consultor,
    hoje: date | None = None,
    inicio: date | None = None,
    fim: date | None = None,
    aceitar_anomalias: bool = False,
) -> list[Resultado]:
    hoje = hoje or datetime.now(config.FUSO).date()
    resultados = []
    for fonte in fontes:
        try:
            if fonte.tipo == "diaria":
                r = atualizar_diaria(fonte, consultor, hoje, inicio, fim, aceitar_anomalias)
            else:
                r = atualizar_retrato(fonte, consultor, hoje)
        except (validacao.ErroValidacao, LimiteDeCusto) as erro:
            r = Resultado(fonte.nome, fonte.tipo, situacao="erro", mensagens=[str(erro)])
        except Exception as erro:  # noqa: BLE001 - uma fonte com problema não derruba as outras
            r = Resultado(
                fonte.nome,
                fonte.tipo,
                situacao="erro",
                mensagens=[f"{type(erro).__name__}: {erro}"[:2000]],
            )
        resultados.append(r)
    return resultados


def registrar_execucao(
    resultados: list[Resultado], bytes_lidos: int, inicio: datetime, destino: Path | None = None
) -> Path:
    """Guarda um registro de cada execução em dados/execucoes (trilha de auditoria)."""
    fim = datetime.now(config.FUSO)
    pasta = (destino or config.EXECUCOES) / f"{inicio:%Y}"
    pasta.mkdir(parents=True, exist_ok=True)
    arquivo = pasta / f"{inicio:%Y-%m-%dT%H%M%S}.json"
    registro = {
        "inicio": inicio.isoformat(timespec="seconds"),
        "fim": fim.isoformat(timespec="seconds"),
        "gb_lidos": round(bytes_lidos / 1024**3, 3),
        "fontes": [asdict(r) for r in resultados],
    }
    arquivo.write_text(json.dumps(registro, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return arquivo


def relatorio_markdown(resultados: list[Resultado], bytes_lidos: int) -> str:
    simbolos = {"ok": "✅", "sem_novidade": "➖", "aviso": "⚠️", "erro": "❌"}
    linhas = [
        "## Atualização dos dados",
        "",
        f"Dados lidos no BigQuery: **{bytes_lidos / 1024**3:.2f} GB**",
        "",
        "| | Fonte | Período | Resultado | Observações |",
        "|---|---|---|---|---|",
    ]
    for r in resultados:
        obs = "<br>".join(m.replace("|", "\\|") for m in r.mensagens[:5])
        linhas.append(
            f"| {simbolos.get(r.situacao, '')} | `{r.fonte}` | {r.periodo or '—'} | "
            f"{r.resumo()} | {obs} |"
        )
    return "\n".join(linhas) + "\n"

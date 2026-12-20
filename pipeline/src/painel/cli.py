"""Linha de comando do robô: `python -m painel <comando>`."""

from __future__ import annotations

import argparse
import json
import os
import sys
from datetime import date, datetime, timedelta
from pathlib import Path

from painel import config, fontes


def _data(texto: str | None) -> date | None:
    return date.fromisoformat(texto) if texto else None


def _anotacao(nivel: str, titulo: str, texto: str) -> str:
    """Comando de anotação do GitHub Actions (`::notice::`, `::warning::`, `::error::`).

    Anotações aparecem no topo da execução e também podem ser lidas pela API pública,
    o que permite conferir o resultado de uma rotina sem abrir o log inteiro.
    """

    def escapar(valor: str, propriedade: bool = False) -> str:
        valor = valor.replace("%", "%25").replace("\r", "%0D").replace("\n", "%0A")
        return valor.replace(":", "%3A").replace(",", "%2C") if propriedade else valor

    return f"::{nivel} title={escapar(titulo, True)}::{escapar(texto[:60000])}"


def _escrever_resumo(texto: str, arquivo: str | None, titulo: str = "Resumo") -> None:
    print(texto)
    destino = arquivo or os.environ.get("GITHUB_STEP_SUMMARY")
    if destino:
        with open(destino, "a", encoding="utf-8") as saida:
            saida.write(texto + "\n")
    if os.environ.get("GITHUB_ACTIONS") == "true":
        print(_anotacao("notice", titulo, texto))


def cmd_testar_acesso(args: argparse.Namespace) -> int:
    from painel.bigquery import GB, ClienteBigQuery, parametros_usados

    cliente = ClienteBigQuery()
    ontem = datetime.now(config.FUSO).date() - timedelta(days=2)
    linhas = [
        "## Teste de acesso ao data lake",
        "",
        f"Projeto que paga as consultas: `{cliente.projeto}`. Dia de teste: {ontem}.",
        "",
        "### Tabelas de origem",
        "",
        "| Tabela | Abre? | Partição | Linhas | Colunas |",
        "|---|---|---|---|---|",
    ]
    falhas = 0
    tabelas = sorted({t for f in fontes.FONTES for t in f.tabelas_origem})
    for tabela in tabelas:
        try:
            d = cliente.descrever_tabela(tabela)
            colunas = ", ".join(f"`{c}`" for c in d["colunas"])
            linhas.append(
                f"| `{tabela}` | ✅ {d['tipo']} | {d['particao'] or '—'} | "
                f"{d['linhas'] or '—'} | {colunas} |"
            )
        except Exception as erro:  # noqa: BLE001
            falhas += 1
            linhas.append(f"| `{tabela}` | ❌ {type(erro).__name__}: {str(erro)[:160]} | | | |")
    linhas += [
        "",
        "### Custo estimado de cada consulta",
        "",
        "| Fonte | Situação | GB lidos (1 dia ou tabela inteira) |",
        "|---|---|---|",
    ]
    for f in fontes.FONTES:
        params = parametros_usados(
            f.consulta,
            {"inicio": ontem, "fim": ontem, "limiar": config.LIMIAR_SUPRESSAO},
        )
        if f.tipo == "retrato":
            params = parametros_usados(f.consulta, {"inicio": f.inicio or date(2000, 1, 1)})
        try:
            estimado = cliente.estimar(f.consulta, params)
            linhas.append(f"| `{f.nome}` | ✅ | {estimado / GB:.3f} |")
        except Exception as erro:  # noqa: BLE001
            falhas += 1
            linhas.append(f"| `{f.nome}` | ❌ {str(erro)[:200]} | |")
    linhas += _procurar_subsidio(cliente)
    _escrever_resumo("\n".join(linhas), args.resumo, "Teste de acesso")
    return 1 if falhas else 0


def _procurar_subsidio(cliente) -> list[str]:
    """Lista o que o robô enxerga em rj-smtr: ajuda a achar uma tabela pública para o subsídio.

    Não conta como falha: se o Google negar a listagem, só avisa.
    """
    linhas = ["", "### Onde procurar o subsídio (o que o robô enxerga em `rj-smtr`)", ""]
    try:
        datasets = cliente.listar_datasets("rj-smtr")
    except Exception as erro:  # noqa: BLE001
        return [
            *linhas,
            f"Não consegui listar os datasets: {type(erro).__name__}: {str(erro)[:160]}",
        ]
    linhas.append(f"{len(datasets)} datasets: " + ", ".join(f"`{d}`" for d in datasets))
    for dataset in datasets:
        if "subsidio" not in dataset.lower():
            continue
        try:
            tabelas = cliente.listar_tabelas("rj-smtr", dataset)
        except Exception as erro:  # noqa: BLE001
            linhas.append(f"- `{dataset}`: sem listagem ({type(erro).__name__})")
            continue
        nomes = ", ".join(f"`{n}` ({t.lower()})" for n, t in tabelas[:80])
        linhas.append(f"- `{dataset}` ({len(tabelas)} tabelas): {nomes}")
    linhas += _colunas_do_subsidio(cliente)
    linhas += _inventario(cliente, "rj-smtr", datasets)
    linhas += _inventario_datario(cliente)
    return linhas


def _inventario(cliente, projeto: str, datasets: list[str]) -> list[str]:
    """Nome de todas as tabelas de cada dataset (sem colunas), para procurar o valor do subsídio."""
    linhas = ["", f"#### Todas as tabelas de `{projeto}` (nomes)", ""]
    for dataset in datasets:
        try:
            tabelas = cliente.listar_tabelas(projeto, dataset)
        except Exception as erro:  # noqa: BLE001
            linhas.append(f"- `{dataset}`: sem listagem ({type(erro).__name__})")
            continue
        nomes = ", ".join(n for n, _ in tabelas[:60])
        extra = f" (+{len(tabelas) - 60})" if len(tabelas) > 60 else ""
        linhas.append(f"- `{dataset}` ({len(tabelas)}): {nomes}{extra}")
    return linhas


def _inventario_datario(cliente) -> list[str]:
    """DataRio (projeto `datario`): datasets e, nos de transporte, os nomes das tabelas."""
    try:
        datasets = cliente.listar_datasets("datario")
    except Exception as erro:  # noqa: BLE001
        return ["", f"#### DataRio: sem listagem ({type(erro).__name__}: {str(erro)[:120]})"]
    linhas = ["", "#### DataRio (projeto `datario`)", "", f"{len(datasets)} datasets: "]
    linhas[-1] += ", ".join(f"`{d}`" for d in datasets)
    chaves = ("transporte", "mobilidade", "onibus", "smtr", "brt", "bilhet")
    mais = [d for d in datasets if any(c in d.lower() for c in chaves)]
    return linhas + _inventario(cliente, "datario", mais)


# Datasets em que o subsídio apurado deve estar, e que o robô consegue ler.
DATASETS_SUBSIDIO = (
    "dashboard_subsidio_sppo",
    "subsidio",
    "projeto_subsidio_sppo_encontro_contas_v2",
    "br_rj_riodejaneiro_recursos",
    "br_rj_riodejaneiro_rdo",
    "br_rj_riodejaneiro_bilhetagem",
)


def _cobertura(cliente, tabela: str, coluna: str) -> str:
    """Primeira e última data da tabela (só lê a coluna de partição, poucos MB)."""
    try:
        t = cliente.consultar(
            f"SELECT MIN({coluna}) AS a, MAX({coluna}) AS b FROM `{tabela}`", {}
        ).to_pylist()[0]
        return f"de {t['a']} a {t['b']}"
    except Exception as erro:  # noqa: BLE001
        return f"cobertura indisponível: {type(erro).__name__}"


def _colunas_do_subsidio(cliente) -> list[str]:
    """Colunas de cada tabela dos datasets de subsídio, para escrever a consulta sem chutar."""
    linhas = [
        "",
        "#### Colunas das tabelas de subsídio",
        "",
        "| Tabela | Tipo | Partição | Linhas | Colunas |",
        "|---|---|---|---|---|",
    ]
    for dataset in DATASETS_SUBSIDIO:
        try:
            tabelas = cliente.listar_tabelas("rj-smtr", dataset)
        except Exception:  # noqa: BLE001
            continue
        for nome, _ in tabelas:
            completo = f"rj-smtr.{dataset}.{nome}"
            try:
                d = cliente.descrever_tabela(completo)
                colunas = ", ".join(f"`{c}`" for c in d["colunas"])
                particao = (
                    f"{d['particao']} ({_cobertura(cliente, completo, d['particao'])})"
                    if d["particao"]
                    else "—"
                )
                linhas.append(
                    f"| `{completo}` | {d['tipo']} | {particao} | "
                    f"{d['linhas'] or '—'} | {colunas} |"
                )
            except Exception as erro:  # noqa: BLE001
                linhas.append(f"| `{completo}` | ❌ {type(erro).__name__} | | | |")
    return linhas


def cmd_explorar(args: argparse.Namespace) -> int:
    from painel import explorar
    from painel.bigquery import ClienteBigQuery

    cliente = ClienteBigQuery()
    linhas = ["# Exploração do data lake", ""]
    linhas += explorar.perguntas_do_gabinete(cliente)
    linhas += explorar.subsidio(cliente)
    linhas += explorar.auditoria(cliente)
    _escrever_resumo("\n".join(linhas), args.resumo, "Exploração do data lake")
    return 0


def cmd_atualizar(args: argparse.Namespace) -> int:
    from painel.atualizar import atualizar, registrar_execucao, relatorio_markdown
    from painel.bigquery import ClienteBigQuery

    inicio_execucao = datetime.now(config.FUSO)
    selecionadas = fontes.selecionar(args.fontes)
    cliente = ClienteBigQuery()
    resultados = atualizar(
        selecionadas,
        cliente,
        inicio=_data(args.inicio),
        fim=_data(args.fim),
        aceitar_anomalias=args.aceitar_anomalias,
    )
    registrar_execucao(resultados, cliente.bytes_lidos, inicio_execucao)
    _escrever_resumo(
        relatorio_markdown(resultados, cliente.bytes_lidos), args.resumo, "Atualização dos dados"
    )
    return 1 if any(r.situacao == "erro" for r in resultados) else 0


def cmd_iqt(args: argparse.Namespace) -> int:
    from painel import iqt

    mensagens = []
    avisos_coletor, coletor_configurado = iqt.verificar_coletor()
    # O site da SMTR bloqueia servidores: com o coletor do gabinete ativo, nem tenta baixar.
    if not args.sem_download and not coletor_configurado:
        mensagens += iqt.baixar_faltantes(buscar_no_site=not args.sem_busca)
    mensagens += iqt.processar_pasta()
    mensagens += avisos_coletor
    if not any(config.FONTES_IQT.glob("*.pdf")):
        mensagens.append(
            "❌ Nenhum relatório do IQT disponível. Configure o coletor do gabinete "
            "(infra/coletor-iqt/LEIA-ME.md) ou envie os PDFs para dados/fontes/iqt/ "
            "(ver dados/fontes/iqt/LEIA-ME.md)."
        )
    if os.environ.get("GITHUB_ACTIONS") == "true":
        for m in mensagens:
            if m.startswith("⚠️"):
                print(_anotacao("warning", "IQT", m))
    texto = "## IQT (relatórios da SMTR)\n\n" + "\n".join(f"- {m}" for m in mensagens)
    _escrever_resumo(texto, args.resumo, "IQT")
    return 1 if any(m.startswith("❌") for m in mensagens) else 0


def cmd_sondar_smtr(args: argparse.Namespace) -> int:
    from painel import iqt, sonda

    urls = iqt.descobrir_urls(buscar_no_site=False)
    if not urls:
        print("Sem endereços em dados/fontes/iqt/urls.txt para testar.")
        return 1
    texto = "## Sonda do site da SMTR\n\n" + "\n".join(sonda.sondar(urls[-1]))
    texto += "\n\n## Sonda da API de GPS (its.mobilidade.rio)\n\n" + "\n".join(sonda.sondar_gps())
    _escrever_resumo(texto, args.resumo, "Sonda SMTR")
    return 0


def cmd_preparar_site(args: argparse.Namespace) -> int:
    from painel import site

    for item in site.preparar(destino=Path(args.destino) if args.destino else None):
        print(f"gerado: {item}")
    return 0


def cmd_preparar_mapa(args: argparse.Namespace) -> int:
    """Gera os dados fixos do mapa ao vivo (traçados e pontos) a partir do GTFS da SMTR.

    Se o GTFS não puder ser baixado, o build NÃO falha (as outras páginas seguem): o mapa fica sem
    traçados e o aviso aparece no registro. Com `--obrigatorio`, a falha derruba o comando.
    """
    from painel import mapa

    destino = Path(args.destino) if args.destino else config.SITE_DADOS / "vivo"
    cliente = None
    try:
        gtfs = Path(args.gtfs) if args.gtfs else mapa.baixar_gtfs()
        # O ZIP público traz frequencies e horários: é a fonte do quadro previsto se o BigQuery não
        # trouxer.
        gtfs_publico = gtfs
        if not args.so_zip:
            if config.PROJETO_GCP:
                try:
                    from painel.bigquery import ClienteBigQuery

                    cliente = ClienteBigQuery()
                except Exception as erro:  # noqa: BLE001 - sem credencial: segue com o ZIP
                    print(f"AVISO: BigQuery indisponível ({erro})")
            gtfs, fonte = mapa.escolher_gtfs(gtfs, cliente)
            print(
                f"GTFS: {fonte['fonte']} (ZIP {fonte['zip_inicio']}; "
                f"BigQuery {fonte.get('bigquery_inicio')}) - {fonte['motivo']}"
            )
            if args.exigir_bigquery and fonte["fonte"] != "bigquery":
                # Produção: cair no ZIP antigo em silêncio publicaria traçados desatualizados.
                print(f"ERRO: o BigQuery era obrigatório e não foi usado ({fonte['motivo']})")
                return 1
        indice = config.SITE_DADOS / "landing" / "indice.json"
        codigos = None
        if indice.exists():
            dados = json.loads(indice.read_text(encoding="utf-8"))
            posicao = dados["colunas"].index("codigo")
            codigos = [linha[posicao] for linha in dados["linhas"]]
        cartoes = periodos = None
        arquivo_linhas = config.SITE_DADOS / "landing" / "linhas.json"
        if arquivo_linhas.exists():
            landing = json.loads(arquivo_linhas.read_text(encoding="utf-8"))
            cartoes, periodos = landing.get("linhas"), landing.get("periodos")
        from painel import frota as frota_mod

        habitual, periodo_frota = frota_mod.habitual()
        if periodo_frota:
            hoje = datetime.now(config.FUSO).date()
            periodo_frota["dias_especiais"] = frota_mod.dias_especiais(cliente, hoje)
            periodo_frota["calendario_ate"] = (
                hoje + timedelta(days=frota_mod.DIAS_CALENDARIO)
            ).isoformat()
            periodos = {**(periodos or {}), "frota": periodo_frota}
        else:
            print("AVISO: sem histórico gps_frota_5min: o mapa fica sem 'frota abaixo do normal'")
        resumo = mapa.gerar(
            destino, gtfs, codigos, cartoes, periodos, habitual, gtfs_previsto=gtfs_publico
        )
    except Exception as erro:  # noqa: BLE001 - qualquer falha de rede ou de formato
        print(f"AVISO: mapa sem traçados ({type(erro).__name__}: {erro})")
        return 1 if args.obrigatorio else 0
    print(f"gerado: {resumo['linhas']} linhas com traçado (GTFS {resumo['gtfs']})")
    if resumo["painel_sem_tracado"]:
        lista = ", ".join(resumo["painel_sem_tracado"])
        print(f"AVISO: {len(resumo['painel_sem_tracado'])} linhas do painel sem traçado: {lista}")
    return 0


def cmd_interno(args: argparse.Namespace) -> int:
    """Frota por veículo: busca os dados por veículo. Nunca grava dentro de `dados/`."""
    from painel import interno
    from painel.bigquery import ClienteBigQuery

    destino = Path(args.saida) if args.saida else interno.PASTA_LOCAL
    if destino.resolve().is_relative_to(config.DADOS.resolve()):
        print("A pasta de saída não pode ficar dentro de dados/ (vai para o Git).")
        return 1
    itens = interno.coletar(ClienteBigQuery(), destino)
    # O resumo do GitHub mostra só contagens, nunca placas.
    _escrever_resumo("## Dados internos\n\n" + "\n".join(f"- {i}" for i in itens), args.resumo)
    return 1 if all(i.startswith("❌") for i in itens) else 0


def cmd_referencia_infracoes(args: argparse.Namespace) -> int:
    from painel import infracoes
    from painel.bigquery import ClienteBigQuery

    cliente = ClienteBigQuery()
    destino = infracoes.gerar(cliente)
    print(f"Referência de infrações salva em {destino} ({cliente.bytes_lidos / 1e9:.2f} GB lidos)")
    return 0


def cmd_baixar_interno(args: argparse.Namespace) -> int:
    from painel import interno

    execucao = interno.baixar()
    print(f"Dados internos da execução {execucao} salvos em {interno.PASTA_LOCAL}")
    return 0


def cmd_estudo_lotacao(args: argparse.Namespace) -> int:
    """Estudo de calibração da lotação (não vai para o site; docs/ESTUDO-LOTACAO.md)."""
    from painel import lotacao

    linhas = [x.strip() for x in (args.linhas or "").split(",") if x.strip()] or None
    r = lotacao.executar(linhas=linhas)
    print(lotacao.markdown(r).split("## Por hora")[0])
    print(f"Gravado em {lotacao.PASTA_SAIDA}")
    return 0


def cmd_resumo_diario(args: argparse.Namespace) -> int:
    """Resumo diário em off (dados/historico/resumos-diarios/AAAA-MM-DD.json; não vai ao site)."""
    from painel import resumo_diario

    destino = resumo_diario.gravar(config.HISTORICO, _data(args.data))
    print(f"Resumo gravado em {destino}" if destino else "Sem linhas no histórico: nada gravado.")
    return 0


def cmd_dossie(args: argparse.Namespace) -> int:
    """Dossiê numérico interno da Etapa 1B (dados-sensiveis/etapa-1b/, fora do Git e do site)."""
    from painel import dossie

    if args.cruzamento:
        from painel.bigquery import ClienteBigQuery

        cliente = ClienteBigQuery()
        from painel import historico

        fim = _data(args.fim) or historico.dias_existentes("viagens_servico_dia")[-1]
        meta = dossie.executar_cruzamento(cliente, fim)
        print(f"Cruzamento Jaé x GPS guardado em {meta.parent} ({cliente.bytes_lidos} bytes)")
    cliente_gtfs = None
    try:
        from painel.bigquery import ClienteBigQuery

        cliente_gtfs = ClienteBigQuery()
    except Exception as erro:  # noqa: BLE001 - sem credencial: segue com o ZIP
        print(f"AVISO: BigQuery indisponível para o GTFS ({erro}); usando o ZIP")
    gtfs, info = dossie.gtfs_vigente(cliente_gtfs)
    if cliente_gtfs is not None:
        info["bytes_lidos"] = cliente_gtfs.bytes_lidos
    info = dossie.registrar_copia_gtfs(gtfs, info)
    print(
        f"GTFS: {info.get('fonte')} (BigQuery {info.get('bigquery_inicio')}) - "
        f"{info.get('motivo')}; {info.get('bytes_lidos', 0)} bytes faturados"
    )
    dossie.gravar(config.HISTORICO, gtfs_zip=gtfs, gtfs_info=info)
    print(f"Dossiê gravado em {dossie.PASTA_SAIDA}")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="painel", description="Robô de dados do painel")
    sub = parser.add_subparsers(dest="comando", required=True)

    p = sub.add_parser("testar-acesso", help="confere acesso e custo de cada tabela")
    p.add_argument("--resumo", help="arquivo onde anexar o relatório em Markdown")
    p.set_defaults(func=cmd_testar_acesso)

    p = sub.add_parser("explorar", help="audita todas as tabelas e testa o cálculo do subsídio")
    p.add_argument("--resumo", help="arquivo onde anexar o relatório em Markdown")
    p.set_defaults(func=cmd_explorar)

    p = sub.add_parser("sondar-smtr", help="testa se o site da SMTR aceita o robô")
    p.add_argument("--resumo", help="arquivo onde anexar o relatório em Markdown")
    p.set_defaults(func=cmd_sondar_smtr)

    p = sub.add_parser("atualizar", help="busca dados novos nas fontes")
    p.add_argument("--fontes", default="", help="nomes separados por vírgula (vazio = todas)")
    p.add_argument("--inicio", help="AAAA-MM-DD: força a releitura a partir desta data")
    p.add_argument("--fim", help="AAAA-MM-DD: última data a buscar")
    p.add_argument(
        "--aceitar-anomalias",
        action="store_true",
        help="grava mesmo dias com volume fora do normal (use depois de conferir)",
    )
    p.add_argument("--resumo", help="arquivo onde anexar o relatório em Markdown")
    p.set_defaults(func=cmd_atualizar)

    p = sub.add_parser("iqt", help="baixa e lê os PDFs do IQT")
    p.add_argument("--sem-download", action="store_true", help="só lê os PDFs já na pasta")
    p.add_argument("--sem-busca", action="store_true", help="não procura PDFs novos no site")
    p.add_argument("--resumo", help="arquivo onde anexar o relatório em Markdown")
    p.set_defaults(func=cmd_iqt)

    p = sub.add_parser("preparar-site", help="gera site/public/dados a partir do histórico")
    p.add_argument("--destino", help="pasta de saída (padrão: site/public/dados)")
    p.set_defaults(func=cmd_preparar_site)

    p = sub.add_parser("preparar-mapa", help="gera traçados e pontos do mapa ao vivo (GTFS)")
    p.add_argument("--gtfs", help="ZIP do GTFS já baixado (padrão: baixa o da SMTR)")
    p.add_argument("--destino", help="pasta de saída (padrão: site/public/dados/vivo)")
    p.add_argument("--so-zip", action="store_true", help="não consulta o BigQuery")
    p.add_argument(
        "--exigir-bigquery",
        action="store_true",
        help="falha se o GTFS não vier do BigQuery (usado na publicação)",
    )
    p.add_argument("--obrigatorio", action="store_true", help="falha se não gerar")
    p.set_defaults(func=cmd_preparar_mapa)

    p = sub.add_parser(
        "interno", help="frota por veículo: busca dados por veículo (dados-sensiveis/frota)"
    )
    p.add_argument("--saida", help="pasta de saída (padrão: dados-sensiveis/frota)")
    p.add_argument("--resumo", help="arquivo onde anexar o relatório em Markdown")
    p.set_defaults(func=cmd_interno)

    p = sub.add_parser(
        "referencia-infracoes",
        help="gera dados/referencia/infracoes.json (descrição de cada código de infração)",
    )
    p.set_defaults(func=cmd_referencia_infracoes)

    p = sub.add_parser("baixar-interno", help="baixa do GitHub os dados internos mais recentes")
    p.set_defaults(func=cmd_baixar_interno)

    p = sub.add_parser("estudo-lotacao", help="estudo de calibração da lotação (não publica)")
    p.add_argument("--linhas", help="códigos separados por vírgula (padrão: as 10 do estudo)")
    p.set_defaults(func=cmd_estudo_lotacao)

    p = sub.add_parser("resumo-diario", help="grava o resumo diário em off (não publica)")
    p.add_argument("--data", help="data do resumo AAAA-MM-DD (padrão: hoje no Rio)")
    p.set_defaults(func=cmd_resumo_diario)

    p = sub.add_parser("dossie", help="dossiê numérico interno da Etapa 1B (não publica)")
    p.add_argument("--cruzamento", action="store_true", help="lê o Jaé x GPS no BigQuery")
    p.add_argument(
        "--fim", help="último dia do cruzamento (padrão: último dia das viagens válidas)"
    )
    p.set_defaults(func=cmd_dossie)

    p = sub.add_parser("fontes", help="lista as fontes cadastradas")
    p.set_defaults(
        func=lambda a: (
            print("\n".join(f"{f.nome:30} {f.tipo:8} {f.descricao}" for f in fontes.FONTES)) or 0
        )
    )

    args = parser.parse_args(argv)
    return int(args.func(args) or 0)


if __name__ == "__main__":
    sys.exit(main())

"""Cadastro das fontes de dados: de onde vem cada uma e como é atualizada.

Dois tipos:
- "diaria": um arquivo por dia em dados/historico/<fonte>/<AAAA>/<AAAA-MM-DD>.parquet.
  A cada execução, o robô busca os dias novos e reprocessa os últimos `janela_revisao_dias`,
  porque a Prefeitura corrige dados recentes (transações que chegam atrasadas, recursos etc.).
- "retrato": a tabela inteira; um arquivo novo só quando o conteúdo muda,
  em dados/historico/<fonte>/<AAAA-MM-DD>.parquet.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
from pathlib import Path
from typing import Literal

PASTA_CONSULTAS = Path(__file__).parent / "consultas"


@dataclass(frozen=True)
class Fonte:
    nome: str
    descricao: str
    tipo: Literal["diaria", "retrato"]
    tabelas_origem: tuple[str, ...]
    chaves: tuple[str, ...]
    obrigatorias: tuple[str, ...] = ()
    coluna_volume: str | None = None
    inicio: date | None = None
    janela_revisao_dias: int = 7
    defasagem_dias: int = 1
    lote_dias: int = 31
    minimo_linhas: int = 1
    frequencia: str = "diária"
    observacoes: tuple[str, ...] = field(default_factory=tuple)

    @property
    def consulta(self) -> str:
        return (PASTA_CONSULTAS / f"{self.nome}.sql").read_text(encoding="utf-8")


# Primeiro trimestre medido pelo IQT (linha de base do acordo judicial): 4T/2024.
INICIO_PADRAO = date(2024, 10, 1)

FONTES: tuple[Fonte, ...] = (
    Fonte(
        nome="jae_hexagono_dia",
        descricao="Embarques do Jaé por hexágono e dia (mapa de calor)",
        tipo="diaria",
        tabelas_origem=("rj-smtr.bilhetagem.passageiro_tile_hora",),
        chaves=("data", "tile_id"),
        obrigatorias=("data", "tile_id", "embarques"),
        coluna_volume="embarques",
        inicio=INICIO_PADRAO,
        janela_revisao_dias=10,
        lote_dias=15,
        observacoes=("Hexágonos com menos de 10 embarques no dia ficam de fora.",),
    ),
    Fonte(
        nome="jae_hexagono_linha_dia",
        descricao="Embarques do Jaé por hexágono, linha e dia (linhas de cada ponto do mapa)",
        tipo="diaria",
        tabelas_origem=("rj-smtr.bilhetagem.passageiro_tile_hora",),
        chaves=("data", "tile_id", "modo", "servico_jae"),
        obrigatorias=("data", "tile_id", "servico_jae", "embarques"),
        coluna_volume="embarques",
        # Só o necessário para a janela recente do mapa (28 dias): o histórico desta fonte é
        # grande (uma linha por hexágono e linha a cada dia).
        inicio=date(2026, 10, 25),
        janela_revisao_dias=10,
        lote_dias=7,
        observacoes=(
            "Combinações hexágono + linha com menos de 10 embarques no dia ficam de fora.",
        ),
    ),
    Fonte(
        nome="jae_mapa_resumo_dia",
        descricao="Totais diários do mapa de calor, incluindo o que ficou de fora",
        tipo="diaria",
        tabelas_origem=("rj-smtr.bilhetagem.passageiro_tile_hora",),
        chaves=("data",),
        obrigatorias=("data", "embarques", "hexagonos"),
        coluna_volume="embarques",
        inicio=INICIO_PADRAO,
        janela_revisao_dias=10,
        lote_dias=31,
    ),
    Fonte(
        nome="jae_linha_hora_dia",
        descricao="Embarques do Jaé por linha ou estação, hora e dia",
        tipo="diaria",
        tabelas_origem=("rj-smtr.bilhetagem.passageiro_hora",),
        chaves=("data", "hora", "modo", "consorcio", "servico_jae", "descricao_servico_jae"),
        obrigatorias=("data", "hora", "servico_jae", "embarques"),
        coluna_volume="embarques",
        inicio=INICIO_PADRAO,
        janela_revisao_dias=10,
        lote_dias=15,
    ),
    Fonte(
        nome="jae_linha_tipo_dia",
        descricao="Embarques do Jaé por linha, dia e tipo de transação (gratuidade, integração)",
        tipo="diaria",
        tabelas_origem=("rj-smtr.bilhetagem.passageiro_hora",),
        chaves=(
            "data",
            "modo",
            "consorcio",
            "servico_jae",
            "tipo_transacao",
            "tipo_usuario",
            "produto",
            "meio_pagamento",
        ),
        obrigatorias=("data", "servico_jae", "tipo_transacao", "embarques"),
        coluna_volume="embarques",
        inicio=INICIO_PADRAO,
        janela_revisao_dias=10,
        lote_dias=15,
    ),
    Fonte(
        nome="jae_receita_dia",
        descricao="Valores das passagens pagos pela Jaé por linha e empresa",
        tipo="diaria",
        tabelas_origem=("rj-smtr.financeiro.bilhetagem_servico_operador_dia",),
        chaves=("data", "consorcio", "empresa", "servico_jae", "descricao_servico_jae"),
        obrigatorias=("data", "servico_jae", "valor_bruto"),
        coluna_volume="transacoes",
        inicio=INICIO_PADRAO,
        janela_revisao_dias=30,
        lote_dias=31,
        observacoes=("A data é a da ordem de pagamento, não a do embarque.",),
    ),
    Fonte(
        nome="subsidio_operacao_servico_dia",
        descricao="Quilometragem planejada e rodada por linha e dia, com as faixas abaixo de 60%",
        tipo="diaria",
        tabelas_origem=("rj-smtr.subsidio.percentual_operacao_faixa_horaria",),
        chaves=("data", "consorcio", "servico"),
        obrigatorias=("data", "servico", "km_planejada", "km_apurada"),
        coluna_volume="km_planejada",
        inicio=INICIO_PADRAO,
        janela_revisao_dias=60,
        defasagem_dias=1,
        lote_dias=31,
        frequencia="quinzenal (apuração)",
        observacoes=("A apuração é revista; os últimos 60 dias são relidos a cada execução.",),
    ),
    Fonte(
        nome="subsidio_pico_servico_dia",
        descricao="Quilometragem planejada e rodada nos picos (6h–9h e 15h–18h) por linha e dia",
        tipo="diaria",
        tabelas_origem=("rj-smtr.subsidio.percentual_operacao_faixa_horaria",),
        chaves=("data", "consorcio", "servico"),
        obrigatorias=("data", "tipo_dia", "servico", "km_planejada", "km_apurada"),
        coluna_volume="km_planejada",
        inicio=INICIO_PADRAO,
        janela_revisao_dias=60,
        defasagem_dias=1,
        lote_dias=31,
        frequencia="quinzenal (apuração)",
        observacoes=("Os picos só existem como faixa própria desde 01/11/2024.",),
    ),
    Fonte(
        nome="subsidio_valor_servico_dia",
        descricao="Subsídio apurado por linha e dia (reconstruído com a regra da SMTR)",
        tipo="diaria",
        tabelas_origem=("rj-smtr.dashboard_subsidio_sppo.viagens_remuneradas",),
        chaves=("data", "servico"),
        obrigatorias=("data", "servico", "viagens_apuradas", "valor_apurado"),
        coluna_volume="viagens_apuradas",
        inicio=INICIO_PADRAO,
        janela_revisao_dias=60,
        defasagem_dias=1,
        lote_dias=31,
        frequencia="quinzenal (apuração)",
        observacoes=(
            "Valor apurado = distância x subsídio por km das viagens dentro do limite, a regra "
            "da SMTR; conferido com o Painel Subsídios oficial. Não desconta as penalidades.",
        ),
    ),
    Fonte(
        nome="autuacoes_servico_dia",
        descricao="Autuações disciplinares por linha, dia, infração e situação",
        tipo="diaria",
        tabelas_origem=("rj-smtr.monitoramento.autuacao_disciplinar_historico",),
        chaves=("data", "modo", "servico", "infracao", "situacao"),
        obrigatorias=("data", "modo", "servico", "autuacoes"),
        coluna_volume=None,
        inicio=INICIO_PADRAO,
        janela_revisao_dias=90,
        lote_dias=31,
        observacoes=("Autos chegam e mudam de situação com atraso; 90 dias são relidos.",),
    ),
    Fonte(
        nome="viagens_servico_dia",
        descricao="Viagens realizadas por linha e dia (SPPO, BRT e Sistema Rio)",
        tipo="diaria",
        tabelas_origem=("rj-smtr.monitoramento.viagem_valida",),
        chaves=("data", "sistema", "tipo_dia", "consorcio", "servico"),
        obrigatorias=("data", "servico", "viagens"),
        coluna_volume="viagens",
        inicio=INICIO_PADRAO,
        janela_revisao_dias=15,
        lote_dias=31,
        observacoes=("Tabela de monitoramento interno da SMTR; não serve para apurar subsídio.",),
    ),
    Fonte(
        nome="regularidade_servico_dia",
        descricao=(
            "Partidas planejadas e registradas e intervalo entre elas, por linha, sentido, "
            "faixa horária e dia"
        ),
        tipo="diaria",
        tabelas_origem=(
            "rj-smtr.planejamento.servico_planejado_faixa_horaria",
            "rj-smtr.monitoramento.viagem_valida",
        ),
        chaves=("data", "servico", "sentido", "faixa_inicio"),
        obrigatorias=("data", "servico", "sentido", "faixa_inicio", "partidas_planejadas"),
        # Volume conferido = partidas planejadas (sem GPS): todo dia entra, e os horários
        # planejados seguem o dia mais recente. Dia em que a viagem_valida veio incompleta fica com
        # partidas registradas baixas; a landing o ignora nos intervalos (usa só os dias aceitos
        # em viagens_servico_dia).
        coluna_volume="partidas_planejadas",
        # Só o necessário para a janela de 28 dias da landing, com folga.
        inicio=date(2026, 9, 1),
        janela_revisao_dias=15,
        lote_dias=15,
        observacoes=(
            "Partidas registradas = viagens válidas do monitoramento da SMTR; viagem que o GPS "
            "não reconheceu não aparece e aumenta o intervalo.",
            "Horários das faixas em hora local, no texto 'AAAA-MM-DD HH:MM'.",
        ),
    ),
    Fonte(
        nome="gps_frota_5min",
        descricao=(
            "Frota com sinal de GPS por linha, hora e dia, em janelas de 5 minutos "
            "(base do alerta 'frota abaixo do normal' do mapa)"
        ),
        tipo="diaria",
        tabelas_origem=("rj-smtr.monitoramento.gps_onibus_conecta",),
        chaves=("data", "hora", "servico"),
        obrigatorias=("data", "hora", "servico", "mediana"),
        coluna_volume="mediana",
        # 8 semanas completas do mesmo dia da semana, que é o que o alerta usa.
        inicio=date(2026, 10, 13),
        # Só relê o último dia já guardado (o dia novo entra sozinho): cerca de 0,4 GB por dia lido.
        janela_revisao_dias=1,
        lote_dias=31,
        observacoes=(
            "Só 'Em operação'; a tabela gps_onibus_zirix traz os mesmos veículos e não é somada.",
            "Contagens por janela de 5 minutos (mediana, mínimo e máximo das 12 janelas da hora); "
            "nunca o identificador do veículo.",
        ),
    ),
    Fonte(
        nome="viagens_tipo_servico_dia",
        descricao=(
            "Viagens apuradas por linha, dia e tipo (com ou sem ar-condicionado, entre outros), "
            "pela classificação do subsídio"
        ),
        tipo="diaria",
        tabelas_origem=("rj-smtr.dashboard_subsidio_sppo.viagens_remuneradas",),
        chaves=("data", "servico", "tipo_viagem"),
        obrigatorias=("data", "servico", "tipo_viagem", "viagens"),
        coluna_volume="viagens",
        inicio=date(2026, 9, 1),
        janela_revisao_dias=60,
        defasagem_dias=1,
        lote_dias=31,
        frequencia="quinzenal (apuração)",
        observacoes=("A apuração é revista; os últimos 60 dias são relidos a cada execução.",),
    ),
    Fonte(
        nome="lacres",
        descricao="Veículos lacrados pela fiscalização",
        tipo="retrato",
        tabelas_origem=("rj-smtr.monitoramento.veiculo_fiscalizacao_lacre",),
        chaves=("id_veiculo", "data_inicio_lacre", "id_auto_infracao"),
        obrigatorias=("id_veiculo", "data_inicio_lacre"),
        inicio=INICIO_PADRAO,
    ),
    Fonte(
        nome="cadastro_servico_operadora",
        descricao="Quem opera cada linha: consórcio e empresa, com datas de validade",
        tipo="retrato",
        tabelas_origem=("rj-smtr.cadastro.servico_operadora", "rj-smtr.cadastro.operadoras"),
        chaves=("servico_jae", "id_servico_jae", "id_operadora_jae", "data_inicio_validade"),
        obrigatorias=("servico_jae", "consorcio"),
        minimo_linhas=100,
    ),
    Fonte(
        nome="cadastro_servicos",
        descricao="Cadastro de linhas e estações, com coordenadas das estações",
        tipo="retrato",
        tabelas_origem=("rj-smtr.cadastro.servicos",),
        chaves=("id_servico_jae", "id_servico_gtfs", "servico", "data_inicio_vigencia"),
        # A fonte tem centenas de registros só do Jaé, sem `servico` (GTFS): ficam como vieram.
        obrigatorias=(),
        minimo_linhas=100,
    ),
    Fonte(
        nome="bairros",
        descricao="Bairros, Áreas de Planejamento e Regiões Administrativas",
        tipo="retrato",
        tabelas_origem=("datario.dados_mestres.bairro",),
        chaves=("id_bairro",),
        obrigatorias=("id_bairro", "geometria_wkt"),
        minimo_linhas=150,
        frequencia="quando muda",
    ),
)

POR_NOME = {f.nome: f for f in FONTES}


def selecionar(nomes: str | None) -> list[Fonte]:
    """Converte "a,b" na lista de fontes; vazio = todas."""
    if not nomes or not nomes.strip():
        return list(FONTES)
    escolhidas = []
    for nome in (n.strip() for n in nomes.split(",") if n.strip()):
        if nome not in POR_NOME:
            raise ValueError(f"Fonte desconhecida: {nome}. Opções: {', '.join(POR_NOME)}")
        escolhidas.append(POR_NOME[nome])
    return escolhidas

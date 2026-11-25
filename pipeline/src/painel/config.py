"""Caminhos e limites do robô. Tudo pode ser ajustado por variável de ambiente."""

from __future__ import annotations

import os
from pathlib import Path
from zoneinfo import ZoneInfo

RAIZ = Path(os.environ.get("PAINEL_RAIZ") or Path(__file__).resolve().parents[3])

DADOS = RAIZ / "dados"
HISTORICO = DADOS / "historico"
EXECUCOES = DADOS / "execucoes"
FONTES_IQT = DADOS / "fontes" / "iqt"
SITE_DADOS = RAIZ / "site" / "public" / "dados"

FUSO = ZoneInfo("America/Sao_Paulo")

# Projeto do Google Cloud que paga as consultas (o do gabinete, não o da Prefeitura).
PROJETO_GCP = os.environ.get("GCP_PROJECT", "")

# Freios de custo. No BigQuery, o primeiro 1 TB lido por mês é gratuito.
LIMITE_GB_POR_CONSULTA = float(os.environ.get("BQ_LIMITE_GB_POR_CONSULTA", "25"))
LIMITE_GB_POR_EXECUCAO = float(os.environ.get("BQ_LIMITE_GB_POR_EXECUCAO", "200"))

# Hexágonos com menos embarques que isso no dia não aparecem no mapa (proteção de privacidade).
LIMIAR_SUPRESSAO = int(os.environ.get("LIMIAR_SUPRESSAO", "10"))

# Checagem de volume: um dia com total abaixo de MINIMO ou acima de MAXIMO vezes a referência
# (mediana do mesmo dia da semana nas últimas 8 semanas) é retido para conferência.
ANOMALIA_RAZAO_MINIMA = float(os.environ.get("ANOMALIA_RAZAO_MINIMA", "0.2"))
ANOMALIA_RAZAO_MAXIMA = float(os.environ.get("ANOMALIA_RAZAO_MAXIMA", "5"))

AGENTE_HTTP = (
    "Mozilla/5.0 (compatible; PainelTransportesRio/0.1; "
    "+https://github.com/mandatogvpd/painel-transportes-rio)"
)

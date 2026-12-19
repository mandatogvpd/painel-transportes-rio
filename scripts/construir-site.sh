#!/usr/bin/env bash
# Build completo do site: gera os dados a partir do histórico e roda o Astro.
# É o comando usado na publicação (publicar.json) e no fluxo Verificar. Saída: site/dist
set -euo pipefail
cd "$(dirname "$0")/.."

# Na publicação (publicar.yml) só há Node; o uv é instalado aqui se faltar.
# Ubuntu recente bloqueia pip "global" (PEP 668), então há uma segunda tentativa.
if ! command -v uv >/dev/null 2>&1; then
  python3 -m pip install --quiet --user uv 2>/dev/null \
    || python3 -m pip install --quiet --user --break-system-packages uv
  export PATH="$HOME/.local/bin:$PATH"
fi

uv run --project pipeline --locked python -m painel preparar-site
# Traçados e pontos do mapa ao vivo (GTFS da SMTR). Se o download falhar, o build segue sem eles.
# Na publicação (publicar.yml) o GTFS vem do BigQuery e o ZIP antigo é só emergência:
# com PAINEL_EXIGIR_BIGQUERY=1, cair no ZIP derruba o build em vez de publicar traçado velho.
exigir=()
[ "${PAINEL_EXIGIR_BIGQUERY:-}" = "1" ] && exigir=(--exigir-bigquery --obrigatorio)
uv run --project pipeline --locked python -m painel preparar-mapa "${exigir[@]}"
cd site
npm ci --no-audit --no-fund
# Pontos do mapa ao vivo agrupados por célula H3 (precisa do h3-js, instalado acima).
node scripts/gerar-pontos-h3.mjs
node scripts/gerar-indice-logradouros.mjs
node scripts/gerar-trilhos.mjs
# Linhas, pontos e estações de cada bairro (tela "Bairros" do mapa), cruzando o GTFS com os contornos.
node scripts/gerar-indice-bairros.mjs
# Lista leve de todas as linhas (tela "Todas as linhas", selos de ar-condicionado e "melhor opção agora").
node scripts/gerar-lista-linhas.mjs
node scripts/gerar-fichas-veiculos.mjs
# Linhas parecidas (pontos, traçado e terminais em comum), para o cartão da linha do mapa e a página /linha/<código>/.
node scripts/gerar-linhas-parecidas.mjs
node scripts/gerar-velocidade-tipica.mjs
npm run build

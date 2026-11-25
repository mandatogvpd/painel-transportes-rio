#!/usr/bin/env bash
# Abre um aviso (issue) no GitHub para a equipe olhar. Se já houver um aberto, só comenta.
set -euo pipefail
titulo="$1"
link="${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}"
quando="$(TZ=America/Sao_Paulo date '+%d/%m/%Y às %H:%M')"

gh label create robo --color B60205 --description "Avisos automáticos do robô de dados" \
  --force >/dev/null 2>&1 || true

aberto=$(gh issue list --label robo --state open --search "\"$titulo\" in:title" \
  --json number --jq '.[0].number // empty')

corpo="O robô encontrou um problema em $quando.

**Relatório da execução:** $link

**O que fazer**
1. Abra o link e leia a tabela do resumo: ela diz qual fonte falhou e por quê.
2. Se for um dia com volume fora do normal e você conferiu que o número está certo, rode o fluxo de novo marcando *aceitar anomalias*.
3. Se for erro de acesso ou de formato, chame quem cuida do código. O restante dos dados continua sendo atualizado normalmente."

if [ -n "$aberto" ]; then
  gh issue comment "$aberto" --body "$corpo"
else
  gh issue create --title "$titulo" --label robo --body "$corpo"
fi

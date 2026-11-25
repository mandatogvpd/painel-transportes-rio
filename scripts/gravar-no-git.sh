#!/usr/bin/env bash
# Grava as mudanças em dados/ e envia para a main. Informa "mudou=true|false" ao GitHub.
set -euo pipefail
mensagem="$1"

git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git add dados

if git diff --cached --quiet; then
  echo "Nada mudou nos dados."
  echo "mudou=false" >> "${GITHUB_OUTPUT:-/dev/null}"
  exit 0
fi

git commit -q -m "$mensagem"
for tentativa in 1 2 3 4 5; do
  if git push -q origin HEAD:main; then
    echo "mudou=true" >> "${GITHUB_OUTPUT:-/dev/null}"
    exit 0
  fi
  echo "Envio recusado (tentativa $tentativa); trazendo as mudanças mais recentes..."
  sleep $((tentativa * 5))
  git pull -q --rebase origin main
done
echo "::error::Não consegui enviar os dados para a main."
exit 1

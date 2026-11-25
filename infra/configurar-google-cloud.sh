#!/usr/bin/env bash
# Configura o acesso do robô ao BigQuery SEM senha guardada (federação de identidade).
#
# Como usar (uma vez só):
#   1. Abra https://console.cloud.google.com e crie um projeto (ex.: "painel-transportes-gvpd").
#      Não precisa cadastrar cartão: o BigQuery funciona no modo gratuito (sandbox).
#   2. Clique no ícone ">_" no alto da tela para abrir o Cloud Shell.
#   3. Cole e rode:
#        curl -sSL https://raw.githubusercontent.com/mandatogvpd/painel-transportes-rio/main/infra/configurar-google-cloud.sh | bash -s -- ID_DO_PROJETO
#   4. Copie as três linhas do final para as variáveis do repositório no GitHub
#      (Settings → Secrets and variables → Actions → aba Variables). Não são senhas.
#
# O que o script faz:
#   - cria a conta de serviço "robo-painel", que só pode RODAR consultas no BigQuery
#     (não lê, não altera e não apaga nada do projeto);
#   - cria um "pool" de identidade que só aceita o GitHub Actions deste repositório,
#     e só quando roda a partir da branch main;
#   - permite que esse pool use a conta de serviço.
# Pode ser rodado de novo sem problema: o que já existe é mantido.
set -euo pipefail

REPO="${REPO:-mandatogvpd/painel-transportes-rio}"
PROJETO="${1:-$(gcloud config get-value project 2>/dev/null || true)}"
if [ -z "$PROJETO" ]; then
  echo "Informe o ID do projeto: bash configurar-google-cloud.sh ID_DO_PROJETO" >&2
  exit 1
fi

CONTA="robo-painel"
EMAIL="${CONTA}@${PROJETO}.iam.gserviceaccount.com"
POOL="github"
PROVEDOR="painel-transportes"

echo "→ Projeto: $PROJETO | Repositório autorizado: $REPO (só a branch main)"
gcloud config set project "$PROJETO" --quiet >/dev/null
NUMERO="$(gcloud projects describe "$PROJETO" --format='value(projectNumber)')"

echo "→ Ativando os serviços necessários (pode levar 1 minuto)..."
gcloud services enable \
  bigquery.googleapis.com iam.googleapis.com iamcredentials.googleapis.com \
  sts.googleapis.com cloudresourcemanager.googleapis.com --quiet

echo "→ Conta de serviço do robô..."
if ! gcloud iam service-accounts describe "$EMAIL" >/dev/null 2>&1; then
  gcloud iam service-accounts create "$CONTA" \
    --display-name="Robô do painel de transportes" \
    --description="Roda consultas no BigQuery a partir do GitHub Actions de $REPO" --quiet
fi

echo "→ Permissão mínima: só rodar consultas..."
gcloud projects add-iam-policy-binding "$PROJETO" \
  --member="serviceAccount:$EMAIL" --role="roles/bigquery.jobUser" \
  --condition=None --quiet >/dev/null

echo "→ Pool de identidade do GitHub..."
if ! gcloud iam workload-identity-pools describe "$POOL" --location=global >/dev/null 2>&1; then
  gcloud iam workload-identity-pools create "$POOL" --location=global \
    --display-name="GitHub Actions" --quiet
fi

CONDICAO="assertion.repository=='${REPO}' && assertion.ref=='refs/heads/main'"
if ! gcloud iam workload-identity-pools providers describe "$PROVEDOR" \
  --location=global --workload-identity-pool="$POOL" >/dev/null 2>&1; then
  gcloud iam workload-identity-pools providers create-oidc "$PROVEDOR" \
    --location=global --workload-identity-pool="$POOL" \
    --display-name="Painel de transportes" \
    --issuer-uri="https://token.actions.githubusercontent.com" \
    --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref" \
    --attribute-condition="$CONDICAO" --quiet
fi

echo "→ Ligando o repositório à conta de serviço..."
gcloud iam service-accounts add-iam-policy-binding "$EMAIL" \
  --role="roles/iam.workloadIdentityUser" \
  --member="principalSet://iam.googleapis.com/projects/${NUMERO}/locations/global/workloadIdentityPools/${POOL}/attribute.repository/${REPO}" \
  --quiet >/dev/null

cat <<FIM

Pronto. Cadastre estas três VARIÁVEIS no GitHub
(Settings → Secrets and variables → Actions → aba Variables → New repository variable):

GCP_PROJECT=$PROJETO
GCP_WIF_PROVIDER=projects/${NUMERO}/locations/global/workloadIdentityPools/${POOL}/providers/${PROVEDOR}
GCP_SERVICE_ACCOUNT=$EMAIL

Depois rode no GitHub: Actions → "Testar acesso" → Run workflow.
FIM

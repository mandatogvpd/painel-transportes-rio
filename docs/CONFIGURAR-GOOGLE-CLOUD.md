# Configurar o acesso ao data lake (uma vez só)

O robô lê os dados da Prefeitura no BigQuery, o banco de dados do Google onde fica o data lake
do Rio. As tabelas são da Prefeitura, mas cada consulta é "paga" por quem consulta. Por isso o
gabinete precisa de um projeto próprio no Google Cloud.

**Custo:** zero. O BigQuery dá 1 TB de leitura por mês de graça, e o modo gratuito (sandbox)
nem pede cartão. O robô tem freios: cada consulta é simulada antes e só roda se ficar abaixo de
25 GB, e cada execução para em 200 GB.

**Segurança:** nenhuma senha ou chave fica guardada no GitHub. O Google confia no GitHub
Actions deste repositório, e só quando o robô roda a partir da branch `main`. A conta do robô
só pode rodar consultas.

## Passo a passo

1. Entre em https://console.cloud.google.com com a conta Google do gabinete.
2. No topo, clique no seletor de projetos → **Novo projeto**. Nome sugerido:
   `painel-transportes-gvpd`. Anote o **ID do projeto** que aparece abaixo do nome.
3. Clique no ícone **>_** (Ativar o Cloud Shell), no canto superior direito.
4. No terminal que abre embaixo, cole e tecle Enter (troque `ID_DO_PROJETO`):

   ```bash
   curl -sSL https://raw.githubusercontent.com/mandatogvpd/painel-transportes-rio/main/infra/configurar-google-cloud.sh | bash -s -- ID_DO_PROJETO
   ```

5. No fim, aparecem três linhas (`GCP_PROJECT=...`, `GCP_WIF_PROVIDER=...`,
   `GCP_SERVICE_ACCOUNT=...`). No GitHub, abra o repositório → **Settings → Secrets and
   variables → Actions → aba Variables** e crie uma variável para cada linha.
   (Não são senhas; podem ser enviadas por chat.)
6. Em **Actions → Testar acesso → Run workflow**, rode o teste. O resumo mostra quais tabelas
   abrem e quanto custa ler um dia de cada uma.

## Se algo der errado

| Mensagem | O que fazer |
|---|---|
| `Permission denied` ao rodar o script | A conta Google precisa ser dona do projeto (papel Owner). |
| `Access Denied: Table rj-smtr...` no teste | A tabela não é pública. A aba que depende dela fica para depois; registre no `docs/FONTES.md`. |
| `Unable to acquire impersonated credentials` | Confira se as três variáveis foram copiadas sem espaço e se o fluxo rodou na `main`. |
| Consulta barrada por limite de custo | Normal na primeira carga de um período longo: o robô divide em lotes menores. Se insistir, ajuste `BQ_LIMITE_GB_POR_CONSULTA`. |

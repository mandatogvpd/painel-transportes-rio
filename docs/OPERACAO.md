# Operação do dia a dia

Em situação normal, ninguém precisa fazer nada: o robô roda sozinho e o site se atualiza.

## Chegou um aviso do robô (issue com rótulo `robo`)

1. Abra o link da execução que está no aviso e leia a tabela do resumo.
2. **"volume fora do normal"**: compare o número com o painel oficial da Prefeitura ou com os
   dias anteriores. Se o dado estiver certo (feriado, greve, evento), rode
   **Actions → Atualizar dados → Run workflow** marcando *aceitar anomalias* e informando a data
   em *inicio* e *fim*. Se estiver errado, espere: a fonte costuma se corrigir em poucos dias.
3. **"colunas ausentes" ou "tabela não encontrada"**: a Prefeitura mudou a tabela. Chame quem
   cuida do código para ajustar a consulta em `pipeline/src/painel/consultas/`.
4. **"limite de custo"**: alguém pediu um período grande demais de uma vez. Rode em partes.
5. Feche o aviso quando resolver.

## Saiu um IQT novo

Com o coletor do gabinete instalado (`infra/coletor-iqt/LEIA-ME.md`), nada a fazer: ele baixa o
PDF no dia seguinte e o fluxo **IQT** lê. Confira no topo da execução (anotação "IQT") se o número
de serviços lidos faz sentido.

Sem o coletor automático, rode à mão no computador do gabinete: `python scripts/coletar-iqt.py --enviar` (passo a passo em `infra/coletor-iqt/LEIA-ME-PYTHON.md`).

Para não esperar, ou se nada disso for possível: baixe o PDF no site da SMTR pelo navegador e envie
para `dados/fontes/iqt/` pelo GitHub (**Add file → Upload files**). O fluxo **IQT** roda na hora.

### Avisos do coletor

| Aviso | O que fazer |
|---|---|
| "não reporta há N dias" | Veja se o computador do gabinete está ligado e se a tarefa *Painel de Transportes - coletor do IQT* está ativa no Agendador de Tarefas. |
| "O token do coletor expira em N dias" / "expirou" | Crie um token novo e rode o instalador de novo (LEIA-ME do coletor). |
| "falha(s) na última execução" | Abra `%LOCALAPPDATA%\PainelTransportes\coletor.log` no computador do gabinete. "o site nao entregou um PDF" quer dizer que o site passou a recusar esse computador: avise a SMTR. |

## Recarregar um período

**Actions → Atualizar dados → Run workflow**, com *fontes* (ex.: `jae_linha_hora_dia`), *inicio*
e *fim*. Dias que não mudaram não geram alteração.

## Recuperar um dado antigo

Todo arquivo de `dados/historico/` tem o histórico de versões no GitHub (botão **History** do
arquivo). Também há uma cópia completa mensal em **Releases**.

## Custos e limites

- BigQuery: 1 TB de leitura grátis por mês. Cada execução mostra no resumo quantos GB leu.
- Cloudflare Pages: cerca de 500 publicações por mês na conta da equipe. O robô publica no
  máximo uma vez por execução, e só quando os dados mudam.
- Cloudflare, funções (camada ao vivo da landing): no plano gratuito, 100 mil execuções por dia,
  somando Workers e Pages Functions; arquivos estáticos não contam.
- GitHub Actions: gratuito, porque o repositório é público (decisão do gabinete em 01/12/2026).

## Camada ao vivo ("ônibus agora", landing)

O que é: a função `/api/agora?linha=XXX` (pasta `functions/`), que consulta a API de GPS da
Prefeitura e devolve quantos ônibus da linha mandaram posição nos últimos 5 minutos, por sentido.
Vai ao ar junto com o site, pelo mesmo fluxo de publicação; não tem senha nem configuração.

- **Conferir se está funcionando:** abrir `https://painel-transportes-rio.pages.dev/api/agora?linha=249`.
  Deve vir `"situacao":"ok"` e um horário recente em `dado_mais_recente`. "fonte_fora_do_ar" quer
  dizer que a API da Prefeitura não respondeu (a landing mostra "sem dado agora").
- **Para o administrador da Cloudflare (opcional):** (1) em Settings → Functions do projeto,
  escolher o que acontece quando a cota diária acaba; nos dois modos a landing mostra "sem dado
  agora" e o resto do site segue normal; (2) na semana do lançamento com o Diário do Rio,
  considerar o plano pago de Workers, que tira o limite diário de 100 mil execuções; (3) acompanhar
  o número de execuções em Workers & Pages → projeto → Functions.
- **Teste de acesso a partir da Cloudflare:** ver o código pronto em [FONTES.md](FONTES.md).
- **Cota:** cada leitor gasta uma execução ao abrir o cartão de uma linha e mais uma a cada clique em
  "Atualizar" (liberado a cada 30 s). Não há atualização automática.

## Landing "Como está a sua linha?" (páginas)

- **Onde fica:** `/` (busca), `/linha/<código>/` (cartão de cada linha), `/linhas/` (lista) e
  `/como-calculamos/` (regras). O painel completo continua em `/painel/` e nas abas de sempre.
- **Atualização:** as páginas e as imagens de compartilhamento são refeitas a cada publicação, com
  os dados do robô. Uma linha nova na lista ganha página sozinha; uma linha que sai da lista deixa
  de ter página (o link antigo cai na página "não encontrada").
- **Logo do Diário do Rio:** salvar o arquivo em `site/public/parceiros/diario-do-rio.svg` (ou
  `.png`) e publicar. Até lá, o rodapé mostra o nome do jornal num espaço reservado.
- **"Em construção" ou "sem dado" nos cartões:** a linha não atingiu a amostra mínima no período
  (regras em `/como-calculamos/`). O intervalo só usa os dias que o robô aceitou nas viagens
  válidas; enquanto houver dias retidos pela trava de volume, a janela do intervalo termina antes.
- **Rodar as consultas no computador do gabinete** (sem esperar o robô): com o Google Cloud SDK
  instalado, entrar uma vez com `gcloud auth application-default login` (abre o navegador; a
  credencial fica no computador, fora do repositório) e, dentro de `pipeline/`, rodar
  `GCP_PROJECT=painel-transporte-rio uv run python -m painel atualizar --fontes <nomes>` e depois
  `uv run python -m painel preparar-site`. O robô da `main` faz o mesmo todo dia.
- **Conferir uma imagem de compartilhamento:** abrir `https://painel-transportes-rio.pages.dev/linha/249.png`.
  As redes sociais guardam a imagem por um tempo; para forçar a atualização, use a ferramenta de
  depuração de cada rede.

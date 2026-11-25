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

O robô procura toda segunda-feira. Para não esperar: baixe o PDF no site da SMTR e envie para
`dados/fontes/iqt/` pelo GitHub (**Add file → Upload files**). O fluxo **IQT** roda na hora.
Confira no resumo da execução se o número de linhas lidas faz sentido.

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
- GitHub Actions: gratuito em repositório público.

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
- GitHub Actions: gratuito em repositório público. Em repositório privado, o plano gratuito da
  organização dá 2.000 minutos por mês (jobs em Windows contam em dobro; cada job é arredondado
  para cima). Medido de 25/11 a 01/12/2026, semana de muito desenvolvimento: 415 minutos
  equivalentes (Verificar 129 + 57 em Windows, robô de dados 68, publicação 50, outros 54). Num mês
  normal, a estimativa fica entre 450 e 500 minutos (robô diário de 5 a 6 min, publicação com build
  de cerca de 2 min por envio, Verificar de cerca de 4 min por envio). Um mês de desenvolvimento
  intenso pode chegar perto dos 2.000.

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

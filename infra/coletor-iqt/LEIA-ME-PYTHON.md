# Baixar os relatórios do IQT com o script em Python

Este é o jeito **manual** de buscar os PDFs do IQT: você roda um comando no computador do gabinete
quando quiser. Não precisa de token nem de instalador. (O jeito automático, que roda todo dia
sozinho, está em `LEIA-ME.md`; os dois podem coexistir.)

## Por que precisa ser no computador do gabinete

O site da SMTR recusa downloads feitos por servidores, como os do GitHub, mas aceita um computador
comum. Por isso o download acontece aqui, e o resto (ler o PDF, conferir as notas, atualizar o
painel) continua automático no GitHub.

## O que precisa (uma vez só)

- **Git** e uma cópia (clone) do projeto neste computador, a mesma em que você faz `git pull`.
- **Python 3.9 ou mais novo.** Para conferir, abra o PowerShell e digite `python --version`.
  Se aparecer algo como `Python 3.12.4`, está tudo certo. Se não aparecer, instale em
  python.org/downloads (marque *Add python.exe to PATH*) ou digite `py --version` e use `py` no
  lugar de `python` nos comandos abaixo.
- Não precisa instalar mais nada: o script usa só o que já vem com o Python.

## Como usar

1. Abra o PowerShell **dentro da pasta do projeto** (na pasta, clique em um espaço vazio com o
   botão direito e escolha *Abrir no Terminal*, ou digite `cd` e o caminho da pasta).
2. Atualize a cópia: `git pull`
3. Rode um destes comandos:

   ```
   python scripts/coletar-iqt.py --enviar
   ```
   Baixa os PDFs novos **e já envia ao GitHub** (faz `git pull`, `commit` e `push` sozinho). O
   fluxo **IQT** do GitHub roda em seguida e atualiza o painel. É o comando do dia a dia.

   ```
   python scripts/coletar-iqt.py
   ```
   Só baixa para a sua cópia, sem enviar nada. Útil para olhar os arquivos antes. Depois você
   envia como de costume (`git add`, `git commit`, `git push`) ou roda de novo com `--enviar`.

   ```
   python scripts/coletar-iqt.py --so-verificar
   ```
   Só mostra o que seria baixado. Não grava nada.

## O que o script faz e não faz

- Baixa **só** os relatórios de resultado do IQT que ainda não estão na pasta `dados/fontes/iqt/`.
  Os PDFs ficam idênticos aos do site.
- Registra em `dados/fontes/iqt/origem.json` de onde veio cada PDF, quando foi baixado e o código
  de conferência (SHA-256). Atualiza `dados/fontes/coletor.json`, o sinal de vida que o robô lê.
  Se nenhum coletor reportar por mais de 5 dias, o robô mostra um aviso; por mais de 10 dias, abre
  uma tarefa (issue) no GitHub. Rodar o script de vez em quando evita o aviso.
- Com `--enviar`, só entram no commit os arquivos do IQT e o `coletor.json`. Qualquer outra coisa
  que você tenha alterado na pasta **não vai junto**. O script nunca usa `--force`.
- Não lê arquivos do computador, não pede senha e não usa token: o envio usa o seu Git já
  configurado, como no `git push` de sempre.

## Se algo der errado

| Mensagem | O que fazer |
|---|---|
| `python` não é reconhecido | Tente `py scripts/coletar-iqt.py`. Se também falhar, instale o Python (acima). |
| `o site não entregou um PDF ... Este computador pode estar sendo bloqueado` | O site da SMTR recusou este computador agora. Tente de novo mais tarde ou de outra rede. Se persistir, avise quem cuida do código. |
| `esta pasta não é uma cópia do projeto no Git` | Você usou `--enviar` fora da pasta do projeto. Entre na pasta clonada (passo 1). |
| `git pull ...` ou `git push ...` com erro | Copie a mensagem inteira e envie a quem cuida do código. Provavelmente falta entrar no GitHub neste computador, ou há alteração sua em conflito. |
| `Nenhum PDF do IQT na pasta` | Nada foi baixado nem existia antes. Veja as mensagens `ERRO` acima dessa linha. |

## Para quem mantém o código

O script é `scripts/coletar-iqt.py` (só biblioteca padrão do Python). As regras que escolhem os
PDFs são as mesmas de `pipeline/src/painel/iqt.py` e de `coletar-iqt.ps1`; o teste
`test_mesmas_regras_do_robo` barra se ficarem diferentes. Os testes estão em
`pipeline/tests/test_coletar_iqt_py.py` e rodam também no Windows (fluxo **Verificar**).

# Coletor do IQT (computador do gabinete)

## Por que existe

Os relatórios do IQT só existem em PDF, no site da SMTR. O site **recusa downloads feitos por
servidores** (como os do GitHub), mas aceita um computador comum. Este coletor roda num
computador do gabinete, baixa os PDFs sozinho toda semana e os entrega ao repositório. O resto
(ler o PDF, conferir as notas, atualizar o painel) continua automático no GitHub.

> Prefere rodar à mão, sem token nem instalador? Veja `LEIA-ME-PYTHON.md`.

## O que ele faz

- Toda segunda às 9h07 (ou assim que o computador for ligado, se estava desligado) confere os
  relatórios de resultado do IQT na página pública da SMTR
  (<https://transportes.prefeitura.rio/indicequalidadesppo/>) e na lista `dados/fontes/iqt/urls.txt`.
  O IQT é trimestral e a SMTR pode publicar ou corrigir um relatório até 60 dias depois do fim do
  trimestre, por isso a conferência semanal basta. Os dados diários do painel seguem atualizando todo
  dia, por outro fluxo.
- Baixa só o que ainda não está no repositório e envia o PDF, **idêntico ao do site**.
- Registra em `dados/fontes/iqt/origem.json` de onde veio cada PDF, quando foi baixado e o
  hash SHA-256 (para qualquer pessoa conferir que o arquivo não foi alterado).
- Grava um sinal de vida em `dados/fontes/coletor.json`. Se o coletor parar por mais de 10 dias,
  ou o token estiver para vencer, o robô do GitHub abre um aviso (issue com o rótulo `robo`).

Não envia nada além disso. Não lê arquivos do computador.

## O que precisa

- Um computador com **Windows 10 ou 11**, ligado com frequência e com acesso à internet.
  Se estiver desligado na hora, roda quando ligar. Pode ficar com a tela bloqueada, mas o
  usuário que instalou precisa estar conectado ao Windows.
- Uma conta do GitHub com acesso de escrita ao repositório `painel-transportes-rio`.

## Instalação (uns 5 minutos, uma vez só)

### Passo 1: criar o token no GitHub

O token é uma "chave" que só deixa o coletor mexer neste repositório.

1. No GitHub, clique na sua foto → **Settings** → no fim do menu, **Developer settings** →
   **Personal access tokens** → **Fine-grained tokens** → **Generate new token**.
2. **Token name:** `coletor-iqt-painel`.
3. **Expiration:** o maior prazo permitido (1 ano). Anote na agenda para renovar; o robô
   também avisa quando faltarem menos de 30 dias.
4. **Resource owner:** `mandatogvpd`. Se a organização não aparecer na lista, quem administra a
   organização precisa liberar o uso de tokens (Settings da organização → *Personal access
   tokens*).
5. **Repository access:** *Only select repositories* → `painel-transportes-rio`.
6. **Permissions** → *Repository permissions* → **Contents: Read and write**. Nada mais.
7. Clique em **Generate token** e **copie o valor** (começa com `github_pat_`). Ele só aparece
   uma vez. Se a organização exigir aprovação, um administrador aprova em Settings da
   organização → *Personal access tokens* → *Pending requests*.

### Passo 2: instalar no computador

1. Abra o menu Iniciar, digite **PowerShell** e abra.
2. Cole esta linha e tecle Enter:

   ```powershell
   irm https://raw.githubusercontent.com/mandatogvpd/painel-transportes-rio/main/infra/coletor-iqt/instalar.ps1 | iex
   ```

3. Quando pedir, cole o token (ele não aparece na tela) e tecle Enter.
4. O instalador baixa o coletor, guarda o token criptografado, agenda a execução diária e já
   faz a primeira coleta. No fim aparece **Pronto!**.

Para conferir: no GitHub, a aba **Actions** → fluxo **IQT** deve rodar logo em seguida, e a pasta
`dados/fontes/iqt/` passa a ter os PDFs.

## Dia a dia

- **Registro do coletor:** `%LOCALAPPDATA%\PainelTransportes\coletor.log` (não tem senha).
  Se algo der errado, envie as últimas linhas desse arquivo a quem cuida do código.
- **Rodar na hora:** menu Iniciar → *Agendador de Tarefas* → *Painel de Transportes - coletor
  do IQT* → *Executar*.
- **Token vencendo:** repita os passos 1 e 2 (o instalador sobrescreve o token antigo).
  Depois apague o token velho em *Developer settings*.
- **Trocar de computador:** instale no novo e desinstale no antigo.

## Desinstalar

No PowerShell:

```powershell
Unregister-ScheduledTask -TaskName 'Painel de Transportes - coletor do IQT' -Confirm:$false
Remove-Item -Recurse -Force "$env:LOCALAPPDATA\PainelTransportes"
```

E, no GitHub, apague o token em *Developer settings → Fine-grained tokens*.

## Segurança

- O token fica **criptografado com a sua conta do Windows** (só você, neste computador, consegue
  lê-lo), vale **só para este repositório** e tem prazo de validade. Nunca cole o token em
  conversas, e-mails ou arquivos do repositório.
- Se o computador for perdido ou trocado, apague o token no GitHub: o acesso some na hora.
- O token tem permissão de escrita no repositório. Por isso o coletor só deve ficar em um
  computador de confiança do gabinete.
- O coletor identifica-se como "PainelTransportesRio" nas requisições ao site da SMTR e faz
  poucas requisições por dia. Se a SMTR liberar o acesso de servidores ou publicar o IQT como
  dado aberto, este coletor deixa de ser necessário.

## Para quem mantém o código

- `coletar-iqt.ps1`: o coletor. Só ASCII, de propósito (o Windows PowerShell 5.1 lê arquivos sem
  BOM como ANSI). A regra de quais PDFs entram (`Test-RelatorioIQT`) espelha
  `eh_relatorio_de_resultado` em `pipeline/src/painel/iqt.py`: mude as duas juntas.
- `instalar.ps1`: instalador. Roda por `irm | iex`, então **não pode ter BOM**.
- Testes: `pipeline/tests/test_coletor_powershell.py` (servidor falso em
  `servidor_falso.py`). No fluxo **Verificar** rodam no Linux (PowerShell 7) e no Windows
  (Windows PowerShell 5.1, o mesmo do computador do gabinete).
- O script não se atualiza sozinho: para atualizar um computador, rode o instalador de novo.

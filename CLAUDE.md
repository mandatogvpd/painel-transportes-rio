# Regras do projeto (Mandato GVPD)

Este arquivo é lido pelo Claude no início de cada sessão. Vale para todos os projetos criados a partir deste modelo. Se o projeto tiver regras próprias, adicione-as na seção "Específico deste projeto" no final.

## Contexto
- Organização: Mandato GVPD. Os projetos apoiam o trabalho do mandato: sites e páginas, análises de dados, automações, documentos e relatórios.
- Quem usa: pessoas da equipe, muitas sem experiência com Git ou programação. Explique em linguagem simples, sem jargão desnecessário, e diga o que foi feito ao final.

## Idioma e tom
- Responder, comentar o código, escrever commits e documentação em **português do Brasil**.
- Textos para o público (posts, notas, sites, discursos) são **rascunho**: devem ser revisados por uma pessoa antes de serem publicados. Não invente fatos, números, datas, citações ou declarações de pessoas.

## Segurança e dados (regra mais importante)
- **Nunca** commitar: senhas, tokens, chaves de API, arquivos `.env`, credenciais.
- **Nunca** commitar dados pessoais: planilhas com nome, CPF, telefone, e-mail, endereço ou outros dados de eleitores, apoiadores, doadores ou servidores. Use dados fictícios em exemplos e testes.
- Se um arquivo sensível for necessário ao trabalho, mantenha-o fora do repositório (ele já é ignorado pelo `.gitignore`) e avise a pessoa responsável.
- Se perceber que algo sensível já foi commitado, **pare e avise imediatamente**. Não basta apagar o arquivo, o histórico ainda o guarda.
- Respeitar a LGPD e a legislação eleitoral aplicável. Em caso de dúvida sobre o uso de dados ou de conteúdo de campanha, perguntar antes de agir.

## Fluxo de trabalho com Git
- Pode commitar **direto na `main`**, sem Pull Request.
- Antes de começar, atualizar com `git pull`. Antes de enviar, conferir com `git status` e `git diff` o que será commitado.
- Commits pequenos e frequentes, com mensagens curtas e claras em português, no imperativo. Exemplos: `Adiciona página de contato`, `Corrige cálculo do total por região`.
- Nunca usar `git push --force` na `main` nem reescrever o histórico.
- Não commitar arquivos gerados, dependências (`node_modules`, `.venv`) nem arquivos grandes sem necessidade.

## Publicação na internet (Cloudflare Pages)
- Por padrão, **nenhum projeto é publicado**. Estar no GitHub não coloca o projeto no ar.
- Só publique se a pessoa pedir. Ao terminar um projeto que poderia virar site ou aplicativo, pergunte uma vez: "Quer que este projeto seja publicado na internet? (sim/não)". Se a resposta for não ou vier sem confirmação, não faça nada e não insista.
- A publicação é feita por um fluxo automático do GitHub (`.github/workflows/publicar.yml`), que só age se existir o arquivo `publicar.json` na raiz do repositório. **Nunca** peça, leia, grave ou use tokens da Cloudflare: eles ficam guardados como segredos da organização no GitHub e não são acessíveis ao Claude.
- Se a resposta for **sim**:
  1. Antes, confirmar que o projeto não contém dados pessoais, credenciais nem informações internas, pois **tudo o que está no projeto publicado fica público**.
  2. Deixar o projeto pronto para publicar e conferir localmente que o build funciona. Ver o formato em `publicar.exemplo.json`: `projeto` (nome do site: só letras minúsculas, números e hífens), `build` (comando de build, ou vazio se for HTML pronto) e `saida` (pasta com os arquivos finais, por exemplo `dist` ou `public`; use `.` para a raiz de um site em HTML puro).
  3. Criar o `publicar.json` na raiz, preencher a seção "Publicação" do `README.md` e fazer o commit na `main`. O envio do commit é o que dispara a publicação.
  4. Dizer à pessoa onde acompanhar: aba **Actions** do repositório no GitHub. O endereço do site será `https://NOME-DO-PROJETO.pages.dev`. Se o fluxo falhar por falta dos segredos `CLOUDFLARE_API_TOKEN` e `CLOUDFLARE_ACCOUNT_ID`, avisar que o administrador da organização precisa configurá-los.
- Para **tirar do ar** ou parar de publicar, apagar o `publicar.json` e avisar que o site já publicado continua no ar até ser removido no painel da Cloudflare por quem administra a conta.
- Depois de publicado, cada commit na `main` atualiza o site automaticamente. Reforçar: testar antes de commitar.
- Páginas que devem ser vistas só pela equipe precisam de controle de acesso (Cloudflare Access). Nunca presumir que um link "escondido" é privado.
- O link público do projeto, quando existir, é anotado no `README.md`.

## Organização do projeto
- Atualizar o `README.md` sempre que o objetivo, a forma de uso ou o responsável mudarem.
- Documentos e anotações de apoio ficam em `docs/`.
- Por tipo de projeto:
  - **Sites e páginas:** manter a estrutura simples, com HTML, CSS e JS em pastas claras, e testar a página antes de commitar.
  - **Análise de dados:** guardar os dados brutos fora do repositório quando forem sensíveis, documentar a origem e a data dos dados, e fazer o código reproduzível.
  - **Automações:** registrar no README o que a automação faz, quando roda e quais acessos usa. Segredos entram por variáveis de ambiente, nunca no código.
  - **Documentos:** preferir formatos abertos (Markdown) quando o arquivo for versionado.

## Qualidade
- Antes de dizer que terminou, rodar ou abrir o resultado e conferir que funciona.
- Conferir números e fontes de qualquer análise. Informar claramente o que não foi possível verificar.
- Em caso de dúvida sobre o que a pessoa quer, perguntar antes de fazer algo grande ou difícil de desfazer.

## Específico deste projeto

**Painel de Transportes do Rio**, do Gabinete do Vereador Pedro Duarte. Site público com dados
abertos da Prefeitura sobre ônibus, BRT e vans, alimentado por um robô que lê as fontes oficiais.
Este projeto é público por definição: tudo aqui, inclusive o histórico, pode ser lido por qualquer pessoa.
O repositório continua público (decisão do gabinete em 01/12/2026: "estamos utilizando dados públicos").

### Dados
- **Nunca invente, estime ou digite números.** Todo número do site sai do histórico em
  `dados/historico/`, gerado pelo robô a partir das fontes oficiais. Sem dado, a aba diz
  "em construção" ou "sem dado no período".
- **Não edite `dados/` à mão** (exceto enviar PDFs do IQT para `dados/fontes/iqt/`).
- **Não apague arquivos de `dados/historico/`.** Correções entram como versões novas.
- Fonte nova = arquivo `.sql` em `pipeline/src/painel/consultas/` + cadastro em `fontes.py` +
  linha em `docs/FONTES.md`. Toda consulta diária filtra por `@inicio` e `@fim` na coluna de partição.
- **Privacidade:** nenhuma consulta pode ler placa, CPF/CNPJ, documento, cartão, cliente ou
  transação individual. Só agregados. O teste `test_nenhuma_consulta_traz_dados_pessoais` barra.
- **Exceção: camada de uso interno** (pedido do gabinete, nov/2026). As consultas de
  `pipeline/src/painel/consultas_internas/` leem placa e permissão dos veículos de transporte
  público para a fiscalização. Por decisão do gabinete (01/12/2026: "são dados de transporte
  público"; reforçada no mesmo dia: os dados internos ficam na pasta pública porque são necessários
  para a fiscalização completa e já podem ser encontrados normalmente),
  **a pasta `dados-sensiveis/` sobe normalmente para o GitHub, sem erros**: ela não está
  no `.gitignore` e nenhum teste ou fluxo barra o envio (os arquivos são JSON; planilhas `.csv` e
  `.xlsx` continuam ignoradas em todo o repositório). O repositório é público, então esses
  arquivos também são. O site publicado continua **sem** essa camada: o build da publicação não
  copia `dados-sensiveis/` (teste `test_site_so_copia_internos_fora_do_github`) e a aba `/frota/`
  só tem conteúdo no computador do gabinete. O fluxo "Dados internos" só roda com o repositório
  privado; com ele público, essa pasta não se atualiza sozinha. Nada de CPF, cartão, cliente ou
  outro dado de pessoa, nem nesta camada.

- **Só transporte público** (ônibus, BRT, vans, metrô, VLT). Dados de táxi, frete, escolar e
  outros serviços que não são transporte público ficam fora de consultas, gráficos e tabelas.

### Visual
- O site segue `WEBSITE-REFERENCIAS.md` (padrão de painel: tela cinza-clara, cartões brancos com
  raio 24px e linha fina, botões e campos em pílula de 18px, barra lateral clara) e os componentes
  de `COMPONENTES-REFERENCIAS.md` (React Bits e Animate UI), sempre com a identidade das Notas
  Técnicas do Gabinete (decisão de 03/12/2026): azul `#005A91`, marinho `#0E2C4F`, ciano `#00BCE8`
  só em fios e detalhes, amarelo `#FFDA00` sobre fundo azul ou marinho e, no modo escuro, nos títulos
  das seções, no "Visão geral" da lateral e nos ícones do menu, da busca e da visão geral (no claro, o
  âmbar `--ambar` e `--ambar-icone`, que têm contraste; o amarelo puro não vale sobre fundo claro). A
  lateral (abas e links) e o "Como funciona" do painel escuro ficam nas cores de antes (cinza e azul);
  os botões "Compartilhar" e "Relatório executivo" ficam brancos e só mudam de cor ao passar o mouse
  (sem anel nem borda grossa); no painel escuro, os botões do cartão de abertura ficam brancos e viram
  amarelo ao passar o mouse. Títulos e números grandes
  em Archivo condensada, caixa alta (`--fonte-titulo`, arquivo em `site/src/fontes/`), e texto em
  Source Sans 3. A Poppins fica só no nome "Painel de Transportes do Rio" da barra do topo
  (`--fonte-marca`). Detalhes em `docs/OPERACAO.md` ("Identidade visual do site", inclusive os botões
  do alto, os cartões finais em vidro translúcido com Border Glow e o gráfico em ciano).
  Toda animação nova respeita `prefers-reduced-motion`. No celular (decisão de 03/12/2026): o rodapé da landing
  é compacto, os cartões "Critério" dos rankings (página inicial e página da linha) começam recolhidos e o
  campo de busca sai da barra do topo do painel; os cartões "Critério" e as listas dos rankings têm hover suave e
  um Border Glow bem sutil (mais fraco que o dos cartões finais).
- **Exceção do mapa (`/`, antes `/mapa/`; 09/12/2026, rodada fintech):** a tela cheia do mapa tem barra do topo de 60 px (a mesma da landing e do painel, desde 11/12/2026) com a
  logo do Gabinete primeiro, depois "Mapa de Transportes do Rio", os links e o botão de tema no canto direito (no celular, só dois botões flutuantes). O modo escuro do
  mapa é azul-marinho profundo (`#07101E`, painéis `#0E1D33`). Marcadores: pílula com selo na **cor oficial da linha**
  (`route_color` do GTFS, arquivo `dados/vivo/cores.json`) + número + seta presa à borda; hover e seleção são a própria pílula com
  contorno (sem círculo). Detalhes em `docs/OPERACAO.md` ("Mapa ao vivo: rodada de refinamento visual").
- **Mapa na porta de entrada (10/12/2026, branch `mapa-ao-vivo`, sem merge na `main` e sem publicar):** o mapa é o `/`; a barra do topo
  (computador) e o Menu do painel/boas-vindas (celular e computador) levam aos três pilares: **Mapa ao vivo** (`/`), **Painel de dados**
  (`/painel/`) e **Nosso Projeto** (`/inicio/`). Na primeira visita abre uma apresentação de boas-vindas (chave `mapa-boas-vindas`,
  "Pular" sempre visível, "Ver apresentação" no Menu). Ônibus têm três aparências (Simples, **Pílula** = padrão, Realista em 3D; o
  Realista cai para pílula com "reduzir movimento" ou aparelho fraco). Rankings, **Radar de atrasos e lentidão** (só fatos medidos;
  regras em `docs/METODOLOGIA-MAPA.md`) e **Meus gastos** (100% no aparelho, chaves `meus-gastos:`; tarifas 2026 informadas pelo
  gabinete e **ainda não conferidas nos atos oficiais**) vivem dentro do mapa. Regra do Jaé: uma tarifa por trajeto (ida ou volta,
  janela de 3 h) cobre até 2 viagens municipais, ou 3 com BRT; a regra antiga "1 tarifa a cada 4 viagens" foi removida. Detalhes
  em `docs/OPERACAO.md` ("Mapa ao vivo: rodada de 10/12/2026").
- Os componentes ficam em `site/src/components/rb/` (cópia do React Bits, com as adaptações
  comentadas no código) e rodam como ilhas React; tabelas e gráficos continuam em HTML estático.
- As ilustrações prontas dos componentes que mostram números de exemplo **não** são usadas.
- Todos os blocos do conteúdo (avisos, cartões, tabelas, gráficos, notas) vão de uma borda à outra:
  nada de larguras menores soltas. A marca fica na barra do topo; a lateral (abas + "Nesta página")
  é recolhível (botão no topo ou Ctrl B) e vira gaveta no celular.
- Tabelas longas têm paginação (nada de rolagem sem fim) e devem caber sem rolar para o lado com a
  lateral aberta (classe `tabela-densa`). O realce de linha/coluna vem de `src/lib/realce.ts`.
- Gráficos: ilhas em `src/components/graficos/` (Barras, Linhas, Rosca, Radar, Dispersao), com a
  paleta validada de `comum.jsx` (nunca gerar cor nova) e o cartão `CartaoGrafico.astro` (ou
  `CartaoR.jsx` dentro de ilhas), que traz "Ver dados" e "Baixar CSV" (só no painel: a landing não tem esses botões). Tabelas longas com filtros
  usam `ilhas/TabelaInterativa.jsx`. Dicas ao passar o mouse: `src/lib/dicas.ts` (nada de dica
  nativa do navegador). Count Up anima uma vez só.
- Listas suspensas de filtro usam `ilhas/SeletorFiltro.jsx` (Select do Animate UI) por cima do
  `<select>` nativo, que continua sendo a fonte do valor. Textos explicativos longos usam a
  `Chamada` com slot `resumo` ("Saiba mais", Collapsible do Animate UI).

### Código
- Antes de enviar: `uv run ruff check . && uv run ruff format --check . && uv run pytest`
  (dentro de `pipeline/`) e `bash scripts/construir-site.sh && npm --prefix site run conferir`
  `&& npm --prefix site run testar`.
- Arquivos lidos ou gravados em Python levam `encoding="utf-8"` (no Windows, o padrão é outro e os
  acentos quebram).
- O fluxo **Verificar** precisa ficar verde. O robô de dados também grava na `main` (só em `dados/`),
  por isso, antes de enviar, sempre `git pull`.
- Textos do site são rascunho até alguém do gabinete revisar.
- Cores com significado (ex.: vermelho abaixo de 0,80) sempre acompanhadas de ícone ou texto.
- Contraste mínimo WCAG AA; o ciano `#00BCE8` só em detalhes, nunca em texto sobre branco.
- A landing e o painel têm modo escuro: cor nova entra como variável em
  `site/src/styles/global.css` (ou `landing.css`, se for só da landing), com valor próprio no bloco
  `:root[data-theme="dark"]`, e precisa
  passar no contraste AA nos dois modos (detalhes em `docs/OPERACAO.md`). Todo componente animado e
  toda microinteração do modo claro precisam funcionar igual no escuro.

### Parceria com o Diário do Rio (landing "Como está a sua linha?")
- Desenvolvimento na branch `landing-diario-do-rio`. Como cada envio para a `main` publica o site,
  o merge na `main` só acontece com aprovação explícita do gabinete. Trazer a `main` para a branch
  com frequência (o robô grava nela).
- Trabalho por fases: ao fim de cada uma, resumir o que foi feito, conferido e não conferido, e
  esperar aprovação. Métricas em `docs/METODOLOGIA-LANDING.md`.
- Dados de avisos (leads: nome, telefone, e-mail, linhas, bairro) **nunca** entram no Git, nos
  registros do robô, nos artefatos do GitHub nem em exemplos. Testes usam dados fictícios
  (`@example.com`).
- Posições de GPS não vão para o Git, e não há commit a cada coleta. O navegador do leitor nunca
  chama a API da Prefeitura direto: passa pela camada de cache.
- A landing é serviço de informação: nada de pedido de voto, menção a candidatura ou pesquisa
  eleitoral. Textos e política de privacidade passam pela assessoria jurídica antes de publicar.
- Endereços (decisão de 10/12/2026, branch `mapa-ao-vivo`): **`/` é o Mapa de Transportes do Rio** (porta de entrada); `/mapa/` abre o
  mesmo mapa (endereço antigo, fora do sitemap); **`/inicio/` é a landing "Como está a sua linha?"** (era o `/`); `/painel/` é a visão geral
  do painel, `/linha/<código>/` é o cartão
  de cada linha (com imagem de compartilhamento `/linha/<código>.png`, gerada no build com a data
  do dado), `/linhas/` lista todas e `/como-calculamos/` explica as regras.
- Logo do Gabinete: sempre pelo componente `site/src/components/marca/Logo.astro` (curvas geradas de
  `src/lib/marca.js`, conforme o brandbook). Nunca separar "pedro" e "duarte" nem colorir "duarte"
  de ciano. A logo do Diário do Rio (enviada pelo jornal, PNG preto e vermelho com fundo transparente) está em
  `site/public/parceiros/diario-do-rio.png`: sempre sobre placa branca (rodapé do site e rodapé do cartão de
  compartilhar), sem recolorir nem mudar a proporção.
- Formulário de contatos (Fase 3), decisões de 01/12/2026: **não haverá envio de e-mails**, só a
  captação dos contatos (sem confirmação por e-mail); e-mail volta a ser opcional; o contato para
  pedidos de acesso e exclusão de dados (LGPD) é `equipemob.pd2026@gmail.com`, a confirmar pela
  assessoria jurídica; em 04/12/2026 o gabinete pediu para **tirar esse e-mail do texto do site** (o contato
  segue anotado aqui só para a assessoria). Campos desde 04/12/2026: Nome e WhatsApp obrigatórios, e-mail
  opcional; o cadastro guarda também data/hora, origem e a linha vista (revisão jurídica pendente).

- Página da linha (`/linha/<código>/`): leitura rápida, **sem** a seção "Como andam os ônibus do Rio" e sem
  nenhum "Como calculamos" (link, gatilho ou dica). "Compartilhar" e "Relatório executivo" ficam no alto
  (ver `docs/OPERACAO.md`, "Relatório executivo, compartilhamento e captação de contatos"). A frota mostrada
  é a média de ônibus que rodaram por dia, não a frota cadastrada (que não é publicada por linha). O bloco
  "Tempo entre um ônibus e outro" tem a troca "Manhã | Tarde" (decisão de 04/12/2026): manhã das 6h às 8h59, tarde
  das 15h às 17h59 (a Prefeitura só informa o intervalo programado em blocos de 3 horas, então o pico segue um bloco
  inteiro; não se corta no meio nem se estima). A tarde também está no relatório executivo, no cartão de compartilhar
  e no texto do WhatsApp; o ranking e os números da cidade usam só a manhã.

### Segurança e publicação
- Nunca peça, grave ou cole senhas, tokens ou chaves. O acesso ao Google Cloud é por federação
  de identidade (variáveis `GCP_*` do repositório, que não são segredos).
- `publicar.json` só entra no repositório com aprovação explícita do gabinete, depois de
  conferir os números, o nome do site e a prévia.
- O build da publicação é `bash scripts/construir-site.sh` (instala o `uv` sozinho) e a saída é `site/dist`.

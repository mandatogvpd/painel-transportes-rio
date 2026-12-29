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

**No Ponto Rio** (nome oficial desde 23/12/2026, sempre com espaços; antes "Mapa de Transportes do Rio" e "Painel de
Transportes do Rio"), do Gabinete do Vereador Pedro Duarte. Site público com dados abertos da Prefeitura sobre ônibus,
BRT e vans, alimentado por um robô que lê as fontes oficiais.
**Decisões de 17/12/2026** (plano de ajustes da reunião de 15/12; elas prevalecem sobre regras mais antigas deste arquivo):
- Público-alvo: o **usuário recorrente** (mesmas 2 ou 3 linhas, mesmo ponto, 3 a 5 vezes por semana, insatisfeito
  com o sistema), não mais "dois públicos com peso igual".
- Endereços: **`/` é a landing**, **`/mapa/` é o mapa ao vivo**, `/inicio/` redireciona para `/` (`site/public/_redirects`)
  e links antigos do mapa na raiz (`/?linha=`, `/?ponto=`) seguem para `/mapa/` (script no `<head>` de `index.astro`).
  Sem Hub. Barra do topo: a logo do projeto leva a `/` (sem "Nossa Plataforma" desde 22/12/2026), com o slogan ao lado,
  e os links são Mapa ao vivo, Painel de dados e Nossa Missão (`/nossa-missao/`).
- **Nome decidido em 23/12/2026: No Ponto Rio, em `noponto.rio`** (compra e apontamento em 28/12). Não trocar `mapatransportes.com`
  no código antes da compra. O nome já está nas telas (`identidade.js`). A logo do projeto é **provisória** (vetorizada da imagem do
  gabinete, `lib/logo-no-ponto.js` e `components/marca/LogoNoPonto.astro`), até a Comunicação mandar o arquivo final. O ícone do site e do app é o pino do "O" de RIO (também provisório; substituiu o "PD").
- Lançamento em 12/01/2027. Nome, assinatura e Instagram ficam só em `site/src/lib/identidade.js`. Desde 22/12/2026 o site
  não mostra a logo da Comissão de Assuntos Urbanos: ela aparece só em texto, na assinatura aprovada ("Idealizado pelo mandato do
  vereador Pedro Duarte, presidente da Comissão de Assuntos Urbanos"). Slogan aprovado: "De olho no transporte", guardado no mesmo
  arquivo; desde 23/12/2026, **em teste** na barra do topo (também no tablet e, na página inicial, no celular; larguras em `docs/OPERACAO.md`), no lugar da logo do Pedro, que desde
  29/12/2026 fica no rodapé e na base da abertura da landing, abaixo de "Ver a lista com todas as linhas". Desde essa data a página inicial abre com a **vinheta** do Pedro (`components/abertura/`, uma vez
  por sessão). Na mesma data a barra da landing passou a usar a logo do projeto na **horizontal**, com as palavras juntas (`<LogoNoPonto horizontal />`; o slogan só aparece ali a partir de 768 px).
- O repositório vai ser **fechado** (privado), com licença MIT no código e CC BY 4.0 nos dados e textos. Antes de
  fechar, conferir a cota de minutos do GitHub Actions. Até lá, ele segue público e tudo aqui pode ser lido por
  qualquer pessoa.

### Dados
- **Nunca invente ou digite números.** Todo número do site sai do histórico em
  `dados/historico/`, gerado pelo robô a partir das fontes oficiais. Sem dado, a aba diz
  "em construção" ou "sem dado no período".
- **Antes de publicar uma conta** (site, nota ou relatório), seguir as regras de `docs/CONFERENCIA.md`, seção 0.4.1: limite
  igual ao da tabela oficial ("menos de 60%"), recorte escrito, dias atípicos (eleição, greve, eventos) olhados um a um,
  período ao lado do número, data da consulta e itens excluídos à vista.
- **Estimativas liberadas (17/12/2026):** tempo de chegada ("a x minutos daqui") e lotação podem aparecer, **sempre
  rotulados como estimativa**, com o método explicado e sem dado individual de cartão. **Rodada B (18/12/2026):** o
  "a X min daqui (estimativa)" está feito (`lib/mapa-estimativa.js`, velocidade média programada do GTFS; método em
  `docs/METODOLOGIA-MAPA.md`) e as regras antigas no código foram atualizadas. A lotação teve o estudo do método na Rodada C e espera a validação da equipe.
- **O meu ponto (Rodada B, 18/12/2026):** pontos favoritos, avisos e "Tô no ponto!" ficam **só no aparelho**
  (`localStorage`); a posição do GPS não sai dele. Linhas parecidas e a "11ª linha" dos rankings são contagens sobre dado
  oficial; sem a amostra mínima, a linha fica sem posição (nunca uma posição estimada). O app instalável (PWA) tem
  service worker em `public/sw.js`, que **nunca** guarda `/api/*` (detalhes em `docs/OPERACAO.md`, "Rodada B").
- **Rodada C (19/12/2026, na `main` e publicada):** "Denuncie aqui!" e atalho de roubo/furto (WhatsApp da Mobilização pela
  variável pública `PUBLIC_WHATSAPP_MOBILIZACAO`, preenchida desde 23/12/2026; nome, bairro e relato opcionais só montam a mensagem; vazia = só o aviso "entra em breve"; nunca número fictício; **nenhuma referência ao 1746 no site**, decisão de 22/12/2026); comboio ao vivo e
  indício recorrente (critério em `docs/METODOLOGIA-MAPA.md`), faixa 9h–12h, subsídio × desempenho; **lotação só como estudo
  interno** (`docs/ESTUDO-LOTACAO.md`), com o componente atrás de `PUBLIC_EXIBIR_LOTACAO` desligada até a validação da equipe;
  resumo diário em off em `dados/historico/resumos-diarios/` e histórico agregado no D1 `HISTORICO` (`infra/historico-diario.sql`),
  sem dado pessoal e com fallback silencioso. Detalhes em `docs/OPERACAO.md`, "Rodada C".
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
  arquivos também são. **Desde 17/12/2026 a frota é tratada como dado público** ("não tem como ser
  sensível um dado que é público"): o build da publicação copia `dados-sensiveis/frota/` (o nome da
  pasta ficou) e a aba `/frota/` é publicada e entra no sitemap (teste
  `test_site_copia_frota_tambem_no_github`). O fluxo "Dados internos" só roda com o repositório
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
  Source Sans 3. A Poppins não é mais usada (23/12/2026): o nome do projeto
  aparece sempre pela logo em curvas. Detalhes em `docs/OPERACAO.md` ("Identidade visual do site", inclusive os botões
  do alto, os cartões finais em vidro translúcido com Border Glow e o gráfico em ciano).
  Toda animação nova respeita `prefers-reduced-motion`. No celular (decisão de 03/12/2026): o rodapé da landing
  é compacto, os cartões "Critério" dos rankings (página inicial e página da linha) começam recolhidos e o
  campo de busca sai da barra do topo do painel; os cartões "Critério" e as listas dos rankings têm hover suave e
  um Border Glow bem sutil (mais fraco que o dos cartões finais).
- **Identidade 2027:** guia de janeiro de 2027 do gabinete. Logo "PEDRO DUARTE / O VEREADOR DA CIDADE" aplicada na
  `etapa-1` (17/12/2026). As fontes Tusker Grotesk e GC Arturm foram testadas e recusadas por legibilidade: o site segue em
  Archivo + Source Sans 3. O marinho `#0E2C4F` continua permitido (tom do azul) e o modo escuro continua. A skill
  `/pd-brandbook-id-com` já está atualizada com o guia de 2027 (18/12/2026) e vale como referência.
- **Fluidez do mapa e Barcas por AIS (18/12/2026, `docs/FLUIDEZ-E-BARCAS.md`):** o movimento suave escreve só na fonte
  animada `v-anim` (zoom 13+), nunca na agrupada `v-cidade`; fontes fixas só recebem `setData` quando mudam (gravador em
  `lib/mapa-fontes.js`). A posição das Barcas vem do sinal **AIS** (não do Estado): todo texto sobre ela diz isso, e Nossa Missão e
  a Nota Técnica devem ser atualizadas quando o sinal entrar no ar. Sem coletor configurado, nada de barca no mapa (só o tracejado).
  **Decisão de 18/12/2026:** Etapa 3 (ônibus, BRT e VLT) na **Opção A** (Workers Paid + Durable Object `coletor-vivo/`, com
  `/api/vivo` caindo no fluxo antigo quando não há binding); o **coletor AIS das Barcas fica para depois do lançamento** (camada
  pronta e desligada). Com uma linha escolhida, o mapa mostra só o traçado dela, em cor viva com contorno (`lib/mapa-tracado.js`); o painel
  Camadas deixa religar qualquer modo junto dela (foco da linha em `lib/mapa-camadas.js`) e, ao fechar, as camadas da pessoa
  voltam como estavam. **Rodada A (18/12/2026):** "Previsto × real" e ônibus previstos são estimativa rotulada
  (`lib/mapa-previsto.js`, método em `docs/METODOLOGIA-MAPA.md`); a abertura pede clusters do servidor e, de perto, só a caixa
  da tela (Etapa 5, `lib/mapa-carga.js` e `functions/_lib/vivo-recorte.js`).
- **Verde do guia `#51CE00` (18/12/2026):** só destaque pontual de coisa boa, pela variável `--verde-guia`
  (`global.css`). Vale como fundo de selo com texto marinho (6,8:1; selos "Com ar" e "Elevador" do cartão do ônibus)
  e como traço sobre marinho ou fundo escuro (✓ de "tudo pronto" das boas-vindas). Desde 21/12/2026 a marca dos "melhores" no ranking escuro é ciano `#00BCE8`, não verde. O ponto de radar "ao vivo" (`.selo-vivo`) é verde nos dois temas (pedido de 21/12/2026), inclusive sobre fundo claro, porque o texto ao lado diz o mesmo. Nunca como texto ou traço sobre fundo claro (2,1:1 no branco), nem como fundo de peça inteira.
- **Exceção do mapa (`/mapa/`; 09/12/2026, rodada fintech):** a tela cheia do mapa tem barra do topo de 60 px (a mesma da landing e do painel, desde 11/12/2026) com o
  nome do projeto primeiro, depois a logo do Pedro (link para o Instagram), os links e o botão de tema no canto direito (no celular, só dois botões flutuantes). O modo escuro do
  mapa é azul-marinho profundo (`#07101E`, painéis `#0E1D33`). Marcadores: pílula com selo na **cor oficial da linha**
  (`route_color` do GTFS, arquivo `dados/vivo/cores.json`) + número + seta presa à borda; hover e seleção são a própria pílula com
  contorno (sem círculo). Detalhes em `docs/OPERACAO.md` ("Mapa ao vivo: rodada de refinamento visual").
- **Mapa ao vivo (10/12/2026; endereços revistos em 17/12/2026):** o mapa mora em `/mapa/`; a barra do topo
  (computador) e o Menu do painel/boas-vindas (celular e computador) levam à **página inicial** (`/`; na barra, pelo nome do projeto), **Mapa ao vivo**
  (`/mapa/`), **Painel de dados** (`/painel/`) e **Nossa Missão** (`/nossa-missao/`). Na primeira visita abre uma apresentação de boas-vindas (chave `mapa-boas-vindas`,
  "Pular" sempre visível, "Ver apresentação" no Menu). Ônibus têm três aparências (Simples, **Pílula** = padrão, Realista em 3D; o
  Realista cai para pílula com "reduzir movimento" ou aparelho fraco). Rankings, **Radar de atrasos e lentidão** (só fatos medidos;
  regras em `docs/METODOLOGIA-MAPA.md`) e **Meus gastos** (100% no aparelho, chaves `meus-gastos:`; tarifas 2026 informadas pelo
  gabinete, **conferidas e aprovadas por ele em 23/12/2026**) vivem dentro do mapa. Regra do Jaé: uma tarifa por trajeto (ida ou volta,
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
- Endereços (decisão de 17/12/2026): **`/` é a landing "Como está a sua linha?"**; `/mapa/` é o mapa ao vivo; `/inicio/`
  redireciona para `/`; `/painel/` é a visão geral do painel, `/linha/<código>/` é o cartão
  de cada linha (com imagem de compartilhamento `/linha/<código>.png`, gerada no build com a data
  do dado), `/linhas/` lista todas e `/como-calculamos/` explica as regras.
- Logo do Gabinete: sempre pelo componente `site/src/components/marca/Logo.astro` (curvas geradas de
  `src/lib/marca.js`, conforme o brandbook). Nunca separar "pedro" e "duarte" nem colorir "duarte"
  de ciano. A logo do Diário do Rio (enviada pelo jornal, PNG preto e vermelho com fundo transparente) está em
  `site/public/parceiros/diario-do-rio.png`: sempre sobre placa branca (rodapé do site e rodapé do cartão de
  compartilhar), sem recolorir nem mudar a proporção.
- Formulário de contatos (Fase 3), decisões de 01/12/2026: **não haverá envio de e-mails**, só a
  captação dos contatos (sem confirmação por e-mail); e-mail volta a ser opcional; o contato para
  dúvidas, demandas e pedidos de acesso e exclusão de dados (LGPD) é `falecomigo@pedroduarte.rio` (decisão de 23/12/2026, na
  página de Privacidade e Termos; fica em `identidade.js`). Campos desde 04/12/2026: Nome e WhatsApp obrigatórios, e-mail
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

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

## Topo da landing com o mapa do Rio (vídeo que avança com a rolagem)

O mapa 3D do Rio ocupa a tela inteira no topo de `/` e avança e volta conforme a pessoa rola a
página, no computador e no celular. Por cima dele ficam parados a pergunta "Como está a sua
linha?", a busca e o link para a lista de linhas (`site/src/components/landing/Pergunta.astro`). O
resto das informações vem nas seções de baixo.

- **Camadas:** o mapa fica sempre atrás do texto, no computador e no celular: mapa (`.hm__cena`,
  z 0), véu na cor do fundo do tema (`.hm__veu`, z 10) e texto (`.hm__conteudo`, z 20). No celular
  em pé, o véu é um degradê de cima para baixo, mais forte atrás do texto (o texto passa no
  contraste AA nos dois temas).
- **Barra do topo** (logo, botão de tema e "Painel completo"): aparece no começo da página, por cima
  do mapa, com fundo translúcido desfocado. Quando a pessoa começa a rolar (40 px), ela sobe e some;
  fica escondida durante os números e os rankings e volta quando "Quer ver mais?" (ou o rodapé)
  entra na tela. Quem controla é `ligarTopoRecolhivel` em `site/src/lib/landing-moldura.ts`, com
  IntersectionObserver (nada é calculado a cada rolagem, então não treme). Quem navega pelo teclado
  a vê ao chegar nela com o Tab. No celular, enquanto ela está escondida, uma barra fina de
  progresso aparece no alto da tela.

O vídeo não toca como vídeo: ele vira uma sequência de imagens (quadros WebP) desenhada num
`<canvas>`, o que funciona igual nos dois sentidos e no Safari. Com "reduzir movimento", com
economia de dados ou sem JavaScript, o topo fica parado com o 1º quadro, e só esse quadro é baixado.

- **Dois formatos de quadro:** telas largas usam os quadros "paisagem" (`frames/<tema>/`, 24 por
  segundo, até 1920 px de largura). Telas em pé (celular e tablet em pé) usam os quadros "retrato"
  (`frames/<tema>-retrato/`): um recorte em pé do mesmo vídeo, centrado na zona sul, com 12 quadros
  por segundo para pesar menos no celular. Cada aparelho baixa só os quadros do seu formato e tema.
- **Pesos atuais** (para conferir depois de reprocessar; o `peso_bytes` de cada formato fica no
  `manifest.json`): paisagem claro 19,6 MB e escuro 26,8 MB; retrato claro 5,6 MB e escuro 8,2 MB.
- **Tema claro sem estourar:** o vídeo claro sai do gerador com fundo creme. O script mede a cor do
  fundo (mediana da borda esquerda em três quadros) e aplica uma correção canal a canal: tudo até a
  cor do fundo clareia na mesma proporção, até o fundo ficar quase branco (`CHAO_CLARO`, 251), e o
  que é mais claro que o fundo (prédios, reflexos) entra num "ombro" suave que encosta no branco sem
  achatar. Assim o mapa continua com relevo e detalhe, sem a aparência estourada. O fundo do site
  acompanha a cor que sobra (`fundo` no manifesto). O vídeo escuro não passa por essa correção.
- **Qualidade das imagens:** o ffmpeg só recorta e corrige a cor; quem grava o WebP é o `sharp`
  (qualidade 80, esforço 5, cor "sharp YUV", que mantém nítidas as linhas ciano finas). No tema
  claro entra também uma nitidez leve (`NITIDEZ`). Esses valores ficam no começo de
  `site/scripts/extrair-frames-mapa.mjs`; mudar qualquer um deles muda a versão dos quadros.
- **Vídeos novos (ex.: gerados de novo no Flow):** salvar como `site/src/raw-assets/map-light.mp4`
  e `site/src/raw-assets/map-dark.mp4` (essa pasta fica fora do Git) e, na raiz do repositório, rodar:

  ```bash
  npm --prefix site run frames          # os dois temas
  npm --prefix site run frames -- dark  # só um tema
  ```

  O script recria as quatro pastas de quadros e o `site/public/frames/manifest.json`, com a
  contagem de quadros, a cor do fundo e a versão de cada formato. Os quadros e o manifesto entram no
  Git (o build da publicação não tem os vídeos). Precisa do ffmpeg: no Windows,
  `winget install --id Gyan.FFmpeg -e` (o script também acha o ffmpeg do winget antes de reabrir o
  VS Code).
- **Cache:** `site/public/_headers` guarda os quadros por um ano no navegador. O site pede cada
  quadro com `?v=<versão>`; ao reprocessar, a versão muda e todos baixam os quadros novos.
- **Onde ajustar** (tudo em `site/src/lib/hero-mapa.js`, objeto `HERO_MAPA`):
  - `alturaVh`: altura da seção (padrão 300). Mais alto = a animação dura mais rolagem.
  - `lerp`: suavidade (padrão 0,12). Menor = mais macio e mais lento para alcançar a rolagem.
  - `limiteRetrato` (0,8): telas com largura ÷ altura abaixo disso usam os quadros retrato.
  - `cortina` (1): depois do último quadro, o mapa fica parado por mais esta fração da tela enquanto
    as seções de baixo sobem por cima dele. Não há borda nem linha de corte: um degradê alto
    (`.lp-sequencia::before`) dissolve o mapa na cor de fundo das seções. Nesse trecho o mapa avança
    um pouco (até 7%). A pergunta sai antes, no primeiro terço da cortina (some e sobe um pouco),
    para nunca ficar cortada. 0 desliga a cortina.
  - `dprMaximo` (2) e `proporcaoMaxima` (2,1: em telas mais largas o mapa para de crescer e encosta
    à direita).
  Os textos do topo ficam em `Pergunta.astro`. Depois de mudar, rodar `npm --prefix site run testar`.

## Trilho de progresso e seções da landing (`/`)

Abaixo do mapa, uma linha bem fina e quase transparente desce pela margem esquerda das seções.
Conforme a pessoa rola, um traço ciano a preenche em tempo real até 58% da altura da tela, com um
ponto luminoso que pulsa devagar na ponta. Cada seção tem um marcador pequeno ao lado do título, que
acende (ciano, com brilho) quando a ponta chega nele; os passos do ranking têm marcadores menores.
No começo e no fim, a linha e a ponta esmaecem (máscara), então nada fica cortado nem invade o
rodapé.

- **Onde fica:** `site/src/components/landing/Rota.astro` (a linha e a ponta) e
  `site/src/lib/landing-rota.ts` (acende os marcadores com IntersectionObserver). O preenchimento é
  só CSS: a ponta fica presa por `position: sticky`, sem cálculo a cada rolagem. Os marcadores são
  `<span class="parada" data-parada>` dentro dos títulos. Estilos no bloco "trilho de progresso" de
  `site/src/styles/landing.css`.
- **Altura da ponta:** `LINHA_DA_PONTA` (0,58) em `landing-rota.ts` precisa ser igual ao `top: 58vh`
  de `.lp-rota__trilho` e `.lp-rota__ponta` no CSS; se um mudar, mudar os outros.
- **Celular estreito (até 639 px):** a linha lateral e os marcadores somem; no lugar, fica a barra
  fina de progresso no alto da tela.
- **Entrada das peças:** títulos, textos, números, cartões e listas aparecem e sobem 16 px quando
  chegam na tela, uma vez só, com um pequeno intervalo entre as que chegam juntas
  (`site/src/lib/landing-entrada.ts`; CSS no bloco "entrada suave"). O que já está na tela quando a
  página abre nunca some. Atrás dos blocos grandes de dados há um brilho radial bem fraco
  (`.lp-atmosfera`).
- **Números da cidade:** linhas de um quadro de horários (`ilhas/NumerosCidade.jsx`; a contagem fica
  em `ilhas/NumeroAnimado.jsx`). Cada número conta de 0 até o valor, uma vez, em 1,4 s, quando a
  linha dele chega na tela; as que chegam juntas saem com 0,09 s de intervalo. As porcentagens
  (quilometragem e ar-condicionado) ganham uma barra fina de 0 a 100% que corre junto. Leitores de
  tela ouvem só o valor final. Se a página abrir já com a lista na tela ou depois dela, os números
  aparecem prontos, sem contar.
- **Rankings** (`RankingsPassos.astro`, `ListaRanking.astro` e `site/src/lib/landing-rankings.ts`):
  - cada lista corre sozinha quando entra na tela, uma barra depois da outra (lado a lado, a das
    piores sai um instante depois). Quem chega rolando para cima vê as barras já cheias;
  - ao passar o mouse numa linha, ela ganha fundo, a barra dela se destaca, as outras esmaecem e a
    dica mostra o nome completo da linha;
  - "Como este ranking é feito" é um cartão translúcido com ícone de informação. No celular (até
    759 px), critério e período ficam sempre à vista e o resto (amostra mínima, linhas no ranking e
    o link) abre no botão "Mais sobre o ranking";
  - no celular, "10 melhores" e "10 piores" viram abas (as setas do teclado também trocam); no
    computador, ficam lado a lado.
- **Fechamento:** "Receba mais sobre a sua linha" e "Quer ver mais?" são cartões translúcidos com
  linha fina e um brilho suave (`.lp-destaque`); o segundo brilha um pouco mais, como fecho antes
  do rodapé.
- **Rodapé** (`Rodape.astro`): mesma largura do conteúdo. No computador, marca e descrição à
  esquerda (7 de 12 colunas), parceria e links à direita (5 colunas); no celular, um embaixo do
  outro. Uma linha fina separa a faixa das fontes.
- **Movimento reduzido:** com "reduzir movimento", a ponta continua presa à rolagem (ela não se mexe
  sozinha) e não pulsa; nada entra com animação; os números aparecem prontos e as barras, já
  cheias; as abas trocam sem deslizar. Sem JavaScript, os marcadores ficam acesos e as duas listas
  aparecem. As páginas `/linha/` e `/linhas/` usam o mesmo estilo de seção, mas sem o trilho.

## Animações dos cartões, fundo em grade e texto que troca (dez/2026)

- **Cartões e tabelas: mesma luz e entrada dos rankings** (`src/lib/cartoes.ts`; CSS em
  `global.css`, blocos "cartões que entram" e "luz leve de cartões e tabelas"): todos os cartões e
  tabelas (listas "10 melhores" e "10 piores", números da cidade, Spotlight Cards, ficha do ranking,
  cartões de destaque, tabelas do painel e quadros de indicadores) têm a mesma superfície com linha
  fina e sombra e, ao passar o mouse, a borda ganha um toque de azul e um halo fraco. Os que estão
  abaixo da tela sobem um pouco e aparecem quando chegam nela, uma vez só, com uma faixa de luz que
  atravessa o fundo do cartão (sem sair dele). O que já está à vista nunca some. Com "reduzir
  movimento" ou sem JavaScript, nada anima. No escuro, a faixa usa `--cartao-brilho` (landing.css).
- **Blocos da página da linha:** "Ônibus agora", "Nota da Prefeitura", "Rodou o que devia?" e
  "Ar-condicionado" ficam dentro do Spotlight Card (`CartaoLuz.astro`), o mesmo padrão dos cartões
  de gráfico.
- **Números da cidade** ("Como andam os ônibus do Rio"): ficam num cartão de superfície própria,
  da largura toda, para a grade do fundo não se misturar com os fios e os números. A frase de
  abertura da seção fica numa linha só no computador.
- **Fundo em grade** (Cursor Grid do React Bits, `components/rb/CursorGrid.jsx`, ligado por
  `ilhas/GradeCursor.jsx`), com a intensidade do preset "Minimal" da página do componente (linha
  de 0,5 px, grade a 3%, brilho máximo de 10%): fica atrás das seções depois da abertura da página
  inicial, aparece quando a abertura sai de cena (`ligarFundoDasSecoes`, `landing-moldura.ts`) e
  desliza junto com a rolagem. Some aos poucos antes do rodapé (máscara com `--grade-corte`) e
  nunca passa por cima dele. Não recebe cliques e só roda em computador com mouse. Com "reduzir
  movimento", não desliza nem tem abertura ou pulso: as células só acendem onde o cursor passa.
- **Texto que troca** (Rotating Text do Animate UI, `ilhas/TextoRotativo.jsx`): abaixo do título
  "Como está a sua linha?", uma pílula com uma frase que troca de cima para baixo sem parar (pedido
  do gabinete), a cada 2,4 s. Todas as frases começam com maiúscula. Com o mouse em cima ou o foco
  do teclado dentro, a troca espera (a WCAG 2.2.2 pede um jeito de pausar movimento que dura mais de
  5 s). Com "reduzir movimento", fica a primeira frase, parada. A instrução "Digite o número ou o
  nome da sua linha de ônibus e veja" é o rótulo do campo de busca.
- **Gráficos de barras** (`graficos/Barras.jsx`): por padrão, uma linha liga o topo das barras e
  marca o pico (maior valor) e o vale (menor valor acima de zero), com o número. Fica de fora nos
  gráficos em porcentagem e com duas barras ou menos. As barras crescem a partir da base.
- **O que entra nos números da cidade** (`ResumoCidade.astro`): tempo entre ônibus acima do dobro do programado,
  trajeto rodado, horários com 60% ou menos do previsto, ar-condicionado e embarques, com o gráfico
  de embarques por hora da cidade. Regras em `docs/METODOLOGIA-LANDING.md`.
- **Barra do topo no celular:** abaixo de 400 px, o botão diz só "Painel" e os espaços encolhem para
  o botão de tema não encostar na logo (conferido de 320 a 768 px). No painel, o menu de abas rola
  para o lado e some aos poucos antes do botão de busca.

## Modo escuro (landing e painel)

- Na primeira visita, a página segue o modo do aparelho. O botão com a lua/sol na barra do topo
  troca o modo, e o navegador guarda a escolha (chave `painel-tema`); sem escolha guardada, a página
  acompanha o aparelho se ele mudar de modo. O mapa do topo percebe a troca, baixa os quadros do
  outro tema e redesenha no mesmo ponto da rolagem.
- O modo escuro vale para a landing e para o painel (botão de lua e sol na barra do topo das duas
  molduras; mesma chave `painel-tema`). As cores são variáveis no fim de `site/src/styles/global.css`
  (`:root[data-theme="dark"]`); só o que é da landing fica em `landing.css`. Ilhas React que precisam
  da cor em JavaScript (a rampa do mapa de calor) usam `useTemaEscuro()` (`rb/temaPagina.js`, também
  reexportado por `graficos/comum.jsx`). Cor nova entra como variável ali, nunca solta num componente.
- Dois azuis-noite: o do painel é mais claro (tela `#131c2b`, cartão `#1c2a3f`, campo `#26364e`), com
  degraus bem separados para os cartões se destacarem do fundo; a landing guarda o azul-noite original
  (`:root[data-theme="dark"] .lp` em `landing.css`), que precisa casar com o fundo do vídeo do mapa.
  Os pares de texto do painel passam do contraste AA (o menor é o cinza sobre o realce, 5,7:1).
- Paridade claro × escuro: os componentes animados (Spotlight Card, Magic Bento, Pixel Card) recebem
  `theme="light"` nas páginas e, no escuro, trocam sozinhos para a paleta escura (brilho, estrelas,
  pixels) via `useTemaEscuro()`. Eles gravam a cor de fundo no próprio elemento; por isso o modo
  escuro troca essas cores com `!important` (e o Pixel Card, pelo `--pixel-card-*`).
- As cores dos gráficos são variáveis (`--g1` a `--g7`, `--g-outros`, `--g-alerta`… em `global.css`),
  mais claras no escuro. `viaTema()` em `graficos/comum.jsx` converte os hexadecimais antigos
  (`cor: "#2a6db5"`) na variável equivalente. Cor nova de gráfico entra como variável, nos dois modos.

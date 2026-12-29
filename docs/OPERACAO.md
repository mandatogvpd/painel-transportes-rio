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

- **Conferir se está funcionando:** abrir `https://mapatransportes.com/api/agora?linha=249`.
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

## Mapa ao vivo: de onde vem o GTFS (traçados) e a linha de base da frota

O mapa (`/mapa/`) precisa de dois conjuntos de arquivos **gerados no build, fora do Git**:
`site/public/dados/vivo/` (traçados, pontos, `rotas.json`, `trilhos.json`) e os pontos por hexágono. Eles saem
do GTFS da SMTR. O ZIP público está parado em 01/01/2024; o BigQuery (`rj-smtr.gtfs.*`) tem a versão vigente
(em 09/12/2026: início 05/12/2026, 527 linhas com traçado). Por isso a publicação usa o BigQuery.

### Como o fluxo roda

1. O fluxo **Publicar** (`publicar.yml`) dispara a cada envio na `main` e quando o robô de dados grava algo novo.
2. Antes do build, ele entra no Google Cloud **sem senha**, pela mesma federação de identidade do robô
   (variáveis `GCP_WIF_PROVIDER`, `GCP_SERVICE_ACCOUNT`, `GCP_PROJECT`; ver `docs/CONFIGURAR-GOOGLE-CLOUD.md`).
3. O build (`scripts/construir-site.sh`) roda `painel preparar-mapa`, que compara `feed_start_date` do
   BigQuery com o do ZIP e usa o mais novo. Toda consulta do GTFS filtra `feed_start_date = @feed` (partição), e
   a geração lê cerca de 140 MB.
4. Os arquivos gerados vão direto para `site/dist` e para o `wrangler pages deploy`. **Nada disso é commitado.**
5. **Na `main`, com o Google configurado, o build exige o BigQuery** (`PAINEL_EXIGIR_BIGQUERY=1`): se o BigQuery
   falhar, o fluxo fica vermelho e **não publica** em vez de publicar traçado velho. O resumo da execução mostra o
   início de vigência do GTFS usado e quantas linhas têm traçado.
6. **Emergência** (BigQuery fora do ar e é preciso publicar): **Actions -> Publicar -> Run workflow** marcando
   *permitir_zip*. O mapa sai com o ZIP de 2024 e o aviso aparece no registro do build.

### A linha de base da frota (alerta "frota abaixo do normal")

O robô diário (**Atualizar dados**) alimenta a fonte `gps_frota_5min` (um arquivo por dia em
`dados/historico/gps_frota_5min/`, só contagens). O build do mapa lê as últimas 8 semanas e grava a referência
em cada `linhas/<código>.json`. Regras e limites: `docs/METODOLOGIA-MAPA.md`. Na primeira execução do robô depois
do merge, a fonte faz a carga das 8 semanas (cerca de **20 GB** do 1 TB grátis do mês); depois lê cerca de
0,84 GB por dia. Sem histórico, o mapa só deixa de mostrar esse alerta.
**Persistência:** os agregados (só contagens, ~1,3 MB para 56 dias) são commitados na `main` pelo próprio robô diário
(`scripts/gravar-no-git.sh` faz `git add dados`), como as demais fontes: é isso que impede repetir a carga de 20 GB.
A cópia local de teste de `dados/historico/gps_frota_5min/` não deve ser commitada: apague-a antes do merge.
Feriados: o build lê o calendário da SMTR (30 dias à frente) e, sem ele, o alerta de frota fica calado.

### Como validar antes do merge na `main`

O Google só aceita o robô quando o fluxo roda na `main` (regra da federação), então **numa branch o fluxo não
consegue usar o BigQuery**: a etapa de login é pulada com aviso e o build segue com o ZIP, só para testar o
resto. Para conferir antes do merge:

1. No computador com `gcloud auth application-default login`: `GCP_PROJECT=<projeto> uv run python -m painel
   preparar-mapa --exigir-bigquery --obrigatorio` (dentro de `pipeline/`). Deve imprimir
   `GTFS: bigquery (ZIP 20240101; BigQuery 2026XXXX)` e `gerado: 527 linhas`.
2. **Actions -> Publicar -> Run workflow**, escolhendo a branch e marcando *somente_construir*: monta o site e
   confere o build sem publicar. Vai usar o ZIP (aviso esperado fora da `main`).
3. Depois do merge, o primeiro **Publicar** na `main` já usa o BigQuery. Abra o resumo da execução e confira a
   linha "GTFS usado (início da vigência)". Se o fluxo ficar vermelho com "o BigQuery era obrigatório", veja o
   motivo na mesma linha do registro (permissão, limite de custo ou rede).
4. Se o gabinete quiser testar o BigQuery numa branch **antes** do merge, é preciso autorizar essa branch na
   federação (decisão de segurança do gabinete; não foi feito).

## Landing "Como está a sua linha?" (páginas)

- **Onde fica:** `/` (busca), `/linha/<código>/` (cartão de cada linha), `/linhas/` (lista) e
  `/como-calculamos/` (regras). O painel completo continua em `/painel/` e nas abas de sempre.
- **Atualização:** as páginas e as imagens de compartilhamento são refeitas a cada publicação, com
  os dados do robô. Uma linha nova na lista ganha página sozinha; uma linha que sai da lista deixa
  de ter página (o link antigo cai na página "não encontrada").
- **Logo do Diário do Rio:** o arquivo enviado pelo jornal (PNG preto e vermelho, fundo transparente) está em
  `site/public/parceiros/diario-do-rio.png` e aparece em dois lugares, sempre numa placa branca (as letras
  pretas sumiriam no marinho): no rodapé do site (`components/landing/Rodape.astro`, estilo
  `.lp-rodape__parceiro` em `landing.css`) e no rodapé do cartão de compartilhar (`lib/cartao-stories.js`).
  Não recolorir nem mudar a proporção. Para trocar a logo, substituir o arquivo mantendo o nome (se vier em
  outro formato, ajustar `Rodape.astro` e `PARCEIRO` em `lib/acoes.ts`).
- **"Em construção" ou "sem dado" nos cartões:** a linha não atingiu a amostra mínima no período
  (regras em `/como-calculamos/`). O intervalo só usa os dias que o robô aceitou nas viagens
  válidas; enquanto houver dias retidos pela trava de volume, a janela do intervalo termina antes.
- **Tempo entre ônibus, manhã e tarde (pedido do gabinete, 04/12/2026):** o bloco "Tempo entre um ônibus e
  outro" da página da linha tem a troca "Manhã | Tarde" (ilha `components/ilhas/IntervaloLinha.jsx`, com o mesmo
  seletor `Segmentos` do movimento por horário; abre na manhã). A manhã é das 6h às 8h59 e a tarde, das 15h às
  17h59: a Prefeitura planeja o dia em blocos de 3 horas e só informa o intervalo programado por bloco, então o pico
  segue um bloco inteiro (cortar às 16h exigiria estimar). A tarde é calculada como a manhã (regras em
  `docs/METODOLOGIA-LANDING.md`, item 3). Ela também aparece no relatório executivo (quadro de números, lista e
  uma tabela por pico), no cartão de compartilhar (um sexto quadro, sem posição) e no texto do WhatsApp; ranking
  e números da cidade seguem só com a manhã. A tarde vem do robô (`intervalo_tarde` e `criterios.pico_tarde` em
  `landing/linhas.json`); com arquivos gerados antes dessa mudança, a página mostra só a manhã, sem a troca. Para
  mudar o horário da tarde, ajustar `PICO_TARDE` em `pipeline/src/painel/landing.py` (tem de ser um bloco de 3
  horas da SMTR) e rodar `preparar-site`.
- **Rodar as consultas no computador do gabinete** (sem esperar o robô): com o Google Cloud SDK
  instalado, entrar uma vez com `gcloud auth application-default login` (abre o navegador; a
  credencial fica no computador, fora do repositório) e, dentro de `pipeline/`, rodar
  `GCP_PROJECT=painel-transporte-rio uv run python -m painel atualizar --fontes <nomes>` e depois
  `uv run python -m painel preparar-site`. O robô da `main` faz o mesmo todo dia.
- **Conferir uma imagem de compartilhamento:** abrir `https://mapatransportes.com/linha/249.png`.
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

### Qualidade do vídeo do topo: diagnóstico e teste de acabamento (04/12/2026)

**Como o vídeo chega ao navegador hoje** (números do `manifest.json`):

| Formato | Quadros | Tamanho | Peso total | Peso por quadro | Bits por pixel |
|---|---|---|---|---|---|
| Paisagem, claro | 190 (24/s) | 1920×1080 | 19,6 MB | 106 KB | 0,42 |
| Paisagem, escuro | 190 (24/s) | 1920×1080 | 26,8 MB | 145 KB | 0,57 |
| Retrato, claro | 95 (12/s) | 638×1080 | 5,6 MB | 60 KB | 0,71 |
| Retrato, escuro | 95 (12/s) | 638×1080 | 8,2 MB | 88 KB | 1,05 |

Não há vídeo no navegador: o ffmpeg decodifica o MP4 original, e cada quadro vira WebP com perda
(qualidade 80, esforço 5, cor "sharp YUV"). O que não dá para saber hoje: resolução exata, bitrate,
CRF e codec do **MP4 original**, porque ele não fica no Git e não está nesta máquina
(`site/src/raw-assets/` não existe aqui) e o script não grava esses dados. Só se sabe que ele tem pelo
menos 1920×1080 (o script limita a 1920 de largura e saiu 1920). Para ver, com o MP4 em mãos:
`ffprobe -v error -show_entries stream=codec_name,width,height,bit_rate -of default=nw=1 map-light.mp4`.

O que as capturas mostram (Chrome, 1440×900 com densidade 2, e celular 390×844 com densidade 3):
- Em tela de densidade 2 ou 3 o quadro é **ampliado** (1920 px de largura para até 2880 px de canvas, cerca
  de 1,6×; no celular, retrato de 638 px para 780 px de canvas). É isso que deixa a imagem macia.
- Há chiado de compressão (mosquito) nas linhas tracejadas e nas quinas dos prédios. Como o WebP não
  recupera o que o MP4 já perdeu, o limite da qualidade está no **MP4 original**: a melhoria de maior
  efeito é exportar de novo do gerador (Flow) na maior qualidade e rodar `npm --prefix site run frames`.
- Subir a qualidade do WebP (de 80 para 85 ou 90) ajuda pouco (só tira o que o próprio WebP acrescenta) e
  pesa mais (estimativa, não medida: de um terço a metade a mais). O peso atual já é alto para o celular.
- Trocar o vídeo por um `<video>` com `currentTime` não deixaria a rolagem mais fluida (os saltos entre
  quadros-chave travam, principalmente no Safari); a sequência de quadros no canvas segue sendo o certo.

**Acabamento sobre o mapa (decidido em 04/12/2026, depois de comparar no navegador as opções
Original, Blur, Noise e Blur + Noise).** Ficou **Blur + Noise**, com os valores em
`HERO_MAPA.acabamento` (`site/src/lib/hero-mapa.js`):
- `desfoquePx: 0.2`: desfoque (`filter: blur()`) só no canvas do mapa e no 1º quadro (regras em
  `landing.css`), nunca no texto. O canvas ganha uma folga de 3× o desfoque além da tela (a cena corta
  o excesso), senão a última coluna de pixels da borda esmaece (medido: sem a folga, 1 a 2 px de fio
  claro ou escuro na beirada).
- `ruido: { opacidade: 0.1, linhas: 0.3 }`: o `Noise` do React Bits (`site/src/components/rb/Noise.jsx`,
  com a ilha `ilhas/HeroRuido.jsx`) dentro de `.hm__cena`, acima do canvas e **abaixo** do véu e do
  texto (camadas 0, 10 e 20), com `pointer-events: none`, mistura `overlay`, 24 quadros por segundo,
  sem cor, poeira, riscos nem cintilação. Com "reduzir movimento" o grão fica parado (o próprio
  componente cuida disso). `opacidade: 0` desliga o grão; `desfoquePx: 0` desliga o desfoque.
- A ilha carrega só no navegador (`client:only`), depois do resto da página: o grão aparece um instante
  depois do mapa.
- O exemplo da página do React Bits tem `colored="{false}"` e `contrast="{0.6}"`: no JSX, número e
  booleano vão entre chaves (`colored={false}`); entre aspas viram texto, e texto conta como
  verdadeiro. A ilha já usa a forma certa.
- Para mudar a intensidade: editar só os números de `HERO_MAPA.acabamento` e rodar
  `npm --prefix site run testar`. As linhas horizontais (`linhas`) são o que mais aparece sobre os
  prédios escuros; se incomodarem, baixar esse valor antes de mexer no grão.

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
  (`.lp-atmosfera`). Na página da linha, o título e o texto de "As melhores e as piores linhas" entram do mesmo
  jeito (`#rankings > .lp-secao__titulo` e `> .lp-secao__intro`, em `landing-entrada.ts`); os blocos de baixo já
  tinham a própria entrada (`data-revelar`).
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
  - o cartão "Critério" (critério, período, mínimo para entrar e quantidade de linhas) é uma superfície com
    ícone de informação. **No celular (até 759 px) ele começa recolhido**, na página inicial e na página da
    linha: vira uma pílula de 46 px com o ícone, a palavra "Critério" e uma seta, e abre ao tocar (a seta gira e o
    conteúdo desce com uma animação curta; tocar de novo recolhe). No computador, e sem JavaScript, fica aberto.
    Código: botão `[data-criterio-gatilho]` em `RankingsPassos.astro`, função `ligarCriterios` em
    `landing-rankings.ts` (alterna `data-aberto` e `aria-expanded`) e bloco "Critério recolhido no celular" em
    `landing.css`. Com "reduzir movimento", abre e fecha na hora. Para voltar ao cartão sempre aberto no celular,
    apagar esse bloco do CSS;
  - **hover suave e Border Glow sutil** nos cartões "Critério" e nas listas "10 melhores" e "10 piores"
    (`landing.css`, bloco "Border Glow sutil"; pedido de 03/12/2026): a borda muda de cor em 0,6 s e o fundo da
    linha sob o mouse aparece em 0,4 s (antes mudavam de uma vez, porque a regra da entrada das peças tirava a
    transição). Perto do cursor (até 64 px da borda, contra 110 px dos cartões finais) acende um fio ciano de 1px
    bem fraco e um halo de no máximo 16% (14% no escuro), com a mesma matemática dos cartões finais
    (`ligarBordaLuz(seletor, 64)` em `Landing.astro`; `lib/borda-luz.js`). Só mouse e caneta; sem JavaScript ou no
    toque não aparece nada. Para ajustar a força: `--glow-anel` (fio) e `--glow-halo` (halo) em `.passo .passo__ficha-cartao,
    .passo .ranking__lista`. Para desligar: apagar a chamada `ligarBordaLuz(".passo …", 64)`;
  - no celular, "10 melhores" e "10 piores" viram abas (as setas do teclado também trocam); no
    computador, ficam lado a lado.
- **Fechamento:** "Acompanhe os próximos painéis" (convite com o formulário de contato) e "Quer ver mais?" são cartões translúcidos com
  linha fina e um brilho suave (`.lp-destaque`); o segundo brilha um pouco mais, como fecho antes
  do rodapé.
- **Rodapé** (`Rodape.astro`): mesma largura do conteúdo. No computador, marca e descrição à
  esquerda (7 de 12 colunas), parceria e links à direita (5 colunas). No celular (até 639 px) o rodapé é
  compacto: marca e descrição em cima, e a parceria e os links **lado a lado** logo abaixo (a 390 px de largura, a
  altura caiu de cerca de 635 px para cerca de 375 px; conferido de 320 a 639 px, nos dois modos, sem rolagem para o
  lado). Uma linha fina
  separa a faixa das fontes. A logo do **Diário do Rio é um link** para `https://diariodorio.com/`, abrindo em outra
  aba (`rel="noopener noreferrer"`, com o aviso "abre o site do jornal em outra aba" para leitor de tela); a placa
  branca continua igual, e ao passar o mouse ou focar com o teclado ela ganha um halo e um contorno amarelo.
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
- **Frase dos períodos com pouco serviço** ("Rodou o que devia?", `CartaoLinha.astro` e relatório executivo): a
  Prefeitura conta o serviço por "faixa horária", que é um bloco de horas de um dia (na linha 232, 28 dias × 16
  faixas por dia = 448). A frase de antes ("Em 32 de 448 faixas de horário, rodou 60% ou menos do previsto") passou a
  ser "Em **1 de cada 14 períodos do dia** (32 de 448), a linha rodou 60% ou menos do previsto: nessas horas,
  passaram bem menos ônibus.", com uma linha menor embaixo ("Cada período é um bloco de horas do dia. Base de 28
  dias, de … a …"). Vale para todas as linhas e é só outra forma de dizer a mesma fração, sem número novo:
  `periodosComPoucoServico` (`lib/landing-comum.js`, testada em `tests/landing.test.mjs`) escreve "1 de cada N"
  quando a conta fecha, "cerca de 1 de cada N" quando arredonda, "apenas X dos Y períodos do dia" quando a fração é
  menor que 5%, "cerca de metade", "mais da metade" e "quase todos os períodos do dia" nos extremos, "nenhum dos Y
  períodos do dia" quando é zero, e não escreve nada se os números não fazem sentido. Os números verdadeiros ficam
  sempre entre parênteses.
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
  5 s). Com "reduzir movimento", fica a primeira frase, parada. O traço ciano na frente da frase anima a
  cada frase nova: o disparo vem do `onAnimationStart` da entrada da frase (o próprio `RotatingText`), então
  traço e texto andam no mesmo ciclo. O traço cresce da esquerda (`scaleX` 0,15 → 1, opacidade 0,35 → 1) em
  520 ms com um brilho ciano curto e, depois, uma faixa de luz discreta passa por ele enquanto a frase fica.
  Só `transform` e `opacity`; a largura do traço é fixa (o texto não anda). Com "reduzir movimento", o traço
  fica parado. A instrução "Digite o número ou o
  nome da sua linha de ônibus e veja" é o rótulo do campo de busca.
- **Gráficos de barras** (`graficos/Barras.jsx`): por padrão, uma linha liga o topo das barras e
  marca o pico (maior valor) e o vale (menor valor acima de zero), com o número. Fica de fora nos
  gráficos em porcentagem e com duas barras ou menos. As barras crescem a partir da base.
- **O que entra nos números da cidade** (`ResumoCidade.astro`): tempo entre ônibus acima do dobro do programado,
  trajeto rodado, horários com 60% ou menos do previsto, ar-condicionado e embarques, com o gráfico
  de embarques por hora da cidade. Regras em `docs/METODOLOGIA-LANDING.md`.
- **Barra do topo no celular:** abaixo de 400 px, o botão diz só "Painel" e os espaços encolhem para
  o botão de tema não encostar na logo (conferido de 320 a 768 px). No painel, o menu de abas rola
  para o lado e some aos poucos antes do botão de busca. **Abaixo de 640 px o campo de busca de abas sai da barra
  do topo do painel** (`.busca-gatilho` em `global.css`; o botão de tema fica no canto e o menu ganha o espaço);
  Ctrl K e "/" continuam abrindo a busca para quem usa teclado.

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

## Identidade visual do site (Notas Técnicas, dez/2026)

- **O que vale:** a landing e o painel seguem, de forma sutil, a identidade das Notas Técnicas do gabinete, a
  mesma do relatório executivo e do cartão de compartilhar. A estrutura das páginas, os componentes e as cores
  dos gráficos (`graficos/comum.jsx`) não mudaram.
- **Fontes:** Source Sans 3 (`@fontsource/source-sans-3`, pesos 400 a 700) no texto; Archivo condensada (peso
  900, caixa alta) no título de cada página, nos títulos das seções e nos números grandes (`--fonte-titulo`; o
  bloco "Títulos no padrão das Notas Técnicas" de `global.css` reúne as regras). A Archivo do site é um recorte
  fixo de 14 KB (`site/src/fontes/archivo-condensada-900.woff2`, com a licença OFL ao lado; como refazer em
  `site/src/fontes/LEIA-ME.md`); a Archivo variável completa (90 KB) só carrega na landing, para o relatório e o
  cartão. **A Poppins fica só no nome "Painel de Transportes do Rio" da barra do topo** (`--fonte-marca`; na
  landing, `.lp-topo__nome`, peso 600; no painel, `.marca__titulo`, peso 700, caixa mista, como era antes da
  rodada de identidade): pedido do gabinete em 03/12/2026, "exatamente como era exibido antes". Só os recortes
  latinos desses dois pesos (8 KB cada) são carregados, cada um pelo seu layout (`Landing.astro` e `Base.astro`).
  Nenhum outro texto usa a Poppins.
- **Tamanho do texto:** a Source Sans 3 tem letras mais baixas que a Poppins; `font-size-adjust: 0.53`
  (`--ajuste-fonte`, no `body`) mantém a altura das letras de antes sem mexer em cada tamanho. O relatório
  (`.nt-pagina`) desliga o ajuste porque é medido em pontos. Num navegador antigo, sem esse recurso, o texto
  aparece cerca de 9% menor, sem quebrar nada.
- **Cores** (variáveis no começo de `global.css`): `--azul` `#005A91` nos títulos das seções (no modo claro), no
  cabeçalho das tabelas e no nome da linha; `--ciano` `#00BCE8` só em fios e detalhes (fio sob os títulos das
  seções, faixa no alto dos cartões de números, barra das chamadas, borda do rodapé), nunca em texto sobre
  branco; `--amarelo` `#FFDA00` sobre fundo azul ou marinho (rótulos do rodapé da landing, botões dos cartões
  finais) e, **no modo escuro**, também nos títulos das seções, no "Visão geral" da lateral e nos ícones do menu,
  da busca e da visão geral (ver "Menos azul" abaixo). O marinho `#0E2C4F` continua nos números e nos títulos de página. No escuro, o azul vira
  azul-claro (`#9ECBF7` no painel, `#8DBDF2` na landing) e o ciano e o amarelo não mudam.
- **Menos azul, mais ritmo (rodada de 03/12/2026, com os ajustes do mesmo dia):** para quebrar o excesso de azul
  sem perder a identidade nem a leitura dos dados. Três variáveis novas em `global.css` (valor do claro em `:root`,
  do escuro no bloco `:root[data-theme="dark"]`):
  `--titulo-secao` (claro: `--azul`; escuro: `--amarelo`), `--ambar` (texto; claro `#8A5F00`, escuro `--amarelo`) e
  `--ambar-icone` (ícones; claro `#B07A00`, escuro `--amarelo`). O âmbar existe porque o amarelo puro não tem
  contraste sobre fundo claro. Contraste medido: texto âmbar 4,9 a 5,65:1 sobre as superfícies claras do painel
  (lateral, tela, cartão, realce); ícones 3,3 a 3,7:1 (mínimo 3:1 para ícones); amarelo sobre as telas escuras
  8,9 a 13,8:1.
  - *Títulos:* `.lp-secao__titulo` (landing: "Como andam os ônibus do Rio", "As melhores e as piores linhas")
    e `.conteudo h2[id]` (painel: "O que dá para ver", "Nota das linhas…", "Situação dos dados"…) usam
    `--titulo-secao`. Dentro dos cartões azuis finais (`.lp-destaque`) os títulos continuam brancos. O rótulo das
    chamadas (`.chamada__rotulo`, ex.: "COMO FUNCIONA") voltou ao azul de antes.
  - *"Visão geral":* é o título da página na lateral (`.guia__titulo`, mostra o nome da aba aberta) e usa
    `--titulo-secao` (azul no claro, amarelo no escuro). É a única peça da lateral que mudou de cor: as abas e os
    links do rodapé da lateral voltaram ao cinza de antes (azul ao passar o mouse).
  - *Ícones* em `--ambar-icone`: menu suspenso do topo (`.nav__icone`), resultados da busca (`.busca__icone`),
    cartões da página inicial do painel e, só no modo claro, o "i" das chamadas. Não mudaram: os ícones da lateral
    (cinza), o "i" das chamadas no modo escuro (azul de sempre) e os ícones dentro de botões e controles (tema,
    lateral, "Ver dados", "Baixar CSV").
  - *Botões "Compartilhar" e "Relatório executivo"* (`acoes.css`, classes `acoes__botao--compartilhar` e
    `acoes__botao--relatorio` em `AcoesDaPagina.astro`): **brancos em repouso**, nos dois modos (`#FFF` no claro,
    com um fio marinho de 1px; `#F3F6FB` no escuro), e só mudam de cor ao passar o mouse ou receber o foco do
    teclado: "Compartilhar" vira amarelo (degradê `#FFE560` a `#F5C800`, texto marinho, 11:1) e "Relatório
    executivo" vira azul (`#0B73B4` a `#00629F`, texto branco, 5:1 ou mais). A cor entra por uma camada `::after`
    que aparece aos poucos por cima do branco; o fundo branco é repetido no `:hover` para a regra geral de botão
    (que pinta de azul-pastel) nunca aparecer por baixo. **Sem anel nem borda grossa**: só a cor, uma sombra suave e
    o movimento. Animação (só em `@media (prefers-reduced-motion: no-preference)`): o botão sobe e cresce com
    mola, uma faixa de luz atravessa (`acoes-feixe`, mais fraca no azul para o texto branco continuar legível), o
    ícone gira; ao clicar, afunda. O foco do teclado mostra a mesma cor e um contorno de 2px (acessibilidade; não
    aparece depois de um clique com o mouse). Com "reduzir movimento" só a cor muda, na hora.
  - *Botões do cartão de abertura do painel, modo escuro* ("Ver a nota das linhas" e "De onde vêm os dados";
    `global.css`, junto de `.destaque-pixel__acoes`): continuam brancos e viram amarelo (`--amarelo`, texto marinho
    11:1) ao passar o mouse ou receber o foco, com uma animação curta: a cor entra em 0,28 s e o botão sobe 1px com
    um leve elástico (o movimento só vale sem "reduzir movimento"). Os outros botões do painel mantêm o hover de antes.
  - *Gráfico "A que horas mais gente embarca nos ônibus da cidade"* (landing, só no escuro; também na página da
    linha, que usa o mesmo gráfico): as barras ficam ciano. É uma troca de escopo (`--g1: var(--ciano)` em
    `.lp-resumo__grafico` e `.bloco--movimento`, em `landing.css`), a paleta de `graficos/comum.jsx` não mudou;
    a linha-guia ganhou um contorno escuro fino (`.grafico__guia`) para o branco não se perder sobre as barras.
    Para desfazer, apagar essas duas regras.
  - *Cartões finais* ("Acompanhe os próximos painéis" e "Quer ver mais?", classe `.lp-destaque`): **vidro azul
    translúcido**, com degradê lento e **Border Glow** (`landing.css`, bloco "convite e encerramento").
    - *Vidro:* o degradê de base é semitransparente (`--destaque-vidro` é a opacidade: **0,82 no claro e 0,40 no
      escuro**, rodada de 03/12/2026; antes eram 0,95 e 0,52; as três cores são `--destaque-a/b/c`) e leva
      `backdrop-filter: blur(var(--destaque-desfoque)) saturate(160%) brightness(var(--destaque-escurecer))`:
      desfoque de 8px (era 12px) e, só no claro, o fundo visto através do vidro fica a 60% do brilho
      (`--destaque-escurecer: 0,6`; no escuro é 1). Esse escurecimento é o que deixa baixar a opacidade no claro sem
      perder contraste: o fundo é branco e o texto branco precisa de contraste (com 0,93 e sem escurecer, o texto
      pequeno do convite ficava em 4,4:1, abaixo do mínimo). A diferença é sutil de propósito ("um pouco mais
      translúcido"): atrás dos cartões só há o fundo liso e a grade bem fraca, então o vidro tem pouco para mostrar.
      Com `prefers-reduced-transparency: reduce`, ou num navegador sem `backdrop-filter`, o vidro volta a ser sólido.
    - *Degradê em movimento:* duas manchas desfocadas (ciano e azul) dentro de `.lp-destaque__fundo`, que andam
      com `transform` (ciclos de 21 s e 27 s, só sem "reduzir movimento").
    - *Border Glow* (`.lp-destaque__borda`): um fio ciano de 1,5px em volta do cartão, com os cantos mais acesos e
      um halo suave; perto do cursor a borda acende (círculo de luz de 230px, halo maior e um véu ciano de no
      máximo 12% por dentro). É o mesmo "borderGlow" do Spotlight Card dos gráficos, feito sem React:
      `site/src/lib/borda-luz.js` escreve `--glow-x`, `--glow-y` e `--glow-forca` (0 a 1) no cartão; a luz aparece a
      até 110px da borda e cai com o quadrado da distância; só mouse e caneta; o foco do teclado leva a luz para o
      campo ou botão focado. Sem JavaScript ou no toque ficam só o fio e o halo, parados. Com "reduzir movimento"
      a luz segue o cursor na hora, sem suavização. Testes da matemática: `site/tests/borda-luz.test.mjs`.
    - *Texto:* títulos e textos brancos (`--destaque-texto`), botão principal amarelo, botão secundário em vidro
      marinho, campo branco. **Se mudar as cores, a opacidade ou o brilho das manchas, medir de novo o contraste:** o pior caso
      (texto pequeno sobre a parte mais clara) foi medido sobre o fundo real da página (a captura inclui o que
      aparece através do vidro), pausando a animação em 25 posições, em duas larguras e nos dois temas:
      o pior ponto de cada configuração ficou em 5,2:1 (claro, 1440px), 7,3:1 (claro, 390px), 7,4:1 (escuro,
      1440px) e 11,2:1 (escuro, 390px). Somando o véu do Border Glow no máximo (cursor exatamente sobre o ponto
      mais claro), o mínimo geral é 4,6:1 (claro, 1440px), ainda acima do mínimo AA de 4,5:1. No claro a margem é
      pequena de propósito: é o preço de deixar o vidro translúcido sobre um fundo branco (o texto pequeno mais
      apertado é o do consentimento do convite). O cartão não pode usar
      `overflow: clip`: o marcador da rota (`.parada`) fica um pouco para fora da borda esquerda.
- **Rótulos pequenos** (lateral, cabeçalho de tabela, chamadas): caixa alta, peso 700, espaçamento 0,12em.
- **Número longo nos cartões:** diminui até caber no cartão (`--caracteres`, passado por `ilhas/Indicadores.jsx`,
  com a unidade `cqi` em `global.css`); os curtos ficam no tamanho normal. Ex.: o subsídio apurado em reais na
  aba Subsídio, que antes era cortado.
- **Para voltar atrás:** trocar `--fonte`, `--fonte-titulo` e as cores no começo de `global.css`; a caixa alta dos
  títulos (do painel e da landing) fica no bloco "Títulos no padrão das Notas Técnicas", logo abaixo. Para
  voltar ao azul em tudo na rodada "Menos azul": em `global.css`, no bloco escuro do painel, trocar os valores
  de `--titulo-secao`, `--ambar` e `--ambar-icone` por `var(--azul)` (ou o azul-claro do escuro) e, no `:root`,
  igualar `--ambar` e `--ambar-icone` a `var(--azul)`. Os cartões finais voltam ao azul sólido com
  `--destaque-vidro: 1` (em `.lp-destaque` e no bloco escuro); para tirar só o Border Glow, apagar os
  `<span class="lp-destaque__borda">` de `Convite.astro` e `Fechamento.astro` e a chamada `ligarBordaLuz` de
  `layouts/Landing.astro`.

## Relatório executivo, compartilhamento e captação de contatos (dez/2026)

- **Onde estão:** botões "Compartilhar" e "Relatório executivo" no alto de `/linha/<código>/` e no resumo da
  cidade da página inicial (`site/src/components/landing/AcoesDaPagina.astro`, código em
  `site/src/lib/acoes.ts`, estilos em `site/src/styles/acoes.css`). O visual dos dois botões (brancos, com
  cor e animação só ao passar o mouse) está descrito em "Menos azul, mais ritmo", na seção "Identidade visual do site".
- **Relatório (padrão das Notas Técnicas do mandato):** o desenho segue a "Nota Técnica: Taxa de Turismo no Rio
  de Janeiro" (PDF de referência, dez/2026): página A4 com margem de 20 mm; capa azul com o selo em amarelo, o
  título em caixa alta, o subtítulo e a marca do gabinete; faixa de 4 metadados (Referência, Situação, Autoria,
  Data); seções numeradas (01, 02…) com fio ciano, a primeira sendo o "Sumário executivo"; faixa de números
  grandes; listas numeradas e com marcador quadrado; tabelas com cabeçalho azul e linhas alternadas; quadros de
  destaque (claro e escuro); cabeçalho corrente a partir da página 2 e rodapé institucional com o número em
  todas as páginas. O conteúdo é montado no build com os números da página (`components/relatorio/`: `Nt*.astro`
  são as peças do documento; `RelatorioLinha.astro` e `RelatorioGeral.astro` montam cada relatório; os textos
  ficam em `lib/relatorio-textos.js`, com testes em `tests/relatorio.test.mjs`). A folha é branca e de cor fixa
  (igual nos dois temas). A quebra de página é feita no navegador, na hora de abrir (`lib/relatorio-paginas.ts`):
  parágrafos, números, quadros e linhas de tabela não se partem; títulos ficam junto do que vem depois; tabela
  que não cabe no resto da folha vai inteira para a seguinte (se for maior que uma folha, divide por linha e
  repete o cabeçalho); lista não deixa uma linha sozinha na folha seguinte. "Salvar em PDF" imprime uma cópia das
  folhas (`@media print`, `@page` A4 sem margem, `print-color-adjust: exact`); o navegador oferece "Salvar como
  PDF". A data de emissão é a do dia em que a pessoa abre o relatório.
- **Fontes do relatório:** o PDF de referência usa Tusker Grotesk (títulos) e Myriad Pro (texto), que são
  fontes pagas e não podem ir para um repositório e um site públicos. Entram as equivalentes abertas mais
  próximas, medidas contra o PDF: **Archivo** (variável, peso 900, largura 76 a 82%) nos títulos e números, e
  **Source Sans 3** (400 e 700) no texto (as larguras de texto batem com as da Myriad Pro). Se o gabinete tiver a
  licença das originais, basta trocar as duas famílias em `styles/relatorio.css` (`--nt-titulo` e `font-family`
  de `.nt-pagina`) e ajustar o `font-stretch`.
- **Texto do WhatsApp:** só letras do português, números e pontuação comum (`textoSeguro` em
  `lib/compartilhar-texto.js`): sem emoji, marcador "•", travessão, sinal de menos tipográfico (−), espaço sem
  quebra nem caracteres invisíveis, que em alguns aparelhos chegam como um quadrado ou "?" no meio da mensagem.
  Os itens da lista usam "- ". A URL leva o texto todo em UTF-8 (`encodeURIComponent`). O teste "WhatsApp: sem
  emoji…" confere o link decodificado.
- **Cartão 1080×1920 (Stories e Status):** desenhado no navegador com Canvas (`lib/cartao-stories.js`), com o
  QR Code da biblioteca `qrcode-generator` (carregada só quando a janela abre). Em celular com suporte, o
  botão "Enviar imagem" usa o compartilhamento do aparelho (Web Share API com arquivo).
- **Identidade do cartão:** segue, em escala menor, a do relatório (mesmas cores e fontes). De cima para baixo:
  capa azul `#005A91` com o rótulo "PAINEL DE TRANSPORTES DO RIO" e o nome da linha em amarelo `#FFDA00`, a logo
  branca do Gabinete à direita, "COMO ESTÁ A LINHA" e o código em Archivo condensada, fio ciano `#00BCE8`; faixa
  de dados (consórcio, "Dados até" e fonte), como a faixa de metadados do relatório; os quadros de números (fio
  ciano no topo, como a faixa de números do relatório); embaixo, o QR Code, a chamada, o endereço, "Em parceria
  com" + logo do Diário do Rio (placa branca) e a linha institucional do relatório. Fontes: Archivo variável
  (`ctx.fontStretch = "condensed"`, a largura do título do relatório) e Source Sans 3, as mesmas importadas em
  `layouts/Landing.astro`; num navegador sem `fontStretch` no canvas o texto sai na largura normal e a letra
  encolhe até caber. A faixa de dados vem do campo `meta` do `cartao` montado em `pages/index.astro` e
  `pages/linha/[codigo].astro` (a data vem de `dataDoDadoEmPartes`, em `lib/landing.ts`).
- **Imagem do link (WhatsApp e redes):** `/linha/<código>.png`, `/compartilhar.png` (página inicial e lista de
  linhas) e `/painel.png` (todas as páginas do painel, que antes iam sem imagem), 1200×630, geradas no build por
  `lib/compartilhar.js` no padrão do cartão: capa azul com o rótulo em amarelo e a logo branca do Gabinete, título
  em Archivo condensada e caixa alta (na linha: "COMO ESTÁ A LINHA", o código e o nome em amarelo), fio ciano, faixa
  de dados (na linha: consórcio, nota da Prefeitura e "Dados até", de `faixaImagem` em `metaDaLinha`; nas outras:
  "Dados até" e a fonte) e, embaixo, a placa branca com "Em parceria com" e a logo do Diário do Rio (sem o arquivo
  da logo, a imagem sai sem a placa). As letras viram curvas a partir de `src/fontes/archivo-condensada-900.woff` e
  da Source Sans 3 (`.woff`: a biblioteca não lê `.woff2` nem fonte variável).
- **Frota da linha:** a frota cadastrada por linha **não existe** nos dados abertos da SMTR. O número mostrado é
  a média de ônibus diferentes que fizeram viagens na linha por dia (`viagens/linhas.json`, coluna
  `veiculos_dia`, a mesma da aba Subsídio). O texto da página diz isso. Se a SMTR passar a publicar a frota
  por linha, trocar a fonte em `lerFrotaPorLinha` (`lib/landing.ts`).
- **Posição da nota (IQT):** `posicaoDaNota` (`lib/landing.ts`) ordena as notas do último trimestre das linhas do
  painel (empate na mesma posição, como nos rankings). Os rankings de tempo, quilometragem e ar vêm do
  `rankings.json`.
- **Captação de contatos (Fase 3), atualizada em 04/12/2026:** depois de baixar, enviar, copiar ou abrir o
  WhatsApp, a janela mostra o convite para acompanhar as atualizações do painel e os novos levantamentos de
  dados do mandato (**não** é aviso por linha); o mesmo formulário (`FormularioContato.astro`,
  `lib/captacao.ts`) está no cartão "Acompanhe os próximos painéis", no fim da página inicial e da página da
  linha. **Campos:** Nome (obrigatório), WhatsApp com DDD (obrigatório, com máscara `(21) 99999-9999`) e
  E-mail (opcional, só é validado se preenchido). A validação é a mesma no navegador e no servidor
  (`lib/contato.js`). O texto de autorização não traz mais o e-mail de exclusão. O layout segue a largura da
  própria caixa (container query em `acoes.css`): 3 campos lado a lado no cartão largo, Nome | WhatsApp e
  E-mail embaixo na janela, 1 coluna no celular.
  **O que é guardado** (`functions/api/contato.js`): data e hora (ISO, UTC), nome, telefone (só dígitos, com
  55), e-mail (ou vazio), **origem** (`card_acompanhe` ou `pos_compartilhamento`), **linha** vista no
  momento (só na página da linha; vazio na inicial) e a versão do texto de autorização
  (`2026-12-04-painel-rascunho-5`). Isso muda a decisão anterior de não guardar a linha: precisa da
  revisão da assessoria jurídica (texto de autorização e política de privacidade).
  **Proteção contra robô:** só aceita envio do próprio site (Origin), corpo de até 6 KB, campo-armadilha
  escondido, tempo mínimo de 0,8 s entre mostrar o formulário e enviar, e o mesmo telefone não entra duas
  vezes. Limite por IP no código (`functions/_lib/limite.js`): 8 tentativas por hora, depois 429 com `Retry-After`; usa o Cache API
  da Cloudflare (grátis, sem configurar), guarda só o hash do IP e não é global nem exato (vale por data center).
  A segunda trava é a regra do WAF: ver "Segurança das APIs e passos de 28/12/2026".
  **Destinos** (vale qualquer combinação; basta um funcionar). Sem nenhum ligado, a função responde 503 e a
  tela avisa que não conseguiu guardar:
  1. *Banco D1* (fonte principal): `npx wrangler d1 create painel-contatos`; no Pages, em Configurações →
     Funções → Vínculos do D1, a variável `CONTATOS` apontando para ele; aplicar
     `npx wrangler d1 execute painel-contatos --remote --file infra/contatos.sql` (cria a tabela `leads`; a
     antiga `contatos` não é apagada, e o final do arquivo traz o comando para copiar os cadastros antigos).
  2. *Planilha do Google Sheets pela API, com conta de serviço* (recomendado; para a equipe ver e filtrar;
     código em `functions/_lib/google-sheets.js`). Passo a passo, feito uma vez por quem administra o Google Cloud:
     1. No Google Cloud, ativar a **Google Sheets API** e criar uma **conta de serviço** (IAM → Contas de serviço).
        Em Chaves, criar uma chave JSON. Esse arquivo é uma senha: **nunca** vai para o Git, e-mail ou chat.
     2. Criar uma planilha nova, **privada**, com uma aba chamada exatamente `Leads`. Compartilhar como
        **Editor** só com o e-mail da conta de serviço (termina em `.iam.gserviceaccount.com`) e com a equipe
        que precisa ver os contatos. Nada de "qualquer pessoa com o link".
     3. No Pages (Configurações → Variáveis e segredos), criar três variáveis do tipo **Secreto**:
        `GOOGLE_SA_EMAIL` (campo `client_email` do JSON), `GOOGLE_SA_CHAVE` (campo `private_key`, inteiro, com
        `-----BEGIN…`) e `SHEETS_ID` (trecho do endereço da planilha entre `/d/` e `/edit`). Depois apagar o JSON
        do computador.
     A função cria o cabeçalho (Data e hora em Brasília, Nome, Telefone, E-mail, Origem, Linha pesquisada,
     Versão do consentimento) na primeira gravação, grava tudo como texto (`RAW`: nada vira fórmula) e ignora
     telefone repetido. Trocar a chave: criar outra no Google Cloud, atualizar `GOOGLE_SA_CHAVE` e apagar a antiga.
  3. *(Alternativa antiga)* Google Apps Script: `infra/google-sheets-leads.gs`, variáveis `SHEETS_URL` e
     `SHEETS_SEGREDO`. Continua funcionando, mas o caminho 2 é mais seguro (sem URL pública de gravação).
  **Captcha (Cloudflare Turnstile, gratuito):** no painel da Cloudflare, Turnstile → adicionar site (modo
  "Gerenciado", domínio `mapatransportes.com`). A **chave do site** (pública) entra como variável de build
  `PUBLIC_TURNSTILE_SITEKEY` (variável do GitHub Actions/Pages usada no build; o formulário só mostra o widget,
  invisível na maioria dos casos, se ela existir). A **chave secreta** entra no Pages como segredo
  `TURNSTILE_SECRET`: com ela, a função recusa (403) qualquer envio sem token válido. Ligue as duas juntas. Desde 24/12/2026, **sem
  `TURNSTILE_SECRET` o site publicado e as prévias recusam todo cadastro (503)**; só o ambiente local funciona sem ela.
  Os cadastros **nunca** vão para o Git, o robô ou os artefatos do GitHub (nem a URL e o segredo da planilha).
  O texto de autorização precisa da revisão da assessoria jurídica antes de publicar.
- **Relatório executivo, diagramação (04/12/2026):** a margem lateral da folha caiu de 20 mm para 14 mm (texto de
  170 para 182 mm, variável `--nt-margem` em `relatorio.css`). Impressão blindada contra páginas em branco: a
  folha impressa tem 296 mm (papel de 297), a quebra de página é **antes** de cada folha (menos a primeira, nunca
  depois da última), `html` e `body` perdem altura e rolagem na impressão e o paginador descarta folha vazia.
  `Ctrl+P` ou o menu do navegador com a janela do relatório aberta também imprime só o relatório (evento
  `beforeprint`, em `lib/acoes.ts`). Se a última folha ficar com menos de 30% de conteúdo (uma caixa solta que
  parece página em branco), o paginador refaz a montagem em versão compacta (`.nt-pagina--compacta`: só os
  espaços verticais diminuem) e a adota se tiver menos folhas. Auditoria feita no Chrome (PDF por
  `emulateMedia('print')`, linhas 369, 950, SP803, 277, geral e 12 linhas sorteadas): zero páginas em branco.
- **`<h2>` no celular:** até 639 px e com movimento, os títulos `<h2>` que ainda não tinham entrada própria
  aparecem com opacidade e uma leve subida (`lib/h2-entrada.ts`, regra em `global.css`, mesma curva
  `cubic-bezier(0.16, 1, 0.3, 1)`), uma vez, ao chegar na tela. Ficam de fora os que já animam
  (`[data-entra]` da página inicial, `[data-revelar]` da página da linha) e os das janelas. Nunca esconde o que
  já está à vista; títulos dentro de ilhas do React só são marcados depois de hidratadas.
- **Largura (04/12/2026):** a coluna da landing e da página da linha passou de 1120 px para 1456 px em 1920
  (130%): `--lp-coluna` em `landing.css`, usada pelo topo, pelas seções, pelo topo com o mapa e pelo rodapé.
  Abaixo de ~1500 px a coluna cresce com a tela (respiro lateral `clamp(0px, 6vw - 64px, 64px)`): 1395 px em 1440,
  1254 px em 1280 e, de 1024 px para baixo, a mesma de antes. No painel, `--largura-pagina` foi de 1640 para 2132
  px: com a lateral aberta em 1920 o conteúdo já ocupava tudo o que sobra (1656 px); com ela recolhida passa a
  usar a tela toda (1903 px).
- **Escala do painel em telas grandes (04/12/2026):** nas páginas com a barra do topo e a lateral, o tamanho-base do
  texto cresce acima de 1440 px, de 16 px até 18 px em 1920 px (`:root:has(.barra-topo)` em `global.css`); tudo o que
  está em rem acompanha (texto, espaços, ícones, a lateral em 16,5rem). Até 1440 px nada muda. Os textos dos gráficos
  crescem pela metade disso. A landing e a página da linha não são afetadas.
- **Visão geral do painel (`/painel/`):** o cartão de abertura é uma coluna só em todas as larguras: selo, texto, botões
  e, embaixo, uma faixa com três números lidos dos dados no build (linhas acompanhadas, data da última atualização e
  quantidade de fontes oficiais; sem o dado, o item some). Em cartão largo (34rem ou mais, container query) são três
  colunas com fio vertical entre elas, sempre com número em cima e rótulo embaixo (a data nunca quebra de linha); no
  celular, um embaixo do outro. A faixa "Como funciona" ganhou ícone, rótulo e texto maiores. Os cartões de temas
  (`ilhas/AbasInicio.jsx`) têm selo com o ícone, categoria (rótulo curto: Dinheiro, Dados), seta que anda ao passar o
  mouse, título e descrição maiores. O selo tem um tom discreto por grupo (`data-tom`: Qualidade azul, Passageiros
  ciano, Dinheiro âmbar, Entenda os dados cinza; amarelo e âmbar dos títulos de seção não mudam). O corpo do cartão é
  alinhado pelo topo (títulos na mesma altura da fileira). Só a nota das linhas (IQT) ocupa 2 colunas, com o número real
  de serviços avaliados; quando o cartão largo fica estreito (30rem, container query) o número desce para baixo do
  texto. A grade cai para 2 colunas abaixo de 215 px por cartão (`minCell`, adaptação do Magic Bento) e para 1 coluna
  no celular.
- **Polimento de 04/12/2026 (crítica visual):**
  - *Texto:* nada abaixo de 12px em texto corrido, listas e tabelas (marca do topo 12px; rótulos de gráfico 11px no
    mínimo, 13px em 1920px, o radar e os picos subiram de 9px/10,5px para 11px). Cabeçalhos das tabelas densas: 12px
    com menos espaçamento entre letras; com a lateral aberta em 1280px as tabelas densas continuam sem rolar para o lado
    (células mais juntas até 1360px).
  - *Gráficos:* o gráfico preenche a altura do cartão quando a grade o estica (`useAreaAltura` em `graficos/comum.jsx`,
    área `.grafico-ilha__area`), sem vão antes de "Ver dados". `Linhas.jsx`: nomes na ponta com bolinha da cor da série e
    sem sobreposição (a referência entra na mesma fila); só há nomes na ponta em caixa de 520px ou mais (no celular, a
    legenda basta); o rótulo da referência escolhe um canto livre ou some; os rótulos do eixo X nunca ficam a menos de
    56px um do outro; a prop `ajustar` aproxima o eixo vertical dos dados (usada em "Quanto do trajeto previsto foi
    rodado", de 80% a 120%). No escuro, os dois azuis das faixas de nota ficam mais separados.
  - *Tabela "Situação dos dados":* até 639px, cada fonte vira um bloco (nome em cima; Desde / Até / Atualização com
    rótulo embaixo; `data-rotulo`), sem cortar texto.
  - *Landing em 1920px:* os números de "Como andam os ônibus do Rio" ficam em 2 colunas a partir de 1100px; "Quer ver
    mais?" tem o texto à esquerda e os botões à direita; cada ranking ("passo") tem a altura da lista (antes 92vh, com
    400px a 500px em branco) e o texto com o "Critério" fica parado ao lado da lista (sticky).
  - *Celular:* a faixa de abas do topo rola com `scroll-snap`, abre já na aba da seção e mostra o degradê só do lado em que
    há abas escondidas (`data-borda`); em telas de toque (`pointer: coarse`) os controles têm 44px (40px nas opções de
    segmento); cartões de KPI sem o vão entre número e legenda.
  - *Rolagem das tabelas (correção):* as camadas do realce (`lib/realce.ts`) ficam dentro da área de rolagem da tabela
    e, mesmo invisíveis, guardavam o tamanho da última passada do mouse. Se a janela encolhia depois (redimensionar,
    girar o aparelho, DevTools), a tabela rolava para um espaço em branco, além da última coluna (ex.: 1531px de rolagem
    para uma tabela de 877px). Agora a camada escondida é "estacionada" (tamanho zero) e some quando a tabela muda de
    largura. Vale para todas as tabelas com realce (Qualidade, Subsídio, Demanda, Rankings etc.); conferido nas 15
    páginas do painel, em 1280, 768 e 425px, depois de passar o mouse em 1920px.
  - *Tabelas ao passar o mouse:* sem borda azul, anel, brilho nem elevação em volta da tabela (e do contêiner dela, que
    desenhava um segundo retângulo); ficam só a linha e a coluna realçadas por dentro (`lib/realce.ts`).
  - *Acabamento:* "‹ Anterior" desativado com ~3:1; o botão de CSV da Qualidade usa o mesmo botão das outras tabelas;
    "Empresa" no cabeçalho do IQT sem sublinhado pontilhado (siglas mantêm); campos "Buscar linha" com rótulo visível
    (alinhados aos filtros) e placeholder mais legível.
- **Modo escuro das tabelas:** o realce deslizante (`.realce`) usava `mix-blend-mode: multiply`, que some sobre
  fundo escuro; no escuro agora usa modo normal com véu azul-claro (`global.css`). Conferido: todas as
  transições e animações das tabelas têm o mesmo valor calculado nos dois temas.

## Mapa ao vivo: toque, movimento e testes no navegador (dez/2026)
- **Toque e passar o mouse:** `site/src/lib/mapa-toque.js` procura o que está sob o dedo numa caixa de 12 a 16 px
  (`queryRenderedFeatures`) e escolhe por prioridade: veículo, agrupamento, ponto/estação, mapa. O cursor vira
  mãozinha e o alvo ganha destaque discreto. Vale também depois de trocar o tema (`setStyle`).
- **Movimento dos veículos:** leitura com a mesma hora ou ruído de GPS abaixo de ~15 m não reinicia nada; o ícone
  nunca volta no traçado nem avança além da posição lida; duração = intervalo real entre as leituras (12 a 60 s),
  com desaceleração no fim. Regras em `site/src/lib/mapa-movimento.js`.
- **Trilhos:** `site/scripts/gerar-trilhos.mjs` pega a geometria bruta, simplifica (3 m) e remove sobreposição entre
  linhas do mesmo modal (`site/src/lib/simplificar-linha.js`). Isso tirou o zigue-zague roxo da Av. Presidente Vargas.
- **Testes no navegador (Chrome real):** `npm --prefix site run e2e` (use `BASE_URL=http://localhost:8788` para
  testar o site construído sob o `wrangler pages dev site/dist --port 8788`). Clicam em veículo de verdade, conferem
  cartão, tema claro/escuro, rolagem da lateral, animação e contraste/alvos de 44 px em 1920, 1280 e 390 px.

## Mapa ao vivo: revisão de UX/UI (09/12/2026, branch `mapa-ao-vivo`)
Auditoria de hierarquia e simplicidade feita com o gabinete; tudo em `/mapa/` (arquivos em `site/src/components/ilhas/`
e `site/src/styles/mapa.css`).
- **Exceção de layout (só do `/mapa/`):** a tela cheia do mapa não segue a barra de 64 px das outras páginas. Barra do
  topo de **44 px** no computador (`← Painel` e "Painel de Transportes do Rio") e **sem barra fixa no celular** (390 px):
  só o botão flutuante de voltar. "Gabinete do Vereador Pedro Duarte" fica discreto no **rodapé do painel flutuante**
  (`.mv-rodape__marca`). O botão de tema saiu da barra e mora na régua do mapa.
- **Revelação progressiva:** o estado inicial mostra só busca, Casa/Trabalho (lado a lado), uma linha de status do sinal
  ("2.815 ônibus agora · 16:03", que abre para o detalhe e vira tom de atenção quando o feed oscila), o cartão
  "Chegando perto de você", as linhas guardadas (★) e "Ver dados e baixar CSV". O painel abraça o conteúdo
  (`height: auto`) e só rola quando precisa. IQT, ar-condicionado, intervalo, saídas e método só aparecem depois de tocar
  numa linha; o texto longo (código do veículo, alertas, "Sobre este número") fica em `<details>`.
- **Fluxo:** Ônibus → Linha → Início, com um botão **Voltar** (seta) em cada cartão; o "X" não é mais usado. No celular
  o cartão do ônibus aparece como faixa sobre a gaveta (a gaveta se esconde) e a gaveta tem três alturas (alça: toque ou
  arraste): baixa, meia (padrão) e alta.
- **VLT sem 404:** `abrirLinha` não busca `/dados/vivo/linhas/<código>.json` para códigos que começam com `VLT`; abre o
  cartão do VLT lido de `trilhos.json` (linhas, estações, trens com sinal agora e a nota de que o VLT não entra no IQT).
- **Marcadores** (`mapa-estilo.js`): ônibus marinho `#0E2C4F` (claro) / azul-claro (escuro); BRT amarelo `#FFDA00` com texto
  marinho e **fio marinho no claro**; VLT verde `#1B7A37`. Até o zoom 14,5: ponto + seta miúda. A partir de **14,5**: uma
  peça só, **pílula com o número e a seta presa** (o raio da seta cresce com o tamanho do número). Pílula escondida por
  colisão deixa o ponto colorido clicável; com uma linha escolhida nenhuma pílula some. Agrupamento (números) até o zoom
  **13** (`ZOOM_AGRUPAR`); veículos soltos só depois disso. Contraste AA conferido em `tests/mapa-camadas.test.mjs`.
- **Régua** (canto direito): GPS, Camadas, `+`, `−`, Tema; botões redondos de 40 px com mouse e 44 px no toque
  (`pointer: coarse`); "Norte para cima" só com o mapa girado. A atribuição do mapa começa fechada e usa as cores do tema.
- **Cartão da linha:** "N ônibus agora · M saídas previstas na faixa", IQT e ar em dois blocos curtos; intervalo e saídas
  em "Detalhes da qualidade"; alertas de vão/frota numa linha cada (o método abre ao tocar); "Ver o cartão completo" e
  "Compartilhar" ficam fixos na base do painel.

## Mapa ao vivo: rodada de refinamento visual "fintech" (09/12/2026, branch `mapa-ao-vivo`)
Esta rodada **substitui** os pontos da revisão acima sobre barra do topo, tema, marcadores e régua. O resto continua valendo.
- **Barra do topo de 50 px** (`layouts/Mapa.astro`): `← Painel`, **"Mapa de Transportes do Rio"**, a assinatura **"Gabinete do
  Vereador Pedro Duarte"** (some abaixo de 1000 px) e o **botão de tema no canto direito** (o mesmo `data-alternar-tema`
  das outras páginas). No celular não há barra: ficam dois botões flutuantes (voltar e tema) e a régua desce para 64 px.
  A marca saiu do rodapé do painel (o rodapé deixou de existir).
- **Tema escuro em azul-marinho profundo** (`mapa.css`, bloco "tema escuro" no fim; `lib/mapa-tema-escuro.js`): fundo
  `#07101E`, painéis `#0E1D33` com fio de 1 px `#1D3253`. O mapa-base "dark" do OpenFreeMap é todo cinza: a opção
  `transformStyle` do MapLibre troca cada cor dele, pelo brilho, por uma rampa de azul-marinho (`tingirEstilo`). O claro não muda.
- **Painel recolhível** (desktop): aba `‹` na borda do painel recolhe tudo para a esquerda e deixa um botão de lupa para
  reabrir (`.mv-aba`). Abrir um ponto, um dado ou uma linha reabre o painel sozinho.
- **"Ver dados e baixar CSV"** saiu do painel: é o botão de download na régua, logo abaixo do `−` (abre o bloco "Dados ao
  vivo e CSV" no alto do painel).
- **Sinal ao vivo enxuto:** a linha "N ônibus agora · hh:mm" abre só os números (ônibus, BRT, VLT, linhas) e a fonte. Os textos
  longos (atraso de 1 min, veículos sem traçado, "metrô, trem e barcas não têm GPS aberto") ficam em "Sobre os dados". A nota
  do metrô/trem/barcas também aparece ao tocar numa estação ou traçado.
- **Atribuição:** o "i" e a caixa têm 22 px de altura (a área de toque passa de 44 px no celular por um `::after`).
- **Cores oficiais** (veja a seção abaixo): selo da pílula, ponto, distintivos do painel e cartões dos pontos usam a cor da linha.
- **Pílula nova** (`lib/mapa-pilula.js` e `ilhas/mapa-imagens.js`): selo quadrado na cor da linha com o ícone do veículo
  (ônibus/BRT ou bonde) + número em alto contraste, sobre corpo branco (claro) ou azul-noite (escuro). A seta de rumo é um
  triângulo pequeno **encostado na borda da pílula** (a distância ao centro é calculada por linha e ângulo, propriedade `d`,
  e vai no `icon-offset`). As imagens são desenhadas **sob demanda** pelo nome (`pil|tema|variante|modo|cor|rótulo`, via
  `setMissingStyleImageResolver`): não há imagem por modal. Até o zoom 14,5 continua ponto colorido + seta miúda.
- **VLT:** acabaram os triângulos gigantes (era a seta antiga girando em volta de um rótulo de 11 caracteres). A pílula do
  VLT é igual à dos ônibus, com o ícone de bonde e o rótulo curto **"VLT 3"**. Nomes padronizados: a API ao vivo traz
  `VLT-Linha 1/3/4`, o `trilhos.json` traz `VLT Linha 1 - Azul`; agora o `trilhos.json` tem `codigo: "VLT Linha N"` e o
  painel mostra sempre `VLT Linha N` (`nomePadraoDoVlt`). Cores: Linha 1 azul, 2 verde, 3 amarela (os nomes da Prefeitura);
  a **Linha 4 não tem cor no cadastro** e usa o verde padrão do VLT. O traçado do VLT no mapa usa as mesmas cores.
- **Hover e seleção sem círculo:** o veículo sob o mouse (contorno fino) e o selecionado (contorno grosso) são a própria
  pílula redesenhada, com sombra suave e 6% maior, por cima das outras (`v-dest-*-pil`). Só abaixo do zoom 12, onde se vê
  apenas o ponto, há um aro fino.
- **Todos os pontos de ônibus da tela** (`lib/mapa-pontos-vista.js`): com zoom ≥ 15 e a camada "Pontos de ônibus" ligada, o
  mapa baixa só as células H3 que cobrem a tela (os mesmos arquivos do "perto de mim") e desenha um selo amarelo pequeno
  e uniforme, clicável (abre o cartão do ponto). `dados/vivo/pontos-celulas.json` lista as células que têm arquivo, para
  não pedir célula em cima do mar (daria 404). Com uma linha escolhida valem só os pontos dela.
- **Minha localização** (`ilhas/MarcadorLocalizacao.js`): marcador HTML (sempre acima de ruas, pontos e veículos), ponto azul
  vibrante com borda branca de 3,5 px, halo de precisão (raio do GPS, entre 56 e 240 px) e pulso suave (`mv-eu-pulso`, desligado
  com "reduzir movimento"). Origem que não é o GPS (Casa, Trabalho, bairro, ponto no mapa) mostra só o ponto, na cor da marca.
- **Sair da localização:** botão **Limpar** no título "Chegando perto de você" e o botão de GPS da régua, que vira azul
  (`aria-pressed`) e, clicado de novo, limpa. Os dois tiram o marcador e devolvem o painel à tela inicial.
- **Avisos de trânsito** (`/api/avisos-transito`, `functions/_lib/avisos.js`): veja "Fonte dos avisos de trânsito" abaixo.

### Cores oficiais das linhas (GTFS)
- O GTFS da SMTR **traz cor oficial por linha**: `routes.txt` tem `route_color` e `route_text_color` (conferido no ZIP
  `gtfs-smtr.zip`: 484 códigos com cor, 16 cores distintas; laranja `FF7600`, azul `1B47B9`, verde `1DA527`, vermelho
  `EA0A2A`, rosa `F14F95`, azul-claro `6EC3E6`, roxo `8330A5`, marrom `A0662E`, cinza `B1B1B1`, azul-marinho `030478` e as do BRT:
  `4A86E8`, `FF9900`, `8A1812`, `6AA84F`, `FFBB00`, `0B5394`). Não foi preciso inventar mapeamento por consórcio.
- A consulta do BigQuery (`rj-smtr.gtfs.routes`) passou a pedir `route_color` e `route_text_color`; sem isso o ZIP de BigQuery
  vinha sem cor. `painel preparar-mapa` grava `dados/vivo/cores.json` (`{"cores": {"código": "rrggbb"}}`, ~10 KB), lido uma vez
  pelo mapa. Rota sem cor válida cai na cor padrão do modal. O texto do selo é branco ou azul-noite, o que tiver mais
  contraste (`corSobre`); o teste confere AA (4,5:1) em todas as cores oficiais.
- Algumas linhas (≈10) vêm sem cor no GTFS (`route_color` vazio): usam a cor padrão do modal.

### Fonte dos avisos de trânsito (COR-Rio)
- **O que existe de oficial e aberto:** o COR publica os boletins no próprio site (`cor.rio`, WordPress) e a **API REST
  pública do WordPress** responde JSON estável: `https://cor.rio/wp-json/wp/v2/posts?categories=28&per_page=10&_fields=id,date_gmt,title,link`
  (categoria **"Interdições"**, id 28, ~1.500 boletins). O feed `https://cor.rio/feed/` (RSS) também existe. São boletins
  (ex.: "Túneis e elevados serão interditados para manutenção na noite desta quarta-feira (09/12)"), **não** um cadastro de
  ocorrências por via com coordenadas.
- **O que não achei:** nenhuma API aberta e estável de ocorrências em tempo real. `api.dados.rio` (v2) e `websempre.rio.rj.gov.br`
  responderam 404 nos endpoints de ocorrências do COR. A página do COR cita `appcor.cor-rio.work/estagio_cidade` (JSON do
  **estágio da cidade**, sem documentação pública) e `calor_api`: não usados (fonte sem documento oficial). Dados.Rio no BigQuery
  guarda o **histórico** de ocorrências (não é tempo real).
- **Implementação:** a função lê só a categoria Interdições, descarta o que tem mais de 36 h e só aceita links `https://cor.rio/`.
  Mostra o título e o horário que o COR publicou e leva ao boletim; **não resume nem inventa**. Cache de 5 min na borda; se o COR
  oscilar a resposta é `situacao: "indisponivel"` e o bloco simplesmente não aparece.
- **Limite:** o boletim é um aviso por data (muitos valem só à noite); o painel não sabe o trecho exato nem se a interdição ainda
  está de pé. Por isso o texto é sempre "aviso do COR" com o horário de publicação.


## Mapa ao vivo: rodada final de acabamento e funcionalidades (09/12/2026, branch `mapa-ao-vivo`)

**Cores vivas dos trilhos.** `scripts/gerar-trilhos.mjs` grava em cada traçado de `trilhos.json` a propriedade `linha`
(`metro-1`, `trem-japeri`, `vlt-2`, `barcas-cocota`...), calculada por `src/lib/trilhos-id.js`, que também guarda as cores
(`COR_DO_TRILHO`): MetrôRio L1 `#FF6B00`, L2 `#00B14F`, L4 `#FFD000`; SuperVia Deodoro `#EF4444`, Santa Cruz `#22C55E`, Japeri
`#2563EB`, Paracambi `#38BDF8`, Belford Roxo `#A855F7`, Saracuruna `#F97316`, Vila Inhomirim `#84CC16`, Guapimirim `#EAB308`.
Cada traço leva um contorno (branco no claro, marinho no escuro) para ter nitidez nos dois temas. O ramal Deodoro não aparece
sozinho: o trecho dele é comum a outros ramais e o gerador remove a sobreposição (a cor dele está pronta, caso a Prefeitura
passe a publicá-lo separado).
- **Barcas:** a Prefeitura publica só as ESTAÇÕES (camada "Estações das Barcas": hoje Praça XV, Cocotá e Paquetá; Niterói e
  Charitas não estão na camada), não o trajeto na água. O gerador liga a Praça XV a cada outra estação com uma **reta**
  (`aproximado: true`) e o mapa a desenha sempre tracejada, em azul vivo (`#0A6CFF` claro, `#3D9BFF` escuro). Não há posição ao vivo.
- **Pontos de ônibus:** azul ciano `#00BCE8` com fio branco (claro) ou marinho (escuro), tanto o selo dos pontos da tela quanto
  os pontos da linha escolhida.

**Mapa em português.** `src/lib/mapa-idioma.js`: o estilo do OpenFreeMap preferia `name_en`; agora todo rótulo com nome usa
`["coalesce", ["get","name:pt"], ["get","name:latin"], ["get","name"]]` (claro e escuro, via `transformStyle`), o crédito do
mapa-base é "Dados do OpenStreetMap" e os textos dos controles do MapLibre (`locale`) estão em pt-BR. O teste de navegador
confere os rótulos, os `aria-label` e os `title`. Se aparecer um nome em inglês, é porque o OpenStreetMap não tem `name:pt`
nem `name:latin` diferente para aquele lugar: a correção é no OSM.

**Dados e CSV na régua.** O botão abaixo do "−" abre um mini-popover ancorado nele ("Baixar CSV agora" e "Prévia rápida dos dados").
O download é direto (`src/lib/mapa-csv.js`); a prévia é uma janela própria (`PreviaDados.jsx`). O painel da esquerda não muda.

**Camadas.** Grade 2×3 de chips (Ônibus, BRT, Metrô, Trem, VLT, Barcas), interruptores (Todos os pontos, Só as minhas linhas,
Traçado das minhas linhas) e "Aparência": Mapa 2D/3D, Ônibus Simples/Pílula/Realista (3D; a pílula é o padrão), Tema Auto/Claro/Escuro. As escolhas ficam só no
aparelho (`localStorage`, chave `mapa-opcoes`; o tema usa a mesma chave `painel-tema` do botão da barra, então os dois andam juntos).
- 3D: inclinação de 45° e prédios em volume (camada `building` do OpenFreeMap) só em aparelho com mais de 2 GB / 2 núcleos e sem
  "reduzir movimento"; senão só inclina (ou, com "reduzir movimento", inclina sem animação e sem prédios).
- Ônibus "Pílula" (antes "Detalhado") é a pílula de antes (selo + ícone + número + seta presa) e continua sendo o padrão; "Simples" é uma cápsula
  na cor da linha só com o número.
- "Só as minhas linhas" e "Traçado das minhas linhas" usam as linhas com ★ (favoritas, guardadas no aparelho).

**Menu rápido.** Botão "Menu" ao lado da busca: os três pilares do site, **Meus gastos** (100% local; substituiu a calculadora "Quanto você gasta de passagem" em 10/12/2026), rankings, bairros, BRT, "Ver apresentação", sobre os dados, privacidade e termos. Veja "Mapa ao vivo: rodada de 10/12/2026", mais abaixo.

**Recursos novos.** Seguir este ônibus (câmera acompanha o ônibus quadro a quadro desde 10/12/2026; solta ao arrastar o mapa ou em "Parar"; `mapa-seguir.js`);
Isolar esta linha (com linha escolhida, os outros ônibus saem; o botão os mostra esmaecidos); setas de sentido ao longo do traçado
escolhido; WhatsApp com texto pronto (linha, nota IQT e ar-condicionado só se existirem, e o link) na linha e no ponto; Painel de Ponto
em tela cheia (marinho `#0E2C4F` + amarelo `#FFDA00`, pontos que faltam e metros, sem minutos).

**Testes.** `tests/mapa-rodada-final.test.mjs` (Node) e novos testes em `tests-e2e/mapa.test.mjs`.

## Pré-lançamento: auditoria de 20 itens (09/12/2026, branch `mapa-ao-vivo`)

Auditoria completa antes do merge na `main`. O que mudou e como conferir (testes em `site/tests/pre-lancamento.test.mjs`,
que lê o `site/dist`; verificador de links em `npm --prefix site run links`).

**Privacidade e Termos (23/12/2026).** As duas páginas viraram uma: `/privacidade/`, com a Política no alto (endereço pedido pela Play Store
e pela App Store) e os Termos em `#termos`; `/termos/` redireciona (`site/public/_redirects`). O texto público não traz nomes técnicos. Eles
ficam aqui, para a revisão jurídica: chaves do aparelho `painel-tema`, `painel:lateral`, `mapa-opcoes`, `mapa-boas-vindas`,
`painel-mapa-lugares`, `painel-mapa-favoritas`, `painel-mapa-pontos-favoritos`, `meus-gastos:lancamentos`, `meus-gastos:combos` e
`meus-gastos:dias`; caminho a pé por `/api/caminho-pe` (OSRM); endereços por `/api/enderecos` (IPP, ViaCEP, Photon e Nominatim); uso sem
internet por `public/sw.js`, que nunca guarda `/api/*`. Visto jurídico pendente.

**Páginas novas (09/12/2026, texto da época).** `/privacidade/` (Política de Privacidade) e `/termos/` (Termos de Uso), nas abas "Entenda os dados", no rodapé
do painel, no rodapé da landing e das páginas de linha e no "Menu" do mapa. São **rascunho**: a assessoria jurídica precisa revisar
(CLAUDE.md). A política lista exatamente o que o código faz: cadastro (nome, WhatsApp, e-mail opcional, data/hora, origem, linha vista,
versão do consentimento), IP só como hash por até 1 h, `localStorage` (chaves `painel-tema`, `painel:lateral`, `mapa-opcoes`,
`painel-mapa-lugares`, `painel-mapa-favoritas`), GPS só no aparelho, nenhum cookie.
- **Canal oficial e de exclusão (LGPD):** desde 23/12/2026 é `falecomigo@pedroduarte.rio`, na Privacidade e nos Termos (`EMAIL_OFICIAL`
  em `lib/identidade.js`). Substitui a variável `PUBLIC_CONTATO_LGPD`, que saiu do código e do fluxo de publicação.

**Cabeçalhos de segurança** (`site/public/_headers`): HSTS (2 anos), CSP (só o que o site usa: OpenFreeMap, Turnstile e o beacon da
Cloudflare; `unsafe-inline` porque o Astro insere scripts e estilos das ilhas na página), `nosniff`, `X-Frame-Options`,
`Referrer-Policy`, `Permissions-Policy` (geolocalização só do próprio site), `upgrade-insecure-requests`, cache longo em `/_astro/*`.
Se acrescentar serviço externo (fonte, mapa, vídeo), inclua o domínio na CSP, senão o navegador bloqueia (o teste de navegador
`pré-lançamento` falha com violação de CSP).

**Cookies:** o site não grava cookies (confirmado no código: só `localStorage` funcional). Por isso não há banner. Se algum dia entrar
ferramenta com cookie, atualizar a Política e criar o banner.

**Medição de visitas (opcional):** `CabecaComum.astro` carrega o Cloudflare Web Analytics (sem cookies, sem IP) só se
`PUBLIC_CF_ANALYTICS_TOKEN` existir no build (variável do GitHub, ao lado de `PUBLIC_TURNSTILE_SITEKEY`; `publicar.yml` já repassa).

**SEO e ícones:** `CabecaComum.astro` (ícones SVG/ICO/180/192/512, manifesto, `theme-color` claro e escuro, etiquetas do Twitter) em
todas as molduras; `sitemap.xml` gerado depois do build por `scripts/gerar-sitemap.mjs` (uma URL por página real, sem `/frota/` nem a
404); `robots.txt` aponta para ele e bloqueia `/api/`; a 404 não tem canonical.

**Toque:** em tela de toque, botões e links soltos têm 44 px (`@media (pointer: coarse)` em `global.css` e `landing.css`). Exceções
registradas: a aba de recolher do mapa e o "i" do crédito (24 px com mouse, 44 px no toque, aprovado pelo gabinete) e links dentro de frases.

**CTAs:** a landing agora tem "Mapa ao vivo" no topo e "Abrir o mapa ao vivo" no cartão final; o mapa tem o "Menu" com atalhos.

**Ações na Cloudflare (painel, não é código):**
1. SSL/TLS → Edge Certificates → **Always Use HTTPS: ligado** e **Automatic HTTPS Rewrites: ligado**. HSTS já sai pelo `_headers`; só
   acrescente "preload" se o gabinete decidir.
2. Security → WAF → **Rate limiting rules**: a regra certa para cada plano está em "Segurança das APIs e passos de 28/12/2026" (a
   orientação antiga filtrava por método POST, o que o plano gratuito não permite).
3. Turnstile: criar o widget, guardar a chave pública em `PUBLIC_TURNSTILE_SITEKEY` (variável) e a secreta em `TURNSTILE_SECRET`
   (segredo do Pages). Ligar as duas juntas.
4. Web Analytics: Analytics & Logs → Web Analytics → adicionar o site → copiar o token para a variável `PUBLIC_CF_ANALYTICS_TOKEN`.
5. Security → Bots → "Bot Fight Mode" ligado (grátis).

## Mapa ao vivo: rodada de 10/12/2026 (branch `mapa-ao-vivo`, sem merge na `main` e sem publicar)

Esta rodada fez do mapa a **porta de entrada do site**, acrescentou boas-vindas, ônibus em 3D, o Radar de atrasos e lentidão,
Rankings e "Meus gastos" dentro do mapa e corrigiu o "Seguir este ônibus". Tudo na branch `mapa-ao-vivo`; nada foi publicado.
O texto dos novos botões e telas é **rascunho** até o gabinete revisar.

### Endereços e os três pilares
- **`/`** é o **Mapa de Transportes do Rio** (`site/src/pages/index.astro`; título "Mapa de Transportes do Rio" e assinatura
  "Gabinete do Vereador Pedro Duarte" na barra do topo). **`/mapa/`** continua abrindo o mesmo mapa (`mapa.astro`), para os links,
  os favoritos e os compartilhamentos antigos (com `?linha=` e `?ponto=`) não quebrarem; o canônico dos dois é `/` e `/mapa/` **não
  entra no `sitemap.xml`** (`FORA` em `scripts/gerar-sitemap.mjs`).
- **`/inicio/`** é a landing "Como está a sua linha?" de antes (rolagem do vídeo, rankings, busca e formulários de aviso intactos;
  era o `/`). **`/painel/`** segue sendo o painel de dados.
- Os três pilares aparecem **na barra do topo** (computador: `Mapa ao vivo` `/`, `Painel de dados` `/painel/`, `Início / O projeto`
  `/inicio/`; o ativo fica destacado, `aria-current="page"`) e **no Menu do painel** e nas boas-vindas (celular e computador). No
  celular a barra do topo só tem o botão "Painel" e os de tema e localização; os três caminhos ficam no Menu.
- Links internos atualizados: logo e "Mapa ao vivo" da landing (`layouts/Landing.astro`), cartões e rodapé da landing, 404 ("Buscar a
  minha linha" → `/inicio/`, "Abrir o mapa ao vivo" → `/`), `lib/navegacao.ts` e a lateral do painel. Conferir: `npm --prefix site run
  links` (0 quebrados) e os testes de pré-lançamento (`tests/` e `tests-e2e/`).

### Boas-vindas na primeira visita (`BoasVindas.jsx`, `mapa-boasvindas.css`, `lib/mapa-boasvindas.js`)
- Abre **sozinha só na primeira visita** a este aparelho (chave `mapa-boas-vindas` = `1` no `localStorage`, gravada ao fechar). Sem
  armazenamento (navegação privativa que bloqueia) ela **não** abre, porque não teria como lembrar. **"Pular"** fica sempre visível;
  `Esc` fecha; o foco fica preso dentro da janela e volta ao mapa. Para rever: **Menu → Ver apresentação**.
- Telas: **Capa** (identidade, subtítulo "Ônibus, BRT e VLT ao vivo, com metrô, trem e barcas no mesmo mapa", `Começar`, `Ir direto
  para o mapa`, busca "Linha, bairro ou estação" que já abre a linha, o bairro ou a estação, ícones dos seis modais e atalhos para
  `Painel de Dados` e `Conhecer o Projeto`); **Passo 1 de 2** "Ônibus perto de você" (`Usar minha localização` / `Agora não`, texto
  "Com a sua localização, mostramos o que está chegando no ponto mais próximo. Não guardamos onde você esteve."); **Passo 2 de 2**
  "Qualidade, alertas e fiscalização em tempo real" (IQT, ar-condicionado, desvios na frota, alertas no futuro aplicativo e
  interdições do COR; `Continuar` e atalho para o Painel de Dados); **Pronto** (mostra "Localização: Ativa" ou "Desligada" e
  "Dá para mudar quando quiser em Privacidade"; `Ver o mapa`).
- A localização só é pedida ao navegador **quando a pessoa toca em "Usar minha localização"**; nada é guardado em servidor.
- Nos testes de navegador, `abrirNavegador` (`tests-e2e/ajudas.mjs`) já marca a apresentação como vista em todo contexto novo; quem
  quer testar a primeira visita usa `newContext({ primeiraVisita: true })` ou `abrirMapa(..., { primeiraVisita: true })`.

### Ônibus "Realista" (3D) e "Seguir este ônibus"
- **Camadas → Aparência → Ônibus:** `Simples | Pílula | Realista`. **Pílula continua o padrão.** O Realista liga também o mapa 3D
  (câmera inclinada e prédios em volume, camada `predios-3d` sobre o `building` do OpenFreeMap) e desenha cada ônibus como **blocos
  de verdade** (camada `bus3d`, `fill-extrusion`): corpo na **cor oficial da linha** (cores quase brancas escurecem um pouco para
  aparecer no mapa claro), frente escura e teto claro, **orientado pelo rumo (heading)** do GPS. Escala por zoom
  (`lib/mapa-onibus3d.js`): blocos só a partir do zoom 14,5; abaixo disso ficam as pílulas. O código da linha continua em **pílula
  acima do bloco** (visível, clicável, com hover e seleção como antes).
- **Fallback:** com "reduzir movimento" (`prefers-reduced-motion`) ou em aparelho fraco (até 2 GB de memória ou até 2 núcleos) o Realista
  **fica desligado** (botão desabilitado, com a explicação) e o mapa usa as pílulas.
- **Seguir este ônibus (correção):** antes a câmera só andava quando chegava uma leitura nova (30 a 60 s) e o ícone deslizava o tempo
  todo, então o mapa parecia parado. Agora, enquanto o ônibus está sendo seguido, **cada quadro da animação do movimento suave leva o
  centro do mapa junto** (`destacar(features, animado)` em `MapaVivo.jsx`); a câmera primeiro vai até ele (zoom mínimo 15,5) e só
  depois trava. Sem movimento suave (zoom longe, "reduzir movimento") continua o `easeTo` a cada leitura. Uma pílula flutuante no
  alto do mapa mostra **`Seguindo [código] · Parar`**; **arrastar o mapa** (`dragstart`) ou tocar em **Parar** solta o ônibus.
  Teste de navegador: `tests-e2e/mapa.test.mjs`, "seguir este ônibus: o centro do mapa anda junto com o veículo…" (confere que
  `map.getCenter()` fica a menos de 25 m do ônibus em 90% dos quadros e se afasta mais de 150 m do ponto de partida).

### Painel: aba "›", "Suas linhas" e Rankings
- **Aba "›":** com o painel recolhido, um botão colado na borda esquerda (setinha "›", `title`/`aria-label` "Abrir painel") faz par
  com o "‹" de recolher. Visível 28 × 64 px; a **área de toque tem 44 px** (extensão invisível em `::after`).
- **Suas linhas (★):** cada linha guardada vira uma linha da lista com a **pílula na cor da linha + o nome** (ex.: `[474] Jacaré –
  Copacabana`), um toque abre a linha. Sem nome na base (ex.: VLT), aparece só a pílula.
- **Rankings dentro do mapa:** Menu → **Rankings** abre dentro do próprio painel (botão de voltar), com as abas **Qualidade (IQT)**
  (piores e melhores) e **Ranking de espera** (regularidade: intervalo registrado × programado; "Mais espera" e "Mais regulares").
  Tocar numa linha **seleciona e foca a linha no mapa**; o link discreto "Ver análise completa no Painel" leva a `/rankings/`.
  Regras e fontes na seção "Rankings dentro do painel flutuante", mais abaixo.

### Radar de atrasos e lentidão
- Botão na régua do lado direito (ícone de pulso, `title` "Radar de atrasos e lentidão", `aria-pressed`). Ao ligar, o painel mostra
  o resumo (com X para desligar) e o mapa **destaca em âmbar** as linhas críticas e **esmaece as demais**; os trechos com retenção
  ganham um halo vermelho com "N parados". **Tudo é fato medido** nos dados oficiais (GPS da Prefeitura e quadros da SMTR); nada é
  estimado. As regras exatas estão em `docs/METODOLOGIA-MAPA.md` ("Radar de atrasos e lentidão").
- O resumo tem: **linhas com maior irregularidade agora** (clicáveis; abrem a linha), **trechos com retenção medida agora**
  (clicáveis; levam o mapa até o trecho), **interdições oficiais do COR** (mesma fonte dos avisos de trânsito do painel) e "Como
  medimos". Os arquivos das linhas (traçado, quadro planejado e frota habitual, cerca de 7 MB) só baixam **quando o Radar é ligado**,
  6 de cada vez, uma vez por visita; as linhas sem traçado (`rotas.json` → `cobertura.painel_sem_tracado`) não são pedidas.
- **Limitação:** a regra "frota abaixo do normal" precisa da linha de base de 8 semanas (`habitual`, BigQuery). No computador onde esta
  rodada foi feita o `gcloud` **não estava autenticado**, então essa parte do Radar só foi verificada nos testes de unidade; "grande vão"
  e "sem sinal" usam os arquivos de cada linha e funcionam sem BigQuery. Onde a linha de base não existe o alerta de frota fica calado.
- Testes: `tests/mapa-radar.test.mjs` (regras de retenção, ordem e marcação) e, no navegador, `tests-e2e/mapa-rodada.test.mjs` ("Radar").

### Rankings dentro do painel flutuante

Dentro do painel do mapa, a pessoa vê quem está melhor e pior **sem sair do mapa** (sem ir para `/rankings/` ou
`/painel/`). Peças: ilha `src/components/ilhas/RankingsMapa.jsx`, estilos `src/styles/mapa-rankings.css`
(importado pelo próprio componente) e regras puras `src/lib/mapa-rankings.js` (testes em
`tests/mapa-rankings.test.mjs`). Props do componente: `onVoltar`, `onAbrirLinha(codigo)` (o mapa seleciona e foca a
linha, sem trocar de página), `coresLinhas` (código → `rrggbb`, do GTFS) e `vivo` (retrato ao vivo, opcional).

**De onde vêm os números.** Só de `/dados/landing/linhas.json` (o mesmo arquivo da página inicial e da página da
linha, gerado pelo robô em `pipeline/src/painel/landing.py`; ver `docs/METODOLOGIA-LANDING.md`). O componente baixa o
arquivo uma vez ao abrir (o navegador o guarda) e **nada é calculado de novo nem estimado**: o código só escolhe,
ordena e escreve. Sem dado, a tela diz "Sem dado no período".

#### Aba "Qualidade (IQT)"
- **O que mostra:** as 10 piores ou as 10 melhores notas oficiais da Prefeitura (alternância "Piores | Melhores").
  Cada linha: posição, pílula com o código na cor oficial da linha, nome, consórcio, a nota (0 a 1, duas casas) e, abaixo
  dela, "nota" ou, se for menor que 0,80, o aviso com ícone e texto ("abaixo de 0,80", mesma linha de corte da aba
  Rankings do painel; a cor vermelha nunca vem sozinha).
- **Campos:** `linhas[código].nota.nota` e `.trimestre` (hoje `2026T3` → "3º trimestre de 2026"), `nome`, `consorcio`.
  Fonte escrita na tela: "Nota oficial da Prefeitura (IQT, de 0 a 1), 3º trimestre de 2026. Fonte: SMTR, sem alteração."
- **Mínimo de dados.** O IQT não é ranqueado na página inicial (ela ranqueia tempo entre ônibus, quilometragem e ar), então
  a regra é emprestada dela: por padrão só entram linhas **com o indicador de quilometragem** (`linhas[código].km`), que o
  robô só gera com pelo menos `criterios.dias_minimos` (14) dias com dado nas últimas 4 semanas. Isso evita pôr no topo ou
  no fim da lista uma linha que mal rodou. A tela explica em uma linha ("Entram só linhas com pelo menos 14 dias de dado
  nas últimas 4 semanas, como nos rankings da página inicial. 28 linhas com nota ficaram de fora.") e a caixa "Incluir
  linhas com poucos dados" liga o ranking com todas as linhas que têm nota (a nota continua sendo a oficial). Em 10/12/2026:
  433 linhas, 423 com nota, 395 com dados suficientes.
- **Empate:** a nota tem só duas casas e empata muito. Entre notas iguais vêm primeiro as de maior quilometragem planejada
  (`km.km_planejada` das 4 semanas), depois o código; é a mesma ideia da aba Rankings do painel (que usa a km do trimestre
  do IQT). Se o corte de 10 cai num empate que deixa linhas de fora, a tela avisa ("5 linhas têm a nota 0,67: aparecem as
  2 de maior quilometragem planejada").

#### Aba "Ranking de espera"
- **O que mostra:** o tempo entre um ônibus e o seguinte, **registrado pelo GPS**, comparado ao **programado**, no pico da
  manhã (saídas das 6h às 8h59) dos dias úteis, no período do robô (hoje de 27/10 a 23/11/2026). Cada linha: pílula,
  nome, consórcio, a diferença em destaque ("+156%" com seta e o texto "mais espera") e, por sentido (ida, volta ou
  circular), os dois números em minutos: **Registrado** e **Programado** (ex.: Ida 30,5 min × 15 min).
- **Campos:** `linhas[código].intervalo.razao` (registrado ÷ programado, média dos sentidos; é a ordem e a diferença),
  `intervalo.ida|volta|circular.registrado_min` e `.planejado_min` (os minutos), `periodos.intervalo` (período) e
  `criterios.pico_manha`, `criterios.intervalos_minimos`, `criterios.intervalo_planejado_maximo_min` (os textos de amostra).
  A diferença é escrita como a página inicial escreve (`esperaComparada`: razão 1,6 → "+60%", 0,5 → "−50%"). O vermelho
  entra só quando a espera passa de 25% acima do programado (`numeroRuim`, regra única do site) e sempre com seta e texto.
- **Como ordena.** "**Mais espera**": da maior para a menor razão (`razao`), a mesma razão do ranking de tempo da página
  inicial, de trás para frente. "**Mais regulares**": da menor para a maior distância até o programado, `|razão − 1|`
  (para cima ou para baixo): regular é a espera registrada ficar **como o plano**. Atenção: a página inicial chama de
  "melhores" as de **menor** razão (inclusive abaixo de 1, ônibus saindo mais vezes que o programado, o que pode ser GPS
  duplicado); no mapa, "mais regulares" **não** é a mesma lista dos "melhores" de lá. Os empates de arredondamento (várias
  linhas em "0%") se desempatam pela razão exata e depois pelo código.
- **Mínimo de dados:** vem pronto do robô: só tem `intervalo.razao` a linha com pelo menos 20 intervalos registrados por
  sentido e programada com até 30 minutos entre ônibus (linhas muito espaçadas ficam de fora). A tela diz isso e quantas
  linhas ficaram sem dado ("123 linhas ficam sem dado no período"). Cobertura em 10/12/2026: **310 de 433 linhas**
  (244 com ida e volta, 35 circulares, 22 só ida, 7 só volta, 2 com os três). A tarde (`intervalo_tarde`) existe no arquivo,
  mas o ranking da página inicial é só da manhã e este também.
- **Cuidado de leitura:** o registro é feito na saída do ônibus, pelo GPS; no meio do caminho a espera pode ser outra (frase
  na tela). Viagem que o GPS não reconheceu aumenta o intervalo.

#### Outros detalhes
- **Ao vivo:** com o retrato do mapa (`vivo`), cada linha mostra "N ônibus agora" ao lado do consórcio; sem retrato (ou sem
  veículo da linha), nada aparece. É só a contagem do que o mapa já tem.
- **Estados:** "Carregando os rankings…", "Não foi possível carregar os rankings agora." (com "Tentar de novo") e, com
  lista vazia, "Sem dado no período: ...". Rodapé: link discreto "Ver análise completa no Painel" → `/rankings/`.
- **Acessibilidade:** abas com `role="tablist"` / `tab` / `tabpanel`, `aria-selected`, foco rolante e setas (esquerda,
  direita, Home, End); alternâncias com `aria-pressed`; alvos de 44 px ou mais; foco visível; leitor de tela recebe frases
  inteiras (nota, "abaixo de 0,80", "Ida: registrado 30,5 min, programado 15 min"). Sem "reduzir movimento", só há um fade
  curto ao trocar de lista.
- **Layout:** cabe nos 380 a 420 px do painel e em 320 px (a linha usa container query: abaixo de 300 px de espaço útil o
  nome desce para a largura toda). Tema claro e escuro herdam os tokens do mapa. Usa o botão `mv-voltar` do `mapa.css`
  (a classe sobe para 44 px dentro do componente).
- **Texto:** a tela fala "programado" (como a página da linha), não "planejado"; no código os campos seguem o JSON
  (`planejado_min`).
- **Testes:** `tests/mapa-rankings.test.mjs` (24 testes): ordem, mínimo de dados, empate, "mais regulares", linhas sem dado,
  formatação e conferência com os dados reais (os códigos e a ordem do ranking de espera batem com
  `rankings.json` → `intervalo`).

### Meus gastos (Menu do mapa)


**O que é.** No Menu do mapa, o item **Meus gastos** (ícone de calculadora) abre uma tela com três partes, todas **só neste
aparelho** (`localStorage`; nada é enviado a servidor, não há cadastro nem rede):

1. **Cartão-resumo** no alto: fundo marinho `#0E2C4F`, números em amarelo `#FFDA00` (nos dois temas, contraste de 10:1 ou mais).
   Mostra o mês atual por extenso ("Dezembro até agora"), o total do mês em fonte condensada grande e, abaixo,
   `Semana R$ 0,00 · Hoje R$ 0,00`.
2. **Lançar um gasto**: botões de um toque (`+ Ônibus/BRT/VLT R$ 5,00`, `+ Trem (SuperVia) R$ 7,60`, `+ MetrôRio R$ 7,90`,
   `+ Barcas R$ 5,00`), nota recolhível com as outras tarifas das barcas (Charitas R$ 7,70 e Tarifa Social estadual R$ 5,00, também
   com botão de um toque), campo "Outro valor (ex.: 12,50)" com o botão "Lançar" e **histórico** recolhível (data e hora de Brasília,
   rótulo e valor; apagar um item, "Desfazer o último" e "Apagar tudo" com confirmação na própria tela). Depois de cada toque aparece
   "Lançado: ... Desfazer".
3. **Quanto vou gastar por dia?**: a pessoa monta o dia em ordem (`Casa → Trabalho → Faculdade → Casa`), escolhe o meio de transporte
   de cada trecho (Ônibus, BRT, VLT, Metrô, Trem, Barcas), pode dar nome às paradas (texto livre, opcional), reordenar e remover
   trechos (até 12). O painel mostra os trajetos cobrados, a tarifa de cada um, o total **por dia**, **por semana** (1 a 7 dias,
   ajustável; padrão 5) e **por mês** (semana × 52/12), e avisa quando a integração do Jaé se aplica e quanto ela poupa.

**Valores aceitos no campo "Outro valor".** Vírgula é o decimal ("12,50"); ponto vale como decimal ("12.50") ou como milhar quando
tem 3 dígitos depois ("1.234" = 1234); aceita "R$" e espaços. Rejeita, com mensagem na tela: vazio, zero ou negativo, letras,
mais de 2 casas decimais e valor acima de **R$ 9.999,99**.

**Tarifas de 2026.** *Informadas pelo gabinete em 10/12/2026; conferir no ato oficial.* O Painel **não verificou** os decretos nem a
deliberação: os números e os nomes dos atos são os que o gabinete passou (regra do projeto: não inventar nem estimar números).

| Modal | Tarifa | Ato informado pelo gabinete |
|---|---|---|
| Ônibus, BRT, VLT (e vans municipais) | R$ 5,00 | Decreto Rio nº 57.473/2025 |
| Trem (SuperVia) | R$ 7,60 | Deliberação Agetransp nº 1.687/2025 |
| MetrôRio | R$ 7,90 | Decreto Estadual nº 50.208/2026 |
| Barcas (Araribóia, Cocotá, Paquetá) | R$ 5,00 | Decreto Estadual nº 50.087/2026 |
| Barcas, linha Charitas (nota) | R$ 7,70 | informado junto com o das barcas |
| Tarifa Social estadual (nota) | R$ 5,00 | informado junto com o das barcas |

**Regra do Jaé (Bilhete Único Carioca), corrigida.** A regra antiga ("1 tarifa a cada 4 viagens") foi **removida**. Vale a regra
informada pelo gabinete (fonte: transportes.prefeitura.rio/integracoes): cada **trajeto** (uma ida **ou** uma volta, numa janela de até
**3 horas**) paga **uma** tarifa de R$ 5,00, que cobre até **2 viagens municipais** (ônibus, VLT, vans) ou até **3** se o trajeto
incluir **BRT**. Ida e volta são trajetos diferentes: ida + volta integradas no dia = 2 tarifas = **R$ 10,00 por dia**.

**Como a sequência do dia vira trajetos** (`agruparTrajetos` em `site/src/lib/mapa-tarifas.js`). Cada seta é um **trecho**; os
trechos são percorridos na ordem:

1. Trecho **municipal** (ônibus, BRT, VLT) entra no trajeto aberto se ainda couber: no máximo 2 trechos, ou 3 se algum deles (contando
   o novo) for BRT. Se estourar, o trajeto fecha e o trecho abre outro. Ex.: ônibus + ônibus + ônibus = 2 trajetos (2 + 1) = R$ 10,00;
   ônibus + ônibus + BRT = 1 trajeto = R$ 5,00.
2. O trecho marcado **"Mais de 3 h depois do trecho anterior"** abre um trajeto novo (é como a volta para casa, horas depois da ida,
   vira outro trajeto). A marca só aparece entre dois trechos municipais. Sem a marca, o painel não sabe a hora e assume que os trechos
   seguidos cabem na mesma janela de 3 horas. **A rotina de exemplo (Casa → Trabalho → Casa, de ônibus) já vem com a volta marcada**,
   por isso dá R$ 10,00.
3. Trecho de **metrô, trem ou barcas** não integra: paga a **tarifa própria**, sozinho, e fecha o trajeto municipal aberto; o ônibus
   seguinte abre um trajeto novo. Descontos de integração entre esses modais e o ônibus, se existirem, **não entram na conta**.

A conta também não considera gratuidades nem meia-passagem. É uma estimativa do que a pessoa monta, não um extrato.

**Datas.** "Hoje", "semana" e "mês" usam a **data de Brasília** (America/Sao_Paulo), não a do aparelho; a semana vai de **segunda a
domingo**. O cartão se atualiza sozinho na virada do dia, com a tela aberta. Os valores são somados em centavos, sem erro de ponto
flutuante.

**O que fica no aparelho (`localStorage`).** Todas as chaves começam com `meus-gastos:`; só essas são lidas e gravadas.

| Chave | Conteúdo |
|---|---|
| `meus-gastos:lancamentos` | `{ v: 1, itens: [{ id, valor, rotulo, em }] }`: cada gasto lançado (`valor` em reais, `rotulo` como "Ônibus/BRT/VLT", `em` em ISO). No máximo 2000; acima disso saem os mais antigos. |
| `meus-gastos:rotina` | `{ v: 1, origem, trechos: [{ id, modal, destino, intervalo }] }`: a sequência do dia (nomes de lugares são só texto local, até 24 letras, e **nunca saem do aparelho**). |
| `meus-gastos:dias` | `{ v: 1, dias: 1 a 7 }`: dias por semana. |

Navegador sem `localStorage`, cota cheia ou JSON corrompido **não quebram a tela**: a leitura volta ao padrão (nenhum lançamento,
rotina de exemplo, 5 dias), itens inválidos são descartados e, se a gravação falhar, a tela avisa que o que foi feito vale só até
fechar a página. Outras abas do Painel acompanham as mudanças (evento `storage`). Para apagar tudo: "Apagar tudo" no histórico (só
os lançamentos) ou limpar os dados do site no navegador.

**Privacidade.** A tela termina com o texto exato: "Seus gastos ficam só neste aparelho. O Painel não envia esses dados para lugar
nenhum." Nenhum código do Meus gastos usa `fetch`, `sendBeacon` ou outra chamada de rede (um teste confere isso, e o teste de navegador
confere que a tela não faz nenhuma requisição que não seja de leitura). A **Política de Privacidade** (`/privacidade/`, "O que fica só no seu aparelho") e os **Termos** (`/termos/`) já citam as três chaves e o "Meus gastos"; ambos continuam rascunho e passam pela assessoria jurídica.

**Arquivos.**
- `site/src/lib/mapa-tarifas.js`: tarifas, fontes, regra do Jaé, trajetos, totais de hoje/semana/mês, leitura de valores (funções puras).
- `site/src/lib/mapa-gastos-armazem.js`: leitura e gravação em `localStorage` (recebe o armazém por parâmetro; testável sem navegador).
- `site/src/components/ilhas/MeusGastos.jsx` e `site/src/styles/mapa-gastos.css` (classes `mg-*`; a tela reaproveita `mv-voltar` do mapa).
- `site/src/components/ilhas/MenuRapido.jsx`: o item "Meus gastos" abre a tela.
- Testes: `site/tests/mapa-gastos.test.mjs` (Node) e, em `site/tests-e2e/mapa.test.mjs`, "Menu rápido: atalhos e o Meus gastos".

**Para conferir.** `npm --prefix site run testar` (o teste antigo da calculadora saiu de `tests/mapa-rodada-final.test.mjs`) e, com o
mapa no ar, `BASE_URL=... API_URL=... node --test --test-name-pattern="gastos" tests-e2e/mapa.test.mjs` a partir de `site/`.

**Pendências para o gabinete.** (1) Conferir os valores e os atos no Diário Oficial / sites oficiais, e a regra do Jaé em
transportes.prefeitura.rio/integracoes (o endereço respondeu 503 quando tentamos abrir, então não foi possível ver a página);
(2) confirmar a quais serviços a "Tarifa Social estadual" se aplica (ela veio na nota das barcas e aparece só como atalho de um toque);
(3) texto de privacidade e termos pela assessoria jurídica; (4) decidir se a rotina de exemplo deve vir preenchida ou vazia.

### Barcas curvilíneas e terminais de metrô e trem

#### Barcas: 4 rotas pelos canais da Baía

Antes eram retas da Praça XV até cada estação (cortavam a Ilha do Governador e a ponta de Niterói). Agora são quatro trajetos
curvilíneos, sempre saindo da **Praça XV**: **Praça Araribóia** e **Charitas** (Niterói), **Cocotá** (Ilha do Governador) e
**Paquetá**. Tudo fica em `site/src/lib/barcas-rotas.js` (sem DOM; o gerador e os testes importam dele).

- **Como cada rota foi desenhada.** Uma lista de pontos de passagem (`via`, em longitude/latitude) escolhidos sobre os canais
  de navegação e curvados com Catmull-Rom centrípeta (`suavizarRota`, vértice a cada ~120 m). Os pontos contornam o que há no
  caminho: a Praça Araribóia passa ao sul da Ilha Fiscal e ao norte da ponta de Niterói; Charitas passa ao norte do Santos
  Dumont e segue rente à enseada de Icaraí/Ingá; Cocotá e Paquetá saem a leste da Ilha Fiscal (a Ilha das Cobras fica a oeste,
  fora do caminho), sobem pelo canal central e **cruzam a Ponte Rio–Niterói sob o vão central** (o trecho de ~430 m que o
  OpenStreetMap mapeia à parte, entre as longitudes -43,1582 e -43,1540, na latitude -22,871). Cocotá chega pela costa leste da
  Ilha do Governador; Paquetá dá a volta na ponta sul da ilha por leste e entra na enseada do cais pelo nordeste.
- **Comprimento e detalhe:** Praça Araribóia 5,0 km (47 vértices), Charitas 8,3 km (79), Cocotá 13,2 km (120), Paquetá 19,2 km
  (179). As linhas saem com `aproximado: true` e o mapa as desenha tracejadas, com o aviso de sempre ("só o trajeto
  aproximado"). Nada disso é dado oficial, e não há posição ao vivo.
- **Estações.** A camada "Estações das Barcas" da Prefeitura (pgeo3, camada 1) cobre só o município do Rio: traz **Praça XV,
  Cocotá e Paquetá**, e o gerador usa as coordenadas dela. **Praça Araribóia** (-43,12452; -22,8936) e **Charitas**
  (-43,09959; -22,93135) ficam em Niterói e não estão na camada: são **coordenadas aproximadas das estações, conferidas sobre
  o mapa-base OpenStreetMap/OpenFreeMap; não são dado oficial**. Entram em `trilhos.json` como estações com `modo: "barcas"`.
  O mesmo módulo guarda uma coordenada de reserva para Praça XV, Cocotá e Paquetá (a camada tem prioridade; um valor a mais
  de 1 km da posição conhecida é ignorado).
- **Origem dos trajetos:** feitos à mão, com apoio visual do mapa-base e das rotas de balsa mapeadas no OpenStreetMap (ODbL;
  o crédito "Dados do OpenStreetMap" já aparece no mapa). Linha em `docs/FONTES.md`.
- **Gerador (`site/scripts/gerar-trilhos.mjs`).** Continua não falhando o build. Se a Prefeitura não responder, as barcas
  saem do mesmo jeito (com as coordenadas de reserva) e metrô, trem e VLT ficam como estavam no `trilhos.json` anterior; sem
  arquivo anterior, o mapa fica sem essas três camadas e o script avisa. O arquivo ganhou o campo `fonte_barcas` e o
  `rotasDasBarcas` saiu de `trilhos-id.js` (agora é de `barcas-rotas.js`: devolve `{ linhas, estacoes }`).

#### Como conferimos que as barcas só passam na água

1. **Antes de desenhar (Node):** os tiles z14 do OpenFreeMap da região viram uma máscara de água de 10 m e um mapa de distância
   até a terra; cada rota é conferida contra ele (folga mínima de 40 m da terra fora dos 100 m do cais).
2. **No Chrome real (a prova):** a página `/mapa/` é aberta com o Playwright; para cada rota, um ponto a cada 50 m (e, numa
   rodada mais fina, a cada 10 m) é levado à tela com o mapa em zoom fixo, e `queryRenderedFeatures` pergunta se o ponto cai
   **dentro da camada `water`** e **fora** de `building`, `park`, `landuse_residential`, `landcover_wood`, `aeroway-area` e
   `road_area_pier`. A janela do mapa só vale se o zoom é o pedido e os tiles terminaram de carregar.
3. **Resultado (10/12/2026):** nas 4 rotas, **100% dos pontos na água** (a cada 50 m), em zoom 11, 12, 13 e 14, nos temas claro
   e escuro, **fora os primeiros e os últimos 100 m de cada rota (o cais)**. Contando também o cais: Praça Araribóia 98,0%,
   Charitas 98,8%, Cocotá 98,9% e Paquetá 99,2% (zoom 14). Numa rodada mais fina (a cada 10 m, zoom 14, tema claro), sobra um
   ponto fora da água em Charitas (no píer da Praça XV, a 70 m da estação), um em Cocotá (no prédio do terminal, a 30 m do fim) e
   um em Paquetá (no píer, a 30 m do fim); Praça Araribóia não tem nenhum. Todos estão no cais: a estação fica no píer (a Praça XV
   tem um píer mapeado como área de rua, `road_area_pier`), então a ponta da linha encosta em terra por poucos metros. Para
   comparar, as retas antigas (zoom 13, 50 m) ficavam na água em só 71% (Cocotá) e 93% (Paquetá) do caminho.
4. **Teste guardado:** `tests-e2e/barcas-agua.test.mjs` repete a conferência (zoom 13, 50 m). Rode com o `astro dev` ou com
   o `wrangler`: `BASE_URL=http://127.0.0.1:4402 API_URL=http://127.0.0.1:8788 node --test tests-e2e/barcas-agua.test.mjs`.
   Precisa de internet (tiles do OpenFreeMap). Os testes em Node (`tests/barcas-terminais.test.mjs`) conferem forma e destino
   das rotas, caixa da Baía, vão central da ponte e distância da Ilha Fiscal, mas **não** substituem o teste no Chrome.
5. **Se mudar um ponto de passagem:** rode de novo `node scripts/gerar-trilhos.mjs` (dentro de `site/`) e o teste do item 4.

**Limitações.** A máscara é a do mapa-base de hoje (OpenStreetMap): se o OSM mudar o contorno de uma ilha ou de um aterro, o
teste pode apontar um ponto novo. Em zoom baixo (abaixo do 11) o mapa-base simplifica o litoral e a linha pode parecer encostar
na costa, sem ser erro do trajeto. A rota real das barcas varia com maré, vento e embarcação: o desenho é uma aproximação dos
canais, não o rastro de um barco.

#### Terminais de metrô e trem (marcador próprio)

- **Dado.** Em `trilhos.json` as estações-ponta de metrô e trem ganham `terminal: 1`. A lista é **explícita** e fica em
  `site/src/lib/trilhos-id.js` (`TERMINAIS`, `ehTerminal(modo, nome)`), com os nomes normalizados (sem acento, em minúsculas,
  com hífen). Casa se o nome da estação for igual ao termo ou começar com ele (a camada traz "Central do Brasil (antiga Dom
  Pedro II )" e "Ipanema / General Osório"; "Uruguaiana", "Jardim Guapimirim" e "Acari / Fazenda Botafogo" **não** casam). Se a
  Prefeitura renomear uma estação da lista, o gerador avisa (`AVISO: terminais da lista sem estação na camada`).
- **Por que lista e não derivação.** Foi testada a derivação automática (estação mais próxima das pontas de cada traçado da
  camada). Ela acerta todas as da lista do gabinete, mais Deodoro e Ipanema / General Osório, mas aponta também o **Estácio**,
  por causa de um trecho de ligação da Linha 2 que a camada publica solto (5 vértices). A lista explícita evita esse falso positivo.
- **Lista (14).**
  - Metrô (5): Uruguai, Ipanema / General Osório (Linha 1 e Linha 4), Pavuna, Botafogo (Linha 2), Jardim Oceânico (Linha 4).
  - Trem (9): Central do Brasil, Deodoro, Japeri, Paracambi, Santa Cruz, Belford Roxo, Saracuruna, Vila Inhomirim, Guapimirim.
  - **Incluídos além da lista de referência do gabinete:** Deodoro (a camada traz o ramal Deodoro inteiro, de Central a Deodoro;
    o gerador o esconde por sobrepor Japeri e Santa Cruz, mas a estação é ponta dele) e Ipanema / General Osório (fim da
    Linha 1 e começo da Linha 4). **Excluídos:** Estácio (falso positivo da ligação da Linha 2), Jardim Guapimirim e Acari /
    Fazenda Botafogo (nomes parecidos com terminais), Pavuna do trem (no trem é passagem; no metrô é ponta).
- **Marcador.** `site/src/lib/mapa-terminais.js` exporta `instalarTerminais(map, cores, { antes })` e `ID_CAMADAS_TERMINAIS`.
  Fonte `tril`, filtro `terminal == 1`. Quatro camadas: `term-halo` (disco claro/marinho do tema), `term-aro` (círculo com
  anel grosso na cor do modal: metrô laranja, trem azul), `term-miolo` (miolo cheio na cor do modal) e `term-nome` (nome em
  Noto Sans Bold). Raio de 5,5 a 10,5 px mais o anel (as estações comuns, `tril-e`, têm de 2,5 a 5 px), visível desde o zoom
  10; o nome entra no 11,5 e não some por colisão. O terminal sai de `tril-e` e `tril-e-nome` (a função aplica o filtro). Idempotente
  (o `style.load` repete). **Já está ligado** (conferido em 14/12/2026): `mapa-estilo.js` importa e chama `instalarTerminais(map, cores)` ao montar
  o estilo, e o clique (`CAMADAS_ALVO` em `MapaVivo.jsx` e `mapa-toque.js`) trata `term-miolo`, `term-aro` e `term-halo` como as estações
  comuns (abre o cartão do modal com `modo` e `nome`).
- **Conferência visual:** injetada num mapa de teste no Chrome (claro e escuro) nos zooms 10 a 16; o marcador e o nome aparecem
  em Central do Brasil, Botafogo, Pavuna, Ipanema / General Osório, Uruguai, Japeri e Deodoro.

#### Testes novos

`site/tests/barcas-terminais.test.mjs` (Node): 4 rotas existem, começam na Praça XV e terminam na estação certa, não são retas
(vértices, desvio, comprimento), curva suave, caixa da Baía, vão central da ponte e Ilha Fiscal, reserva sem camada,
`suavizarRota`, `ehTerminal` (lista, nomes parecidos, outros modais) e `instalarTerminais` com um mapa de mentira (camadas,
filtros, zoom, fonte, idempotência). `site/tests-e2e/barcas-agua.test.mjs` (Chrome): barcas só na água.

### Para conferir esta rodada
```
cd site
npm run conferir && npm run testar && npm run links
npm run build            # e deixar o wrangler: npx wrangler pages dev site/dist --port 8788 (a partir da raiz)
npm run e2e              # tudo de uma vez, com o wrangler em http://127.0.0.1:8788
```
Pendências para o gabinete: conferir as tarifas e os atos (nada foi verificado nos Diários Oficiais), revisar os textos novos
(boas-vindas, Radar, Rankings, Meus gastos, privacidade e termos) e decidir sobre o merge na `main` e a publicação.

## Mapa ao vivo: rodada de refinamento de 10/12/2026 (branch `mapa-ao-vivo`, sem merge na `main`, sem publicar)

- **Navbar:** Nosso Projeto · Mapa ao vivo · Painel de dados. No Menu: os mesmos três, o cartão azul-marinho "Meus gastos",
  Todas as linhas / Rankings / Bairros / BRT e, separado no rodapé, Ver apresentação, Sobre os dados, Privacidade e
  permissões e Termos de Uso. Sobre, Privacidade e Termos abrem na janela do mapa (`PaginaNaJanela.jsx`, com "← Voltar");
  as rotas `/privacidade/` e `/termos/` continuam existindo (desde 23/12/2026, uma página só: `/termos/` redireciona para `/privacidade/#termos`).
- **Bairros e BRT na janela:** índice `public/dados/mapa/bairros-linhas.json` (gerado no build por
  `scripts/gerar-indice-bairros.mjs`) e `public/dados/vivo/brt.json` (gerado pelo robô, `mapa.py`). O horário do BRT vem
  do `frequencies.txt` do GTFS público; sem ele (cópia do BigQuery), o horário é omitido.
- **Radar:** modo "Trajetos congestionados" (3 níveis, legenda de 3 cores, clique abre a linha) e marcadores pulsantes
  (até 11/12/2026 eram marcadores HTML em `MarcadoresRadar.js`; hoje são camadas nativas, ver a rodada de 11/12/2026). Clusters no estilo fintech. Estrela de favorito no cartão do ônibus.
- **Meus gastos:** valor no letreiro LED (`LetreiroLed.jsx`, `lib/mapa-led.js`, sem dependência externa; o texto real fica
  para leitor de tela). O contador "X ônibus agora" não inclui VLT (o detalhe ainda mostra Ônibus, BRT, VLT e linhas).
- **Avisos de trânsito (COR-Rio):** só os de hoje (America/Sao_Paulo) ou de dias anteriores com impacto contínuo claro
  ("até dia X", "entre os dias", "durante X dias", obras prolongadas). Código em `functions/_lib/avisos.js`.
- **IQT por cores** (`lib/mapa-iqt.js`): ≥ 0,80 verde "Boa"; 0,60–0,79 amarelo "Regular"; 0,40–0,59 laranja "Baixa";
  < 0,40 vermelho "Muito baixa". Sempre com o texto do nível; cores com contraste AA nos dois temas.
- **Casa/Trabalho por endereço** (`lib/mapa-endereco.js`, `BarraLugares.jsx`): sugestões locais de bairros e estações na
  hora; rua e número só ao tocar em "Buscar endereço completo", que envia **somente o texto digitado** ao nosso `/api/enderecos`
  (ver "Endereços de alta precisão", rodada de 10/12/2026 (4)). O lugar salvo fica só no aparelho. "Escolher no mapa"
  segue como opção secundária.
- **Armazenamento seguro** (`lib/mapa-armazem.js`): `localStorage` bloqueado ou cheio não quebra o mapa (cai numa memória da aba).
- **Volta à aba:** depois de mais de 30 s fora, mostra "Atualizando sinal ao vivo...", busca na hora e, se falhar ou passar de
  6 s, avisa com "Tentar agora".
- **Bugs corrigidos:** o card "Chegando perto de você" não corta mais o conteúdo (filhos do painel não encolhem); rodapé de
  `/inicio/` mais enxuto a partir de 768 px.

## Mapa ao vivo: rodada de 10/12/2026 (3) (branch `mapa-ao-vivo`, sem merge na `main`, sem publicar)

Telas novas dentro da janela flutuante do mapa. Tudo é rascunho até a revisão do gabinete.

- **Todas as linhas** (Menu): busca por número ou bairro, chips Todas / Com mapa (tem sinal ao vivo agora) / Ônibus / BRT / Executivo / VLT e contador. A lista vem de `public/dados/mapa/lista-linhas.json`, gerado no build por `site/scripts/gerar-lista-linhas.mjs` (chamado em `scripts/construir-site.sh`). Executivo = código de 4 dígitos começando em 2. O bairro usa `mapa/bairros-linhas.json`.
- **Cartão da linha** (`CartaoLinha.jsx`): letreiro LED (`LetreiroLed.jsx`, alfabeto em `lib/mapa-led.js`), abas de sentido, contagem ao vivo, relato colaborativo, linha do tempo com a distância real ao próximo ponto (nunca minutos inventados), horários, "Como costuma ser" (espera medida só em dia útil de manhã; `intervalo_tarde` não está no cartão do mapa), IQT (escala avermelhada até 0,60), % de ar-condicionado, bairros e "Cor no seu mapa" (localStorage). Horários do GTFS só existem para o BRT; nas demais linhas usa-se a faixa do quadro oficial (`planejado`).
- **Relatos** (`/api/relatos-linha`, `functions/_lib/relatos.js`): guardados no Cloudflare D1 por 1 hora, sem dado pessoal (só um código diário do IP, HMAC com o segredo `IP_HASH_SECRET`, para o limite de 10 por hora e um voto por tipo). **Para ligar em produção é preciso criar o banco D1, rodar `infra/relatos.sql`, ligar o binding `RELATOS` e criar o segredo `IP_HASH_SECRET` no projeto Pages.** Sem o binding a API responde 503 e o mapa guarda o relato só no aparelho (localStorage); é o que acontece no wrangler local.
- **Como chegar** (Menu): 17 destinos em `lib/mapa-destinos.js` (coordenadas de referência, a conferir). Mostra linhas que deixam mais perto, estações e caminho a pé real (`/api/caminho-pe`, que envia só coordenadas arredondadas ao OSRM/OpenStreetMap).
- **Sino com som** (`lib/mapa-sino.js`, `BotaoSino.jsx`, `AvisosSino.jsx`): avisa quando um ônibus fica a menos de 500 m do ponto ou a 2 pontos ou menos. Som sintetizado (Web Audio, liga por padrão, dá para silenciar e testar), notificação do navegador (se negada, segue só com toast) e selo de alertas ativos. Tudo no aparelho.
- **Diferenciais**: selo ❄ nas linhas com 90% ou mais de ar-condicionado; "Melhor opção agora" no ponto (proximidade + IQT + ar, `lib/mapa-melhor-opcao.js`). O "Cobrar melhoria desta linha" foi retirado em 23/12/2026: o canal único é o "Denuncie aqui!".
- **LED** também no quadro de chegadas do ponto e no visor de "Meus gastos".
- **Rodapé de `/inicio/`**: voltou ao formato anterior, só com espaços verticais reduzidos no computador.
- **Privacidade** (`/privacidade/`): notas sobre caminho a pé, relatos e avisos do sino.
- Testes: `tests/mapa-rodada3.test.mjs`, `tests/funcoes/relatos.test.mjs`.

## Mapa ao vivo: rodada de 10/12/2026 (4) (branch `mapa-ao-vivo`, sem merge na `main`, sem publicar)

- **Rolagem ao trocar de tela:** o painel volta ao topo ao abrir qualquer tela do Menu, linha, ônibus, ponto, trilho ou bairro
  (`irAoTopo` em `MapaVivo.jsx`, chamado pelo `onTela` do `MenuRapido`). Atualização em segundo plano não mexe na rolagem.
- **Endereços de alta precisão** (`/api/enderecos`, `functions/_lib/enderecos.js`): cascata Prefeitura/IPP
  (`pgeo3.rio.rj.gov.br`, `Geocode_composto_SIURB` e `Geocode_Logradouros_WGS84`, com `outSR=4326`) → CEP (`Geocode_CEP` + ViaCEP; com número,
  geocodifica rua+número) → reserva Photon e Nominatim (só dentro da caixa do Rio). Cada resultado traz a precisão: **"número da
  porta"**, **"só a rua"** (a base não tem aquele número) ou **"aproximado"** (OpenStreetMap); nos dois últimos a lista pede para arrastar
  o pino. O pino de Casa/Trabalho é arrastável (`MarcadorLocalizacao.js`); soltar guarda o novo lugar no aparelho. Resposta guardada 1 dia
  na borda, chave = texto normalizado; só o texto digitado sai do aparelho. O `connect-src` não precisa mais do Nominatim.
  Conferido com endereços reais: Centro (Av. Rio Branco, 156), Tijuca (Rua Conde de Bonfim, 400), Bangu (Rua Fonseca, 240),
  Copacabana (Rua Barata Ribeiro, 200) e Campo Grande/Zona Oeste (Estrada do Mendanha, 1000) voltaram como número da porta; a Av. N. S. de
  Copacabana, 600 voltou só como rua. A base oficial não tem todo número: por isso a precisão aparece escrita.
- **VLT** (`lib/mapa-vlt.js`): 4 linhas com nome, cor e extremos informados pelo gabinete (1 Azul Santos Dumont ↔ Terminal Gentileza; 2 Verde
  Praça XV ↔ Praia Formosa; 3 Amarela Santos Dumont ↔ Central; 4 Laranja Praça XV ↔ Terminal Gentileza), **a conferir com a VLTRio**. A base
  oficial de traçados (`trilhos.json`) só tem as linhas 1, 2 e 3: a 4 não ganha traçado inventado. O sentido do trem ("→ Terminal
  Gentileza") sai da direção em que ele anda ao longo do trilho; sem leitura clara, não se afirma.
- **Cor no seu mapa**: ganhou o amarelo `#FFDA00`, com contorno marinho no mapa claro.
- **Rodapé de `/inicio/`**: 4 colunas no computador (marca, parceria, "Navegar", "Sobre os dados"), logo do Diário do Rio com 64 px de altura;
  no celular segue compacto.
- **Letreiro LED animado** (`LetreiroLed.jsx`, plano em `lib/mapa-led.js`): número fixo, texto que rola em loop se for maior que o visor (pausa no
  começo e no fim) e alterna entre informações curtas; ao mudar de texto ou valor os pontos "acendem" da esquerda para a direita. Com "reduzir
  movimento" nada rola, nada alterna e não há varredura. Usado no topo da linha e do ônibus, no quadro de chegadas do ponto e em Meus gastos.
- **Cartão da linha**: bloco "Avisos da linha" (alertas medidos agora + boletins do COR que citam um bairro por onde a linha passa, com "Fechar"),
  linha do tempo completa já aberta, pontos na cor da linha (também no mapa) e gráfico de **saídas previstas por hora** (média de cada faixa do quadro
  oficial; a hora de agora em destaque). Não há dado de lotação, então o gráfico não afirma "costuma encher".
- **Cartão do ônibus** (`CartaoOnibus.jsx`, `lib/mapa-onibus.js`): LED, status, "Seguir/Seguindo", "Pelo caminho" (próximo ponto com distância,
  3 pontos, resumo e ponto final; o trecho à frente e os nomes acendem no mapa), "Ver a linha", relato rápido e "O carro". No celular ele fica na gaveta
  (o VLT segue com a faixa). O GPS aberto **não traz velocidade**: "Em movimento"/"Parado" vêm de duas leituras seguidas da posição; sem isso, o cartão diz só "Sinal · há N s".
- **"O carro"** (`scripts/gerar-fichas-veiculos.mjs` → `public/dados/vivo/veiculos.json`, no build): ficha técnica do cadastro de licenciamento da SMTR
  (ano, carroceria, chassi, tipo, combustível, ar-condicionado, elevador, última vistoria). **Sem placa e sem permissão.** Lê só essas colunas de
  `dados-sensiveis/frota/frota.json` (que o robô "Dados internos" atualiza; a data do cadastro aparece no cartão). O consórcio vem da linha. O cadastro
  **não tem** lugares (sentados/em pé), USB nem Wi-Fi, então esses campos não aparecem. Carro fora do cadastro: o cartão diz isso.

## Mapa ao vivo: rodada de 11/12/2026 (branch `mapa-ao-vivo`, sem merge na `main`, sem publicar)

Rodada cirúrgica de correção de bugs e polimento, antes de abrir os PRs de frontend.

- **Radar nativo (bug dos pontos que "voavam").** Os marcadores HTML do Radar (`MarcadoresRadar.js`) foram removidos. A causa: o CSS do
  ponto tinha `position: relative` (que anulava o `position: absolute` do MapLibre) e animações de pulso, então o elemento saía do lugar
  ao dar zoom ou arrastar. Agora o Radar é desenhado dentro do canvas do mapa (`components/ilhas/radar-nativo.js`): fonte `radar` e camadas
  `radar-pulso` (halo pulsante por imagem animada, ~20 quadros/s; parado com "reduzir movimento"), `radar-nucleo` (círculo; hover por
  `feature-state`) e `radar-texto`. Clique: linha crítica abre a linha; retenção aproxima (zoom 16 ou mais). **Acessibilidade:** os pontos
  nativos não têm foco de teclado; os mesmos itens são botões na lista do painel do Radar. Nenhum elemento do mapa recebe `transform` do site.
- **Camadas (z-index).** Escala única em `styles/mapa-rodada5.css` (variáveis `--z-mapa` ... `--z-janela`). O mapa e **todos** os marcadores
  `maplibregl.Marker` vivem numa camada isolada (`.mv__mapa { isolation: isolate; z-index: 0 }`), então nada do mapa passa por cima da gaveta de
  busca, do painel, dos popovers, das janelas ou da barra do topo. Antes, `.mv-eu { z-index: 3 }` ficava acima do painel (`z-index: 2`), e
  Casa, Trabalho e Minha localização apareciam por cima da gaveta no celular.
- **Gaveta do celular.** Recolher/abrir é `transform: translate3d` (sem animar altura), 0,3 s com `cubic-bezier(0.22, 1, 0.36, 1)`; arrastar a
  alça acompanha o dedo (`pointer events` com captura) e solta com distância (> 28 px) ou velocidade; sem transição com "reduzir movimento".
- **Removidos:** o botão "Painel de ponto (tela cheia)" e a tela azul (fica só o letreiro LED compacto no cartão do ponto) e o botão de
  download/CSV da régua, com o popover e a prévia (`DadosAoVivo.jsx`, `PreviaDados.jsx`, `lib/mapa-csv.js`). O CSV continua só em `/painel/`.
- **Radar (janela).** "Avisos de Trânsito de Hoje" vem recolhido, com selo da quantidade; "Suas linhas favoritas" saiu da janela do Radar.
  Os "Trajetos congestionados" têm critério novo (veja `docs/METODOLOGIA-MAPA.md`, "Rodada de 11/12/2026"): velocidade abaixo de 5 km/h,
  3 ônibus de 2 linhas, 2 intervalos seguidos, fora de 200 m das pontas, desvio grave só com base habitual e no máximo 15 anomalias.
- **Zoom, agrupamentos e rótulos.** Zoom máximo 19,5 (era 18). Agrupamentos de ônibus só até o zoom 12 (`clusterMaxZoom` 12, `clusterRadius` 40;
  eram 13 e 52). Número dos agrupamentos em **branco puro** nos dois temas (contraste ≥ 4,5:1 sobre as duas pontas da escala, no teste
  `mapa-visual.test.mjs`). Números de linha com mais tolerância: `icon-padding` 0 e `symbol-sort-key` (favoritas e linha selecionada primeiro,
  depois o veículo à frente da linha e o sinal mais novo; `prioridadeDoRotulo` em `lib/mapa-vivo.js`); no celular (< 768 px) as pílulas e setas
  ficam 12% menores (`fatorDoCelular`).
- **Placa do ponto.** Fica ciano-azulada (`#008db3`, `COR_PLACA_PONTO`) nos dois temas, com o ônibus **branco** (3,9:1, acima dos 3:1 de símbolo
  gráfico). O ciano oficial `#00BCE8` não dá contraste com branco, por isso a placa usa um tom mais fundo da mesma família.
- **Barra do topo unificada.** `/`, `/inicio/` e `/painel/` têm 60 px, o mesmo botão de tema (círculo de 36 px, borda fina) e os mesmos links em
  pílula (`.topo-nav` em `global.css`; atual = marinho com texto branco, no escuro amarelo com texto marinho). No mapa a logo do Gabinete vem
  primeiro, depois "Mapa de Transportes do Rio"; a assinatura em texto ficou só para leitor de tela. No celular o mapa mostra só o essencial.
- **Hover e foco padronizados** (`mapa-rodada5.css`, seção "hover/foco"): 150 ms, fio de 1 px, hover com borda ciano `#00BCE8` e, no escuro, texto amarelo
  `#FFDA00`; foco do teclado com contorno de 2 px (marinho no claro, amarelo no escuro) e halo ciano. Vale para pílulas, agrupamentos, pontos, estações,
  marcadores do Radar, botões da régua, barra do topo, chips de filtro, cartões do painel e botões do Menu.
- **Meus gastos.** O botão do alto é um só: "Limpar tudo" apaga lançamentos e combo e, no mesmo botão, vira "Desfazer" até a pessoa desfazer ou fazer algo
  novo (lançamento, combo ou dias por semana), quando volta a "Limpar tudo"; não há mais a faixa amarela "Tudo apagado. Desfazer" nem o "Lançado: ... Desfazer"
  sobrando. "Outras tarifas das barcas" e "Regras e tarifas" têm seta que gira de ▸ para ▾ em 150 ms (sem animação com "reduzir movimento"). **"Quanto
  vou gastar por dia?"** foi refeito: a pessoa monta a **Ida** e a **Volta** tocando nos transportes (Ônibus, BRT, VLT, Metrô, Trem, Barcas; até 6 por trajeto) e pode
  adicionar até 4 **trajetos extras** com nome. Cada bloco é um trajeto (janela de 3 h) e mostra o valor isolado com a regra do Jaé aplicada (uma tarifa cobre até
  2 viagens municipais, ou 3 com BRT; metrô, trem e barcas cobram a tarifa própria). O total do dia é Ida + Volta + extras, com projeção por semana e por mês. O combo
  fica só no aparelho (`localStorage`, chave `meus-gastos:combos`; a chave antiga `meus-gastos:rotina` é apagada). No topo de "Lançar um gasto" aparece
  **"Meus combos"**: "+ Lançar Ida", "+ Lançar Volta", "+ Lançar Dia completo" e um botão por trajeto extra; cada toque grava um único lançamento no histórico
  ("Combo Ida" etc.), desfazível. Sem combo montado, aparece só "Montar meu combo". Os valores das tarifas não mudaram e seguem **informados pelo gabinete em
  10/12/2026, ainda a conferir nos atos oficiais**.
- **Endereços de Casa e Trabalho.** Sugestões locais em menos de 50 ms (`lib/mapa-endereco-local.js`, índice `public/dados/mapa/logradouros.json` gerado no build por
  `scripts/gerar-indice-logradouros.mjs`, que lê os pontos de parada; **sem número da porta**), um traço fino indica que a busca completa está em andamento; a consulta ao
  servidor espera 240 ms de pausa, cancela a anterior (`AbortController`) e guarda 80 termos na sessão. No servidor (`functions/_lib/enderecos.js`), a Prefeitura
  (IPP) e o Photon são consultados **em paralelo** (prazos: IPP 2 s, CEP 1,5 s, reserva 2 s), o IPP com número da porta vence e o Nominatim só entra se tudo vier vazio.
  Cache de borda (`caches.default`, `Cache-Control: public, max-age=300, s-maxage=86400, stale-while-revalidate=3600`; cabeçalho `X-Cache-Enderecos`). **Limite de taxa:** ver "/api/enderecos: limite por IP e regra do WAF" na rodada de 11/12/2026 (3). A página `/privacidade/` foi atualizada: o texto digitado sai do aparelho depois de uma pausa na digitação.
- **Testes novos:** `tests-e2e/mapa-rodada5.test.mjs` (pontos do radar presos no zoom e no arrasto, gaveta acima de Casa/Trabalho, translate3d e "reduzir movimento",
  sem CSV nem tela cheia, texto branco nos agrupamentos, barras do topo iguais) e `tests-e2e/mapa-rodada5-gastos.test.mjs` (Meus gastos); unitários em
  `mapa-radar`, `mapa-alertas`, `mapa-vivo`, `mapa-visual`, `mapa-gastos`, `mapa-endereco*` e `funcoes/enderecos`.

## Mapa ao vivo: rodada de 11/12/2026 (3) (branch `mapa-ao-vivo`, sem merge na `main`, sem publicar)

- **Radar de trânsito** (antes "Radar de atrasos e lentidão"): três blocos (Trânsito lento agora, Linhas com maior demora agora, Avisos do COR de hoje, recolhido).
  Sem "Trajetos congestionados" e sem "Entenda o cálculo" (as regras ficam em `docs/METODOLOGIA-MAPA.md`). Cada retenção tem item na lista e ponto no mapa que se
  selecionam entre si; o bug dos círculos laranja vazios e as regras de sinal vivo estão em "Rodada de 11/12/2026 (3)" da METODOLOGIA.
- **UI:** "Cor no seu mapa" fica numa fileira só (`flex-wrap: nowrap`, bolinhas de 36 px que encolhem até 24 px); o botão "Avisar quando a linha … chegar perto
  deste ponto" ganhou 13 px de respiro acima, altura mínima de 44 px e quebra de linha equilibrada; o aviso do COR da tela inicial deixou de ficar azul ao passar o
  mouse (agora fio e fundo âmbar mais firmes, 150 ms, claro e escuro). Os hovers do mapa seguem o padrão de `mapa-rodada5.css` (150 ms, fio fino).
- **/api/enderecos: limite por IP e regra do WAF.** O endpoint dispara sozinho depois de 240 ms sem digitar, então tem proteção em duas camadas:
  1. **No código** (`functions/api/enderecos.js`, `functions/_lib/limite.js`): no máximo **40 buscas por minuto por IP** que precisem ir às fontes externas
     (Prefeitura/IPP, ViaCEP, Photon, Nominatim). Resposta que já está no cache da borda **não gasta o limite**. O IP nunca é guardado: só o hash SHA-256 com o prefixo
     `enderecos:` (o contador do `/api/contato`, 8 por hora, é outro). Estourou: **HTTP 429** com `Retry-After` e corpo `{"situacao":"limitado"}`. O site trata o
     429 em silêncio: some só a busca remota (as sugestões locais continuam), nada de mensagem de erro e o termo não fica no cache da sessão, então pode ser tentado de novo.
     Termo com menos de 3 ou mais de 120 caracteres é `invalido` (o site nem envia). Como o contador fica no Cache API de cada data center, ele segura rajadas e abuso, mas
     não é exato (mesma limitação do contato).
  2. **Regra no WAF da Cloudflare**, para abuso que o código não vê: uma regra só cobre esta e as outras rotas (ver "Segurança das APIs e passos de 28/12/2026").
     A resposta de bloqueio da Cloudflare também é tratada pelo site como falha silenciosa da busca remota.

## Mapa ao vivo: rodada de 12/12/2026 (acabamento) — branch `mapa-ao-vivo`, sem merge na `main` e sem publicar

- **Dicas próprias no lugar do balão nativo.** `site/src/lib/mapa-dicas.js` (+ `styles/mapa-dicas.css`) liga um único tooltip na página do mapa (barra do topo
  inclusive). Todo elemento que o React renderiza com `title` é convertido na hora (MutationObserver): o `title` sai, o texto vai para `data-dica` e, se o elemento
  não tem texto nem `aria-label`, vira o `aria-label`. Para criar uma dica nova basta usar `title` no componente. Visual: pílula de 8 px, 12 px/500, marinho `#0E2C4F`
  no claro e `#0B192E` com fio ciano de 1 px no escuro, seta indicadora, entrada de 120 ms (sem animação com "reduzir movimento"). Aparece com mouse (60 ms) e com foco
  visível do teclado, some com Esc, clique ou rolagem; **não existe em toque** (`@media (hover: none)` e `pointerType`). Posição: abaixo do elemento, ou acima se não
  couber, sempre a 8 px da borda da tela. Usa `role="tooltip"` e `aria-describedby`. Atenção: a classe é `.mv-tip` (`.mv-dica` já era outro texto do painel).
  Testes de navegador que liam o `title` leem `data-dica`.
- **Radar em duas abas** ("Trânsito lento" e "Linhas demorando"), com a faixa do COR reaproveitada da tela inicial (veja `docs/METODOLOGIA-MAPA.md`, "Rodada de 12/12/2026").
- **Barcas em movimento.** `ilhas/animar-barcas.js` troca o `line-dasharray` da camada `tril-l-barcas` entre 40 quadros pré-calculados do mesmo padrão
  (15 quadros por segundo, uma volta a cada ~2,7 s). Pausa com a aba oculta (`visibilitychange`), com a camada Barcas desligada e com "reduzir movimento".
- **Limpeza:** `lib/mapa-congestionamento.js` e o teste foram apagados. O teste de navegador do relato no cartão da linha passou a esperar a confirmação do próprio
  bloco de relato (antes dependia do texto de outro bloco, que carregava em tempo variável).

## Mapa ao vivo: rodada de 12/12/2026 (2) (tempo real e celular; branch `mapa-ao-vivo`, sem merge na `main`, sem publicar)
- **Intervalo de atualização.** O navegador pede `/api/vivo` a cada **12 s** (era 30 s; `INTERVALO_MS` em `MapaVivo.jsx`), sempre com `cache: 'no-store'`. A borda
  (Cache API do Cloudflare) guarda a leitura por **10 s** (`CACHE_SEGUNDOS` em `functions/_lib/vivo.js`, era 30 s) e o navegador recebe
  `Cache-Control: public, max-age=4, stale-while-revalidate=10`. A Prefeitura continua sendo consultada **no máximo 1 vez a cada 10 s por região da Cloudflare**,
  não importa quantos leitores haja (3 feeds por consulta: ônibus, BRT e VLT; o do VLT faz 2 pedidos). Em erro, o intervalo cresce (backoff) como antes.
- **Primeira pintura e volta à aba.** Sem leitura anterior, os ônibus aparecem direto na posição lida (sem animação). Depois de mais de 30 s sem retrato (aba escondida
  ou aparelho dormindo; era 90 s) o movimento recomeça do zero, sem "correr atrás" de posição velha.
- **Desenho no computador (`useMovimentoSuave.js`).** As feições da cidade são montadas **uma vez por retrato/filtro** (não a cada quadro); a cada quadro só se filtra
  pela tela (com folga) e se interpola. A cadência depende da carga: até 150 ônibus na tela 30 quadros/s, até 500 20 quadros/s, acima disso 15 quadros/s
  (`intervaloMinimoPorCarga` em `lib/mapa-movimento.js`; o controle de fluidez ainda pode reduzir mais se o aparelho não aguenta). Enquanto o dedo ou o mouse
  arrasta ou dá zoom (`movestart` com `originalEvent`), as atualizações de dados ficam pausadas (volta no `moveend`; trava de segurança de 4 s). A câmera do "Seguir este
  ônibus" não pausa nada. As Barcas (`animar-barcas.js`) também pausam durante o gesto e quando a Baía não está na tela (`baiaVisivel`).
- **Gaveta do celular.** Recolher: o conteúdo some em 70 ms (opacity, sem esperar a gaveta descer) e a gaveta desce em 200 ms só com `transform: translate3d`
  (`will-change: transform`; sem animar altura). Abrir: o conteúdo volta em 120 ms. "Reduzir movimento" = sem transição.
- **Barra do topo no celular.** Sem fundo, borda nem padding em **nenhum** tema (no escuro sobrava um retângulo de fundo atrás de "Painel" e do botão de tema, vindo
  de `:root[data-theme="dark"] .mapa-topo`). O botão de tema fica a 10 px da borda direita, no mesmo eixo da régua (Localização, Camadas, Radar), e a régua começa 8 px abaixo dele.
  Em `/inicio/` o link "Nosso Projeto" (a própria página) agora some mesmo no celular: antes cobria a logo.

## Desempenho em rede lenta e SEO técnico (12/12/2026, branch `mapa-ao-vivo`, sem merge na `main` e sem publicar)

Rodada de otimização para 3G e celular fraco. Nada visual mudou; privacidade e medição (Cloudflare Web Analytics) ficaram como estavam.

### O que mudou
- **Pós-build `site/scripts/otimizar-html.mjs`** (roda no `npm run build`, depois do sitemap; idempotente; teste em `tests/otimizar-html.test.mjs`):
  CSS dentro do HTML (uma viagem à rede a menos antes da primeira pintura; no mapa só a moldura, as folhas da ilha chegam logo depois
  sem travar a pintura), `modulepreload` do JavaScript das ilhas e dos scripts da página (e do MapLibre no mapa), `preconnect` +
  `preload` do mapa-base (OpenFreeMap: estilo do tema em uso no `Mapa.astro` e `planet`), pré-carga das 2 a 3 fontes da primeira tela
  e `loading="lazy"` na logo do tema que não aparece (some uma requisição de 6,6 KB por página).
- **Quadros do topo de `/inicio/`** (`hero-mapa-motor.ts`): em conexão lenta (`effectiveType` 3g ou pior, RTT ≥ 400 ms, ou aparelho com ≤ 2 GB)
  só vêm os quadros de 8 em 8 e, ao rolar, o quadro exato daquele ponto. Conexão boa continua baixando tudo (190 quadros, 20 MB no
  computador, 95 e 5,8 MB no celular em pé). Medido em Fast 3G, 40 s parado: 13 quadros / 0,8 MB (celular) e 25 / 2,7 MB (computador).
- **"Perto de mim"** (h3-js, 56 KB): deixou de ser adiantado 1,5 s depois do mapa; agora só com o aparelho ocioso e fora de conexão lenta.
- **CPU**: `AvisosTransito` criava um `Intl` a cada chamada (160 ms a 4x); `PixelCard` varre só os pixels da cor da vez e, se o desenho de um
  quadro custa mais de 9 ms, desenha a cada 2 quadros (o tempo da animação segue o relógio).
- **Cache** (`_headers`): `/dados/*` 5 min + 1 dia "velho enquanto revalida"; logos, ícones e favicons 1 dia; imagens de compartilhamento 1 h.
  `/_astro/*` e `/frames/*` já eram `immutable`. Os dados mudam 1 vez por dia, então no máximo 5 min de atraso.
- **SEO**: o mapa (`/` e `/mapa/`) ganhou `h1` e texto no HTML (`MapaResumoSeo.astro`, fora da tela; antes o único `h1` estava em `<noscript>`);
  JSON-LD (Organization, WebSite, WebPage e, no mapa, WebApplication) em `CabecaComum.astro`, só com fatos que já estão no site; descrição própria do `/painel/`;
  um só `h1` por página (a capa escondida do relatório virou `p` com `role="heading"`, e o título escondido do painel do mapa virou `h2`).
  Já estavam certos: `title` e `description` únicos, `canonical`, Open Graph/Twitter com `painel.png` 1200×630, `alt` em todas as imagens, `robots.txt` e `sitemap.xml` (452 páginas, sem `/mapa/`).

### Como medir (de novo)
Playwright + Chrome com CDP: `Network.emulateNetworkConditions` e `Emulation.setCPUThrottlingRate`, cache desligado, 3 rodadas (mediana por LCP; 1 no Slow 3G).
Fast 3G = 562,5 ms de latência, 180 KB/s; CPU 4x. Slow 3G = 2 s, 50 KB/s; CPU 6x. Boas-vindas marcadas como vistas. "Pronto" = mapa com ônibus
desenhados (`/`) ou evento `load` (demais). KB = bytes transferidos até 3 s depois disso (o `/inicio/` em rede boa varia com a pressa
dos quadros). Para trocar o `dist` é preciso parar o wrangler (ele trava a pasta) e subi-lo de novo na 8788.

### Resultado (antes → depois)
| Perfil / página | KB | Req | FCP | LCP | TBT | CLS |
|---|---|---|---|---|---|---|
| Fast 3G + CPU 4x, celular 390: `/` | 989 → 940 | 72 → 63 | 1,87 → 1,52 s | 6,92 → 5,81 s | 3,04 → 3,99 s | 0,042 → 0,042 |
| idem `/inicio/` | 448 → 465 | 58 → 55 | 2,07 → 1,41 s | 2,35 → 1,74 s | 1,19 → 0,82 s | 0,031 → 0,031 |
| idem `/painel/` | 426 → 410 | 42 → 38 | 1,81 → 1,23 s | 2,36 → 1,91 s | 0,59 → 1,70 s | 0,031 → 0,031 |
| Fast 3G + CPU 4x, computador: `/` | 930 → 877 | 73 → 64 | 1,91 → 1,56 s | 6,91 → 5,67 s | 3,17 → 3,61 s | 0,002 → 0,002 |
| idem `/inicio/` | 477 → 498 | 57 → 55 | 2,10 → 1,40 s | 2,39 → 1,58 s | 1,13 → 1,02 s | 0,043 → 0,044 |
| idem `/painel/` | 464 → 449 | 51 → 47 | 1,87 → 1,27 s | 2,42 → 2,00 s | 1,29 → 1,84 s | 0,004 → 0,004 |
| Slow 3G + CPU 6x, celular: `/` | 926 → 968 | 73 → 64 | 5,93 → 3,24 s | 22,8 → 19,0 s | 6,36 → 7,13 s | 0,042 → 0,042 |
| idem `/inicio/` | 389 → 465 | 53 → 55 | 6,28 → 3,44 s | 7,08 → 3,81 s | 2,66 → 2,59 s | 0,102 → 0,102 |
| idem `/painel/` | 348 → 417 | 36 → 39 | 5,56 → 2,97 s | 6,62 → 3,97 s | 0,40 → 1,54 s | 0,031 → 0,031 |
| Rede boa, computador: `/` | 931 → 921 | 73 → 70 | 312 → 164 ms | 488 → 364 ms | 1,14 → 0,89 s | 0,002 |
| Rede boa, computador: `/inicio/` e `/painel/` | | | 284 → 284 ms; 292 → 448 ms | iguais ao FCP | 0 a 20 ms | 0,001; 0,005 |

Leitura honesta:
- **Ganho real**: primeira pintura e LCP, na ordem de 25 % a 50 % mais rápidos em 3G (no Slow 3G, quase metade); menos requisições; quadros do topo 7x a 8x mais leves em conexão lenta.
- **FCP em rede boa**: o do mapa caiu a metade; os de `/painel/` e `/inicio/` ficaram dentro do ruído (0,2 a 0,45 s) e abaixo de 1 s. O CSS dentro do HTML deixa o HTML maior (97 a 165 KB sem compressão).
- **TBT não melhorou de modo consistente** e em alguns casos subiu: com a primeira pintura mais cedo, tarefas que antes caíam antes do FCP passam a contar. A maior parte do trabalho do mapa é do próprio MapLibre
  (cerca de 3 s a 4x) e o Chrome sem placa de vídeo (SwiftShader) desenha por software, então esses números exageram o que um celular com GPU sente. O que dá para cortar foi cortado (itens de CPU acima).
- **"Pronto" das páginas estáticas subiu** (evento `load`, 4,3 → 5,3 s no `/painel/` em 3G): os módulos pré-carregados agora entram na conta do `load`. A página é pintada antes.
- **CLS do mapa no celular**: 0,042 (antes 0 em rede boa, 0,042 em 3G): a gaveta cresce quando o aviso do COR chega depois da primeira pintura. Dentro do "bom" (< 0,1); não mexi na gaveta.
- Não medido: dispositivo real, e o worker do MapLibre (524 KB, ~150 KB comprimido) fica fora da conta de bytes (o CDP da página não o enxerga); é igual antes e depois.

### Para conferir
`npm run conferir`, `npm run testar` (367), `npm run build`, `npm run links` e, com o wrangler na 8788, `npm run e2e` (107). Os testes do VLT e do Radar usam o `/api/vivo` real e
às vezes falham sozinhos (sem VLT no retrato daquele minuto); rodar de novo.

## Rodada cirúrgica em `/inicio/` e `/painel/` (14/12/2026, branch `mapa-ao-vivo`, sem merge na `main` e sem publicar)

Segunda rodada de desempenho (a primeira está na seção anterior, commit `a3880d9`). Nada visual mudou.

### O que mudou
- **Quadros do topo de `/inicio/` (`hero-mapa-motor.ts`), em qualquer conexão:** ao abrir só vem o 1º quadro (o do LCP). A amostra espaçada
  (12 quadros no computador) só é buscada quando a pessoa mostra que vai rolar (roda do mouse, toque, tecla) ou 5 s depois do carregamento
  (conexão boa; em conexão lenta, só com a intenção). Na 1ª rolagem o resto vem em segundo plano, e a todo momento o quadro exato do ponto
  da rolagem (mais os 3 seguintes, no sentido em que a pessoa anda) é pedido na hora. Quem não rola não baixa os ~20 MB (computador) / ~6 MB (retrato).
  Conferido com rolagem real em 1280 px claro e 390 px escuro: sem erro no console, animação igual.
- **Recompressão dos quadros: não feita.** Testei `sharp` (WebP, esforço 6) em quadros de amostra: com a mesma nitidez ganha só 4 a 5 %;
  com perda visível (PSNR 40 dB) 20 a 25 %. Os quadros já saíram comprimidos de uma sequência original que não está no repositório; recomprimir
  de novo acumularia perda. O corte vem do carregamento sob demanda. AVIF ficaria para quando houver a sequência original.
- **Ilhas abaixo da dobra:** `NumerosCidade` (números da cidade, com Indicadores, MagicBento e animate: ~70 KB) passou de `client:idle` para
  `client:visible`. O formulário de contato (`captacao.ts`) só é baixado quando o convite está a 600 px da tela (`Convite.astro`) ou quando a janela
  "Compartilhar" abre pela 1ª vez (`acoes.ts`, evento `abrindo`).
- **`otimizar-html.mjs`:** o `modulepreload` agora vale só para ilhas `client:load` e `client:only` (as `idle` e `visible` esperam a vez delas). Era isso que
  inflava o evento `load` em 3G no `/painel/`. Teste novo em `tests/otimizar-html.test.mjs`.
- **Menos arquivos de JavaScript (`astro.config.mjs`):** React, motion (`vendor-react`, `vendor-motion`) e os 23 ícones do site (`vendor-icones`, ~6 KB) saem
  em poucos arquivos em vez de ~15 pedaços miúdos (cada um custa uma ida e volta em rede lenta). O grupo do Base UI foi descartado de propósito: puxaria código
  que só outras páginas usam para dentro do mapa.
- **Topo fixo de `/inicio/` (`landing.css`, `Landing.astro`):** a regra `.lp:has([data-fim-da-abertura])` virou `.lp[data-com-mapa]` (marca no `<body>`). Em
  rede lenta o HTML chega em partes e a barra só virava "fixa" quando o mapa chegava, empurrando a página 60 px (CLS 0,042 no computador). Agora CLS ≈ 0,001.
- **Gancho dos testes do mapa (`MapaVivo.jsx`):** `.mv__mapa.__mapa` agora é um getter que devolve o mapa só enquanto ele tem estilo. Com a nova
  ordem de carga, os testes que consultam `querySourceFeatures` caíam na janela em que `map.style` ainda é nulo (e o E2E do Radar falhava em sequência). Nada muda para quem usa o site.
- **Já estava certo e foi conferido:** `h1` único, `title`/`description`/canonical/Open Graph/Twitter/JSON-LD e `width`/`height` + `alt` em todas as imagens de
  `/inicio/`, `/painel/` e `/linha/<código>/`; nenhum JSON de `/dados/*` é baixado na abertura do `/painel/` (só `/dados/landing/indice.json` na landing e nas linhas).

### Tentado e descartado (para não repetir)
- **Fontes de reserva com `size-adjust`:** o `font-size-adjust: 0.53` do site anula o `size-adjust` (medido no navegador): a reserva fica do mesmo tamanho.
- **Embutir fontes (data:) com `font-display: block`:** a fonte ainda chega depois do 1º layout, e o salto continua; só engordava o HTML.
- **`fetchpriority="low"` nos `modulepreload`:** a emulação de 3G não mudou a ordem de chegada das fontes.
- O CLS de 0,03 que sobra no celular em 3G (`/painel/` e `/inicio/`) é a troca de fonte (a Source Sans 3 é mais estreita que a reserva e o título/parágrafo perde uma linha).
  Fica abaixo de 0,1 ("bom"); em rede boa é 0.

### Resultado (Antes = `a3880d9`, Depois = esta rodada; mediana de 3 rodadas; "pronto" = evento `load`)
| Perfil / página | KB | Req | FCP | LCP | TBT | CLS | load |
|---|---|---|---|---|---|---|---|
| Fast 3G + CPU 4x, celular 390: `/inicio/` | 465 → 440 | 55 → 34 | 1,41 → 1,23 s | 1,74 → 1,47 s | 0,82 → 0,59 s | 0,031 → 0,031 | 6,88 → 4,95 s |
| idem `/painel/` | 410 → 411 | 38 → 28 | 1,23 → 1,10 s | 1,91 → 1,65 s | 1,70 → 1,30 s | 0,031 → 0,030 | 5,35 → 4,14 s |
| Fast 3G + CPU 4x, computador: `/inicio/` | 498 → 460 | 55 → 32 | 1,40 → 1,23 s | 1,58 → 1,50 s | 1,02 → 0,57 s | 0,044 → 0,001 | 7,01 → 4,72 s |
| idem `/painel/` | 449 → 441 | 47 → 34 | 1,27 → 1,15 s | 2,00 → 1,81 s | 1,84 → 1,27 s | 0,004 → 0,004 | 5,83 → 4,43 s |
| Rede boa, computador: `/inicio/` | 8.414 → 474 | 124 → 34 | 284 → 376 ms (ruído: 248 a 376) | = FCP | 20 → 8 ms | 0,001 | 752 → 640 ms |
| idem `/painel/` | 449 → 441 | 47 → 34 | 448 → 328 ms | = FCP | 0 | 0,005 | 719 → 483 ms |
| Rede boa, celular 390: `/inicio/` | 6.201 → 440 | 143 → 34 | 268 → 244 ms | = FCP | 0 | 0 | 626 → 524 ms |
| idem `/painel/` | 410 → 411 | 38 → 28 | 340 → 308 ms | = FCP | 0 | 0 | 587 → 480 ms |

Leitura honesta:
- **Peso em rede boa:** de 8,4 MB para 0,47 MB no computador e de 6,2 MB para 0,44 MB no celular, até a pessoa rolar. Quem rola baixa o resto (190 quadros no computador) em segundo plano.
- **Requisições:** `/inicio/` 55 → 32 a 34 em 3G (e 124 → 34 em rede boa); `/painel/` 38 → 28 no celular. A meta de 20 a 25 não foi atingida: a conta
  é feita até 3 s depois do `load`, então inclui as ilhas ociosas e visíveis (barra de progresso, grade, texto rotativo) e 6 fontes. O que roda no boot propriamente
  dito é menos que isso.
- **`load` do `/painel/` em 3G:** de 5,35 s para 4,14 s (e abaixo dos 4,3 s do commit anterior ao `a3880d9`).
- **TBT do `/painel/`** (1,3 s) é medido com o Chrome por software (SwiftShader) e CPU 4x: 35 tarefas longas, a maior parte rasterização do cartão em canvas.
  Medido sem as opções de software, o mesmo cenário dá ~0,33 s e 8 tarefas. O código do `PixelCard` não é o gargalo (bloqueá-lo não mudou o TBT).
- Não medido: aparelho real; Slow 3G não foi repetido nesta rodada.

## Rodada de fluidez do mapa (14/12/2026, branch `mapa-ao-vivo`)

Quatro ajustes depois do teste real (computador e celular, andando na rua). Tudo continua 100% factual: nenhuma posição é estimada.

### 1. Ônibus já deslizando na abertura (par "anterior → atual")
- `functions/_lib/vivo.js` ganhou `anexarAnteriores`. O Worker guarda no cache da borda (chave interna `/api/vivo-ant`, nunca exposta) a última
  leitura de cada veículo e a leitura real distinta anterior a ela. O retrato passa a trazer `colunas_ant: ["v","lat","lon","idade"]` e
  `ant: [[índice em v, lat, lon, idade em segundos], ...]` (campo esparso, só para quem andou).
- Regras: só entra se o veículo andou mais que **15 m** entre as duas leituras e se a leitura antiga tem no máximo **3 min** em relação à atual;
  ficou parado (ruído de GPS) mantém o par anterior; leitura repetida não gera par; veículo sem código é ignorado. Só retratos novos e bons
  atualizam a memória (cópia retida de feed fora do ar não mexe). Sem placa, sem identificador de viagem.
- Custo: com o feed real, ~2 mil veículos têm par a partir do 2º retrato (mais ~80 KB de JSON antes da compressão). Na primeira resposta de um
  Worker "frio" o campo vem vazio; no 2º retrato (≥ 10 s depois) já vem cheio. (Atualizado em 14/12/2026, rodada "Abertura instantânea", abaixo:
  isolate novo recupera o anterior pela Cache API; o campo só vem vazio se o data center passou mais de 3 min sem nenhum retrato novo.)
- Cliente: `retratoAnterior` e `prepararMemoria` (`lib/mapa-movimento.js`). Na abertura e na volta de uma ausência longa (> 30 s) a memória por
  veículo recomeça das leituras anteriores reais; o intervalo da animação é o intervalo real entre as duas leituras. `useMovimentoSuave.js` usa o
  mesmo par como "antes" na primeira pintura, sem esperar o 2º retrato.

### 2. GPS contínuo (`watchPosition`) com três estados
- `lib/mapa-gps.js` (puro, testado): `watchPosition` com `enableHighAccuracy: true`, `maximumAge: 5000`, `timeout: 15000`; pausa com a aba escondida e retoma
  ao voltar; `clearWatch` ao desligar e ao sair do mapa; permissão negada para o rastreio.
- Botão de GPS da régua: **desligado** → toque → **acompanhando** (botão azul cheio, "Limpar a minha localização"): ponto azul e halo andam em tempo real
  e a câmera acompanha de leve (`easeTo` de 800 ms) só se a pessoa andou mais de **12 m**. Arrastar o mapa → **livre** (contorno azul, "Centralizar na minha
  localização"): o ponto azul continua andando e a câmera fica solta. Toque em livre → centraliza e volta a acompanhar; toque em acompanhando, "Limpar" ou escolher
  Casa, Trabalho, bairro ou outro lugar → desliga.
- "Chegando perto de você" (pontos em volta e distâncias a pé) só refaz depois de andar mais de **45 m**, sem fechar o ponto aberto nem mexer no zoom
  (`origemInicial.silencioso` em `PertoDeMim.jsx`). Com "Seguir este ônibus" ligado a câmera do GPS não briga com a do ônibus.

### 3. Sem congelar ao arrastar, dar zoom ou clicar
- Removida a pausa rígida entre `movestart` e `moveend` em `useMovimentoSuave.js`. Os ônibus seguem deslizando durante o gesto; só se o último quadro custou
  mais de 8 ms a cadência cai para 10 quadros por segundo (nunca para). O tracejado das Barcas (`animar-barcas.js`) idem: durante o gesto só fica duas vezes mais espaçado.
- Auditoria do que dispara em clique e arrasto: nenhum clique nem arrasto chama `/api/vivo` (só o ciclo de 12 s e a volta à aba). Em `moveend` baixam-se os traçados de linhas novas
  na tela (`/dados/vivo/linhas/*.json`, uma vez por linha) e, no zoom ≥ 15, as células H3 de pontos, agora com chave por conjunto de células (`chaveDeCelulas`): enquanto
  nenhuma célula nova entra na tela não há `setData` nem arquivo novo. Clique em ônibus só muda estado do cartão (não está nas dependências do efeito que regrava as camadas).

### 4. Volta à aba sem piscar (`lib/mapa-aba.js`)
- Só o `visibilitychange` conta (o `focus` da janela foi removido); `online` e `pageshow` (só quando vem do cache de páginas) valem pela idade da leitura.
- Fora por menos de **15 s**, ou última leitura com menos de **12 s**: nada acontece (sem pedido, sem aviso). Ausência longa: pedido **silencioso**, a tela segue como está e o
  retrato novo (já com `ant` → atual) entra com o deslize. "Atualizando..." só aparece se a leitura na tela passa de **60 s** ou o pedido passa de **4 s**; "demorando" com
  "Atualizar agora" se passar de **10 s** ou falhar. A memória por veículo não é mais zerada ao voltar: ela só recomeça pelo par real quando o retrato novo chega.

### Testes
- `tests/funcoes/vivo.test.mjs` (4 novos: par anterior→atual, repetição/parado/sem código, janela de 3 min, `responderVivo` ponta a ponta) e `tests/mapa-fluidez.test.mjs` (12: `retratoAnterior`,
  `prepararMemoria`, os 3 estados do GPS, `watchPosition` com pausa por aba escondida, regras da volta à aba, chave de células).
- Não verificado: caminhada real com GPS de aparelho (o Playwright só simula uma posição fixa).

## Abertura instantânea do mapa ao vivo (14/12/2026, `main`)

Objetivo: o mapa abrir com os ônibus já pintados e se mexendo o quanto antes, sem inventar posição. Três mudanças:

### 1. `/api/vivo` sai junto com o HTML
- `layouts/Mapa.astro` (vale para `/` e `/mapa/`): o script em linha do `<head>` (o mesmo do tema, já permitido pela CSP com `'unsafe-inline'`)
  dispara `fetch('/api/vivo')` e guarda em `window.__vivoInicial = { em, retrato }`. O pedido corre em paralelo ao MapLibre e ao `MapaVivo.*.js`.
- `MapaVivo.jsx` (`retratoDoCabecalho`): o primeiro `buscarVivo` usa esse pedido **uma vez** e apaga a referência. Se ele falhou, ou saiu há mais de **20 s**
  (página aberta escondida), segue o pedido normal.
- Cache no navegador: o pedido do `<head>` usa o cache padrão (recarregar em seguida aproveita a resposta de até 4 s). **O ciclo de 12 s continua com
  `no-store`**: o navegador guarda a resposta por 4 s + 10 s "velha enquanto revalida" (14 s), então um pedido a cada 12 s cairia nessa janela e leria o
  retrato anterior (o navegador devolve o velho e só depois revalida). Por isso a troca para `cache: 'default'` ficou só no pedido de abertura.

### 2. "Velho enquanto revalida" de verdade na borda (`functions/_lib/vivo.js`)
- O retrato fica na Cache API por **60 s** (`STALE_SEGUNDOS`), com a hora em que foi montado (`X-Vivo-Gerado-Em`) e a validade (`X-Cache-Max-Age: 10`).
- Até **10 s**: devolve na hora (`X-Vivo-Cache: HIT`). De **10 a 60 s**: devolve na hora o retrato guardado (`STALE`, com o `gerado_em` verdadeiro dele) e
  busca o novo em segundo plano com `context.waitUntil`. Só sem nenhum retrato bom de menos de 60 s o leitor espera a Prefeitura (`MISS`).
  Cabeçalho `X-Vivo-Idade`: a idade, em segundos, do retrato servido.
- A Prefeitura continua sendo consultada no máximo a cada 10 s por data center. Sem consultas em dobro: um isolate só tem uma busca por vez (`estado.emVoo`;
  quem chega durante a busca espera a mesma) e, entre isolates, a chave interna `/api/vivo-renovando` (8 s) avisa que alguém já está buscando. A Cache API
  não é atômica: no mesmo instante exato dois isolates ainda podem buscar juntos (custa uma consulta a mais, nunca um dado errado).
- Falha da Prefeitura na busca em segundo plano **não** substitui o retrato bom: ele segue servido até 60 s. Erro guardado (502/503) nunca é servido velho:
  vale só 15 s e depois volta a consultar. A retenção do último retrato bom (queda abrupta, Prefeitura fora) não mudou.
- O navegador continua recebendo `Cache-Control: public, max-age=4, stale-while-revalidate=10`.

### 3. O "anterior" sobrevive a isolate novo
- Diagnóstico (14/12/2026): o código de antes já guardava a memória do "anterior" na Cache API, não só na memória do isolate. Em produção, às 23h56 de 14/12,
  `/api/vivo` veio com `ant` de 2.153 de 2.333 veículos. O `"ant": []` aparece quando o data center fica **mais de 3 min sem gerar retrato** (pouca
  visita): a leitura guardada passa da janela de 3 min e, pela regra de não usar posição velha, nenhum par é formado. Agora, com o "velho enquanto revalida",
  qualquer visita nos 60 s seguintes já renova o retrato em segundo plano, então isso só acontece depois de 3 min sem visita nenhuma naquele data center.
- Memória em duas camadas: cópia rápida no isolate (`estado.anterior`, usada se tiver até 30 s) e cópia na Cache API (`/api/vivo-ant`, agora
  `{ gravada_em, memoria }` com TTL de **5 min**). Isolate novo (cold start) lê a da Cache API; das duas, vale a mais nova. Memória com mais de 3 min é
  ignorada (nenhuma leitura dela formaria par). O formato antigo (só a memória) ainda é lido.
- Limite honesto: o GTFS-RT só traz a posição atual. Depois de mais de 3 min sem visita num data center, o primeiro retrato vem sem `ant` e o movimento
  começa no 2º retrato (12 s). Fonte possível para fechar essa lacuna sem inventar nada: a API Centralizada da Prefeitura (`its.mobilidade.rio`, `modo=onibus`)
  serve as posições de ônibus minuto a minuto, mas o volume é grande (milhares de registros por minuto). Não implementado; fica como decisão.

### Medições (wrangler local na 8788, Chrome sem GPU, rede limitada a 6 Mbit/s e 100 ms de latência, 5 aberturas de `/`, medianas)
| | Antes | Depois |
|---|---|---|
| `/api/vivo` começa (ms desde a navegação) | 919 (depois do `MapaVivo.js`, que termina em 440) | **168** (junto com o HTML, que termina em 149) |
| `/api/vivo` termina | 1.200 | 1.043 |
| Ônibus pintados | 2.443 | 2.475 |
| Primeiro ônibus se mexendo (zoom 14 no Centro) | 4.610 | 3.924 |

- `/api/vivo` direto (curl): **HIT** ~12 ms; **STALE** ~29 ms (antes, o mesmo caso era um MISS de 1,1 a 1,3 s); **MISS** ~1,3 s (consulta à Prefeitura).
  Com o wrangler reiniciado (isolate novo, memória vazia) e o retrato com mais de 60 s: MISS com `ant` de 2.175 de 2.285 veículos, lido da Cache API.
- Leitura: o pedido saiu do caminho crítico. Localmente a pintura não mudou porque o retrato já chegava antes do mapa ficar pronto; quem segura a pintura agora
  é o MapLibre (~1,4 s para baixar) mais o estilo e os blocos do mapa-base (~1 s). Em produção, onde o MISS custava 1,1 a 1,7 s a cada 10 s, o STALE tira
  essa espera da abertura (o "antes" local com MISS pintou em 3,4 s). Script da medição: `bench-abertura.mjs` (scratchpad da sessão, não versionado).
- Testes: `tests/funcoes/vivo.test.mjs` (12 novos: HIT; tempo de guarda de cada chave na borda; STALE com `waitUntil`; uma consulta só com pedidos simultâneos no mesmo isolate e entre isolates;
  MISS que chega durante a renovação; MISS depois de 60 s; Prefeitura fora na renovação; erro não servido velho; `ant` recuperado pela Cache API com
  memória vazia; só pela memória do isolate; memória de mais de 3 min ignorada; formato antigo).
- Não verificado: comportamento na borda real da Cloudflare (só no wrangler local) e em aparelho real.

## Abertura radical do mapa (15/12/2026, branch `perf-mapa-radical`, sem merge na `main` e sem publicar)

Objetivo: `/` abrir, pintar o mapa e responder o mais rápido possível, **sem tirar nenhuma função, visual ou animação**. O diagnóstico
(Passo 0, trace com marcos em ms desde a navegação) mostrou quem segurava a abertura, nesta ordem:
- o worker do MapLibre (512 KB) só começava a baixar **depois** de o MapLibre (1,1 MB) chegar e criar o mapa;
- o estilo do OpenFreeMap pedia, em fila, o TileJSON `planet`, o sprite e as letras; as bolinhas de contagem dos ônibus (`v-cidade`) esperavam
  a letra "Noto Sans Bold" (a última a chegar, ~1,7 s depois dos blocos em 3G);
- pedidos que não aparecem na primeira tela (folhas do Menu e dos Rankings, `indice.json`, `rotas.json`, `trilhos.json`, avisos de trânsito)
  disputavam a banda com o mapa;
- o `MapaVivo.js` levava junto o conteúdo das Camadas, o sino, a animação das Barcas, as dicas e o marcador de localização, e o grupo
  `vendor-icones` trazia os ícones de todas as telas.

### O que mudou
1. **Code-splitting** (`astro.config.mjs` sem o grupo `vendor-icones`; cada tela leva os ícones dela):
   - `CamadasMapa.jsx` ficou só com o botão; o conteúdo do popover é `CamadasPainel.jsx` (`React.lazy`), baixado ao abrir ou ao passar o
     ponteiro no botão. Os modais dos chips ficam em `camadas-chips.js`.
   - `AvisosSino.jsx` só monta (e baixa) quando há um alerta ligado ou um aviso na tela; a folha `mapa-rodada3.css` continua importada
     pelo `MapaVivo.jsx` (sem mudança visual).
   - `animar-barcas.js` e `lib/mapa-dicas.js` viraram `import()` dentro dos efeitos que os usam.
   - Já eram sob demanda antes: BoasVindas, MenuRapido (com Meus gastos, Todas as linhas, Bairros, BRT, Como chegar, PaginaNaJanela),
     RankingsMapa, RadarMapa, CartaoLinha, CartaoOnibus, PertoDeMim, AvisosTransito, Movimento.
2. **O mapa nasce fora do React** (`src/lib/mapa-boot.js`, chamado por um `<script>` de `layouts/Mapa.astro`): importa o MapLibre,
   aponta o worker (`setWorkerUrl`), chama `prewarm()` (o worker começa a baixar e subir na hora) e cria o mapa em `#mapa-boot` assim que o estilo está
   pronto, em paralelo com o React, o `MapaVivo.js` e o `/api/vivo`. A ilha **adota** essa instância (`adotarMapaBoot`): move o contêiner
   para dentro de `.mv__mapa`, não cria outro mapa nem duplica ouvintes. Os ônibus continuam desenhados pelo `MapaVivo` (em todas as medições
   a ilha montou antes do estilo ficar pronto, e a memória anti-recuo de `mapa-movimento.js` não pode existir em dobro).
   - `fadeDuration: 0` (os rótulos aparecem sem os 300 ms de esmaecimento).
   - `crossSourceCollisions` ficou no padrão (`true`): com `false`, os rótulos do mapa-base deixam de dar lugar aos ônibus, pontos e trilhos
     (31 → 40 rótulos numa tela do Centro, alguns por cima das pílulas). Não compensa.
   - **CSP do MapLibre:** a versão 6 já publica o worker como arquivo separado (`maplibre-gl-worker.*.mjs`, criado com `new Worker(url,
     {type: 'module'})`); não existe mais um `maplibre-gl-csp.js`. O que dava para ganhar foi feito: worker por URL + `prewarm()`; o preload do worker foi testado e descartado (item 4).
3. **`/api/estilo?tema=claro|escuro`** (`functions/api/estilo.js` + `functions/_lib/estilo.js`; preparo puro em `src/lib/mapa-estilo-base.js`,
   o mesmo usado no navegador):
   - busca no servidor o estilo do OpenFreeMap e o TileJSON `planet`, embute `tiles`/`bounds`/`minzoom`/`maxzoom` (um pedido a menos e
     sem esperar o TileJSON), aplica o português (`mapa-idioma.js`) e, no escuro, o marinho (`mapa-tema-escuro.js`);
   - poda só o que nunca aparece no Rio (zoom mínimo do mapa é 9,5): camadas com `maxzoom <= 9,5` (gelo, geleira, rótulos de país e de
     estado, rodovia "subtle"), escudos de rodovia dos EUA e o rótulo de capital; fontes que ficam sem camada. Claro: 55 → 45 camadas;
     escuro: 47 → 39. Nada visível no Rio some (conferido em 1280 e 390, claro e escuro);
   - cache na borda: **6 h** fresco + **24 h** "velho enquanto revalida" (`X-Estilo-Cache: HIT|STALE|MISS`, `X-Estilo-Idade`); no navegador,
     `max-age=21600, stale-while-revalidate=86400`. OpenFreeMap fora: 502 sem cache e o mapa cai sozinho no estilo direto do OpenFreeMap
     (preparado no navegador, como antes). Se o OpenFreeMap trocar a versão dos blocos e um bloco der 404, o mapa esquece a cópia local e pede o estilo de novo, uma
     vez; se a borda ainda devolver os mesmos blocos (cópia de até 30 h), usa o estilo direto do OpenFreeMap, que lê a versão atual.
4. **`<head>` do mapa** (`src/scripts/mapa-cabecalho.js`, sobe para logo depois do `viewport`, antes de todos os preloads, via
   `scripts/otimizar-html.mjs`): tema, `/api/vivo` (`__vivoInicial`), `/api/estilo` (`__estiloInicial`), `cores.json` (`__coresIniciais`)
   e a imagem de fundo saem antes dos ~30 módulos de JavaScript.
   - Cópia do estilo no `localStorage` (`mapa-estilo:v1:<tema>`, **12 h**, versão em `metadata`): a 2ª visita monta o mapa sem rede para o
     estilo e revalida em segundo plano 3 s depois do `load`. Versões antigas da chave são apagadas.
   - **Portão "depois do MapLibre"** (`window.__depoisDoMaplibre`): as letras (Noto Sans Bold e Regular 0-255) ficam no HTML como
     `<link rel=preload>` com `data-href` (sem baixar) e o sprite/demais letras do estilo vêm do `preaquecer` de `mapa-boot.js`; tudo isso só
     começa quando o arquivo do MapLibre termina de chegar (`PerformanceObserver` de `resource`; rede de segurança de 8 s). Medido: com tudo
     junto desde o HTML, o MapLibre chegava ~2 s mais tarde em 3G (6,3 s em vez de 4,3 s) e os ônibus pioravam.
   - **Rede lenta** (o MapLibre chegou a menos de 1,5 Mbit/s, pelo Resource Timing; cópia em cache conta como rápida): o portão libera só a
     negrito (números dos agrupamentos de ônibus) e não chama o `preaquecer`; o resto o MapLibre pede na ordem dele, sem dividir a banda com o
     worker, que os ônibus esperam (`window.__redeLenta`).
   - **Worker sem preload:** um preload ainda em andamento não é aproveitado pelo `new Worker` e o arquivo (512 KB, 148 KB gzip) era baixado
     duas vezes (conferido no servidor). O MapLibre já pede o worker (`prewarm()`) assim que chega.
   - `otimizar-html.mjs`: sem o preload do TileJSON; folhas de telas abertas depois (Menu, Rankings) com `fetchpriority="low"`. O `preconnect`
     ao `tiles.openfreemap.org` continua (é o host final dos `.pbf`). CSP sem mudança (já permitia `connect-src` e `img-src` do OpenFreeMap).
5. **Imagem de fundo** (`public/mapa-fundo/claro.webp` e `escuro.webp`, ~16 KB, 1200 × 780 cobrindo 2000 × 1300 px de tela, **sem rótulos**),
   gerada por `site/scripts/gerar-fundo-mapa.mjs` (o próprio mapa-base, mesmo centro e zoom da abertura). Fica **atrás** do canvas; enquanto
   ela existe, a camada `background` do estilo fica transparente, então os blocos e os ônibus vão sendo desenhados por cima da imagem, sem
   salto. Some quando o mapa termina a primeira tela (`load`), quando o mapa se mexe, numa troca de tema ou depois de 20 s; esmaece em 150 ms
   (sem animação com "reduzir movimento"). Gerar de novo: site construído + `wrangler pages dev site/dist --port 8788` +
   `node scripts/gerar-fundo-mapa.mjs`, e subir `VERSAO_FUNDO` em `mapa-cabecalho.js`. Cache: `/mapa-fundo/*` 1 dia + 7 dias SWR (`_headers`).
6. **Depois dos ônibus** (`requestAnimationFrame` + `requestIdleCallback`, até 1,5 s; sem retrato, 4 s): `indice.json` (salvo se a pessoa
   busca, abre uma linha, os Bairros ou o Radar antes), `rotas.json`, a animação das Barcas, os prédios 3D, `trilhos.json`, os avisos de
   trânsito e o pré-carregamento do "Perto de mim".

### Tamanho do JavaScript da abertura de `/` (só o que entra antes dos ônibus; KB bruto / gzip)
| | Antes (`1dc2f26`) | Depois |
|---|---|---|
| `MapaVivo.*.js` | 107,1 / 34,8 | **99,2 / 31,7** (+ `mapa-boot.*.js` 8,4 / 3,9, que saiu dele) |
| `vendor-icones` (ícones de todas as telas) | 57,0 / 16,2 | **sai** (cada tela leva os seus; na abertura, ~10 ícones pequenos) |
| `maplibre-gl.*.js` / `vendor-react` | 1.094,5 / 296,2 e 214,2 / 66,0 | iguais |
| Worker do MapLibre (`maplibre-gl-worker.*.mjs`) | 512,0 / 148,0 | igual (baixado uma vez, logo depois do MapLibre) |
| **Total no fio principal** (sem o worker) | 1.507,2 / 430,1 (20 arquivos) | **1.461,5 / 420,3** (37 arquivos, HTTP/2) |
| Saíram para sob demanda nesta rodada | | `CamadasPainel` 4,3 / 1,8; `AvisosSino` 3,3 / 1,4; `mapa-dicas` 2,6 / 1,2; `animar-barcas` 1,4 / 0,7 |
| Estilo do mapa-base | `positron` 25,2 KB + TileJSON + 55 camadas | `/api/estilo` 19,5 KB (2,6 KB gzip), 45 camadas, TileJSON embutido |
| Imagem de fundo | — | 16,2 KB (claro) / 15,1 KB (escuro) |

Ainda no `MapaVivo.js` por serem usados na primeira tela (ou por serem pequenos e síncronos): estilo das camadas dos ônibus, imagens das pílulas,
Casa/Trabalho, controles, VLT, sino (lógica dos alertas), marcador de localização (1,8 KB) e o Realista em 3D (`mapa-onibus3d`, 2 KB, chamado a cada
quadro pelo estilo das camadas). O `h3-js` não entra na abertura.

### Medições (Antes = `1dc2f26`, Depois = esta branch; mediana de 3 aberturas por linha)
Como medir de novo: os dois builds servidos pelo `wrangler pages dev` (8790 = antes, 8788 = depois), cada um atrás de um proxy local **HTTP/2 + gzip**
(como a Cloudflare serve em produção; o wrangler sozinho é HTTP/1.1 sem compressão, com fila de 6 conexões, e distorce a ordem dos pedidos), Chrome
sem GPU (swiftshader) com o certificado local aceito por SPKI (com "ignorar erros de certificado" o Chrome não usa o cache e a 2ª visita não vale).
Marcos em ms desde a navegação: **1ª imagem** = imagem de fundo visível (antes: 1º tile pintado); **estilo pronto** = `style._loaded`; **1º tile** = primeiro
bloco do mapa-base desenhado; **ônibus pintados** = fonte `v-cidade` com feições na tela; **mexendo** = 3 ônibus mudaram de posição (zoom 14 no Centro);
**TBT** = tarefas longas até os ônibus. Scripts: `trace-abertura.mjs`, `proxy-h2.mjs`, `resumo.mjs` (scratchpad da sessão, não versionados).

| Rede | Largura | Visita | 1ª imagem do mapa | Estilo pronto | 1º tile do mapa-base | Ônibus pintados | 1º ônibus se mexendo | TBT até os ônibus | Pedidos externos antes do 1º tile |
|---|---|---|---|---|---|---|---|---|---|
| Sem limite | 1280 | 1ª (fria) | 919 → **388** | 559 → 677 | 919 → 1.008 | 1.584 → **1.413** | 2.482 → 2.657 | 638 → **490** | 10 → **9** |
| Sem limite | 1280 | 2ª | 577 → **109** | 317 → **298** | 577 → 591 | 1.265 → **959** | 2.185 → **1.750** | 563 → **388** | 11 → **9** |
| Sem limite | 390 | 1ª (fria) | 792 → **428** | 562 → 663 | 792 → 850 | 909 → 1.004 | 1.952 → (*) | 197 → 290 | 11 → **9** |
| Sem limite | 390 | 2ª | 447 → **81** | 288 → **257** | 447 → 477 | 791 → 836 | 1.647 → (*) | 462 → 549 | 9 → 9 |
| 6 Mbit/s + 100 ms | 1280 | 1ª (fria) | 1.661 → **602** | 1.234 → 1.248 | 1.661 → 1.815 | 2.096 → **1.915** | 2.672 → 2.933 | 516 → **270** | 9 → 9 |
| 6 Mbit/s + 100 ms | 1280 | 2ª | 626 → **270** | 464 → **449** | 626 → **608** | 774 → **699** | 2.085 → **1.769** | 226 → **209** | 9 → 9 |
| 6 Mbit/s + 100 ms | 390 | 1ª (fria) | 1.688 → **624** | 1.236 → 1.247 | 1.688 → 1.926 | 2.068 → 2.286 | 2.540 → (*) | 430 → 466 | 9 → 9 |
| 6 Mbit/s + 100 ms | 390 | 2ª | 512 → **229** | 368 → 397 | 512 → 548 | 881 → **791** | 1.651 → (*) | 368 → **319** | 9 → 9 |
| Fast 3G + CPU 4x | 1280 | 1ª (fria) | 6.324 → **2.241** | 5.418 → 5.477 | 6.324 → 6.658 | 8.031 → **6.983** | 9.632 → **8.904** | 2.227 → **1.892** | 9 → **7** |
| Fast 3G + CPU 4x | 1280 | 2ª | 2.756 → **1.259** | 2.198 → **1.963** | 2.756 → 2.996 | 3.149 → 3.506 | 5.637 → **4.920** | 1.330 → **1.081** | 11 → **9** |
| Fast 3G + CPU 4x | 390 | 1ª (fria) | 6.289 → **2.329** | 5.381 → 5.425 | 6.289 → 6.713 | 8.011 → **7.053** | 9.137 → **8.477** | 1.961 → **1.711** | 9 → **7** |
| Fast 3G + CPU 4x | 390 | 2ª | 2.706 → **1.115** | 2.196 → **1.767** | 2.706 → **2.657** | 3.054 → **3.029** | 4.895 → **4.178** | 1.075 → **880** | 9 → 9 |

(*) Sem medida válida: nessas aberturas (por volta de 1h da manhã) o retrato ao vivo veio sem pares "anterior → atual" suficientes na tela de 390 px e o
primeiro movimento só veio no retrato seguinte (~25 s). Não é efeito da mudança: logo depois, as duas versões medidas em sequência na mesma condição
deram, sem limite e 390 px, 1.970 e 1.646 ms (antes) contra 1.919 e 1.619 ms (depois), e o "antes" também teve uma abertura de 25.965 ms.

Leitura honesta:
- **A 1ª imagem do mapa** caiu em todos os cenários: de 0,9 s para 0,39 s sem limite, de 1,7 s para 0,6 s em 6 Mbit/s e de 6,3 s para 2,2 s em 3G
  (2ª visita: 0,08 a 0,27 s em rede boa). Meta de "mapa aparece em menos de 300 ms": atingida na 2ª visita em rede boa (em 3G, 1,1 a 1,3 s); na 1ª visita fria, ~0,4 s sem limite
  (o HTML + a imagem já são o piso).
- **Ônibus pintados** melhoraram em 8 dos 12 cenários (até −24% na 2ª visita sem limite, −13% e −12% em 3G frio). Pioraram em 4: 390 px sem limite
  (+10% e +6%), 390 px em 6 Mbit/s fria (+11%) e 3G 1280 px 2ª visita (+11%). Na 2ª visita em 3G (CPU 4x), o mapa agora é criado antes de o React
  montar a ilha e os dois disputam a mesma CPU.
- **O 1º tile do mapa-base** ficou um pouco mais tarde em 10 dos 12 cenários (+2 a +14%): em rede lenta ele agora espera o worker sem disputar a banda
  com letras e sprite, e os ônibus passam na frente. A imagem de fundo cobre esse intervalo (o mapa já aparece).
- **TBT** caiu em 9 dos 12 (3G fria: 2,2 s → 1,9 s). **Pedidos externos antes do 1º tile:** 9–11 → 7–9 (sem o TileJSON; em 3G, sem as letras extras).
- Testado e descartado: preload do worker no HTML (baixado duas vezes, ver item 4); preload de worker + letras desde o HTML (MapLibre +2 s em 3G);
  `crossSourceCollisions: false` (rótulos por cima dos ônibus). Possível próximo passo: abrir o portão já no HTML quando `navigator.connection`
  indicar rede boa (só Chrome/Android, e com estimativa pouco confiável na 1ª visita).
- Telas sob demanda (proxy HTTP/2 sem limite de rede, Chrome sem GPU, do clique até aparecer): Menu ~0,4 s; Todas as linhas 0,9–1,2 s; Como chegar
  0,4–1,1 s; Rankings 0,7–1,3 s; Bairros 0,8–1,0 s; BRT 0,4–1,0 s; Radar 0,3–1,0 s; Camadas 0,4–0,5 s; cartão da linha 1,2–1,5 s; Meus gastos abre
  (conferido à parte). Sem erros no console além de um 503 passageiro, que não se repetiu na conferência seguinte (nenhuma resposta 4xx/5xx).
- Não verificado: borda real da Cloudflare (prioridades do HTTP/2 e cache da Cache API em produção), aparelho real e Safari/Firefox (o portão usa
  `PerformanceObserver`, que existe nos dois; sem ele, libera na hora).

### Testes
- `tests/funcoes/estilo.test.mjs` (9): poda, TileJSON embutido, preparo, `recursosIniciais`, MISS/HIT/STALE com uma busca só, OpenFreeMap fora
  (502 sem cache), limite de 30 h, tema inválido, sem TileJSON.
- `tests/mapa-cabecalho.test.mjs` (9): versão igual à do preparo, tema e imagem de fundo, 1ª e 2ª visita, cópia vencida/de outra versão/quebrada,
  API fora, portão "depois do MapLibre" (abre só com o MapLibre, uma vez; rede de segurança de 8 s; sem `PerformanceObserver`) e rede lenta.
- `tests/otimizar-html.test.mjs`: script do mapa no topo, letras com `data-href`, sem preload do worker e do TileJSON, folhas de prioridade baixa.
- `tests-e2e/mapa-rodada6.test.mjs` ("Barcas: o tracejado anda sozinho"): agora espera o 1º quadro da animação antes de medir, porque ela é carregada
  sob demanda depois dos ônibus e pode começar um pouco depois da camada (sem a espera, falhou 1 de 2 vezes; com ela, 3 de 3).
- Validação desta rodada: `astro check` 0 erros; 413 testes de unidade; `npm run links` (455 páginas, 46.775 links); e2e completo 104 de 107. As 3
  falhas, repetidas à parte: Barcas (resolvido acima); "layout 1920 px, claro" (espera um ônibus visível em 5 s; 3 de 3 à parte); "cores oficiais"
  (precisa de mais de 40 ônibus soltos em zoom 14 no Centro; de madrugada passou 2 de 3 à parte, e o build antigo passou só 1 de 3 na mesma hora).

## Prévia do teste fechado (fora dos buscadores) e fechamento do repositório (18/12/2026, branch `etapa-1`)

A prévia do teste fechado é o site da branch escolhida publicado num endereço à parte, fora dos buscadores. O
endereço é `https://teste-fechado.painel-transportes-rio.pages.dev` e o grupo de WhatsApp testa por ele antes do
lançamento de 13/01/2027. O site oficial (`mapatransportes.com`) não muda.

**Como a trava funciona.** O build com `PUBLIC_BLOQUEAR_INDEXACAO=1` roda `site/scripts/trava-indexacao.mjs` no fim
do `npm run build`. Esse script:
- põe `<meta name="robots" content="noindex, nofollow">` em todas as páginas;
- acrescenta `X-Robots-Tag: noindex, nofollow` a todas as respostas (`_headers`);
- troca o `robots.txt` por `Disallow: /`;
- apaga o `sitemap.xml`.

Sem a variável, o script não mexe em nada e falha se achar alguma página com noindex. A publicação oficial
(`publicar.yml`) também deixa a variável vazia e só publica depois do passo "Conferir que o site pode entrar nos
buscadores", que barra um `robots.txt` fechado ou páginas com noindex. Assim, esquecer a trava ligada não chega a
`mapatransportes.com`. A Cloudflare ainda acrescenta noindex por conta própria nos endereços de prévia. Teste:
`site/tests/trava-indexacao.test.mjs`.

**Subir a prévia (pelo GitHub, sem terminal):**
1. Antes, traga a `main` para a branch (o robô grava os dados na `main`). Envie a branch para o GitHub só com o
   repositório já fechado.
2. No GitHub, abra **Actions → Publicar na Cloudflare Pages → Run workflow**.
3. Em "Use workflow from", escolha a branch (ex.: `etapa-1`), marque **"Prévia do teste fechado"** e clique em
   **Run workflow**.
4. Em uns 3 minutos, o site está em `https://teste-fechado.painel-transportes-rio.pages.dev`. Confira que a
   página traz `noindex`: no navegador, "Exibir código-fonte" e buscar "noindex".

A prévia tem fila própria: não cancela nem é cancelada por uma publicação do site oficial. As funções `/api/`
(mapa ao vivo, avisos) usam as variáveis e ligações do ambiente **Preview** da Cloudflare Pages. Se o mapa da
prévia ficar sem ônibus ou o formulário falhar, quem administra a conta da Cloudflare precisa copiar para
"Preview" as mesmas variáveis e ligações de "Production" (Settings do projeto).

**Desligar a prévia.** Para trocar o conteúdo, basta rodar de novo os passos 2 e 3. Para tirar a prévia do ar,
quem administra a Cloudflare apaga as implantações da branch `teste-fechado` no painel do projeto (Deployments).
Enquanto ela existir, o link segue funcionando para quem o tiver, sempre fora dos buscadores. Um link de prévia
não é privado: para restringir a pessoas, é preciso o Cloudflare Access.

**Pela linha de comando (alternativa, para quem tem acesso à Cloudflare):**
```bash
PUBLIC_BLOQUEAR_INDEXACAO=1 bash scripts/construir-site.sh
npx wrangler pages deploy site/dist --project-name=painel-transportes-rio --branch=teste-fechado
```
Depois, **não** publique o mesmo `site/dist` como oficial. Gere de novo sem a variável.

**Licenças (Etapa 0).** Os arquivos estão na raiz: `LICENSE` (MIT, código) e `LICENSE-DADOS.md` (CC BY 4.0,
dados tratados e textos do projeto, com as fontes oficiais citadas). Ambos estão citados no `README.md`.

**Minutos do GitHub Actions com o repositório fechado.** O levantamento é de 18/12/2026, com todas as 283
execuções de 25/11 a 18/12 (22,9 dias), projetadas para 30 dias.
- A organização está no plano Free: 2.000 minutos por mês para repositórios privados. O único repositório
  privado hoje é o `template-projeto`, sem fluxos.
- O GitHub cobra cada job arredondado para cima ao minuto. Windows conta em dobro.

| Fluxo | Quando roda | Máquina | Minutos cobrados por mês |
| --- | --- | --- | --- |
| Verificar | cada envio de código à `main` e cada PR (~120 por mês no ritmo atual) | 2 jobs Ubuntu + 1 job Windows | ~537 (Windows: ~246) |
| Publicar na Cloudflare Pages | cada envio à `main`, inclusive os commits do robô | Ubuntu | ~210 |
| Atualizar dados | todo dia, 6h23 | Ubuntu | ~157 |
| Dependabot | atualizações de dependências | Ubuntu | ~45 |
| IQT, Testar acesso, Explorar, Sondar, Arquivar | semanal, mensal ou manual | Ubuntu | ~40 |
| Dados internos | todo dia, 7h41 (só roda com o repositório fechado) | Ubuntu | ~30 a mais |
| **Total** | | | **~1.030 de 2.000** |

O job em Windows ("Coletor do IQT no Windows") testa o coletor no Windows PowerShell 5.1, que não existe no
Ubuntu, por isso não dá para trocar a máquina. Ele custava ~250 min/mês (um quarto do total) porque rodava em todo
envio. **Desde 18/12/2026 ele só roda quando muda um arquivo de que o teste depende** ou na execução manual
("Run workflow"). O primeiro passo do job "Robô de dados" ("O coletor do IQT mudou?") compara o envio com o commit
anterior (ou o PR com a base). Arquivos vigiados: `infra/coletor-iqt/`, `scripts/coletar-iqt.py`,
`pipeline/src/painel/iqt.py`, os dois testes do coletor e seus apoios, `pipeline/pyproject.toml`, `pipeline/uv.lock`
e o próprio `verificar.yml`. Na dúvida (branch nova, commit anterior que não se acha), roda.
- Quando o job é pulado, o check aparece como "Skipped". O GitHub conta "Skipped" como aprovado num check obrigatório,
  então nada trava. Hoje a `main` não tem proteção de branch nem regras, então nenhum check é obrigatório.
- Não troque isso por um filtro de caminhos no `on:` do fluxo: aí o check ficaria "pendente" para sempre num PR que
  não mexe no coletor.
- Teste: `site/tests/fluxos-actions.test.mjs`.

Com isso, o total previsto cai para ~800 min/mês, cerca de 40% da cota.

## Fluidez do mapa (Etapas 1 e 2) e Barcas ao vivo por AIS (18/12/2026, branch `etapa-1`)

Detalhes, medição antes × depois, contrato de `/api/barcas` e a decisão de infraestrutura pendente em `docs/FLUIDEZ-E-BARCAS.md`.
Resumo para quem mexe no mapa:
- Ônibus de longe vêm da fonte agrupada `v-cidade` (até o zoom 13); de perto, da fonte animada `v-anim` (só a tela + 15%). O
  movimento suave nunca escreve na `v-cidade`. Testes de navegador que leem a posição **desenhada** de um ônibus de perto devem ler
  `v-anim` (a `v-cidade` guarda a posição lida).
- A pílula de cada ônibus é escolhida em JS a cada ~400 ms (`pill: 1|0`, `lib/mapa-pilulas.js`); a camada `v-rotulo` não usa a
  colisão do MapLibre.
- Toda fonte nova no `usarEstadoNoMapa` passa pelo gravador (`gravador.gravar(map, id, dependências, montar)`), para o retrato
  não regravar o que não mudou.
- `/api/barcas` responde `ativo: false` enquanto as variáveis `UPSTASH_REDIS_REST_URL` e `UPSTASH_REDIS_REST_READ_ONLY_TOKEN` não
  existirem no painel da Cloudflare; com elas, lê o resumo do coletor AIS (ainda a criar). Chaves só no painel, nunca no repositório.

## Linha escolhida isolada e em cor viva; decisões do Bloco B (18/12/2026, branch `etapa-1`)

- **Decisões:** a Etapa 3 da fluidez (ônibus, BRT e VLT) vai na **Opção A** (Workers Paid + Durable Object); o coletor AIS das
  Barcas fica para **depois do lançamento**. Detalhes em `docs/FLUIDEZ-E-BARCAS.md`. A skill `/pd-brandbook-id-com` já está
  atualizada com o guia de identidade de 2027.
- **Linha escolhida (pelo filtro, pela busca ou tocando num ônibus):** o mapa fica só com o traçado dela. Trilhos e estações
  (metrô, trem, VLT, Barcas), as Barcas ao vivo e os traçados das outras linhas favoritas somem enquanto a linha está aberta
  (`camadasDaSelecao`, `lib/mapa-camadas.js`). As chaves de camada da pessoa não mudam: ao fechar a linha, o mapa volta
  exatamente ao que estava ligado. Os outros ônibus seguem como antes (isolados ou esmaecidos, conforme "Isolar").
- **Cor do traçado escolhido** (`lib/mapa-tracado.js`): três camadas, de baixo para cima: brilho ciano `#00BCE8` desfocado,
  contorno espesso e núcleo. Claro: núcleo azul vivo `#005A91` (6,6:1 sobre o fundo do mapa) com contorno branco. Escuro: núcleo
  ciano elétrico `#00BCE8` (8,5:1 sobre o fundo `#07101E`) com contorno marinho `#0E2C4F`. A cor escolhida pela pessoa para o
  traçado só vale se for viva (saturação ≥ 35%) e tiver contraste ≥ 3:1 com o fundo do mapa no tema; senão, entra a cor do tema.
  As setas de sentido (brancas com fio marinho) ficam por cima.
- **Diagnóstico da abertura fria de `/mapa/` no wrangler (8788), 18/12/2026** (Chrome sem janela, 1280×800, 3 aberturas, a 1ª
  com o cache da borda vazio):
  1. HTML: TTFB 18 a 29 ms, 34 KB. Não é gargalo.
  2. JS: 52 arquivos, 652 KB comprimidos (2,2 MB abertos); terminam em 1,3 s (borda morna) a 3,2 s (fria). O wrangler serve em
     HTTP/1.1 (6 conexões por vez), então os arquivos fazem fila: limitação do `localhost`; na Cloudflare é HTTP/2 ou 3.
  3. `/api/estilo`: 0,4 a 0,6 s, quase todo de fila atrás do JS (mesma limitação local).
  4. `/api/vivo`: 1,8 s na abertura fria (MISS: esperou a Prefeitura) e 0,6 s com a borda morna (HIT, fila do HTTP/1.1); 131 KB
     abertos. A Etapa 3 (Durable Object) acaba com o MISS; a Etapa 5 (só a área da tela) reduz o tamanho.
  5. WebGL e ladrilhos: os ladrilhos começam em ~0,8 s e levam ~0,1 s; primeiros ônibus desenhados em 2,6 s (fria) e 1,4 a 1,5 s
     (borda morna).

## Coletor contínuo do mapa ao vivo: Etapa 3 em Durable Object (18/12/2026, branch `etapa-1`)

O Worker `coletor-vivo/` tem um Durable Object (`ColetorVivo`) que busca ônibus e BRT (GTFS-RT) e VLT (API Centralizada) a cada
9 s, com as mesmas regras do `/api/vivo` (sem placa nem viagem, retenção numa queda anormal do feed). Ele guarda o retrato
pronto e a leitura anterior de cada veículo. Com o binding ligado, o `/api/vivo` lê dele (o leitor nunca espera a Prefeitura e o
`ant` já vem preenchido). Sem o binding, o `/api/vivo` segue no fluxo antigo, sem erro. Detalhes em `docs/FLUIDEZ-E-BARCAS.md`.

**Ativação (quem administra a conta da Cloudflare; nenhuma chave entra no repositório):**
1. No painel da Cloudflare: **Workers & Pages > Plans**, assinar o **Workers Paid** (US$ 5/mês).
2. No computador, na pasta do repositório: `cd coletor-vivo` e `npx wrangler deploy` (pede o login da Cloudflare no navegador).
   Confira antes, em `coletor-vivo/wrangler.toml`, se `SITE_URL` é o endereço do site que serve `/dados/vivo/rotas.json`.
3. No painel: **Workers & Pages > painel-transportes-rio > Settings > Bindings > Add > Durable Object namespace**. Nome da
   variável `COLETOR_VIVO`; na lista, escolher o Worker `coletor-vivo` e a classe `ColetorVivo`. Salvar em
   Production (e em Preview, se quiser a prévia igual).
4. Publicar o site de novo (o próximo deploy do Pages já usa o binding). Conferir: `curl -sI https://<site>/api/vivo` deve
   trazer `X-Vivo-Cache: DO` ou `DO-HIT`. Se aparecer `MISS`, `HIT` ou `STALE`, o site está no fluxo antigo (binding ausente ou
   coletor ainda aquecendo, que leva ~10 s depois do primeiro pedido).

**Para desligar:** remover o binding do Pages (o `/api/vivo` volta ao fluxo antigo no deploy seguinte) e, se quiser parar a
cobrança, apagar o Worker `coletor-vivo` no painel.

**Teste local** (duas janelas de terminal, na raiz do repositório):
- `cd coletor-vivo && npx wrangler dev --port 8790 --var SITE_URL:http://127.0.0.1:8788`
- `npx wrangler pages dev site/dist --port 8788 --do COLETOR_VIVO=ColetorVivo@coletor-vivo`
Conferido em 18/12/2026: o 1º pedido cai no fluxo antigo (`MISS`) e liga o alarme; daí em diante `X-Vivo-Cache: DO`, TTFB de 10 a
60 ms no `/api/vivo` local e `ant` com 2.497 de 3.053 veículos a partir do 2º ciclo. Sem a segunda janela (só o `pages dev`), o
site funciona igual a antes.

**Custo estimado:** um objeto sempre acordado usa ~324 mil dos 400 mil GB-s incluídos por mês. Alarmes: ~288 mil pedidos/mês
(1 a cada 9 s). Leituras do Pages no objeto: no máximo 1 a cada 4 s por data center (cópia curta na borda). Tudo dentro do
1 milhão de pedidos incluído, salvo muitos data centers ativos ao mesmo tempo (US$ 0,15 por milhão a mais).

## Rodada A (18/12/2026, branch `etapa-1`): camadas religáveis, Previsto × real e Etapa 5

- **Camadas com uma linha aberta** (`lib/mapa-camadas.js`: `focoDaLinha`, `mudarFoco`, `camadasNaTela`): ao abrir uma linha o
  mapa guarda as camadas da pessoa e mostra as da linha com tudo desligado (outros ônibus, BRT, VLT, metrô, trem, Barcas e
  traçado das minhas linhas). O painel Camadas avisa isso e deixa religar qualquer chip ou chave; o que for religado aparece
  na hora junto da linha. Ao fechar a linha, volta exatamente o que estava antes (as camadas da pessoa nunca são alteradas).
- **Previsto × real** no cartão da linha e chave "Mostrar ônibus previstos (estimativa)": método e limites em
  `docs/METODOLOGIA-MAPA.md`. Os dados vêm no arquivo da linha (`/dados/vivo/linhas/<código>.json`, campo `previsto`, ~0,7 KB
  por linha), gerado pelo `preparar-mapa`; a abertura do mapa não fica maior.
- **Etapa 5 da fluidez**: `/api/vivo/clusters` e `/api/vivo?bbox=` (detalhes e medição em `docs/FLUIDEZ-E-BARCAS.md`).
- **`SITE_URL` do coletor** (`coletor-vivo/wrangler.toml`) agora é `https://mapatransportes.com`: o coletor lê
  `/dados/vivo/rotas.json` desse endereço. Até o domínio estar no ar, para testar, use `--var SITE_URL:...` no `wrangler dev`.

## Rodada B (18/12/2026, branch `etapa-1`): "O meu ponto", página da linha e app instalável

Feita em três commits na `etapa-1` e levada à `main` em 18/12/2026 (ver "Envio da etapa-1 para a main", abaixo). Métodos e limites em `docs/METODOLOGIA-MAPA.md`.

**B1, mapa:**
- Busca do mapa ("Linha, ponto ou endereço"): linha, bairro, estação, **ponto de ônibus** (índice `/dados/vivo/pontos-busca.json`,
  gerado por `scripts/gerar-pontos-h3.mjs`, ~95 KB comprimido, baixado só quando a pessoa digita) e **endereço** (ruas dos pontos
  no aparelho + `/api/enderecos` com pausa de 240 ms, um pedido por vez e cache da sessão).
- Cartão da linha: "Qual é o seu ponto nesta linha?" centraliza no ponto e lista os ônibus da linha a caminho.
- Abertura do painel: botão **"Tô no ponto!"** (GPS uma vez, ponto mais perto até 600 m, cartão do ponto e aviso de todas as
  linhas ligado) e lista **"Seus pontos"** (favoritos, `localStorage` `painel-mapa-pontos-favoritos`).
- Cartão do ponto: ★ para favoritar, "Avisar todas as linhas" (um alerta só, cada linha no seu sentido) e **"a X min daqui
  (estimativa)"** (`lib/mapa-estimativa.js`). Novo círculo do ponto escolhido: halo, anel de alto contraste e aro, por cima das pílulas.
- Ônibus previstos: duração da viagem também do BigQuery (`stop_times` com horários e `frequencies`), com o ZIP de reserva.

**B2, landing e página da linha:**
- Busca da landing: escolher a linha mostra **"Ver no mapa ao vivo"** e **"Ver como está a linha"**; com 3 letras, também pontos e
  estações, que abrem o mapa naquele lugar (`/mapa/?ponto=&cel=` e o novo `/mapa/?estacao=`).
- Página da linha: **esboço do traçado** (SVG do build, `components/landing/EsbocoLinha.astro`) e **linhas parecidas**
  (`scripts/gerar-linhas-parecidas.mjs` no `construir-site.sh`, também no cartão da linha do mapa).
- Rankings: a linha da página (ou a aberta no mapa, ou `/rankings/?linha=`) aparece destacada entre as 10 ou, fora delas, depois
  de "⋯" com a posição real. Sem amostra, só o aviso.

**B3, app instalável (PWA):**
- Manifesto (`src/pages/site.webmanifest.ts`): `display: standalone`, abre em `/mapa/`, ícones 192/512 comuns e *maskable*
  (`/icone-mascaravel-*.png`), atalhos Mapa e Painel.
- Service worker `public/sw.js`, registrado só no build de produção, em HTTPS e fora de localhost (`CabecaComum.astro`; no
  `wrangler pages dev` local ele não roda). **Nunca** toca em `/api/*`; páginas em rede primeiro (sem internet, a última cópia
  guardada); só `/_astro/*` em "velho enquanto revalida"; dados seguem o `_headers`. Para forçar a troca dos caches, mudar `VERSAO`
  no `sw.js`. `/sw.js` vai com `Cache-Control: no-cache`.
- Menu do mapa: "Instalar no celular" (pedido do navegador no Android; no iPhone, o caminho "Compartilhar → Adicionar à Tela de
  Início"). Já instalado, o botão some (`lib/instalar-app.js`).

## Envio da etapa-1 para a main (18/12/2026)

Com aprovação do gabinete, todo o trabalho da `etapa-1` (Etapa 1, Fluidez e Etapa 3, Rodada A, Rodada B e PWA) entrou na
`main` no commit `12f7808`, por `git merge --squash`, e o envio disparou a publicação.

- **Por que squash:** o repositório continua público, e o histórico da `etapa-1` guarda os arquivos das fontes pagas (Tusker
  Grotesk e GC Arturm) testados e recusados em 17/12/2026. O squash leva só o resultado final, sem esse histórico. A branch
  `etapa-1` **não** vai para o GitHub enquanto o repositório for público; ela fica só no computador.
- **Conferido antes do commit:** nenhuma fonte paga no stage (`git diff --cached --name-only`), nenhum arquivo de `dados/`
  e nenhuma cópia local de `dados/historico/gps_frota_5min/` fora do Git.
- **Próximos envios:** continuar na `main` (ou numa branch nova a partir dela). Não fazer merge normal da `etapa-1` na
  `main` enquanto o repositório for público, porque isso subiria o histórico com as fontes.

## Pente-fino pós-main (18/12/2026, branch `fix-pos-main`)

Branch nova a partir da `main` (`12f7808` + `8fdd759`), só local, sem envio. Nada das fontes pagas.

- **Comparação de branches:** a árvore da `main` é igual à da `etapa-1`, exceto `docs/OPERACAO.md`. As branches
  `perf-mapa-radical`, `mapa-ao-vivo`, `origin/mapa-ao-vivo` e `origin/landing-diario-do-rio` já estão contidas na `etapa-1`.
  Não há stash nem arquivo de logo solto. Nada ficou para trás no envio.
- **Logo antiga ainda aparecendo:** a produção já servia a logo nova, mas com o mesmo nome de arquivo da antiga
  (`/marca/pedroduarte-*.svg`), e o `_headers` guarda `/marca/*` por 1 dia, mais 7 dias de `stale-while-revalidate`.
  Quem já tinha visitado continuava vendo a logo antiga. Correção: as páginas usam nomes com o ano
  (`/marca/pd2027-preta.svg`, `/marca/pd2027-branca.svg` e as versões `-centro`). O nome antigo continua existindo, com a
  logo nova, para links e caches antigos. Regra: **ao trocar uma imagem de marca, trocar também o nome do arquivo.**
- **Painel sem a logo:** a barra do topo do painel (`layouts/Base.astro`, usada em `/painel/`, `/frota/`, `/rankings/` e nas
  outras abas) mostrava o nome do gabinete digitado em texto. Agora mostra a logo oficial (preta no claro, branca no escuro),
  como a landing e o mapa. De 1241 a 1360 px a busca fica só com a lupa e o atalho, para caber. Abaixo de 1241 px a logo sai,
  como o texto saía antes.
- **Identidade 2027 nas peças geradas:** o favicon e os ícones do app (comum, maskable e Apple) são as letras P e D do arquivo
  oficial, em branco sobre #005A91; antes eram um "pd" em Comfortaa. Esse monograma é proposta e precisa da aprovação da
  Comunicação. As imagens de compartilhar (`compartilhar.js`) têm capa azul sem degradê, faixa #003A5D e pé branco, com a logo da
  Comissão e a do Diário do Rio. O cartão de Stories tem a assinatura aprovada com a logo da Comissão, e o QR é preto. O rodapé
  do relatório executivo tem filete, logo preta, logo da Comissão, assinatura, "Gabinete do Vereador Pedro Duarte · Câmara
  Municipal do Rio de Janeiro" e número da página em azul. O realce de tabela do modo escuro trocou o ciano antigo #08E0E9 pelo
  #00BCE8. Testes: `site/tests/identidade-2027.test.mjs`.
- **Verde (decisão de 19/12/2026):** `--verde-guia` **continua #51CE00 por enquanto**, por decisão do gabinete, embora o guia
  revisado use #53AE4C (e o restrinja à Comissão). A troca fica pendente.
- **Ícone "PD" (decisão de 19/12/2026; substituído em 23/12/2026 pelo ícone do No Ponto Rio):** a proposta (P e D da logo oficial sobre #005A91) vai ao ar para tirar a Comfortaa
  do site e fica pendente de aval da Comunicação.
- **Envio:** com aprovação do gabinete em 19/12/2026, a `fix-pos-main` entrou na `main` por merge (avanço direto, os 5 commits
  como estão), depois de checagem de tipos, testes rápidos, robô, build e links.
- **Ônibus 3D (Realista) piscando:** havia três escritores discordando. Eram o quadro da animação (posição intermediária), o
  retrato novo (posição lida) e o fim do arraste, que refazia os blocos só ao soltar o mapa, numa área pouco maior que a tela.
  Agora os blocos seguem sempre a última escrita da fonte animada (`v-anim`) e da linha escolhida, regravados uma vez por ciclo
  (`MapaVivo.jsx`, compositor `tresD`), com margem de 25% da tela. Os blocos já são gerados meio nível de zoom antes de a
  camada aparecer. Medido no Centro, zoom 15, retrato real (`site/tests-e2e/medir-3d.mjs`): ônibus da tela com bloco 3D
  desenhado foi de 58% parado, 44% arrastando e 61% mudando o zoom para 99,9%, 100% e 100%. Teste:
  `site/tests-e2e/fix-pos-main.test.mjs` (blocos não somem nem voltam para trás com dois retratos chegando no meio).
- **Cor laranja e amarela do traçado:** a regra de 3:1 com o fundo (commit `fdce2da`) trocava essas cores pelo azul do tema
  no mapa claro (amarelo #FFDA00 tem 1,2:1 com o fundo claro). Agora a cor escolhida vale sempre que for viva. Quando ela some no
  fundo, quem garante a leitura é um contorno forte e 3 px mais grosso: marinho #0E2C4F no claro e branco no escuro
  (`estiloDoTracadoEscolhido` em `lib/mapa-tracado.js`). Toda a paleta da "Cor no seu mapa" foi conferida nos dois temas.
  Testes de unidade em `site/tests/mapa-selecao-linha.test.mjs`; E2E com contagem de pixels em `fix-pos-main.test.mjs`.
- **"a X min daqui" faltando:** cascata de velocidade e limites revistos, com os números de antes e depois em
  `docs/METODOLOGIA-MAPA.md` ("Cascata de velocidade").


### Ajustes menores (19/12/2026)
- **Ponto guardado:** o símbolo na lista "Seus pontos" é agora um pino de traço em círculo azul-claro (#005A91 sobre #E8EEF6 no claro; #8EC5FF sobre azul translúcido no escuro), que vira azul cheio ao passar o mouse ou quando o ponto está aberto. A estrela do cartão do ponto segue o padrão da estrela da linha.
- **Favicon antigo:** o navegador guarda o favicon por endereço, por muito tempo. As páginas passaram a pedir `/favicon.svg?v=2027`, `/favicon.ico?v=2027` e `/apple-touch-icon.png?v=2027`, e os ícones têm cache de 1 hora. (Desde 23/12/2026 o final é `?v=noponto`.) **Ao trocar o ícone outra vez, mude o `?v=` em `CabecaComum.astro`.** Quem instalou o app na tela inicial pode precisar reinstalar para o ícone do atalho mudar (isso é do aparelho).
- **Landing no celular:** até 599 px os links ficam "Mapa" e "Painel" e a logo encolhe por faixas (320 a 439 px). Folga mínima de 9 px entre a logo e os botões, medida de 320 a 768 px.
## Rodada C (19/12/2026; na `main` e publicada em 19/12/2026, commit 8daf898)

Itens de código das Etapas 3, 4 e 6 que não dependem do painel da Cloudflare (a infraestrutura fica para segunda-feira,
21/12/2026). Três commits: C1 (Etapa 3), C2 (Etapa 4) e C3 (Etapa 6 e validação).

### C1: atalho de roubo/furto e "Denuncie aqui!"
- **Roubo/furto no relato da linha:** chip "Roubo/furto" no fim da grade "Como tá a linha?" (e na grade "Outro..."). O toque
  **não** envia nada: abre a orientação (em perigo, ligar **190**; registrar na Polícia Civil pela **Delegacia Online**,
  `https://delegaciaonline.pcivil.rj.gov.br/`, endereço do menu "Delegacia Online" do site oficial `policiacivil.rj.gov.br`;
  "o mapa não substitui o boletim de ocorrência"). Só vira relato (tipo `roubo_furto`, mesma validade de 1 hora e mesmas regras
  dos outros) se a pessoa tocar em "Avisar quem espera esta linha". No cartão do ponto, que não tem relatos, o atalho
  "Roubo ou furto?" abre a mesma orientação, sem gravar nada.
- **"Denuncie aqui!"** (botão amarelo com texto marinho, 11,5:1) nos cartões da linha e do ponto
  (`components/ilhas/DenuncieAqui.jsx`, regras em `lib/mapa-denuncia.js`). O texto pronto leva **linha, ponto (quando há) e
  data/hora do Rio** e, desde 23/12/2026, o que a pessoa quiser preencher na gaveta: o que aconteceu, nome e bairro, todos
  opcionais. O site não guarda nem envia esses campos: eles só montam a mensagem. Formato (combinado com a Mobilização; a 1ª frase
  identifica a origem e o nome da plataforma vem de `identidade.js`; se mudar, avisar quem cuida do robô de atendimento):

  ```
  Olá! Vim pelo <nome da plataforma> para registrar uma denúncia.

  • Linha: <linha>
  • Ponto: <ponto, se houver>
  • Data/hora: <data e hora>
  • O que aconteceu: <relato>

  • Nome: <se preenchido>
  • Bairro: <se preenchido>
  ```
- **Variáveis públicas do build** (variáveis do repositório no GitHub, já repassadas em `.github/workflows/publicar.yml`; não são
  segredos, porque o número aparece no site):
  - `PUBLIC_WHATSAPP_MOBILIZACAO`: WhatsApp da equipe de Mobilização, com DDD (ex.: `21 9xxxx-xxxx`; o código lê só os dígitos
    e põe o 55). **Preenchida desde 23/12/2026 (decisão 6 do plano).** Vazia: o botão só diz "O canal direto da equipe de Mobilização entra em breve",
    sem mandar para outro lugar. Preenchida: o botão abre o WhatsApp da equipe com a mensagem pronta. Número com tamanho errado
    é ignorado (volta o aviso), para nunca gerar link quebrado. O 1746 saiu do site inteiro em 22/12/2026, por decisão do gabinete.
  - Para testar localmente: `PUBLIC_WHATSAPP_MOBILIZACAO=21999990000 npm --prefix site run build` (número fictício só no
    computador; nunca commitar um número de teste).
- Testes: `site/tests/mapa-denuncia.test.mjs`.

### C2: comboio, pós-pico, subsídio × desempenho e estudo de lotação
- **Comboio ao vivo:** aviso "Possível comboio" no cartão da linha (por sentido) e no Radar (só em linhas já listadas). Critério
  em `docs/METODOLOGIA-MAPA.md` ("Comboio"); código em `site/src/lib/mapa-comboio.js`.
- **Indício recorrente de comboio:** campo `comboio` por linha em `landing/linhas.json` (robô, `landing.py`), aviso no bloco
  "Tempo entre um ônibus e outro" da página da linha, no "Como costuma ser" do mapa e tabela em `/qualidade/`.
- **Faixa 9h–12h:** campo `intervalo_pos_pico` por linha; troca "Manhã | 9h às 12h | Tarde" na página da linha; comparativo
  "pico × pós-pico × contrato" (cidade e consórcio) em `/qualidade/`.
- **Subsídio × desempenho:** `landing/subsidio_desempenho.json` (último mês completo da apuração do subsídio: valor apurado,
  viagens sem pagamento, km rodado ÷ planejado, faixas até 60 min), com período, "dados até" e fonte.
  Aparece na página `/linha/<código>/` (bloco "Subsídio × desempenho") e em `/subsidio/` (tabela por linha). O arquivo só entra
  no build (não é baixado pelo navegador).
- **Lotação:** estudo interno em `docs/ESTUDO-LOTACAO.md` (comando `painel estudo-lotacao`). O componente está atrás da variável
  pública `PUBLIC_EXIBIR_LOTACAO` (repassada em `publicar.yml`; vazia ou `0` = desligado). Não ligar antes da validação.

### C3: resumo diário em off e histórico diário no D1
- **Resumo diário (em off, não publicado):** `python -m painel resumo-diario` (módulo `pipeline/src/painel/resumo_diario.py`)
  grava `dados/historico/resumos-diarios/AAAA-MM-DD.json` com as 10 melhores e as 10 piores linhas em quilometragem e em ar,
  o ar da cidade, as multas de transporte público dos últimos 7 dias com dado, os lacres sem baixa (ônibus diferentes e registros) e novos do último retrato, pico ×
  pós-pico × contrato, indícios de comboio e pontos positivos (contagens de linhas em 100%). Cada bloco traz período e fonte, e o
  arquivo avisa que a Prefeitura revisa os dados de 10 a 90 dias para trás. O fluxo "Atualizar dados" roda o comando depois de
  buscar os dados (passo "Resumo diário (em off)"; se falhar, só avisa). O arquivo não tem hora de geração: rodar de novo com os
  mesmos dados não muda nada e não gera commit. Testes: `pipeline/tests/test_resumo_diario.py`.
- **Histórico diário agregado no D1** (banco novo `painel-historico`, variável **`HISTORICO`** do Pages, tabelas em
  `infra/historico-diario.sql`; ganchos em `functions/_lib/historico-diario.js`):
  - `radar_diario`: por dia, hora e linha, o maior número de ônibus com sinal recente (até 3 min) e com sinal velho visto nos
    retratos do `/api/vivo` (no máximo uma amostra a cada 5 minutos por servidor, lida de uma cópia da resposta, sem atrasar o leitor);
  - `alertas_diario`: título e link públicos dos boletins de interdição do COR mostrados no dia;
  - `relatos_diario`: soma dos relatos por dia, linha e tipo (os relatos em si seguem valendo 1 hora no banco `RELATOS`).
  - Sem dado pessoal: nada de IP, hash de IP, posição, número de ordem do ônibus, placa ou texto livre. **Sem o binding, ou com o
    banco fora do ar, nada muda para o leitor** (os ganchos nunca lançam erro). Testes: `site/tests/funcoes/historico-diario.test.mjs`.
- **Comandos para segunda-feira (21/12/2026)**, na raiz do repositório, com a conta da Cloudflare do gabinete já logada no
  `wrangler` (`npx wrangler login`). Os três arquivos podem rodar de novo sem estragar nada (`IF NOT EXISTS`):

  ```bash
  # 1. Relatos (se o banco ainda não existir)
  npx wrangler d1 create painel-relatos
  npx wrangler d1 execute painel-relatos --remote --file infra/relatos.sql
  # 2. Contatos (se o banco ainda não existir)
  npx wrangler d1 create painel-contatos
  npx wrangler d1 execute painel-contatos --remote --file infra/contatos.sql
  # 3. Histórico diário (novo, Rodada C)
  npx wrangler d1 create painel-historico
  npx wrangler d1 execute painel-historico --remote --file infra/historico-diario.sql
  # Conferir as tabelas criadas
  npx wrangler d1 execute painel-historico --remote --command "SELECT name FROM sqlite_master WHERE type = 'table'"
  ```

  Depois, no painel do Cloudflare Pages (projeto do mapa), **Settings > Functions > D1 database bindings**, nos ambientes de
  produção e de prévia: `RELATOS` = `painel-relatos`, `CONTATOS` = `painel-contatos` e `HISTORICO` = `painel-historico`. O
  binding só vale a partir da próxima publicação.
- No computador, os ganchos são conferidos pelos testes com um D1 de mentira; o `wrangler pages dev` sem `HISTORICO` segue
  o caminho sem banco (nada é gravado). `npx wrangler d1 create` dá erro se o banco já existir: nesse caso, pule para o `execute`.

### Polimento da Rodada C (19/12/2026)

Ajustes de UX/UI pedidos na revisão da Rodada C, antes de publicar:

- **Foco (anel de teclado):** no mapa, o anel forte só aparece com `:focus-visible` (2 px, sem o halo de 5 px que dobrava a
  borda). Nos campos compostos (pílula com o `<input>` e o botão × dentro: busca do mapa, filtros das telas, busca das
  boas-vindas), o destaque fica **só na pílula** (`:focus-within`: borda azul + halo suave) e o `<input>` de dentro não desenha
  nada. Regras em `mapa-rodada5.css` ("Campos compostos").
- **Cartão da linha (`CartaoLinha.jsx`), nova ordem:** topo (LED, abas, contagem ao vivo) → **Ritmo da linha** (placar Previsto
  agora × Real registrado, interruptor dos previstos e "Como calculamos" recolhido) → **Avisos da linha** (título curto + uma
  frase + o método em letra menor; o "Possível comboio" entrou aqui) → ponto e linha do tempo → Qualidade e dados → Linhas
  parecidas → **Participação** ("Como tá a XXX?" + "Denuncie aqui!") → Cor no seu mapa → ações finais.
  O "Real registrado" é a mediana medida no GPS na mesma faixa de dia útil (6h–9h, 9h–12h, 15h–18h; `intervalo_tarde` passou a
  ir para o cartão do mapa). Fora dessas faixas o placar diz "Sem medição nesta hora".
- **Relatos: um voto por tipo.** Cada aparelho vota uma vez por tipo e por linha na janela do relato (1 hora): o chip fica
  marcado (`aria-pressed`, ✓) e um novo toque só avisa que o aviso já está na conta. No servidor, o mesmo código embaralhado do
  IP não grava de novo o mesmo tipo da mesma linha em 1 hora (antes eram 10 minutos). Sem banco, o aparelho também não duplica.
  "Outro..." é sempre o último chip e a grade completa termina em "Outro assunto: Denuncie aqui!".
- **"Denuncie aqui!"** virou rodapé do bloco de Participação e abre uma gaveta (`<dialog>` nativo: Esc fecha, foco preso; no
  celular sobe do rodapé). Canais iguais aos do C1.
- **Páginas "Sobre" na moldura da landing:** Como calculamos, Sobre os dados, Privacidade e Termos usam
  `layouts/LeituraLanding.astro` (barra do topo e rodapé da landing, sem a lateral do painel). Os links da landing e da página
  da linha que levam ao painel dizem "no Painel de dados".
- **Identidade 2027 (revisão com a skill `/pd-brandbook-id-com`):** `mapa.png` e `painel.png` passaram a usar o rótulo da marca
  unificada ("Mapa de Transportes do Rio"); saiu o `alternateName` "Painel de Transportes do Rio" dos dados estruturados; o
  quadro forte do relatório é azul escuro `#003A5D`; o cartão de Stories diz "Veja a linha completa". Na barra do topo da
  landing, entre 600 e 899 px, o nome fica só para leitores de tela (antes invadia "Nossa Plataforma"). Fontes seguem Archivo +
  Source Sans 3 (decisão de 17/12/2026); `--verde-guia` segue `#51CE00` no site (ver pendência abaixo).
- **Resumo diário:** as infrações mais comuns trazem a descrição e a norma oficiais (`dados/referencia/infracoes.json`), e o
  resumo ganhou os blocos `iqt` (último trimestre, média ponderada pela km, 5 maiores e 5 menores notas) e `subsidio` (último
  mês fechado: valor apurado, viagens e viagens não pagas da cidade).
- **Pendência de marca:** a skill de 2027 diz que o verde oficial é `#53AE4C` e que o verde só aparece em peças da Comissão de
  Assuntos Urbanos. O site usa `--verde-guia: #51CE00` (decisão de 18/12/2026) nos selos "Com ar"/"Elevador" e no ✓ das
  boas-vindas. Fica como está até o gabinete decidir.

### Ajustes finos de UX/UI (19/12/2026)

- **Desmarcar o voto:** em "Como tá a XXX?", o 2º toque no chip marcado desfaz o voto e tira 1 da conta. Sem banco, sai da lista do
  aparelho. Com o D1 `RELATOS`, o navegador manda `DELETE /api/relatos-linha` com `{ linha, tipo }`, e o servidor apaga só o relato
  mais recente desse tipo e dessa linha feito pelo mesmo código embaralhado do IP na última hora, tirando 1 também da soma do dia em
  `relatos_diario` (nunca abaixo de zero). Se a rede ou o banco falharem, o chip continua marcado e o voto na conta (nada de desmarcar
  só na tela). Se o servidor já tinha o voto daquele código de IP (`repetido`), desmarcar não apaga nada, para não tirar o voto de
  outra pessoa da mesma rede. O código do IP muda à meia-noite: um voto das 23h50 desfeito às 0h05 sai do aparelho, mas fica no
  servidor até expirar. "Avisar quem espera" do roubo/furto não alterna.
- **Traçado em laranja e amarelo:** o contorno forte (marinho no claro) virou um fio de 1,5 px de cada lado do núcleo (antes 3,5 a
  4,25 px), e, com cor pessoal, o brilho por baixo é da própria cor, mais estreito e fraco (antes, o brilho ciano largo do tema).
  Ajuste em `components/ilhas/mapa-estilo.js` (camadas `trac-brilho` e `trac-contorno`).
- **Pontos da linha em prévia curta** (revisto no mesmo dia: a versão toda recolhida escondia demais): a linha do tempo já abre
  visível, com os 6 primeiros pontos (e os ônibus desse trecho), uma linha de continuação ("42 pontos até o ponto final · 5 ônibus
  neste trecho") e o ponto final. "Ver todos os N pontos" amplia a lista inteira e "Mostrar menos" volta à prévia
  (`previaDaLinhaDoTempo` em `lib/mapa-linha.js`). Linha com até 7 pontos aparece inteira, sem botão. "Qual é o seu ponto nesta
  linha?" fica acima, sempre à mão.
- **Placar "Ritmo da linha":** agora é Previsto agora (quadro oficial: "a cada X min" + tempo de viagem previsto no GTFS, ou
  "Sem quadro agora") × No GPS agora (ônibus com sinal neste sentido, com "contra N previstos na faixa" e o horário da faixa). O histórico de dias úteis da
  faixa vira uma linha curta abaixo, só quando existe (dia útil, das 6h às 12h ou das 15h às 18h, com medição). Fora disso, nada de
  quadro "Sem medição nesta hora".
- **Faixa de status ao vivo:** "1 ônibus com sinal neste sentido" numa linha, com o número dentro da frase, e "Atualizado há 37 s"
  embaixo, em texto secundário; o "há 37 s" não quebra.
- **Caixa "Avisos da linha":** só para alerta real (trecho sem ônibus com 50% ou mais do trajeto, frota abaixo do normal, sem sinal
  com quadro ativo, possível comboio) ou aviso vigente do COR. O espaço entre ônibus menor que 50% é fato neutro e não abre a caixa
  (`alertasDoCartao` em `lib/mapa-alertas.js`); o Radar continua com a lista inteira.

### Feed de Denúncias: base pronta e DESLIGADA (decidir na segunda, 21/12/2026)

O que já está no código (sem nada visível no site enquanto as duas flags estiverem desligadas):

- `infra/denuncias.sql`: tabela `denuncias` com `status` `pendente | aprovada | rejeitada` (começa sempre em `pendente`),
  `nome_original` (privado) e `nome_exibicao` (público, "Maria Clara" → "M* C*"), `texto`, `midia_chave`/`midia_tipo` (referência
  no R2), `consente_publicar` (obrigatório) e `autoriza_contato` + `contato` (caixa separada, privada). Sem IP, sem cartão, sem
  localização da pessoa.
- `site/src/lib/denuncias-feed.js`: `mascararNome`, `validarDenuncia` (texto de 10 a 1000 caracteres, sem telefone ou e-mail no
  texto, consentimento obrigatório, contato só com a autorização marcada, mídia só JPEG/PNG/WebP/MP4 até 15 MB com chave
  `denuncias/<id>.<ext>`) e `paraOFeed` (só aprovadas, sem nome original nem contato). Testes em `site/tests/denuncias-feed.test.mjs`.
- `functions/api/denuncias.js` + `functions/_lib/denuncias.js`: `GET /api/denuncias?linha=474` (até 20 aprovadas) e
  `POST /api/denuncias` (grava como `pendente`; até 5 por pessoa por dia, pelo código embaralhado do IP, que não vai para a
  tabela e exige o segredo `IP_HASH_SECRET`). Sem `EXIBIR_FEED_DENUNCIAS=1` no servidor: **404**. Sem o banco: **503**.
- `FeedDenuncias.jsx`: lista das aprovadas dentro da gaveta "Denuncie aqui!", só baixada com `PUBLIC_EXIBIR_FEED_DENUNCIAS=1`.

**Contrato de upload (a fazer quando o bucket existir):** o navegador pede `POST /api/denuncias/midia` com tipo e tamanho; a
Function valida (`MIDIAS_ACEITAS`, `MIDIA_MAX_BYTES`), gera a chave `denuncias/<uuid>.<ext>` e grava no R2 `MIDIAS_DENUNCIAS` (corpo
da requisição, sem URL pública); a denúncia leva só a chave. A mídia só é servida (por uma rota que confere `status = 'aprovada'`)
depois da aprovação. Denúncia rejeitada é apagada com a mídia em até 30 dias. O formulário de envio entra junto com essa rota:
até lá, nenhum formulário aparece em produção.

**Moderação (equipe, direto no banco):**

```powershell
npx wrangler d1 execute painel-denuncias --remote --command "SELECT id, linha, texto, nome_original, autoriza_contato, contato, criado_em FROM denuncias WHERE status = 'pendente' ORDER BY criado_em"
npx wrangler d1 execute painel-denuncias --remote --command "UPDATE denuncias SET status = 'aprovada', moderado_em = unixepoch() * 1000 WHERE id = 123"
npx wrangler d1 execute painel-denuncias --remote --command "UPDATE denuncias SET status = 'rejeitada', motivo_moderacao = 'foto com rosto', moderado_em = unixepoch() * 1000 WHERE id = 124"
```

**Para ligar na segunda (Cloudflare + GitHub):**

1. `npx wrangler d1 create painel-denuncias` e `npx wrangler d1 execute painel-denuncias --remote --file infra/denuncias.sql`.
2. `npx wrangler r2 bucket create painel-midias-denuncias` (só quando a rota de upload existir).
3. Cloudflare Pages > Settings > Functions > Bindings (produção e prévia): D1 `DENUNCIAS` = `painel-denuncias` e, depois, R2
   `MIDIAS_DENUNCIAS` = `painel-midias-denuncias`.
4. Cloudflare Pages > Settings > Environment variables: `EXIBIR_FEED_DENUNCIAS` = `1` (liga a API).
5. GitHub > Settings > Variables > Actions: `PUBLIC_EXIBIR_FEED_DENUNCIAS` = `1` (liga o feed no site, no próximo build).
6. Antes: revisão jurídica do texto de consentimento e da política de privacidade (a denúncia guarda nome e, se autorizado,
   contato).

### Envio da Rodada C para a main (19/12/2026)

Merge sem conflito (avanço direto da `main` de 0234907 para 8daf898). Antes: sem arquivos das fontes pagas, segredos ou dados locais;
`PUBLIC_EXIBIR_LOTACAO` e `PUBLIC_EXIBIR_FEED_DENUNCIAS` seguem desligadas (não existem nas variáveis do GitHub). Depois: checagem
de tipos sem erros, 578 testes rápidos, 174 do robô, ruff, build e 51.775 links; fluxos Publicar na Cloudflare Pages e Verificar
verdes. Falta ativar na Cloudflare (segunda-feira): coletor-vivo e os D1 `RELATOS`, `CONTATOS` e `HISTORICO` (e `DENUNCIAS`, se o
feed for ligado), seguindo os passos das seções acima.

### Dossiê numérico da Etapa 1B (19/12/2026, branch `etapa-1b-dossie`, só no computador)

Material interno para o Relatório de achados para a imprensa e a Nota Técnica; **não vai para o site nem para o GitHub**.
Comando (dentro de `pipeline/`): `python -m painel dossie` regrava `dados-sensiveis/etapa-1b/dossie-imprensa.md`, `.json` e
`insumos-nota-tecnica.md`. Essa subpasta está no `.gitignore` (só ela: `dados-sensiveis/frota/` continua rastreada e publicada),
para a pauta de janeiro nunca subir com o repositório ainda público. As contas vêm do histórico (as mesmas da landing,
`painel.landing`). A região de cada linha sai do GTFS mais novo da SMTR no BigQuery (`rj-smtr.gtfs.*`, filtrado por
`feed_start_date`, a mesma escolha do `preparar-mapa`; cópia em `.cache/gtfs-bigquery.zip`, ~205 MB faturados para montar,
reaproveitada enquanto for a versão mais nova; o ZIP antigo só como reserva), com cada ponto no bairro oficial e a linha na
região da maioria dos pontos (Zona Norte inclui a Grande Tijuca, AP 2.2). O cruzamento Jaé × GPS fica guardado em
`.cache/etapa-1b/` (fora do Git); `--cruzamento` relê o BigQuery (`consultas_estudo/jae_gps_cruzamento.sql` e
`jae_gps_sistema_rio.sql`, ~11,5 GB processados para 14 dias; só contagens, o id do veículo fica dentro do `COUNT(DISTINCT)`).
As linhas do Sistema Rio mandam GPS para as tabelas cittati, conecta do Sistema Rio e maxtrack, não para conecta/zirix do SPPO:
qualquer cruzamento com GPS precisa das cinco. No Jaé, elas aparecem com e sem o "R" final (809R e 809): o dossiê soma os dois.
Código em `pipeline/src/painel/dossie.py`, testes em `pipeline/tests/test_dossie.py`.

### Ajustes da reunião de 22/12/2026 (branch `ajustes-22-12`)

- **Identidade num arquivo só:** `site/src/lib/identidade.js` guarda o nome do projeto, o nome curto do app, a assinatura e o
  Instagram do Pedro. Quando a enquete definir o nome, trocar ali (e em `site/public/sw.js`, que não passa pelo build; o teste
  `site/tests/identidade-unica.test.mjs` avisa se os dois ficarem diferentes).
- **Barra do topo (landing, mapa e painel):** primeiro o nome do projeto, que leva a `/` e guarda o lugar da logo do projeto;
  depois a logo do Pedro em 20 px, com link para o Instagram (`components/marca/LogoPedro.astro`, usado também nos rodapés). Saiu
  "Nossa Plataforma". No celular a landing mostra só o nome; a logo do Pedro fica acima de "Como está a sua linha?" e no rodapé.
  No mapa do celular, que não tem barra, o caminho é "Página inicial", no Menu.
- **Assinatura aprovada:** "Idealizado pelo mandato do vereador Pedro Duarte, presidente da Comissão de Assuntos Urbanos". A
  Comissão aparece só nesse texto, como cargo do Pedro; a logo dela saiu do site, do relatório, do cartão de Stories e das imagens
  de compartilhar. No lugar, o rodapé recebe a **logo da Câmara do Rio**, menor que a do Pedro. Entrou em 23/12/2026
  no rodapé da landing (`components/marca/LogoCamara.astro`, imagem em `src/assets/marca/CMRJ_BRANCA.webp`, reduzida do PNG do
  gabinete). Só há a versão branca: o rodapé do painel, claro no modo claro, espera a versão escura.
- **Slogan aprovado:** "De olho no transporte", guardado em `identidade.js` (`SLOGAN`) e ainda fora das telas. Entra na barra do
  topo, no formato `Logo | Slogan`, junto com a logo do projeto; até lá, a barra não muda.
- **Rodapé da landing:** "Mais do painel" virou "Navegar" e "Painel completo" virou "Painel de dados", como na barra.
- **1746:** nenhuma referência nas telas. O aviso de roubo e furto continua com o 190 e a Delegacia Online.

## Nome, logo e ajustes do mapa (23/12/2026)

- **Nome:** "No Ponto Rio" em todo o site, por `site/src/lib/identidade.js`. O endereço continua `mapatransportes.com` até a compra
  de `noponto.rio`. As seções acima, mais antigas, citam o nome da época.
- **Logo provisória:** `site/src/lib/logo-no-ponto.js` guarda as curvas; `components/marca/LogoNoPonto.astro` põe na barra do topo
  (marinho no claro, branca no escuro) e o build gera `/marca/no-ponto-rio-fundo-claro.svg` e `/marca/no-ponto-rio-fundo-escuro.svg`.
  Ao receber o arquivo da Comunicação, troque a caixa, as letras e o ponto nesse arquivo.
- **Mouse nas logos:** crescem 3% e um brilho passa uma vez só dentro das letras (`.logo-brilho`, máscara com o próprio SVG), sem
  caixa atrás. Teclado: anel de foco padrão. Com "reduzir movimento", nada se mexe.
- **Slogan na barra (em teste):** "De olho no transporte" ao lado da logo (`SloganBarra.astro`), no lugar da logo do Pedro, que
  segue acima de "Como está a sua linha?" e no rodapé. Na página inicial: uma linha a partir de 600 px, duas linhas de 12 px de 340 a
  599 px e fora abaixo de 340 px. No mapa: uma linha a partir de 768 px (no celular o mapa não tem barra). No painel: uma linha acima
  de 960 px e, de 744 a 960 px, a logo volta à barra com o slogan em duas linhas; de 360 a 743 px fica só a logo (38 px de altura, área de toque de 44 px) antes das abas.
- **Ícone do site e do app (provisório):** o pino do "O" de RIO, branco com miolo ciano, em quadrado marinho `#0E2C4F` (`iconeSvg` em
  `logo-no-ponto.js`). Substitui o ícone "PD". Gera favicon SVG e ICO (16, 32 e 48 px), Apple e os maskable de 192 e 512 px. As páginas pedem
  os favicons com `?v=noponto`; ao trocar o ícone outra vez, mude esse texto em `CabecaComum.astro` e em `site.webmanifest.ts`.
- **Logo horizontal e logo do Pedro na base da abertura (29/12/2026):** a barra do topo da landing usa a logo do projeto em uma linha, com as palavras juntas
  (`<LogoNoPonto horizontal />`, as mesmas curvas reposicionadas em `lib/logo-no-ponto.js`), com altura por faixa de largura em
  `landing.css`; ali o slogan só aparece a partir de 768 px. O mapa e o painel seguem com a logo em três linhas. A logo do Pedro saiu de
  cima de "Como está a sua linha?" e fica abaixo de "Ver a lista com todas as linhas"; o bloco da pergunta subiu.
- **Vinheta de abertura (29/12/2026):** só na página inicial (`components/abertura/`), 3,5 s, uma vez por sessão do navegador; pula com
  toque, clique, Esc ou Tab e não aparece com "reduzir movimento", em 2G/3G, com economia de dados nem nos links antigos `/?linha=`.
  Para rever: aba anônima. A logo horizontal (25 px) vale para a landing, o mapa e o painel (no painel, 20 px no celular e sem
  slogan abaixo de 1000 px).
- **Hierarquia das marcas nas peças geradas:** No Ponto Rio é a marca do produto; a logo do Pedro Duarte é a assinatura do mandato; o Diário do
  Rio fica só onde já estava combinado; sem logo da Comissão. Vale para as imagens de compartilhar, o Stories, o relatório executivo, as
  boas-vindas e o Menu do mapa e o rodapé do painel. A Poppins saiu do site: o nome é sempre a logo em curvas.
- **Busca do mapa:** junta as linhas do painel (`landing/indice.json`) com a lista do mapa (`mapa/lista-linhas.json`). O BRT, os
  frescões e o VLT só estão na segunda, e por isso não apareciam. "BRT" lista todas as linhas do BRT. O Radar segue só com a primeira.
- **"Como costuma ser":** uma faixa por vez (6h–9h), com alternador para 9h–12h só quando há medição.
- **Duração do trajeto:** auditada no GTFS. É a chegada no último ponto menos a saída do primeiro, em um sentido só. Na 798, dia
  útil às 10h: 70 min na ida (Terminal Deodoro, 76 pontos, 33,8 km). Ida e volta nunca são somadas. A média de todas as linhas fica
  entre 14,5 e 30 km/h (90% dos 776 sentidos conferidos), sem nenhum caso fora de 9 a 45 km/h.

## Cumprimento nos picos (24/12/2026)

- **Onde aparece:** `/subsidio/#pico`. Dias úteis, 6h–9h e 15h–18h, por consórcio e no total.
- **Conta:** km rodado ÷ km planejado, somando antes de dividir, sem limitar cada faixa ao previsto. O ranking de linhas limita, por isso
  os números não são comparáveis com os dele.
- **Período do cartão:** meses completos do ano mais recente. Em janeiro, continua o ano anterior até o mês fechar.
- **Robô:** `subsidio_pico_servico_dia`, um arquivo por dia desde 01/10/2024, relendo 60 dias por rodada (cerca de 0,02 GB). Os picos só
  existem como faixa própria desde 01/11/2024. O arquivo guarda todos os tipos de dia; o painel usa só "Dia Útil".
- **Glosa por tecnologia:** saiu de `subsidio/linhas.json`, `subsidio/mensal_valor.json` e `landing/subsidio_desempenho.json`. Continua no
  histórico (`subsidio_valor_servico_dia`), que tem valores de janeiro a março de 2025 e zero no resto.
- **Faixas abaixo de 60% (24/12/2026):** a conta passou de "60% ou menos" para "menos de 60%", o corte da tabela de penalidades da SMTR.
  O campo virou `faixas_pof_abaixo_60` e todo o histórico de `subsidio_operacao_servico_dia` foi relido. Seções acima citam a regra antiga.

## Segurança das APIs e passos de 28/12/2026

Correções de 24/12/2026 nas rotas `/api/*` (`functions/`). Testes em `site/tests/funcoes/` (`relatos`, `caminho-pe`, `cabecalhos`),
`site/tests/acoes.test.mjs` e `site/tests/denuncias-feed.test.mjs`.

| Rota | O que mudou |
|---|---|
| `/api/relatos-linha` | O limite conta **tentativas** (tabela `relatos_tentativas`), não relatos: criar e apagar em sequência não devolve a vez. São 10 envios e 10 desfeitos por hora |
| `/api/caminho-pe` | 20 pedidos por minuto por IP que precisem ir ao serviço de rotas (429 com `Retry-After`; o mapa mostra a linha reta). Só aceita a cidade do Rio (400 fora dela). Rota guardada por 1 dia e falha por 1 minuto |
| `/api/contato` | Sem `TURNSTILE_SECRET`, o site publicado e as prévias recusam o cadastro (503) |
| Relatos e denúncias | O código do IP usa HMAC com o segredo `IP_HASH_SECRET`. Sem ele, o site publicado e as prévias recusam o envio (503) |
| Todas | Cabeçalhos de segurança por `functions/api/_middleware.js`, porque `_headers` não vale para Functions. Sem `Cache-Control` próprio, ou em envio, `no-store` |

Ambiente local é só `localhost`, `127.0.0.1`, `[::1]`, `*.localhost` e `*.test`. Os endereços `*.pages.dev` contam como produção.

### Segredos obrigatórios na Cloudflare

Workers & Pages → projeto `painel-transportes-rio` → Settings → Variables and Secrets, tipo **Secret**, em **Production** e em **Preview**:

| Segredo | Para quê | Se faltar |
|---|---|---|
| `TURNSTILE_SECRET` | Chave secreta do widget do Turnstile. O nome é este mesmo, **sem `_KEY`** | O formulário recusa todos os cadastros |
| `IP_HASH_SECRET` (novo) | Embaralhar o IP em relatos e denúncias | Relatos ficam só no aparelho; denúncias são recusadas |

- **Confira os dois antes de publicar esta versão.** Segredo novo só vale na publicação seguinte.
- `IP_HASH_SECRET` é um texto aleatório de 32 bytes, gerado na hora por quem administra a conta (por exemplo, com
  `openssl rand -hex 32`) e colado direto no painel. Não vai para o Git, e-mail nem chat. Trocar o segredo zera os limites em curso, sem outro efeito.
- Já usados e sem mudança: os segredos da planilha (`GOOGLE_SA_EMAIL`, `GOOGLE_SA_CHAVE` e `SHEETS_ID`), se ela for um dos destinos.

### Regra de limite no WAF

Security → WAF → Rate limiting rules. É a segunda trava; os limites por rota do código valem em qualquer plano. O plano que conta é o do
**domínio**, não o Workers Paid. Filtrar por método (POST) exige o plano Business, então a regra usa só o caminho.

**Plano gratuito (uma regra):** contar por IP, **30 pedidos em 10 segundos**, ação **Block** por 10 segundos.

```
(http.request.uri.path in {"/api/contato" "/api/relatos-linha" "/api/denuncias" "/api/caminho-pe" "/api/enderecos"})
```

**Plano Pro (duas regras):**

| Regra | Caminhos | Limite por IP | Bloqueio |
|---|---|---|---|
| Envios | `/api/contato`, `/api/relatos-linha`, `/api/denuncias` | 30 em 1 minuto | 10 minutos |
| Consultas | `/api/caminho-pe`, `/api/enderecos` | 60 em 1 minuto | 1 minuto |

A regra de envios também conta as **leituras** de relatos, feitas ao abrir o cartão de uma linha; por isso não use menos de 30. Use sempre
**Block**: o desafio com página quebra o mapa. Muitos celulares dividem o mesmo IP da operadora: veja os bloqueios em Security → Events nas
primeiras 48 horas e aumente o limite se barrar gente de verdade.

### Ordem para segunda-feira (28/12/2026)

1. No Turnstile, incluir `noponto.rio` e `www.noponto.rio` no widget **antes** da troca do domínio (o servidor também confere o domínio).
2. Conferir `TURNSTILE_SECRET` e criar `IP_HASH_SECRET`, em produção e em prévia.
3. Rodar `npx wrangler d1 execute painel-relatos --remote --file infra/relatos.sql` antes de ligar o binding `RELATOS` (cria a tabela
   `relatos_tentativas`; pode rodar de novo sem estragar nada). Se o binding já estiver ligado, rodar antes de publicar.
4. Publicar e cadastrar a regra do WAF.
5. Conferir: um cadastro de teste no formulário, um relato e o caminho a pé no mapa; e, no terminal, `curl -sI` não serve para as rotas que só
   aceitam GET: use `curl -s -D - -o /dev/null https://noponto.rio/api/estilo?tema=claro` e procure `x-content-type-options: nosniff`.

Fica para depois do lançamento: trocar o `unsafe-inline` da CSP por hashes.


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
  No plano gratuito não há regra de limite de taxa útil no WAF; em plano pago, somar uma regra em `/api/contato`.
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
  `TURNSTILE_SECRET`: com ela, a função recusa (403) qualquer envio sem token válido. Ligue as duas juntas.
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
  numa linha; o texto longo (código do veículo e 1746, alertas, "Sobre este número") fica em `<details>`.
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
Traçado das minhas linhas) e "Aparência": Mapa 2D/3D, Ônibus Simples/Detalhado, Tema Auto/Claro/Escuro. As escolhas ficam só no
aparelho (`localStorage`, chave `mapa-opcoes`; o tema usa a mesma chave `painel-tema` do botão da barra, então os dois andam juntos).
- 3D: inclinação de 45° e prédios em volume (camada `building` do OpenFreeMap) só em aparelho com mais de 2 GB / 2 núcleos e sem
  "reduzir movimento"; senão só inclina (ou, com "reduzir movimento", inclina sem animação e sem prédios).
- Ônibus "Detalhado" é a pílula de antes (selo + ícone + número + seta presa) e continua sendo o padrão; "Simples" é uma cápsula
  na cor da linha só com o número.
- "Só as minhas linhas" e "Traçado das minhas linhas" usam as linhas com ★ (favoritas, guardadas no aparelho).

**Menu rápido.** Botão "Menu" ao lado da busca: calculadora "Quanto você gasta de passagem" (100% local) e atalhos (todas as linhas,
rankings IQT, bairros, BRT, sobre os dados, privacidade). Tarifas em `src/lib/mapa-tarifas.js`, com fonte: ônibus, BRT e VLT
R$ 5,00 desde 4/1/2026 (Diário do Transporte, 30/12/2025); MetrôRio R$ 7,90 (Brasil de Fato, 12/01/2026, pode ter mudado). **Trem e barcas
ficam em branco**: não conseguimos conferir o valor, e a regra do projeto é não inventar números. A integração do Jaé (uma tarifa a
cada 4 viagens municipais no dia) vem de reportagem de 20/08/2026; **o gabinete deve conferir tarifas e regra no site oficial do Jaé / Prefeitura**.

**Recursos novos.** Seguir este ônibus (câmera acompanha a cada retrato de 30 s; solta ao arrastar o mapa; `mapa-seguir.js`);
Isolar esta linha (com linha escolhida, os outros ônibus saem; o botão os mostra esmaecidos); setas de sentido ao longo do traçado
escolhido; WhatsApp com texto pronto (linha, nota IQT e ar-condicionado só se existirem, e o link) na linha e no ponto; Painel de Ponto
em tela cheia (marinho `#0E2C4F` + amarelo `#FFDA00`, pontos que faltam e metros, sem minutos).

**Testes.** `tests/mapa-rodada-final.test.mjs` (Node) e novos testes em `tests-e2e/mapa.test.mjs`.

## Pré-lançamento: auditoria de 20 itens (09/12/2026, branch `mapa-ao-vivo`)

Auditoria completa antes do merge na `main`. O que mudou e como conferir (testes em `site/tests/pre-lancamento.test.mjs`,
que lê o `site/dist`; verificador de links em `npm --prefix site run links`).

**Páginas novas.** `/privacidade/` (Política de Privacidade) e `/termos/` (Termos de Uso), nas abas "Entenda os dados", no rodapé
do painel, no rodapé da landing e das páginas de linha e no "Menu" do mapa. São **rascunho**: a assessoria jurídica precisa revisar
(CLAUDE.md). A política lista exatamente o que o código faz: cadastro (nome, WhatsApp, e-mail opcional, data/hora, origem, linha vista,
versão do consentimento), IP só como hash por até 1 h, `localStorage` (chaves `painel-tema`, `painel:lateral`, `mapa-opcoes`,
`painel-mapa-lugares`, `painel-mapa-favoritas`), GPS só no aparelho, nenhum cookie.
- **Canal de exclusão (LGPD):** em 04/12/2026 o gabinete pediu para não escrever o e-mail no site. Por isso o contato só aparece se a
  variável `PUBLIC_CONTATO_LGPD` (e-mail ou endereço de página) estiver definida no build (`lib/contato-lgpd.ts`); sem ela a página manda
  procurar o Gabinete pelos canais oficiais. **O gabinete precisa escolher o canal público antes de publicar.**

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
2. Security → WAF → **Rate limiting rule**: `URI Path equals /api/contato`, método POST, 5 requisições por 10 s por IP, ação "Block"
   por 1 h (o plano gratuito permite 1 regra; o código já limita 8/h por IP como segunda barreira).
3. Turnstile: criar o widget, guardar a chave pública em `PUBLIC_TURNSTILE_SITEKEY` (variável) e a secreta em `TURNSTILE_SECRET`
   (segredo do Pages). Ligar as duas juntas.
4. Web Analytics: Analytics & Logs → Web Analytics → adicionar o site → copiar o token para a variável `PUBLIC_CF_ANALYTICS_TOKEN`.
5. Security → Bots → "Bot Fight Mode" ligado (grátis).

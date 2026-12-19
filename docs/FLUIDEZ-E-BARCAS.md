# Fluidez do Mapa & GPS das Barcas (AIS)

Frente aberta em 18/12/2026 (branch `etapa-1`, só local). Origem: `plano-fluidez-mapa-ao-vivo.md` (auditoria de 17/12/2026,
comparação com o PartiuRio) e o guia de replicação do barcas.rio (coletor AIS). Este arquivo guarda o que foi feito, como foi
medido, o contrato das Barcas ao vivo e a decisão de infraestrutura que falta tomar.

## Decisões de 18/12/2026

- **Bloco B, Etapa 3 (ônibus, BRT e VLT): Opção A.** Cloudflare Workers Paid + Durable Object, no Worker `coletor-vivo/`. Zera a
  espera pela Prefeitura, mantém o `ant` sempre preenchido e deixa a API pronta para o site e para futuros aplicativos. O
  `/api/vivo` lê o DO quando o binding existe e cai sozinho no fluxo antigo quando não existe. Ativação em `docs/OPERACAO.md`.
- **Coletor AIS das Barcas: só depois do lançamento (13/01/2027).** A camada e o `/api/barcas` ficam prontos e desligados
  (sem as variáveis do Upstash, nada de barca no mapa).
- A recomendação abaixo (seção "Decisão de infraestrutura") foi seguida na parte dos ônibus; a das Barcas espera o pós-lançamento.

## Etapa 3: coletor contínuo em Durable Object (feito em 18/12/2026, ativação pendente)

- **Onde:** Worker `coletor-vivo/` (`src/index.js`, classe `ColetorVivo`, `wrangler.toml` próprio) e o ciclo puro em
  `functions/_lib/coletor-vivo.js` (reaproveita `consultarVivo`, `anexarAnteriores`, `ehQuedaAnormal` e `bomRetido` de
  `functions/_lib/vivo.js`, e por eles `gtfsrt.js`).
- **Ciclo:** `alarm()` a cada 9 s busca ônibus, BRT e VLT; numa falha da Prefeitura ou queda abaixo de 40% serve o último bom
  (`oscilou`); numa leitura boa anexa o `ant` (posição anterior real de quem andou) e guarda o texto JSON pronto na memória. O
  próximo alarme é marcado sempre, mesmo se o ciclo falhar; o cron do Worker (a cada minuto) só confere se o alarme existe.
- **Reinício:** o último bom, a memória do `ant` e a lista de rotas vão para o armazenamento do objeto (SQLite) a cada minuto;
  ao acordar, ele já serve o bom guardado e o 1º ciclo sai com `ant`.
- **Leitura:** `GET /retrato` só pelo binding (`workers_dev = false`). Responde 503 sem retrato bom de até 60 s.
- **`/api/vivo`** (`functions/_lib/vivo-do.js`): com o binding `COLETOR_VIVO`, pede o retrato ao objeto (limite de 1,5 s) e
  guarda uma cópia na borda por 4 s (`X-Vivo-Cache: DO` ou `DO-HIT`). Sem binding, objeto lento, com erro ou retrato velho:
  devolve `null` e o fluxo antigo (`responderVivo`) atende, sem erro.
- **Etapa 4:** gancho `prepararParaOMapa(corpo)` no ciclo, hoje sem mudança, para casar veículos com o traçado no servidor
  quando for a hora (sem gastar CPU antes).
- **Medido local (18/12/2026):** TTFB do `/api/vivo` de 10 a 60 ms lendo do objeto; `ant` com 2.497 de 3.053 veículos a partir
  do 2º ciclo. O retrato com `ant` cheio pesa mais (207 KB abertos contra 131 KB): a Etapa 5 (só a área da tela) resolve.

## Divisão em blocos

**Bloco A: código, sem infraestrutura nova (feito em 18/12/2026)**
- Etapa 1 da fluidez: fonte animada `v-anim`, separada da fonte agrupada `v-cidade`, pílulas escolhidas em JS e cadência pelo zoom.
- Etapa 2 da fluidez: o redesenho do mapa grava cada fonte só quando o dado dela muda.
- Camada das Barcas ao vivo pronta no mapa, lendo `/api/barcas`. Sem sinal, ela não mostra nada e o tracejado continua sozinho.

**Bloco B: depende de provisionar infraestrutura ou chave (decisão do gabinete)**
- Etapa 3 da fluidez: coletor contínuo com estado. Acaba com a espera pela Prefeitura (MISS) e com o `ant` vazio na abertura.
- Coletor AIS das Barcas, com chave nova do AISStream digitada só no painel do serviço.
- Etapas 4 a 6 da fluidez: projeção para frente (`ahead`), envio só da área da tela (`bbox` e clusters no servidor) e push por SSE
  ou WebSocket.

## O que mudou no código (Bloco A)

### Etapa 1: duas fontes de ônibus, cada uma na sua faixa de zoom
- `v-cidade` (com agrupamento) aparece só até o zoom 13 (`ZOOM_ANIMADA`, em `mapa-estilo.js`). Ela recebe `setData` só quando chega
  retrato novo ou muda um filtro, e **nunca** dentro do `requestAnimationFrame`.
- `v-anim` (sem agrupamento) aparece do zoom 13 para cima. Leva só os veículos da tela mais 15% de margem
  (`components/ilhas/mapa-fonte-animada.js`). O movimento suave escreve só nela. Parado, ela acompanha a câmera: reescreve no
  máximo a cada 250 ms enquanto o mapa é arrastado e de novo quando ele para.
- As camadas `v-seta-g` e `v-rotulo` (seta presa e pílula) passaram para a `v-anim`. Os nomes ficaram, e por isso clique, toque,
  hover, destaque, "Seguir este ônibus", modo Realista e troca de tema seguem iguais. A `v-anim` entrou na lista de alvos do toque
  (`mapa-toque.js`).
- Quem mostra pílula é decidido em JS a cada ~400 ms (`lib/mapa-pilulas.js`, `escolherPilulas`). O código projeta os veículos da
  tela, ordena pela prioridade `ps` (favoritas, depois o 1º ônibus de cada linha) e corta quem se sobrepõe. Cada feição leva
  `pill: 1|0`. A camada da pílula ignora a colisão do MapLibre (`icon-allow-overlap` e `icon-ignore-placement`) e filtra por
  `pill`. No modo Realista o filtro sai e todas as pílulas aparecem, como antes.
- A cadência segue o zoom (`intervaloDoQuadro`): metros por pixel ÷ 12 m/s, entre 33 e 200 ms. Com mais de 150 veículos na tela o
  intervalo fica em pelo menos 80 ms, e com mais de 1.500 a animação desliga. O controle de fluidez antigo, que espaça os quadros
  num aparelho fraco, continua por cima. "Reduzir movimento" e aba oculta continuam parando a animação.

### Etapa 2: `setData` só na fonte que mudou
- `usarEstadoNoMapa` (`MapaVivo.jsx`) usa o gravador de `lib/mapa-fontes.js`. Cada fonte lembra as dependências da última gravação,
  comparadas por identidade. A lembrança é presa ao objeto da fonte, então na troca de tema tudo é regravado uma vez.
- Trilhos, traçado, pontos, bairro, perto, frente, radar, congestionamentos e "traçado das minhas linhas" só são regravados quando
  o dado deles muda. O traçado das favoritas é comparado pelo conteúdo, porque o objeto é refeito a cada retrato.
- Um retrato novo com o mapa parado grava só `v-cidade` e `v-anim`, mais `v-dest` (destaque) quando há ônibus selecionado ou sob o
  mouse. `v-linha` só é gravada com uma linha escolhida, ou uma vez ao esvaziar.

## Medição antes × depois (seção 4 do plano)

Script `medir-fluidez.mjs`, guardado no scratchpad da sessão e recriável a partir desta descrição. O teste roda em Chrome headless
com a GPU do PC do gabinete (AMD RX 580, ANGLE/D3D11), janela de 1280×800, em `/mapa/` no zoom 14 no Centro (-43,178; -22,9035),
contra o build servido pelo wrangler na 8788. São 10 s parado e 10 s arrastando em círculo, e depois 27 s parado para pegar dois
retratos. Cada setup teve 2 rodadas (A e B).

| Métrica | Antes (A / B) | Depois (A / B) |
|---|---|---|
| FPS médio, parado | 123,3 / 36,7 | 171,7 / 173,1 |
| Pior quadro, parado | 67 / 61 ms | 22 / 28 ms |
| p95 do quadro, parado | 28 / 44 ms | 6 / 6 ms |
| FPS médio, arrastando | 40,3 / 49,1 | 170,9 / 173,5 |
| Pior quadro, arrastando | 78 / 67 ms | 28 / 28 ms |
| p95 do quadro, arrastando | 45 / 39 ms | 6 / 6 ms |
| Long tasks (10 s parado + 10 s arrastando) | 0 / 0 | 0 / 0 |
| `setData` na fonte agrupada dentro do rAF (10 s parado) | 58 / 164 | 0 / 0 |
| `setData` por retrato (fora do rAF, 2 retratos) | 26 e 26 / 26 e 26 | 2 e 2 / 5 e 3 |

Leitura dos números:
- O headless não trava em 60 quadros por segundo, então o FPS mostra a folga da máquina, não o que a tela exibe. O ganho está no
  pior quadro e no p95.
- Antes, o FPS variava muito entre rodadas: dependia de quantos ônibus estavam deslizando naquele retrato, porque cada quadro
  refazia o índice de agrupamento da cidade no worker. Por isso as long tasks davam 0 também antes: o custo caía no worker do
  MapLibre e aparecia como quadro lento, não como tarefa longa na thread principal.
- O 5 da rodada B veio do ponteiro, que ficou sobre um ônibus depois do arrasto: o destaque `v-dest` acompanhou o deslize. Sem
  ponteiro em cima, o número fica em 2 ou 3.
- **Falta medir** num Android de entrada em 4G (o plano pede). Este PC é bem mais forte.

## Contrato das Barcas ao vivo (`/api/barcas`)

- **Função de borda:** `functions/api/barcas.js`, com a lógica em `functions/_lib/barcas.js`. Ela lê a chave `barcas:resumo` do
  Upstash Redis com `UPSTASH_REDIS_REST_URL` e o token **somente leitura** `UPSTASH_REDIS_REST_READ_ONLY_TOKEN`. As duas variáveis
  são postas só no painel da Cloudflare (Pages → Settings → Variables). A borda guarda a resposta por 15 s.
- **Sem as variáveis, ou com Upstash fora do ar ou resumo quebrado:** a resposta é `{ "ativo": false, "barcas": [] }`. O mapa não
  mostra barca nenhuma e mantém o tracejado de sempre (fallback silencioso). Uma posição nunca é inventada.
- **Formato que o coletor deve gravar** (JSON em `barcas:resumo`):
  `{ "gerado_em", "barcas": [ { "mmsi", "nome", "lat", "lon", "rumo", "velocidade_nos", "visto_em", "rota": { "de", "para", "confiavel" } } ] }`.
- **O que a borda devolve ao mapa:** `{ ativo, fonte: "AIS", aviso, gerado_em, barcas: [ { nome, lat, lon, rumo, velocidade_nos, idade_s, silenciosa, rota } ] }`.
  - O MMSI não vai para o navegador.
  - A borda descarta posição fora da Baía de Guanabara, sem hora ou com sinal de mais de 15 min.
  - Acima de 2 min sem sinal, a barca fica `silenciosa` e aparece esmaecida.
  - A rota só vem quando o coletor a marca como confiável.
- **No mapa:** camada `barcas-vivo` (ponto na cor das Barcas, com aro, por cima do tracejado), com o nome da embarcação a partir do
  zoom 12,5. Consulta a cada 30 s, só com a camada Barcas ligada e a aba visível.
- **Cartão (toque ou clique):**
  - nome da embarcação;
  - rota, quando confiável ("Praça XV → Praça Arariboia");
  - idade do sinal ("Sinal recebido há 40 s"; acima de 2 min, com "(posição pode ter mudado)");
  - sempre a linha **"Sinal aberto de rádio marítimo (AIS) · não fornecido pelo Estado"**.

  Contraste AA conferido: 14,1:1 e 7,6:1 no claro; 16,9:1 e 10,7:1 no escuro.
- **Fase posterior:** previsão de chegada estimada, sempre rotulada como estimativa (decisão de 17/12/2026), com o acerto medido
  como no barcas.rio (destino certo e chegada em até ±2 min).
- Testes: `site/tests/funcoes/barcas.test.mjs`, com dados fictícios.

## Nota editorial (quando o sinal AIS entrar no ar)

Atualizar **Nossa Missão** e a **Nota Técnica** explicando que a posição das Barcas vem da telemetria marítima aberta (AIS): é o
sinal de rádio que as próprias embarcações transmitem, recebido por estações voluntárias. Não é uma API oficial do Estado nem da
concessionária. O texto deve dizer que pode haver falhas de cobertura e que a posição pode atrasar. Antes de publicar, confira os
termos de uso do AISStream sobre mostrar os dados num site público.

## Decisão de infraestrutura (Etapa 3 + coletor AIS)

Preços conferidos em 18/12/2026 nas páginas oficiais e em comparativos. Conferir de novo na hora de contratar.

| | Opção A: Cloudflare Durable Object | Opção B: VPS pequena com Docker |
|---|---|---|
| Custo | Workers Paid: US$ 5/mês, com 1 milhão de requisições e 400 mil GB-s de DO por mês incluídos. Um DO sempre acordado gasta ~324 mil GB-s/mês (128 MB × 30 dias). No plano gratuito há 13 mil GB-s por dia: cabe um DO, não cabem dois. | Hetzner CX23: cerca de € 5,49 a € 5,99/mês após o reajuste de jun/2026 (os comparativos divergem). Mais o tempo de quem mantém. |
| TTFB do `/api/vivo` | O leitor lê o estado pronto, na própria Cloudflare. Abaixo de 200 ms em p95 é realista. | Precisa da borda da Cloudflare na frente (cache curto). Sem ela, o TTFB depende da distância até o servidor (Europa ou EUA). |
| `ant` vazio | Resolvido: a memória do DO guarda a leitura anterior de cada veículo. | Resolvido: memória do processo. |
| Coletor AIS (WebSocket contínuo) | Possível (saída por WebSocket num DO, com alarme para reconectar), mas **ainda não provado** neste projeto. Alternativa já documentada: Render gratuito + Upstash, como no barcas.rio (o `/api/barcas` já lê Upstash). | Natural: um processo Python como o do barcas.rio, dentro do Docker. |
| Manutenção | Sem servidor para atualizar. Deploy pelo mesmo GitHub Actions. Exige um Worker à parte com o DO (o Pages acessa por binding). | Atualizações de segurança, Docker, disco, monitoramento e reinício. Ponto único de falha. A equipe não tem quem cuide disso no dia a dia. |
| Risco principal | Limites da plataforma (alarme até 15 min, CPU por evento) e cobrança se o uso crescer muito. | Servidor parado sem ninguém perceber, e senha ou chave guardada numa máquina. |

**Recomendação:**
1. **Opção A para a Etapa 3 (ônibus, BRT e VLT).** Um Durable Object com `alarm()` a cada 5–10 s busca o GTFS-RT e o VLT e guarda o
   estado. O `/api/vivo` passa a ler só dele. É o caminho que mais rápido derruba o TTFB e o `ant` vazio antes de 13/01, sem
   servidor para manter. Precisa de uma decisão do administrador da conta: ativar o Workers Paid (US$ 5/mês) e criar o Worker do
   DO.
2. **Barcas: começar pelo caminho já provado do guia** (coletor Python no Render gratuito + Upstash). O `/api/barcas` já lê esse
   formato. Assim as Barcas não dependem de provar o WebSocket dentro do DO. Se a prova der certo depois, o coletor AIS muda para o
   DO, e o contrato do mapa continua igual.
3. Etapas 4 a 6 vêm depois da Etapa 3, no mesmo DO: `ahead` calculado no coletor, clusters e `bbox` na borda, e por último SSE.

Fontes dos preços: [Durable Objects, preços](https://developers.cloudflare.com/durable-objects/platform/pricing/),
[DO no plano gratuito](https://developers.cloudflare.com/changelog/post/2025-04-07-durable-objects-free-tier/),
[limites do DO](https://developers.cloudflare.com/durable-objects/platform/limits/),
[Hetzner (comparativo Better Stack)](https://betterstack.com/community/guides/web-servers/hetzner-cloud-review/).

## Etapa 5: clusters no servidor e recorte pela tela (18/12/2026, Rodada A)

**Rotas** (`functions/_lib/vivo-recorte.js`, `functions/api/vivo/clusters.js`, `functions/api/vivo.js`), todas a partir do
mesmo retrato completo, venha ele do coletor (Durable Object) ou do fluxo antigo:
- `GET /api/vivo/clusters?z=8..12`: grade de células de 80 px no zoom inteiro pedido; cada célula é
  `[lng, lat, onibus, brt, vlt]` (centróide com 4 casas). Vem com `totais`, `total` e `n_linhas` da cidade inteira, para os
  contadores do mapa. `Cache-Control: public, max-age=15, s-maxage=15` e cópia na borda por zoom (`X-Vivo-Recorte: HIT|MISS`).
- `GET /api/vivo?bbox=oeste,sul,leste,norte`: só os veículos da caixa (arredondada para fora em 2 casas, no máximo 2°), no
  mesmo formato colunar do `/api/vivo` (`linhas`, `modos` e `ant` reindexados).
- `&linha=CÓDIGO` em qualquer das duas: os veículos dessa linha vêm **todos**, mesmo fora da tela (e fora dos clusters).
- Pedido inválido: 400. Retrato com `situacao` diferente de `ok`: passa adiante como veio, sem cache.

**No mapa** (`site/src/lib/mapa-carga.js`): zoom < 13 pede clusters; zoom ≥ 13 pede a tela + 15% de margem; pede de novo ao
mover só se a caixa anterior não cobre mais a tela. O retrato **completo** continua sendo pedido quando algo precisa da cidade
inteira: Radar ligado, alertas do sino, rankings, Menu, "Perto de mim" e "Só as minhas linhas". A linha aberta (ou a do ônibus
escolhido) vai sempre em `&linha=`, então busca, cartão da linha e Radar não perdem nenhum veículo fora da tela. O pré-disparo do
`<head>` (`mapa-cabecalho.js`) pede `/api/vivo/clusters?z=11` (com `&linha=` se a URL abrir numa linha).

**Medição (18/12/2026, wrangler 8788, mesma sessão, Chrome 1280×800):**

| | Antes (`/api/vivo` inteiro) | Depois |
|---|---|---|
| Abertura (zoom da cidade) | 206 a 209 KB abertos · 68 a 69 KB gzip | `clusters?z=11`: 2,2 KB · 0,9 KB gzip |
| Zoom 14 (Centro, tela de 1280 px) | 206 a 209 KB · 68 a 69 KB gzip | `?bbox=`: 18 a 19 KB · 6,1 a 6,4 KB gzip |

O "antes" é o retrato do coletor com `ant` preenchido; sem coletor ele tem ~131 KB abertos.

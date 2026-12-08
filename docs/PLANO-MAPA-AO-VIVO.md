# Plano: Mapa ao vivo dos ônibus (e demais modos) do Rio

**Situação:** planejamento, aguardando aprovação do gabinete. Nenhum código foi escrito.
**Data do levantamento:** 08/12/2026.
**Escopo deste documento:**
- benchmark do Partiu Rio;
- auditoria do repositório;
- fontes oficiais e seus limites;
- arquitetura proposta;
- diferenciais;
- fases, decisões pendentes e riscos.

Legenda usada nas afirmações:
- **[V]** verificado agora: arquivo lido ou endpoint testado;
- **[D]** documentado por terceiros ou pela própria fonte, não testado;
- **[A conferir]** hipótese ou estimativa que precisa de medição antes de virar decisão.

---

## 0. Resumo em uma página

1. **Uma fonte oficial nova resolve o maior problema técnico.** Em 07/10/2026, a SMTR descontinuou as
   APIs antigas de GPS (`/gps/sppo`, que já responde 404 [V]). Hoje existem duas fontes oficiais, ambas
   em beta e sob licença CC BY 4.0 [D]:
   - o **GTFS-RT VehiclePositions** de ônibus e de BRT [V];
   - a **API Centralizada** `its.mobilidade.rio`, que o painel já usa no "ônibus agora" [V].

   O GTFS-RT já entrega cada ônibus casado com a viagem do GTFS: linha, **sentido** (`direction_id`) e
   rumo. Isso dispensa o "map matching" próprio que o Partiu Rio precisou construir.

2. **O jeito atual de consultar o GPS não serve para o mapa da cidade.** Hoje o `/api/agora` pergunta
   uma linha por vez, a cada clique. Um mapa que se atualiza sozinho para milhares de leitores esbarra em
   dois limites:
   - a cota gratuita da Cloudflare: 100 mil execuções de função por dia e ~10 ms de CPU;
   - o limite da Prefeitura: 60 requisições por minuto.

   **Proposta:** um coletor único na Cloudflare (Worker com agendamento) busca o feed a cada 30 s e
   grava um "retrato" compacto da cidade. Os leitores leem esse retrato, não a Prefeitura. **O plano
   pago da Cloudflare (Workers Paid, US$ 5/mês mínimo [V, docs oficiais, 08/12/2026]) só é necessário se
   a decodificação do feed não couber nos 10 ms de CPU do plano gratuito.** Isso se mede na fase 0
   (seção 4.2, "Plano gratuito ou pago?"). Se couber, custo zero.

3. **As 451 páginas atuais não ficam mais pesadas.** O mapa ganha uma rota própria, `/mapa/`, e a
   biblioteca de mapa (MapLibre) só é baixada nela. As outras páginas ganham apenas links:
   - "Ver no mapa" no cartão da linha;
   - um item no menu;
   - uma chamada na landing.

4. **O diferencial é juntar o ônibus ao vivo com a qualidade da linha.** Clicar num ônibus ou numa
   linha mostra, no mesmo cartão:
   - a nota do IQT;
   - o % de viagens com ar-condicionado;
   - os ônibus com sinal agora comparados às partidas programadas para o horário;
   - avisos operacionais derivados de dados oficiais (linha sem sinal, frota muito abaixo do normal,
     grande trecho sem ônibus).

   O Partiu Rio não tem nada disso.

5. **Previsão de chegada em minutos (ETA) conflita com a regra "nunca estimar".** Não existe feed
   oficial de previsão (TripUpdates dá 404 [V]). Proposta em duas etapas:
   - primeiro, mostrar só **fatos**: distância do ônibus até o ponto pelo trajeto e há quanto tempo veio
     o sinal;
   - depois, uma previsão **com o erro medido e publicado**, se o gabinete aprovar.

6. **Metrô, trem e barcas não têm posição ao vivo aberta.** O mapa mostra as linhas e estações, a partir
   das camadas oficiais da Prefeitura, e é honesto sobre essa ausência. O VLT tem posição ao vivo pela
   API Centralizada [V].

**Decisões que só o gabinete pode tomar** (detalhe na seção 8):
- contratar o Workers Paid, **só se o teste da fase 0 mostrar que é preciso**;
- mostrar ou não o número de ordem do ônibus;
- permitir previsão em minutos;
- limiares dos alertas;
- domínio próprio;
- confirmar com a SMTR o texto de atribuição.

---

## 1. Benchmark: Partiu Rio (partiurio.com.br)

### Método

Foram lidos:
- o HTML;
- o `manifest.webmanifest`, o `sw.js`, o `robots.txt` e o `sitemap.xml`;
- os bundles JavaScript públicos;
- 5 respostas públicas pequenas da API.

O site **não foi visto rodando**: animação, *bottom sheet* e layout no celular são **[A conferir]**
num navegador. Nenhuma matéria de imprensa sobre o produto foi encontrada.

Uso permitido deste benchmark: só produto, UX e arquitetura. Nenhum código, texto, nome de camada,
cor ou marca do Partiu Rio entra no nosso projeto.

### 1.1 Motor e camada cartográfica [V]

**Motor e mapa base**
- MapLibre GL com React.
- Mapa base vetorial próprio (Protomaps), servido do próprio domínio e atualizado todo mês.
- Reserva em Carto Positron (claro) e Dark Matter (escuro).
- Tema claro e escuro.
- Mapa preso à região metropolitana: zoom inicial ~12, mínimo 9,5, máximo 18.

**Agrupamento de veículos, em duas camadas**
- No navegador: *cluster* nativo do MapLibre até o zoom 11, raio 44 px.
- No servidor: densidade agregada por zoom, renovada a cada 30 s, com rótulos como "1,2 mil".

**Desenho dos veículos**
- Rotação pelo rumo do veículo (`heading`).
- Vários estilos de marcador: ponto, pílula, ônibus, seta.
- Linhas favoritas em destaque.
- Veículos sem sinal recente ficam esmaecidos.

**Movimento suave [inferido]**
- Cada veículo traz o pedaço do trajeto à frente e o progresso na viagem.
- Um laço de animação o faz deslizar *sobre o traçado*, e não em linha reta.
- O laço pausa com a aba escondida.

**Redes fixas**
- Metrô, trem, VLT, barcas e BRT, com estações.
- Uma página por linha de trilho.
- Estações de bicicleta.

**Extras**
- Modo 3D (prédios extrudados e "sobrevoar a viagem").
- Camada de chuva.
- Avisos da cidade.

### 1.2 Busca e descoberta [V]

- **Busca única** (Ctrl/⌘+K ou `/`): endereço, bairro, lugar, linha, estação e o número pintado no
  ônibus.
- **Endereços** pelo Photon (Komoot), com Google como reserva. Caminhada calculada pelo OSRM.
- **Lugares salvos:** Casa, Trabalho, lugares com nome livre, "salvar onde estou", recentes e linhas
  favoritas. Tudo fica guardado no aparelho.
- **Proximidade:** raio de ~450 m para pontos. Fluxo de permissão de localização detalhado por sistema
  e navegador, inclusive navegadores internos do Instagram e do TikTok. Círculo de precisão no mapa.
- **SEO:** páginas pré-renderizadas para linhas (626), bairros, "como chegar", BRT e um ranking de
  pontualidade.

### 1.3 Chegadas perto de você [V]

- Até 4 itens e um "Ver todas", que leva a uma página própria e também é atalho do app instalado.
- **Textos de estado:** "sai agora" (≤ 60 s), "sai em X min", "tem outro logo atrás", "o seguinte só
  em…", "não dá tempo a pé".
- **Método do ETA:** distância no trajeto e velocidade histórica de cada trecho.
- **Sem GPS:** usa o intervalo habitual da linha por tipo de dia e hora.
- **Visual de letreiro de LED** (matriz de pontos, fonte mono, caixa alta).
- Modo TV ou painel de ponto.
- Notificação persistente com o próximo ônibus.

### 1.4 Clique em linha, ponto ou veículo [V]

**Linha**
- Traçado do sentido escolhido.
- Outro sentido esmaecido.
- Pontos.
- Ônibus ativos.
- Filtro de sentido, também guardado no endereço.
- Desvios detectados: "saindo do trajeto entre…".
- Lotação.
- "Confiabilidade": quanto a linha passa perto do intervalo prometido.

**Veículo**
- Número de ordem.
- Linha e destino.
- Velocidade.
- Hora do sinal.
- Confiança do casamento com o trajeto.
- Fornecedor do GPS.
- Próximo ponto, com distância e tempo.
- Ar-condicionado e elevador.
- Ações: "seguir no mapa", "compartilhar ônibus" e "esconder os outros".
- Estados: parado/trânsito, fora de rota, sumiu ("pode estar na garagem").

### 1.5 Controles e utilidades [V]

**Controles do mapa**
- Painel de camadas, estilo do mapa e estilo dos ônibus.
- Filtro por modo, "só minhas linhas" e norte para cima.

**Participação dos usuários**
- Relatos de usuários com votos.
- Avaliação de 1 a 5.

**Viagem e avisos**
- Planejador de viagem: mais rápida, menos a pé ou menos baldeação, com tarifa.
- Alarme de descer, com voz.
- Push com rotinas e avisos da cidade.

**App instalável e funcionamento**
- **App instalável (PWA):** standalone, atalhos "perto de mim" e "rota", ícone *maskable* e apps nas
  lojas.
- **Service worker:** a casca do app funciona offline. A API **nunca** vai para cache ("dado velho é
  pior que nenhum").
- **Tempo real:** fluxo contínuo do servidor (SSE), com o estado completo e depois só as mudanças,
  filtrado pela área visível.
  - A reconexão espera de 5 a 60 s.
  - O app mostra "sem dados" depois de 120 s sem resposta.
  - Fecha a conexão 30 s depois de a aba ser escondida.

**Fontes declaradas pelo Partiu**
- GPS da SMTR.
- GTFS da SMTR, renovado todo mês.
- OpenStreetMap para trilhos e barcas.
- Trilhos sem GPS.

### 1.6 Onde dá para superar o Partiu Rio

| Lacuna no Partiu Rio | Nossa resposta |
|---|---|
| Nenhum dado de **qualidade e fiscalização**: IQT, ar-condicionado, cumprimento do planejado, subsídio, multas | É o nosso ativo exclusivo, ligado a cada linha e a cada veículo no mapa (seção 5.1) |
| ETA sem **erro publicado** | Primeiro só fatos (distância e idade do sinal); depois, previsão com o erro medido por linha, publicado (seção 5.4) |
| Produto pesado: o chunk principal tem ~560 KB, mais o 3D, a chuva etc. | Rota única e enxuta, com orçamento de peso (seção 6) e funcionamento em celular modesto |
| Sem dados abertos: API com `noindex` e `robots` bloqueando `/api/` | "Ver dados" e CSV da situação das linhas, como no resto do painel |
| Idade do dado pouco explícita | Cada ônibus diz "sinal de há X s"; o mapa inteiro diz a hora do último retrato |
| Anúncios (fora do mapa) | Sem anúncios |
| Trilhos sem posição | Também não teremos (não há fonte aberta), mas diremos isso com clareza e apontaremos para a fonte oficial de cada operadora |
| Localização enviada ao servidor para "perto de você" [inferido] | **A localização nunca sai do aparelho:** os pontos próximos são calculados no navegador (seção 4.4) |

**O que não vale a pena copiar no começo:** modo 3D, camada de chuva, planejador de viagem, alarme de
descer, relatos de usuários, push e controle de gastos. Cada um é um produto à parte. Alguns também têm
custo de LGPD (push e relatos guardam dados de pessoas) ou fogem do propósito do painel, que é
informação e fiscalização.

---

## 2. O que já temos no repositório [V]

| Tema | Situação |
|---|---|
| Site | Astro 7, **100% estático** (sem `output` nem adapter), ilhas React 19. 450 páginas HTML, sendo 433 de linhas, mais 433 imagens PNG. HTML da página de linha: ~59 KB |
| Bibliotecas de mapa | **Nenhuma** (sem MapLibre, Leaflet ou deck.gl). Há `h3-js`. Os mapas atuais (`MapaCalor.jsx`, `MapaEstacoes.jsx`) são SVG próprios |
| Decisão anterior | `docs/ARQUITETURA.md` já escolheu **MapLibre + OpenFreeMap (sem chave e sem custo)** e descreve uma "onda futura: mapa linha a linha" |
| Funções | `functions/api/agora.js` + `_lib/agora.js`: consulta `its.mobilidade.rio` **uma linha por vez**, guarda 30 s no Cache API e devolve **só contagens** (nenhuma posição sai). `contato.js` grava contatos no D1 |
| Infra Cloudflare | Sem `wrangler.toml`. D1 `CONTATOS` ligado pelo painel da Cloudflare. **Sem KV, R2, cron ou Durable Objects.** Publicação via `wrangler pages deploy site/dist` (`.github/workflows/publicar.yml`) |
| Limites documentados | 100 mil execuções de função por dia (plano gratuito). ~10 ms de CPU por execução. Um minuto inteiro da API Centralizada = 13,5 MB de JSON. Por isso o "ônibus agora" **não se atualiza sozinho** |
| Robô de dados | Python + BigQuery (`rj-smtr`, `datario`). **Não lê nada do GTFS** (shapes, stops, trips, stop_times, frequencies) nem GPS histórico. As tabelas estão catalogadas em `INVENTARIO-BIGQUERY.md` (`gtfs.shapes_geom` ~1,24 GB no total; `stop_times` 19 GB sem filtro: filtrar por `feed_start_date`) |
| Dados por linha já prontos | `site/public/dados/landing/linhas.json` (815 KB, 433 linhas): `nota` (IQT), `ar` (% com ar), `km`, `intervalo` (registrado e planejado, manhã e tarde), `movimento` (embarques por hora), **`planejado`** (partidas por faixa horária, sentido e tipo de dia). `indice.json`: código, nome, consórcio, sistema |
| "Agora contra o esperado" | `METODOLOGIA-LANDING.md`: **não existe frota planejada por linha** em nenhuma tabela encontrada. Hoje se mostram, lado a lado, ônibus com sinal e saídas programadas da faixa (`partidasPlanejadasAgora`) |
| Geometrias prontas | `mapa/bairros.json` (261 KB), `mapa/hexagonos.json`, `brt/coordenadas.json` (estações do BRT) |
| Visual | Tokens em `site/src/styles/global.css` (claro em `:root`, escuro em `:root[data-theme="dark"]`, linha 4375). Tema guardado em `localStorage "painel-tema"`. `useTemaEscuro()` nas ilhas |
| PWA | Não há manifest nem service worker |
| Regras que afetam o mapa (`CLAUDE.md`) | Nunca inventar ou estimar números. **Posições de GPS não vão para o Git** e não há commit a cada coleta. O navegador **nunca** chama a API da Prefeitura direto. Nenhuma placa no site. Cor com significado sempre com ícone ou texto. AA nos dois temas. `prefers-reduced-motion`. Cada envio para a `main` publica o site |

---

## 3. Fontes oficiais e seus limites

### 3.1 Tabela de fontes (testes de 08/12/2026, ~20h UTC)

| Fonte | Endereço | Formato | Atualização | CORS | Licença | Situação |
|---|---|---|---|---|---|---|
| **GTFS-RT ônibus** (SPPO + Sistema RIO), beta | `https://dados.mobilidade.rio/gtfs/realtime/onibus/vehicle-positions` | protobuf, ~364 KB | `max-age=30` | não | CC BY 4.0 [D] | [V] 200, 2.889 veículos, 356 rotas |
| **GTFS-RT BRT**, beta | `https://dados.mobilidade.rio/gtfs/realtime/brt/vehicle-positions` | protobuf, ~45 KB | `max-age=30` | não | CC BY 4.0 [D] | [V] 200, 352 veículos |
| **API Centralizada**, beta (ônibus, BRT, VLT) | `https://its.mobilidade.rio/v1/geolocalizacao/veiculos` | JSON paginado | por minuto; ~4 posições por minuto por veículo | não | CC BY 4.0 [D] | [V] já usada no `/api/agora` |
| GTFS estático (SMTR) | `https://dados.mobilidade.rio/gtfs/schedule` | ZIP, 25,3 MB | irregular (`Last-Modified` 10/06/2026) | não serve | CC BY 4.0 [D] | [V]. Só ônibus e BRT |
| GTFS no data lake | `rj-smtr.gtfs.*` (BigQuery) | SQL por `feed_start_date` | por versão do feed | n/a | dados abertos | catalogado; [A conferir] se é mais recente que o ZIP |
| Camadas de transporte da Prefeitura (metrô, SuperVia, VLT, barcas, teleférico, bonde) | `https://pgeo3.rio.rj.gov.br/arcgis/rest/services/Transporte_Trafego/Transporte_publico/MapServer` | ArcGIS / GeoJSON | estático (2024) | sim | [A conferir] (data.rio, provavelmente CC BY) | [V] 41 estações de metrô, 4 linhas de VLT |
| GPS histórico | `rj-smtr.monitoramento.gps_onibus_*`, `gps_15_minutos_*` | SQL | D+1 | n/a | dados abertos | [A conferir] leitura com filtro de data |
| GPS antigo SPPO | `dados.mobilidade.rio/gps/sppo` | — | — | — | — | [V] **fora do ar** (404) |
| GPS antigo BRT | `dados.mobilidade.rio/gps/brt` | JSON | — | — | — | [V] ainda responde, mas foi descontinuado. **Não usar** |
| OpenStreetMap | Overpass | OSM | contínua | sim | ODbL (exige atribuição e compartilhar pela mesma licença) | [V] Overpass fora do ar no teste. Usar só como reserva |
| Vans (STPL) | — | — | — | — | — | nenhum GPS aberto encontrado |
| MetrôRio, SuperVia, CCR Barcas | — | — | — | — | — | sem GTFS nem posição aberta [D] |

**Limites de uso documentados [D]:**
- GTFS-RT: 5 requisições/s e 60/min.
- API Centralizada: 5 requisições/s.

### 3.2 Limitações reais, e o que fazer com cada uma

**1. Atraso das posições.**
- Idade mediana de 54 s nos ônibus e de 36 s no BRT; p90 de 66 s [V].
- Somando o cache, o mapa mostra o ônibus de **~1 a 1,5 min atrás**.
- **O que fazer:** mostrar a idade de cada sinal e animar o movimento sobre o traçado, sem inventar
  posição futura. A animação suave é interpolação entre dois pontos reais, não previsão.

**2. Ônibus sumindo do GTFS-RT.**
- O feed só traz veículos casados com uma viagem válida: 2.889 no GTFS-RT contra ~4.660 veículos na
  Centralizada, num minuto de pico [V].
- Ônibus fora do itinerário, sem viagem ou na garagem não aparecem e podem piscar.
- **O que fazer:**
  - O mapa usa o GTFS-RT, onde o sentido é confiável.
  - O cartão da linha diz as duas coisas: "X em viagem identificada" e "Y com GPS ligado" (Centralizada,
    como o `/api/agora` já faz).
  - A diferença entre os dois números é, ela mesma, informação de fiscalização.

**3. Sentido.**
- **GTFS-RT:** `direction_id` em 100% dos veículos [V].
- **Centralizada:** `sentido` fica vazio em parte deles (438 num minuto de 01/12) [V].
- **VLT:** sem `trip_id` nem `direction_id` [V].

**4. Códigos de linha diferentes.**
- O GTFS-RT usa `route_id` (ex.: `O0898AAA0A`); o painel usa o código do serviço (`898`, `006`).
- O Sistema RIO vem sem o "R" que o Jaé usa.
- **O que fazer:** montar uma tabela de correspondência a partir do `routes.txt` (`route_short_name`),
  com teste automático que avisa linha sem par.

**5. Velocidade.**
- A unidade não está confirmada: o GTFS-RT parece usar m/s e a Centralizada parece usar km/h.
- **Não mostrar velocidade** até confirmar com a SMTR.

**6. Previsão de chegada.**
- Não há TripUpdates nem ServiceAlerts (404 [V]; fora do escopo segundo a issue RJ-SMTR/pipelines_v3#691).
- Qualquer ETA seria cálculo nosso (ver 5.4).

**7. Trilhos e barcas.**
- Só a geometria e as estações.
- Não há horários abertos das concessionárias.
- **Não digitar intervalos à mão:** é regra do projeto.

**8. Beta.**
- Os formatos podem mudar sem aviso.
- **O que fazer:**
  - tratar falhas no coletor;
  - monitorar o `providers_status` e a idade do retrato;
  - mostrar um aviso claro ("GPS da Prefeitura atrasado"), como o `/api/agora` já faz.

**9. GTFS estático possivelmente defasado.**
- O ZIP é de junho de 2026, e houve migração para o Sistema RIO depois disso.
- **O que fazer:** comparar com a versão mais recente no BigQuery antes de escolher a origem (fase 0).

**10. Licença e atribuição.**
- O catálogo indica CC BY 4.0, o que resolve em boa parte a pendência "posições podem ser exibidas?"
  de `ARQUITETURA.md`.
- Mesmo assim, recomenda-se **confirmar com a SMTR** o texto de atribuição exigido.

---

## 4. Arquitetura proposta

### 4.1 Visão geral

```
                    a cada 30 s (um único coletor para a cidade inteira)
 dados.mobilidade.rio ─┐
  GTFS-RT ônibus + BRT  ├──► Worker "coletor ao vivo" (Cloudflare; plano a decidir na fase 0)
 its.mobilidade.rio ───┘      decodifica protobuf → liga route_id ao código do painel →
  (VLT; contagem "GPS ligado"  tira duplicados → descarta sinal com mais de 5 min →
   por linha, sob demanda)     grava o RETRATO compacto + o resumo por linha
                                  │
                                  ▼
                       retrato da cidade  (/vivo/cidade.bin ou .json, ~30–60 KB comprimido [A conferir])
                       resumo por linha   (/vivo/linhas.json: contagens, maior vão, idade)
                                  │   servido com cache de borda de 10–15 s
                                  ▼
 Leitor ──► /mapa/ (página estática + ilha MapLibre, carregada só aqui)
              ├─ dados fixos do build: traçados, pontos, estações, cartão da linha
              └─ consulta o retrato a cada 20–30 s, só com a aba visível
```

**Por que esse desenho:**
- **Número fixo de consultas à Prefeitura:** são ~4 por minuto (ônibus e BRT a cada 30 s), não importa
  quantos leitores houver. Fica bem abaixo do limite de 60/min e respeita a regra "o navegador nunca
  chama a Prefeitura".
- **Sem posição no Git:** o retrato fica só na Cloudflare e é sobrescrito a cada 30 s.
- **CPU é o ponto crítico:** o plano gratuito dá 10 ms de CPU por execução, inclusive nas agendadas
  [V]. Decodificar ~364 KB de protobuf pode ou não caber [A conferir com medição]. No Workers Paid, o
  padrão é 30 s de CPU [V].
- **Mesmo padrão do Partiu Rio, sem a complexidade de manter conexões abertas:** o leitor pede o
  retrato de tempos em tempos. Um fluxo contínuo (SSE ou WebSocket com Durable Object) fica como
  evolução, se o tráfego justificar (seção 7, fase 6).

### 4.2 Onde o retrato fica e como chega ao leitor (decidir na fase 0)

| Opção | Como funciona | Execuções de função por leitor | Requisito |
|---|---|---|---|
| **A. R2 público com domínio próprio** (preferida) | O Worker grava `cidade.bin` no R2; o CDN da Cloudflare serve com `max-age` curto | **zero** | Domínio do painel (ex.: `mapatransportes.com`, que está no `astro.config`) gerenciado na Cloudflare [A conferir] |
| B. Worker que responde do Cache API | O Worker guarda o retrato no cache de borda e responde cada pedido | 1 a cada consulta (~2 a 3 por minuto por leitor) | Cabe no plano gratuito só em pouco tráfego (100 mil por dia, somando Pages Functions [V]); com tráfego de jornal, precisa do Workers Paid (10 mi por mês incluídos, depois US$ 0,30 por milhão [V]). O Cache API só é garantido em domínio próprio [V] |

**Agendamento:**
- O "Cron Trigger" existe no plano gratuito (até 5 por conta) [V]. A documentação não declara o
  intervalo mínimo; o exemplo mais fino é de 1 minuto [A conferir].
- Para chegar a 30 s, a mesma execução busca, espera 30 s e busca de novo (isso usa tempo de relógio,
  não CPU). A documentação não lista limite de tempo de relógio para esse caso no plano gratuito
  [A conferir no teste].
- Alternativa: um Durable Object com alarme a cada 30 s. O plano gratuito aceita Durable Objects com
  SQLite [V], mas o intervalo mínimo do alarme não está documentado [A conferir].

**Escritas no R2:** 2 por minuto ≈ 86 mil por mês. A franquia gratuita é de 1 milhão de operações de
escrita por mês, 10 milhões de leitura e 10 GB [V]; saída de dados é grátis [V]. Se o R2 exige cartão
de crédito para ativar mesmo no uso gratuito, a documentação não diz [A conferir]. Atenção: o endereço
`r2.dev` é só para desenvolvimento (sem cache e com limite de taxa [V]); em produção, domínio próprio,
com regra "Cache Everything" para o CDN servir o arquivo [V].

**Efeito colateral bom:** com o Workers Paid, a cota de 100 mil por dia deixa de limitar também o
`/api/agora`. O botão "Atualizar" pode virar atualização automática.

#### Plano gratuito ou pago? (verificado nas docs da Cloudflare em 08/12/2026)

| Item | Gratuito | Pago (mínimo US$ 5/mês) |
|---|---|---|
| Chamadas de Worker ou Pages Function | 100 mil por dia (zera à meia-noite UTC) | 10 milhões por mês incluídos; depois US$ 0,30 por milhão |
| CPU por execução | **10 ms** (também nas agendadas) | padrão 30 s; até 5 min |
| Arquivos estáticos | grátis e ilimitados | grátis e ilimitados |
| Chamadas externas por execução | 50 | 10.000 |

**Leitura para o nosso caso:**
1. **Quem lê o mapa não precisa de plano pago**, desde que receba o retrato como arquivo estático
   (opção A) e o coletor rode com poucas execuções por dia (~1.440 a 2.880).
2. **O único ponto aberto é a CPU do coletor.** Se decodificar o feed couber em 10 ms, tudo roda de
   graça. Se não couber, o Workers Paid resolve por US$ 5/mês.
3. **Se estourar a cota diária no gratuito**, as rotas que usam função falham (erro 1027) e os arquivos
   estáticos continuam servidos [A conferir: o comportamento exato para Pages não está na documentação].
   Por isso a opção A, que não invoca função por leitor, é a mais segura mesmo no gratuito.
4. **Sem mudança em 2026:** o changelog oficial não traz alteração de preço ou limite do plano gratuito
   do Workers em 2026 [V]. O R2 Standard subiu de US$ 0,015 para US$ 0,0185 por GB-mês, irrelevante
   para nós (o retrato tem dezenas de KB).

**Rotas alternativas, caso a CPU não caiba e o gabinete prefira não pagar:**
- **Decodificar no navegador:** a função só repassa os bytes (CPU mínima) e o celular decodifica.
  Custo: cada leitor baixa ~364 KB por atualização, e cada atualização é uma chamada de função.
- **Coletor fora da Cloudflare** (PC do gabinete, como o do IQT, ou servidor gratuito) enviando o
  retrato pronto. Depende de máquina ligada e de a Prefeitura aceitar o IP [A conferir].

### 4.3 Formato do retrato (rascunho)

Os campos de cada veículo são uma lista de colunas, como o painel já faz em `indice.json`:

| Campo | Exemplo | Observação |
|---|---|---|
| `linha` | índice na lista de linhas | código do painel, depois da correspondência |
| `sentido` | 0 ou 1 | do `direction_id` |
| `lat`, `lon` | inteiros × 10⁵ | ~1 m de precisão, menos bytes |
| `rumo` | 0–359 | do `bearing` |
| `idade_s` | segundos desde o registro | para esmaecer e para o "sinal de há X s" |
| `id` | número de ordem | **só se o gabinete aprovar** (decisão D3) |

Cabeçalho do retrato:
- `gerado_em`;
- `fonte`;
- `situacao_fornecedores`;
- `versao_gtfs`.

**Não incluir:** placa (o GTFS-RT não a traz, e não deve entrar), velocidade (até confirmar a unidade)
nem `trip_id` cru.

**Tamanho:** ~3.300 veículos × ~16 bytes ≈ 55 KB sem compressão em formato binário. Em JSON
colunar com brotli, a estimativa também fica na casa de dezenas de KB. **Medir na fase 2** e escolher
o formato pelo peso real no celular.

### 4.4 Dados fixos, gerados no build (sem custo por leitor)

Novo passo no robô (`pipeline/`), seguindo a regra "fonte nova = `.sql` + `fontes.py` + `FONTES.md`":

1. **GTFS** (origem decidida na fase 0: BigQuery `rj-smtr.gtfs.*` filtrado por `feed_start_date`, que
   é o padrão do projeto, ou o ZIP oficial):
   - `routes` e `trips`: correspondência `route_id`/`direction_id` → código do painel e
     destino de cada sentido;
   - `shapes`: um traçado por sentido, **simplificado** para o celular;
   - `stops` + `stop_times` (só a versão vigente): pontos em ordem por linha e sentido.
2. **Saídas em `site/public/dados/mapa/`** (geradas no build e fora do Git, como as outras):
   - `linhas/<código>.json`: traçados de ida e volta, pontos em ordem, destino de cada sentido e o
     resumo do cartão (nota do IQT, % com ar, `planejado`). É baixado só quando a linha é aberta;
   - `pontos/<célula H3>.json`: pontos agrupados por célula H3 (o projeto já usa `h3-js`). "Perto de
     mim" baixa só as 7 células em volta da pessoa. **A localização não sai do aparelho**;
   - `rede.json` ou `rede.pmtiles`: todos os traçados juntos, para a visão da cidade em zoom baixo
     [A conferir: peso; pode ficar só com BRT e trilhos no zoom baixo];
   - `trilhos.json`: metrô, SuperVia, VLT, barcas e teleférico, com estações, a partir das camadas da
     Prefeitura (pgeo3);
   - `busca.json`: índice leve de linhas, pontos, estações e bairros, para a busca local.
3. **Versão do GTFS registrada**, para o coletor e o build usarem a mesma correspondência. Teste
   automático: toda linha do painel tem traçado, e todo `route_id` do feed tem par.

**Peso no Git:** só entram as consultas e o código. Os traçados são gerados no build (como
`site/public/dados/`). Se o gabinete quiser histórico das versões do GTFS, ele vai para o *release*
mensal, não para `dados/historico/`, que já tem 206 MB.

### 4.5 Página `/mapa/` no site

- **Layout próprio em tela cheia:** sem a lateral do painel, mas com a barra do topo e o tema.
  Reaproveita os tokens de `global.css` e o `useTemaEscuro()`.
- **Isolamento de peso:**
  - a ilha do mapa é `client:only="react"` **só nesta página**;
  - MapLibre e estilos são importados dinamicamente;
  - **nenhuma** das 450 páginas atuais carrega a biblioteca.
- **Pontos de entrada:**
  - botão "Ver no mapa" em `/linha/<código>/` → `/mapa/?linha=<código>`;
  - item no menu (`src/lib/navegacao.ts`);
  - chamada na landing. A landing está na branch `landing-diario-do-rio`, então essa parte entra
    depois do merge aprovado.
- **Estado no endereço, para compartilhar:**
  - `?linha=249&sentido=ida`, `?ponto=<id>`, `?estacao=<slug>`;
  - posição e zoom no `#`.
  - Com isso, "compartilhar" copia um link que abre exatamente o que a pessoa vê.
- **Sem JavaScript ou sem WebGL:** a página mostra a lista de linhas com link para cada cartão. É a
  mesma lógica de "sem JS, a busca cai na lista".
- **Mapa base:** OpenFreeMap, como já decidido em `ARQUITETURA.md`.
  - [A conferir] se há estilo escuro pronto.
  - Se não houver, ou se a identidade pedir mais controle: extrair a região do Rio no formato
    Protomaps (PMTiles) e servir do R2, com estilo próprio nos tons do gabinete.
  - Isso é fase 3 em diante; começar com OpenFreeMap.

---

## 5. Diferenciais: como ir além do benchmark

### 5.1 Camada de transparência e qualidade ao vivo (o nosso ativo exclusivo)

Ao tocar numa **linha** (ou num ônibus dela), o cartão flutuante mostra, nesta ordem:

1. **Agora:**
   - "X ônibus em viagem no mapa · Y com GPS ligado";
   - divisão por sentido;
   - hora do retrato.
   - O primeiro número vem do GTFS-RT; o segundo, do `/api/agora` atual.
2. **Programado para agora:** saídas da faixa horária atual, pelo `planejado` (mesma regra de
   `OnibusAgora.jsx`, inclusive "feriado segue o quadro de domingo"). Sempre **lado a lado, nunca como
   razão**: a metodologia já registra que ônibus com GPS não é a mesma medida que partidas.
3. **Qualidade:**
   - nota do IQT (trimestre);
   - % de viagens com ar-condicionado;
   - % da quilometragem cumprida;
   - intervalo registrado contra o planejado (manhã e tarde).
4. **Ações:**
   - "Ver cartão completo" → `/linha/<código>/`;
   - "Compartilhar" (link com estado);
   - "Relatório executivo" (o que já existe).

Ao tocar num **ônibus**:
- linha e destino do sentido;
- "sinal de há X s";
- botão "Ver a linha".
- Número de ordem só se o gabinete aprovar.

Nenhum número novo é inventado: tudo sai de `linhas.json` ou do GPS oficial, e cada bloco diz a
fonte e o período.

### 5.2 Alertas operacionais derivados dos dados (proposta, com limiares a aprovar)

Todos usam só dados oficiais. Cada um aparece com ícone e texto, nunca só com cor.

| Alerta | Regra (rascunho) | Fonte | Viabilidade |
|---|---|---|---|
| **GPS da Prefeitura atrasado** | Fornecedor sem "ok", ou retrato com mais de 3 min | `providers_status`, idade do feed | Imediata (já existe no `/api/agora`). Avisa que o problema é do GPS, não da linha |
| **Linha sem sinal** | 0 veículos com sinal há ≥ 15 min numa faixa com partidas programadas | GTFS-RT + Centralizada + `planejado` | Fase 5. Precisa guardar o "último visto" por linha (D1 ou memória do coletor) |
| **Grande trecho sem ônibus** | Maior distância, **em km pelo traçado**, entre dois ônibus seguidos do mesmo sentido | GTFS-RT + traçado | Fase 5. Fato medido em km, sem converter em minutos (isso seria estimar) |
| **Frota muito abaixo do normal** | Ônibus com sinal agora < metade da **mediana das últimas 8 semanas no mesmo dia da semana e hora** | GPS histórico oficial no BigQuery (`gps_15_minutos_*`) [A conferir acesso] | Fase 5. É a mesma lógica de "mediana de 8 semanas" que o robô já usa na checagem de volume |
| **Ônibus fora do traçado** | Veículo da Centralizada da linha a mais de X m do traçado | Centralizada + traçado | Fase 6. Cuidado com desvios legítimos (obras e eventos) |

Os limiares e textos entram em `docs/METODOLOGIA-LANDING.md` (ou num `METODOLOGIA-MAPA.md`) antes de
ir ao ar, e passam pela revisão do gabinete.

### 5.3 Identidade visual própria, claro e escuro

**Mapa base**
- Tons dessaturados de cinza e marinho.
- Água em azul apagado.
- Rótulos em Source Sans 3.
- Nada de cor forte no mapa base: a cor fica reservada aos ônibus e ao traçado selecionado.

**Cores dos modos**
- Ônibus e BRT em azul `#005A91` no claro.
- Linha selecionada em marinho, com contorno branco.
- Trilhos com cor por modo **tirada da paleta validada de `graficos/comum.jsx`**: nenhuma cor nova sem
  passar no contraste AA dos dois temas.
- O ciano `#00BCE8` só em fios, como o realce do traçado, **nunca em texto**.

**Painel de ponto**
- Leitura própria do "letreiro": fundo marinho `#0E2C4F`, números em amarelo `#FFDA00` na Archivo
  condensada em caixa alta.
- A identidade do gabinete já permite amarelo sobre marinho.
- Fica distinto da matriz de LED do benchmark.

**Cartões flutuantes**
- Padrão do site: raio de 24 px, linha fina, pílulas de 18 px, fundo de papel.
- No escuro: tela `#131c2b` e cartão `#1c2a3f`.

**Acessibilidade**
- Alvos de toque ≥ 44 px.
- Foco visível.
- Navegação por teclado no mapa: setas movem o mapa, Tab percorre os controles, Esc fecha o cartão.
- `aria-live` educado e com **intervalo mínimo** para as atualizações, para não falar a cada 30 s.
- **Lista acessível** como alternativa ao mapa, prevista em `ARQUITETURA.md`: "ônibus desta linha" em
  lista, ordenados pela distância no trajeto.

**`prefers-reduced-motion`**
- Sem deslizar: o ônibus salta para a posição nova.
- Sem animação de voo da câmera.

**Celular**
- Gaveta inferior (*bottom sheet*) com três alturas: resumo, meio e cheia.
- Arraste e botão para alternar.
- O mapa continua visível atrás.

### 5.4 Previsão de chegada: o caminho honesto

1. **Fases 3 e 4: só fatos.** "O próximo ônibus da linha 249, sentido Centro, está a 2,4 km do seu
   ponto pelo trajeto. Sinal de há 40 s." Sem minutos.
2. **Fase 6 (precisa de aprovação, decisão D4): previsão com o erro publicado.**
   - Usar a velocidade histórica por trecho, a partir do GPS histórico oficial no BigQuery.
   - Validar com dados passados ("prevíamos X min, chegou em Y").
   - **Publicar o erro típico por linha.**
   - Mostrar faixa ("entre 6 e 11 min"), não um número seco.
   - Isso é diferencial real sobre o benchmark, mas é uma estimativa, e por isso exige decisão
     explícita contra a regra "nada é estimado".

### 5.5 Outras melhorias de UX e desempenho

- **Atualização econômica:** pede o retrato só com a aba visível e para quando ela é escondida. Na
  volta, faz uma atualização imediata. Recuo progressivo se a fonte falhar.
- **Desenho na GPU:** ônibus como camada de símbolos do MapLibre, não como elementos HTML.
- **Animação limitada:**
  - só a animação dos veículos visíveis em zoom ≥ 13 (algumas centenas);
  - abaixo disso, agrupamento com contagem e sem animação.
- **Movimento sobre o traçado:** interpolação entre a posição anterior e a atual *ao longo do shape*,
  para o ônibus não cortar quarteirões.
- **Busca local primeiro:** linhas, pontos, estações e bairros vêm do `busca.json`, sem serviço
  externo. Endereços por geocodificador externo (Photon ou Nominatim) só numa fase posterior,
  avisando que o texto digitado vai para esse serviço.
- **Casa e Trabalho no aparelho:** `localStorage`, nunca no servidor. Isso evita tratamento de dado
  pessoal (LGPD).
- **"Ver dados" e "Baixar CSV"** da situação das linhas agora, como o resto do painel.
- **App instalável (PWA) com escopo só em `/mapa/`:** o manifest e o service worker ficam dentro de
  `/mapa/`, para não interferir nas outras páginas. O service worker **nunca** guarda o retrato ao vivo.
- **Atribuição sempre visível:** "Dados: SMTR/Prefeitura do Rio (CC BY 4.0) · Mapa: OpenFreeMap /
  © colaboradores do OpenStreetMap".

---

## 6. Orçamento de desempenho (metas a medir)

| Item | Meta |
|---|---|
| Peso das 450 páginas atuais | **Inalterado**: diferença máxima de alguns bytes (um link) |
| JS inicial de `/mapa/` (comprimido) | ≤ 300 KB, incluindo o MapLibre [A conferir: ~200–250 KB comprimido] |
| Primeiro retrato da cidade | ≤ 60 KB comprimido |
| Arquivo de uma linha (traçados + pontos + cartão) | ≤ 40 KB comprimido |
| Tempo até ver ônibus no mapa (4G, celular médio) | ≤ 3 s |
| Quadros por segundo com 300 ônibus animados | ≥ 50 num celular médio; abaixo disso, reduzir a animação automaticamente |
| Consultas à Prefeitura | ≤ 6 por minuto no total, com qualquer quantidade de leitores |

---

## 7. Fases de execução

Trabalho numa branch própria (sugestão: `mapa-ao-vivo`). Como cada envio para a `main` publica o site,
o merge só acontece com aprovação do gabinete, como na landing. Ao fim de cada fase: resumo do que foi
feito, conferido e não conferido.

### Fase 0: decisões e verificações (sem código de produção)
- Decisões D1 a D7 da seção 8.
- **Teste de acesso a partir da Cloudflare.** Um Worker de teste, criado pelo administrador da conta
  (o Claude não tem acesso), busca o GTFS-RT e mede três coisas:
  - se a Prefeitura responde ao IP da Cloudflare;
  - **quanto de CPU leva para decodificar o feed (decide se o plano gratuito basta: limite de 10 ms)**;
  - o tamanho do retrato.

  Esse teste já está pendente desde 01/12 em `FONTES.md`. O Worker de teste e o passo a passo estão em
  `infra/worker-teste-gtfs-rt/` (ver o `LEIA-ME.md`).
- Comparar a versão do GTFS no BigQuery com o ZIP de junho/2026. Escolher a origem.
- Confirmar se o robô consegue ler `rj-smtr.monitoramento.gps_15_minutos_*` com filtro de data (base
  dos alertas de frota).
- Confirmar a licença das camadas de transporte da Prefeitura (pgeo3) e o estilo escuro do OpenFreeMap.
- Pedir à SMTR: o texto de atribuição e a unidade da velocidade.

### Fase 1: dados fixos (robô e build)
- Consultas GTFS (routes, trips, shapes, stops, stop_times da versão vigente) + cadastro em `fontes.py`
  + linha em `FONTES.md`.
- Correspondência `route_id` → código do painel, com teste automático.
- Geração de `site/public/dados/mapa/` (linhas, pontos por H3, trilhos, busca), com orçamento de peso
  testado.
- Testes Python seguindo o padrão (ruff e pytest).

### Fase 2: coletor ao vivo
- Worker em `infra/worker-ao-vivo/` (código versionado; implantação feita pelo administrador ou por
  um fluxo novo).
- Faz o seguinte:
  - busca ônibus e BRT a cada 30 s e o VLT pela Centralizada;
  - decodifica, liga as linhas, tira duplicados e descarta sinais velhos;
  - grava o retrato e o resumo por linha;
  - expõe uma rota de saúde (idade do retrato, situação dos fornecedores).
- **Testes com dados sintéticos** (posições inventadas, fora do Git real), porque posições reais não
  vão para o Git.

### Fase 3: mapa básico em `/mapa/`
- MapLibre + OpenFreeMap, claro e escuro.
- Ônibus, BRT e VLT com rumo; agrupamento em zoom baixo.
- Linha selecionada: traçado de ida e volta, pontos, ônibus da linha e filtro de sentido.
- Cartão da linha com a camada de transparência (5.1) e cartão do ônibus.
- Busca local (Ctrl/⌘+K), estado no endereço e compartilhar.
- Lista acessível, `prefers-reduced-motion` e tema.
- Links "Ver no mapa" no cartão da linha e no menu.

### Fase 4: perto de mim e pontos
- Geolocalização no aparelho; pontos próximos por H3.
- Próximos ônibus de cada linha no ponto, **por distância no trajeto** (fatos, sem minutos).
- Casa e Trabalho no aparelho.
- Painel de ponto na identidade do gabinete.
- Página ou estado `?ponto=`.

### Fase 5: alertas operacionais e histórico
- Consulta diária do GPS histórico oficial: veículos distintos por linha, hora e tipo de dia, só
  agregados, como fonte nova do robô.
- Alertas da seção 5.2, com metodologia publicada e limiares aprovados.
- "Ver dados" e "Baixar CSV" da situação ao vivo.

### Fase 6: evoluções (cada uma depende de aprovação)
- Previsão com o erro publicado (5.4).
- App instalável (PWA) com escopo em `/mapa/`.
- Modo TV / painel de ponto em tela cheia.
- Fluxo contínuo (SSE ou WebSocket via Durable Object) no lugar da consulta periódica, se o tráfego
  justificar.
- Busca de endereços por serviço externo.
- Mapa base próprio (Protomaps) com estilo do gabinete.

---

## 8. Decisões pendentes do gabinete

| # | Decisão | Recomendação |
|---|---|---|
| D1 | Contratar o **Workers Paid** da Cloudflare (US$ 5/mês no mínimo [V]) | **Decidir depois do teste da fase 0.** Se a decodificação do feed couber em 10 ms de CPU, ficar no plano gratuito. Se não couber, contratar: é o caminho mais simples. Também libera a atualização automática do "ônibus agora" |
| D2 | Domínio próprio gerenciado na Cloudflare (necessário para a opção A da seção 4.2) | Sim, se `mapatransportes.com` já for do gabinete; senão, a opção B |
| D3 | Mostrar o **número de ordem** do ônibus (o número pintado na lateral, não a placa) | Sim, no cartão do ônibus. É público, ajuda o passageiro a reconhecer o veículo e serve à fiscalização. Hoje o site deliberadamente não mostra; por isso precisa de decisão explícita |
| D4 | Permitir **previsão de chegada em minutos** (uma estimativa) | Não nas fases 3 a 5; reavaliar na fase 6, com o erro publicado |
| D5 | Limiares e textos dos **alertas** (5.2) | Aprovar na fase 5, depois de ver os números reais |
| D6 | Incluir **trem e barcas** (só traçado e estações, sem posição) | Sim. São transporte público; a regra do projeto cita "ônibus, BRT, vans, metrô, VLT" como exemplos |
| D7 | Pedir à SMTR o texto de atribuição e a unidade da velocidade | Sim, antes da fase 3 |

---

## 9. Riscos

| Risco | Efeito | Como reduzir |
|---|---|---|
| Fontes em beta mudam de formato | Mapa vazio | Validação no coletor, rota de saúde, aviso claro na tela, `/api/agora` como reserva por linha |
| Prefeitura bloqueia o IP da Cloudflare (como o site da SMTR bloqueia o GitHub para os PDFs) | Sem dado ao vivo | Testar na fase 0. Reserva: coletor no computador do gabinete (como o do IQT) ou num servidor próprio |
| Limite de 60 req/min por IP, com IP de saída compartilhado na Cloudflare | Respostas 429 | Um único coletor, ~4 consultas por minuto, recuo progressivo |
| GTFS defasado em relação ao Sistema RIO | Linhas sem traçado ou sem par | Teste automático de correspondência; aviso "linha sem traçado oficial" |
| Pico de acesso vindo do jornal | Custo ou cota | Retrato estático em CDN (opção A): o custo não cresce com os leitores |
| Leitura errada do mapa ("o ônibus está aqui agora") | Expectativa frustrada | Idade do sinal sempre visível; texto "posição de há ~1 min" |
| Tema político sensível | Questionamento | Serviço de informação, sem menção a campanha; textos revisados pelo gabinete e pela assessoria jurídica |

---

## 10. Fontes consultadas

**Repositório:**
- `CLAUDE.md`
- `PRODUCT.md`
- `docs/ARQUITETURA.md`
- `docs/FONTES.md`
- `docs/METODOLOGIA-LANDING.md`
- `functions/_lib/agora.js`
- `site/src/components/ilhas/OnibusAgora.jsx`
- `site/package.json`, `site/astro.config.mjs`
- `.github/workflows/`

**Catálogo data.rio** (lido pela API do ArcGIS):
- itens `997bc16cc4344a5cb0e48ab06cbdfd1f` (GTFS-RT);
- `bc16ed45dda5434999ed3e4e9dbee56f` (API Centralizada);
- `b577e4c4c0924888823b630bbdb2c6fd` (GTFS).

**Feeds e documentação oficial:**
- https://dados.mobilidade.rio/gtfs/realtime/onibus/vehicle-positions
- https://dados.mobilidade.rio/gtfs/realtime/brt/vehicle-positions
- https://its.mobilidade.rio/docs
- https://dados.mobilidade.rio/gtfs/schedule
- https://pgeo3.rio.rj.gov.br/arcgis/rest/services/Transporte_Trafego/Transporte_publico/MapServer
- https://github.com/RJ-SMTR/pipelines_v3/issues/691 (escopo do GTFS-RT: sem TripUpdates nem ServiceAlerts)

**Outras referências:**
- https://mobilitydatabase.org/feeds/gtfs/mdb-1791
- https://github.com/transitland/transitland-atlas/pull/2154

**Benchmark:** https://partiurio.com.br/ (HTML, manifest, service worker e bundles públicos; não
executado no navegador).

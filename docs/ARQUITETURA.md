# Arquitetura e decisões

## Princípios

1. **Direto na fonte.** Todo número sai do data lake da Prefeitura (BigQuery, projetos `rj-smtr`
   e `datario`) ou dos PDFs oficiais do IQT. Nenhum dado é copiado de outros painéis.
2. **Nada se perde.** O histórico é guardado em arquivos por dia; correções da Prefeitura geram
   versões novas e as antigas continuam no Git. Há ainda uma cópia mensal fora do Git (*release*).
3. **Nada errado vai ao ar sem aviso.** Antes de gravar, o robô confere colunas, valores vazios,
   chaves repetidas e volume. Um dia fora do normal é retido e vira aviso.
4. **Rastreável.** Cada fonte tem sua consulta SQL versionada em `pipeline/src/painel/consultas/`.
5. **Sem senha guardada.** O GitHub Actions entra no Google Cloud por federação de identidade.
6. **Privacidade.** Só números agregados. Nenhuma consulta lê placa, documento, cartão ou
   transação individual (há um teste automático para isso). No mapa, hexágonos com menos de
   10 embarques no dia ficam de fora.

## Fluxo dos dados

```
BigQuery (rj-smtr, datario)
   │  consultas parametrizadas por período (@inicio, @fim), simuladas antes de rodar
   ▼
pipeline/src/painel/atualizar.py
   │  normaliza tipos → confere → divide por dia → checa volume
   ▼
dados/historico/<fonte>/<AAAA>/<AAAA-MM-DD>.parquet     (fontes diárias)
dados/historico/<fonte>/<AAAA-MM-DD>.parquet             (retratos de cadastros)
dados/historico/iqt/<AAAA>T<n>.parquet                   (IQT por trimestre)
dados/execucoes/<AAAA>/<data-hora>.json                  (registro de cada execução)
   │
   ▼  scripts/construir-site.sh → python -m painel preparar-site
site/public/dados/  (gerado no build, fora do Git)
   │
   ▼  astro build
site/dist  → Cloudflare Pages
```

## Decisões

| Tema | Escolha | Por quê |
|---|---|---|
| Armazenamento | Parquet no próprio repositório, um arquivo por dia | Versionado, gratuito, público e auditável; arquivos por dia só crescem (não regravam meses inteiros) |
| Arquivos determinísticos | linhas ordenadas, zstd, sem metadados variáveis | Reprocessar um dia igual gera os mesmos bytes: o Git não registra mudança falsa |
| Correções da Prefeitura | releitura de uma janela por fonte (10 a 90 dias) | Transações atrasadas e revisões de subsídio e multas |
| Dia que some da fonte | o arquivo anterior é mantido | Uma falha momentânea da fonte não apaga histórico |
| Checagem de volume | mediana do mesmo dia da semana (8 semanas); fora de 0,2× a 5× é retido | Pega falhas graves sem confundir fim de semana ou feriado com erro |
| Custo | dry run antes de cada consulta; teto de 25 GB por consulta e 200 GB por execução | Mantém tudo dentro do 1 TB gratuito mensal do BigQuery |
| Site | Astro, estático, sem servidor | Rápido, barato, fácil de manter; filtros pesados rodam no navegador |
| Mapa (próxima fase) | MapLibre + hexágonos da própria SMTR + mapa base OpenFreeMap | Sem chave de API e sem custo |
| Fonte e cores | Source Sans 3 (texto) e Archivo condensada (títulos e números), servidas pelo próprio site (a Poppins só no nome do painel da barra do topo), e as cores das Notas Técnicas do gabinete | Identidade do mandato sem depender de serviços externos |
| Publicação | `publicar.json` + fluxo do modelo do Mandato GVPD | Padrão da equipe; tokens da Cloudflare ficam na organização |

## Fontes diárias e janelas de releitura

Ver [FONTES.md](FONTES.md).

## Landing com o Diário do Rio (em desenvolvimento, branch `landing-diario-do-rio`)

Fases 0 e 1 aprovadas em 01/12/2026; Fase 2 (páginas) feita na branch, aguardando aprovação.
Métricas em [METODOLOGIA-LANDING.md](METODOLOGIA-LANDING.md).

```
Leitor (celular) ──► site estático (Cloudflare Pages)
                       │  /            pergunta, busca, cidade em um minuto, rankings em passos
                       │  /linha/249/  cartão da linha + o mesmo roteiro (uma página por linha)
                       │  números do histórico: JSON gerado no build, como no painel
                       └──► /api/agora?linha=X ──► camada de cache (função, 30 s por linha)
                                                     └──► its.mobilidade.rio (uma chamada por linha a cada 30 s, no máximo)
Formulário de contatos (Fase 3) ──► função ──► banco na Cloudflare (D1). Sem envio de e-mails.
```

### Páginas (Fase 2)

- **Endereços:** `/` é a landing e a visão geral do painel passou para `/painel/` (as outras abas
  não mudaram). Cada linha tem `/linha/<código>/` e a imagem de compartilhamento
  `/linha/<código>.png`; `/linhas/` lista todas (serve também a quem está sem JavaScript) e
  `/como-calculamos/` explica as regras em linguagem simples.
- **Tudo estático:** as 433 páginas de linha e as 433 imagens saem no build, a partir de
  `site/public/dados/landing/*.json` (`src/lib/landing.ts`). Só o "ônibus agora" é consultado na
  hora. Em 01/12/2026, no computador do gabinete, o build do Astro levou cerca de 40 s e as páginas
  ficaram com 38 KB (inicial) e 59 KB (linha) de HTML, antes da compressão.
- **Ilhas React reaproveitadas:** busca (`SeletorLinhas` dentro de `ilhas/BuscaLinha.jsx`, que baixa
  `indice.json` quando o navegador está livre), gráfico de barras e "Ver dados / Baixar CSV"
  (`graficos/`), números que contam (`Indicadores`), títulos animados (`rb/`). Novas:
  `OnibusAgora.jsx`, `MovimentoLinha.jsx` e `Segmentos.jsx` (separado do ranking do painel). Os
  rankings são HTML estático com as classes do ranking do painel; o recorte (melhores, piores,
  empates) está em `src/lib/landing-comum.js`, testado em `site/tests/landing.test.mjs`.
- **Rolagem em passos:** cada ranking é um passo ("Passo 01 de 03"); em tela larga, a lista fica
  parada ao lado enquanto o texto rola. A entrada suave usa `data-revelar` (um observador no
  `layouts/Landing.astro`) e respeita "reduzir movimento".
- **Logo e imagens geradas no build:** `src/lib/marca.js` transforma a logo em curvas a partir da
  fonte Comfortaa (`@fontsource/comfortaa`, licença OFL) e serve `/marca/*.svg`, `/favicon.svg` e
  `/apple-touch-icon.png`. `src/lib/compartilhar.js` monta as imagens 1200×630 (`/linha/<código>.png`,
  `/compartilhar.png` e `/painel.png`) com o texto em curvas (Archivo condensada e Source Sans 3) e a
  logo do Diário do Rio embutida, e as converte para PNG com `@resvg/resvg-js`, sem carregar as fontes
  do sistema (com elas, cada imagem levava cerca de 2 s; sem elas, cerca de 30 ms).
- **Ranking completo em CSV:** `/dados/landing/ranking-<critério>.csv`, gerado no build (separador
  `;`, como os outros CSV do painel).
- **Logo do parceiro:** `site/public/parceiros/diario-do-rio.png` (enviada pelo jornal em 03/12/2026), mostrada
  numa placa branca no rodapé do site e no rodapé do cartão de compartilhar.

- **Por que a camada de cache:** a API de GPS não libera chamada direta do navegador (CORS), e não
  podemos repassar cada leitor para a Prefeitura. A função consulta uma linha por vez (cerca de
  3 KB por resposta), guarda a resposta por 30 s e devolve só o necessário: contagem por sentido e
  horário do dado.
- **Arquivos:** `functions/api/agora.js` (a rota, no formato das Pages Functions) e
  `functions/_lib/agora.js` (as regras). A pasta `functions/` fica na raiz porque o fluxo de
  publicação roda o `wrangler pages deploy` dali; ela vai ao ar junto com o site, sem passo extra.
  Testes em `site/tests/funcoes/` (`npm --prefix site run testar`, também no fluxo Verificar).
- **Proteções:** só aceita códigos de linha da lista do painel (`/dados/landing/indice.json`, lido
  do próprio site e guardado por 10 minutos); pede os 4 últimos minutos à API em paralelo, com
  limite de 8 s por chamada; se só parte das chamadas falhar, usa as que responderam.
- **Teste local, sem conta da Cloudflare:** `bash scripts/construir-site.sh` e depois, na raiz,
  `npx wrangler@4.168.0 pages dev site/dist` (porta 8788). Em 01/12/2026 a contagem da função
  bateu com a da API, pela mesma regra, em 3 rodadas (linha 249: 26 ônibus; 804: 10). Ao terminar,
  feche também os processos `workerd` (no Windows eles continuam abertos). A pasta `.wrangler/`
  que o teste cria fica fora do Git.
- **Data de compatibilidade:** sem arquivo de configuração do wrangler, a Cloudflare usa a data
  padrão. O código só usa recursos estáveis (`fetch`, Cache API, `AbortController`); o
  administrador pode fixar uma data em Settings → Functions do projeto, se quiser.
- **Por que uma linha por vez:** um minuto inteiro da API tem 13,5 MB de JSON. No plano gratuito,
  cada execução de função tem cerca de 10 ms de processamento, pouco para ler isso; uma linha cabe.
- **Cota do plano gratuito:** 100 mil execuções de função por dia, somando Workers e Pages
  Functions (arquivos estáticos não contam). Um pico vindo do jornal pode passar disso. Por isso o
  "agora" não se atualiza sozinho: consulta uma vez ao abrir o cartão e depois só quando a pessoa
  clica em "Atualizar" (liberado a cada 30 s), e mostra uma mensagem clara se a função falhar. O
  plano pago da Cloudflare (Workers Paid) resolve se o pico vier.
- **Histórico e agregados:** no robô diário, como fontes novas. Posições de GPS **nunca** vão para
  o Git, e não há commit a cada coleta (a Cloudflare aceita cerca de 500 publicações por mês).
- **Contatos (leads):** nunca no Git, nos registros do robô nem nos artefatos do GitHub (Fase 3).
  Decisão de 01/12/2026: só captação, sem envio de e-mails.
- **Hospedagem:** as funções usam o formato padrão de servidor web (`fetch`), que também roda num
  servidor próprio (VPS) se o gabinete migrar.

## Mapa ao vivo (`/mapa/`)

**Primeira versão feita na branch `mapa-ao-vivo` (08/12/2026), ainda não publicada.** Plano e decisões em
[PLANO-MAPA-AO-VIVO.md](PLANO-MAPA-AO-VIVO.md); fontes em [FONTES.md](FONTES.md).

```
GTFS da SMTR ──► painel preparar-mapa ──► site/public/dados/vivo/{rotas.json, linhas/<código>.json}   (build)
feeds GTFS-RT ──► /api/vivo (função, cache de 30 s) ──► retrato compacto da cidade                      (ao vivo)
/mapa/ (MapLibre, só nesta página) ──► lê os dois e desenha; o cartão da linha junta nota, ar e planejado
```

- `functions/_lib/gtfsrt.js` decodifica o protobuf; `functions/_lib/vivo.js` liga cada veículo à linha do
  painel e devolve linha, sentido, posição, rumo, idade do sinal e o código do veículo no GPS da
  Prefeitura (decisão D3, 08/12/2026). Placa e identificador de viagem nunca saem (teste cobre).
- **Blindagem contra oscilação do feed (Sprint 2):** a última leitura boa fica no cache (chave interna
  `/api/vivo-bom`, 10 min). Se uma leitura nova trouxer menos de 40% dos veículos dela, ou a Prefeitura
  não responder, a função serve a leitura boa com `oscilou: true` e `retrato_de`; o mapa mostra uma faixa
  com ícone e texto dizendo a idade. Sem leitura boa guardada, a leitura baixa vale como está.
- **Perto de mim:** `site/scripts/gerar-pontos-h3.mjs` (roda no build, depois do `npm ci`) agrupa os
  pontos das linhas por célula H3 (resolução 8) em `dados/vivo/pontos/<célula>.json`. O navegador baixa a
  célula da pessoa e as 6 vizinhas; a localização nunca sai do aparelho. O bloco (`PertoDeMim.jsx`) e o
  `h3-js` são um pedaço de JS à parte, baixado só quando a pessoa abre "Ônibus chegando perto de você".
  Distância e pontos que faltam saem do traçado oficial (`src/lib/mapa-pontos.js`); não há minutos
  estimados. Casa, Trabalho e linhas favoritas ficam no `localStorage`. Endereço do ponto: `?ponto=<id>&cel=<célula>`.
- A ilha `MapaVivo.jsx` é `client:only` e só existe em `/mapa/`: as outras páginas não carregam o MapLibre.
- Mapa base: OpenFreeMap (estilos `positron` e `dark`), sem chave. O MapLibre 6 precisa do arquivo do
  worker informado à mão (`setWorkerUrl`), senão o mapa fica em branco.
- Plano gratuito da Cloudflare: a função faz decodificação em cada chamada sem cache; a CPU de 10 ms por
  execução **não foi medida na Cloudflare** (teste em `infra/worker-teste-gtfs-rt/`). Se estourar, ver o
  plano, seção 4.2.

## Onda futura (histórico): mapa linha a linha

- **Dados que a Fase 1 já prepara:** traçado de cada sentido (`gtfs.shapes_geom`), pontos em
  ordem (`gtfs.stops` com `stop_times`), bairros por onde a linha passa
  (`datario.dados_mestres.bairro`) e posição ao vivo, pela mesma camada de cache, devolvendo só os
  veículos da linha.
- **Mapa:** MapLibre com mapa base OpenFreeMap (sem chave e sem custo), traçado da linha, pontos
  clicáveis e ônibus ao vivo atualizados a cada 30 a 60 s.
- **Contatos:** o mesmo formulário da Fase 3 (acompanhar as atualizações do painel e os novos painéis do mandato; não há aviso por linha).
- **O que falta:** (1) consulta de traçados e pontos por versão do GTFS, com o traçado
  simplificado para o celular; (2) confirmar com a SMTR que as posições podem ser exibidas no mapa
  (termos de uso da API); (3) decidir se haverá página por ponto; (4) uma lista dos pontos como
  alternativa acessível ao mapa.

## O que vem nas próximas fases

- **Fase 1:** abas Nota das linhas (IQT com consórcio e empresa), Mapa de calor com filtros de
  data e território, tabelas com busca, filtros, ordenação e CSV, datas de cobertura em cada aba.
- **Fase 2:** Demanda e pico, Gratuidade e integração, Rankings, BRT, Subsídio, Fiscalização,
  série histórica, fichas por linha e por bairro.
- **Fase 3:** Sistema Rio (IDT, quando publicado), avaliação de GPS em tempo quase real,
  domínio próprio.

## Mapa ao vivo: camadas, trilhos, busca local, movimento e alertas (sprint 3)

- `/api/vivo` junta ônibus e BRT (GTFS-RT) e o **VLT** (API Centralizada, `modo=vlt`, posição mais recente de cada
  trem em 2 minutos). Resposta traz `modos` (`onibus`/`brt`/`vlt`, paralelo a `linhas`). Se o VLT cair, vai em
  `feeds_fora_do_ar` e o resto segue.
- `site/scripts/gerar-trilhos.mjs` (no `construir-site.sh`) gera `dados/vivo/trilhos.json` (traçado e estações de
  metrô, trem, VLT e barcas, camadas `pgeo3`; ~11 KB gzip) fora do Git; falha de rede não derruba o build.
- `src/lib/mapa-camadas.js`: camadas, cores por modo, avisos "sem GPS ao vivo", busca local (linhas, bairros de
  `dados/mapa/bairros.json`, estações). O arquivo de bairros só baixa quando a pessoa digita.
- `src/lib/mapa-movimento.js` + `ilhas/useMovimentoSuave.js`: movimento entre duas leituras pelo traçado.
- `src/lib/mapa-alertas.js` + `ilhas/DadosAoVivo.jsx` (carregado sob demanda): alertas, "Ver dados", "Baixar CSV".
- Regras de cada alerta: `docs/METODOLOGIA-MAPA.md`.


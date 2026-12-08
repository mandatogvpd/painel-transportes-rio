# Metodologia do mapa ao vivo (`/mapa/`)

Regras de cada número e alerta do mapa. Texto do site é rascunho até o gabinete revisar. Nada aqui é estimado:
tudo é fato medido em dado oficial, e o mapa diz de quando é.

## Fontes

| O que | De onde | Quando |
|---|---|---|
| Posição de ônibus e BRT | GPS da Prefeitura (GTFS-RT, `dados.mobilidade.rio`) | a cada 30 s, pela camada de cache `/api/vivo` |
| Posição do VLT | API Centralizada da Prefeitura (`its.mobilidade.rio`, `modo=vlt`) | idem, no mesmo retrato |
| Traçado e pontos das linhas | GTFS da SMTR: **BigQuery** (`rj-smtr.gtfs.*`, sempre filtrado por `feed_start_date`) quando for mais novo que o ZIP público; senão o ZIP | no build |
| Metrô, trem, VLT e barcas (traçado e estações) | camadas oficiais da Prefeitura (`pgeo3`) | no build (`site/scripts/gerar-trilhos.mjs`) |
| Bairros | `site/public/dados/mapa/bairros.json` (limites oficiais) | no build |

Metrô, trem e barcas **não têm posição ao vivo** (as concessionárias não abrem). O mapa mostra só traçado e
estações e diz isso ao tocar num deles.

## Camadas

Ônibus, BRT, VLT, Metrô, Trem, Barcas e Pontos de ônibus podem ser ligados e desligados. Cada camada se distingue
por texto, traço (cheio ou tracejado) e cor da paleta validada dos gráficos; nunca só pela cor.

## Alertas operacionais

Sempre com ícone e texto. Aparecem no cartão de uma linha escolhida.

1. **Trecho sem ônibus.** Maior distância, **em km medida pelo traçado oficial**, entre dois ônibus seguidos do
   mesmo sentido, usando só os ônibus com sinal nos últimos 5 minutos. Não é convertida em minutos. Precisa de
   pelo menos 2 ônibus sobre o traçado no sentido. Ônibus a mais de 80 m do traçado não entram na conta. Se o
   ônibus cabe em dois trechos do traçado (linha que passa duas vezes pelo mesmo lugar), vale o primeiro, então o
   vão pode sair menor que o real, nunca maior. **Não há limite a partir do qual o vão vira "problema":** o
   número é mostrado sempre que existe. Definir um limite é decisão do gabinete.
2. **Sem sinal.** Nenhum ônibus da linha com sinal nos últimos 5 minutos **e** a linha tem partidas programadas
   agora (`planejado` do cartão da linha, faixa horária e tipo de dia de Brasília). **Diferença em relação ao
   pedido (15 min):** o retrato ao vivo só guarda 5 minutos de sinal, então o alerta diz "últimos 5 minutos". Para
   exigir 15 minutos seria preciso guardar histórico por linha, o que não existe hoje.
3. **Frota abaixo do normal: NÃO implementado, de propósito.** O BigQuery tem GPS por veículo
   (`gps_onibus_conecta`, `gps_onibus_zirix`, `gps_v2_onibus_*`, ~0,5 GB por dia consultado), mas conta veículos
   **distintos por hora** (3.400 a 3.900 às 15h–17h de 08/12/2026), enquanto o mapa conta veículos com sinal **agora**
   (2.905 às 19h08 do mesmo dia). Comparar um com o outro daria falso alarme todo dia. Antes de usar, é preciso
   montar a linha de base na mesma definição do ao vivo (janelas de 5 minutos, só veículos ligados a uma viagem) e
   mostrar que as duas contagens coincidem. As tabelas `gps_15_minutos_*` estão **paradas** (a do SPPO termina em
   08/2026; as demais, em 03 e 04/2026) e não servem.

## Movimento suave

Só entre **duas leituras reais** do mesmo veículo (mesma linha e mesmo código), andando pelo traçado da linha:
a posição mostrada vai da leitura anterior até a nova e **para nela**. Nunca se mostra posição à frente da última
leitura. Em consequência, o ícone aparece com cerca de uma leitura (30 s) de atraso em relação ao sinal. Regras:

- só com zoom 13 ou mais e só para o que está na tela;
- sem animação se o ônibus sai do traçado (mais de 80 m), anda para trás, está parado (menos de 3 m) ou "anda" mais
  de 1,2 km entre duas leituras (salto de GPS): nesses casos o ícone só pula;
- pausa na hora com a aba escondida e, com `prefers-reduced-motion`, vai direto para a posição nova;
- controle de fluidez: se atualizar o mapa custa mais de metade do tempo de um quadro a 50 quadros por segundo, as
  atualizações são espaçadas (33, 66, 100 e 200 ms) e, passando disso, a suavização desliga sozinha.

## Dados e privacidade

- "Ver dados" e "Baixar CSV" trazem só contagens por linha (veículos com sinal, ida, volta), sem posição e sem
  código de veículo.
- O código do veículo (ordem) aparece só no cartão do ônibus tocado, com o aviso de que pode não ser o número
  pintado na lateral. Placas não saem do robô.
- A localização da pessoa nunca sai do aparelho; a busca por bairro, linha e estação roda toda no navegador.

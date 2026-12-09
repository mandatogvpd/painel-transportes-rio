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

1. **Trecho sem ônibus / Espaço entre ônibus.** Maior distância, **em km medida pelo traçado oficial**, entre dois
   ônibus seguidos do mesmo sentido, usando só os ônibus com sinal nos últimos 5 minutos. Não é convertida em
   minutos. Precisa de pelo menos 2 ônibus sobre o traçado no sentido. Ônibus a mais de 80 m do traçado não entram
   na conta. Se o ônibus cabe em dois trechos do traçado (linha que passa duas vezes pelo mesmo lugar), vale o
   primeiro, então o vão pode sair menor que o real, nunca maior.
   **Critério proporcional (decisão do gabinete, 09/12/2026):** a medida aparece sempre que há 2 ou mais ônibus
   no sentido, como fato neutro (título "Espaço entre ônibus", ícone de informação, cor comum). Só ganha o
   destaque de atenção (título "Trecho sem ônibus", ícone de alerta) quando o maior vão é **50% ou mais da
   extensão total do traçado daquele sentido**. O texto traz os dois números ("2,5 km de 5,0 km do traçado (50%)").
   O critério por fração vale para linhas curtas e longas; ele não diz que há problema, diz que metade do percurso
   está sem ônibus com sinal.
2. **Sem sinal.** Nenhum ônibus da linha com sinal nos últimos 5 minutos **e** a linha tem partidas programadas
   agora (`planejado` do cartão da linha, faixa horária e tipo de dia de Brasília). **Diferença em relação ao
   pedido (15 min):** o retrato ao vivo só guarda 5 minutos de sinal, então o alerta diz "últimos 5 minutos". Para
   exigir 15 minutos seria preciso guardar histórico por linha, o que não existe hoje.
3. **Frota abaixo do normal (09/12/2026).** Aparece quando a quantidade de ônibus **com sinal agora** na linha é
   **menor que 50% da mediana habitual** do mesmo dia da semana e da mesma hora nas últimas 8 semanas. Mostra
   sempre os dois números lado a lado: "4 ônibus com sinal agora · mediana habitual: 10 (terças-feiras, 10h,
   últimas 8 semanas)". Regras completas:
   - **Fonte:** `rj-smtr.monitoramento.gps_onibus_conecta` (fonte `gps_frota_5min`, `fontes.py`). A
     `gps_onibus_zirix` traz **os mesmos veículos** por outro caminho (3.758 ids em comum entre ~3.800 num dia
     medido, 02/12/2026): somar as duas contaria cada ônibus duas vezes, então só a Conecta é usada. As tabelas
     `gps_v2_*` cobrem só ~170 a 240 veículos e `gps_15_minutos_*` estão paradas. Cobertura da Conecta: os 66 dias
     de 05/10 a 09/12/2026 presentes, com ~3.850 veículos por dia.
   - **Janela de 5 minutos:** para cada linha, hora e dia, conta veículos **distintos** com status "Em operação"
     em cada uma das 12 janelas de 5 minutos da hora (janela sem veículo vale 0) e guarda a mediana, o mínimo e o
     máximo das 12. Nunca o identificador do veículo nem posições.
   - **Referência:** mediana, entre os dias do mesmo dia da semana nas últimas 8 semanas, da mediana horária.
     Exige **4 dias ou mais** (de até 8). Feriados e pontos facultativos (dia cujo tipo no calendário da SMTR
     difere do usual do dia da semana) ficam fora. O dia anterior só entra quando o robô o grava.
   - **Só ônibus (SPPO)** e só com o retrato íntegro: sem alerta se o GPS "oscilou", está atrasado ou parcial.
   - **Mediana habitual menor que 4: sem alerta** (50% de 3 ônibus é ruído). Acréscimo à regra pedida.
   - **Dia anômalo:** o robô retém um dia cujo volume foge do normal (checagem comum a todas as fontes). Exemplo
     real: em 26/10/2026 a SMTR classificou quase todos os veículos como "Operando fora trajeto" (234 mil leituras
     "Em operação" contra ~5 milhões nos dias normais) e o dia foi retido, ficando fora da referência.
   - **Limite conhecido (diferença de definição):** o retrato ao vivo (GTFS-RT) tem **menos veículos** que o
     histórico. Medido em 08–09/12/2026, nas linhas em comum: ao vivo ≈ **86%** do histórico "Em operação" (2.691
     contra 3.142; mediana por linha 0,86, p10 0,6). Esse viés sistemático é menor que a folga de 50% do alerta,
     mas faz a linha pequena chegar mais perto do limite do que chegaria com a mesma definição nos dois lados.
     Não foi aplicado nenhum fator de correção (seria estimar). Por isso o texto sempre traz os dois números.
   - **Feriado de dia útil (corrigido em 09/12/2026):** o projeto não tem lista própria de feriados (o
     `OnibusAgora.jsx` só avisa que "feriado segue o quadro de domingo"; não o detecta). Quem sabe é o calendário
     da SMTR (`rj-smtr.planejamento.calendario`), que já traz as datas futuras com feriados e pontos facultativos
     como "Domingo". O `preparar-mapa` lê os próximos 30 dias desse calendário (poucos KB) e grava, em
     `periodos.frota`, `dias_especiais` (datas cujo tipo difere do dia da semana) e `calendario_ate`. No navegador,
     em dia de feriado o alerta compara com a base de **domingo** e o texto diz "feriado, quadro de domingos".
     **Sem calendário** (build sem BigQuery, consulta falhou) **ou com a data além de `calendario_ate`, o alerta
     de frota fica calado**: um falso alarme na cidade inteira é pior que o silêncio. Como o site é refeito todo
     dia, a lista se renova sozinha; pontos facultativos decretados de última hora entram na rodada seguinte.
   - **Custo:** carga inicial das 8 semanas (13/10 a 08/12/2026) = **19,82 GB** lidos no BigQuery; por dia, cerca de
     0,42 GB por dia lido (o robô lê o dia novo e relê o último dia guardado: ~0,84 GB por execução diária).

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

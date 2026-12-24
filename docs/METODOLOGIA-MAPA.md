# Metodologia do mapa ao vivo (`/mapa/`; desde 17/12/2026, `/` é a landing e links antigos do mapa na raiz seguem para `/mapa/`)

Regras de cada número e alerta do mapa. Texto do site é rascunho até o gabinete revisar. Tudo é fato medido em dado
oficial, e o mapa diz de quando é. A única exceção são as **estimativas**, liberadas em 17/12/2026 e sempre rotuladas
como tal: o "Previsto × real" da linha, os ônibus previstos e o "a X min daqui" (seções no fim deste arquivo).

## Fontes

| O que | De onde | Quando |
|---|---|---|
| Posição de ônibus e BRT | GPS da Prefeitura (GTFS-RT, `dados.mobilidade.rio`) | a cada 12 s no navegador, sobre uma leitura guardada por 10 s na borda (`/api/vivo`; rodada de 12/12/2026) |
| Posição do VLT | API Centralizada da Prefeitura (`its.mobilidade.rio`, `modo=vlt`) | idem, no mesmo retrato |
| Traçado e pontos das linhas | GTFS da SMTR: **BigQuery** (`rj-smtr.gtfs.*`, sempre filtrado por `feed_start_date`) quando for mais novo que o ZIP público; senão o ZIP | no build |
| Metrô, trem, VLT e barcas (traçado e estações) | camadas oficiais da Prefeitura (`pgeo3`) | no build (`site/scripts/gerar-trilhos.mjs`) |
| Bairros | `site/public/dados/mapa/bairros.json` (limites oficiais) | no build |

Metrô, trem e barcas **não têm posição ao vivo** (as concessionárias não abrem). O mapa mostra só traçado e
estações e diz isso ao tocar num deles.

## Camadas

Ônibus, BRT, VLT, Metrô, Trem, Barcas e Pontos de ônibus podem ser ligados e desligados. Os ônibus têm três aparências (Simples, Pílula e
Realista em 3D); a escolha muda só o desenho, não os dados. Cada camada se distingue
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
leitura. Em consequência, o ícone aparece com cerca de uma leitura (a cada 10 a 22 s, desde 12/12/2026; antes 30 s) de atraso em relação ao sinal. Regras:

- só com zoom 13 ou mais e só para o que está na tela;
- sem animação se o ônibus sai do traçado (mais de 80 m), anda para trás, está parado (menos de 3 m) ou "anda" mais
  de 1,2 km entre duas leituras (salto de GPS): nesses casos o ícone só pula;
- pausa na hora com a aba escondida e, com `prefers-reduced-motion`, vai direto para a posição nova;
- **Seguir este ônibus:** a câmera acompanha o veículo **quadro a quadro** enquanto ele desliza (o centro do mapa é o próprio
  ícone) e solta ao arrastar o mapa ou em "Parar"; sem movimento suave (zoom longe, "reduzir movimento") segue a cada leitura;
- controle de fluidez: se atualizar o mapa custa mais de metade do tempo de um quadro a 50 quadros por segundo, as
  atualizações são espaçadas (33, 66, 100 e 200 ms) e, passando disso, a suavização desliga sozinha.

## Radar de atrasos e lentidão

> **Atualizado em 11/12/2026 (3):** o botão agora se chama **Radar de trânsito** e o painel tem só três blocos (veja "Rodada de 11/12/2026 (3)" no
> fim desta seção). A opção "Trajetos congestionados" (linhas pintadas) e o texto "Entenda o cálculo" saíram da tela; as regras abaixo continuam
> valendo e **este documento é o lugar do "como calculamos"**.

Botão na régua do mapa (`Radar de trânsito`). **Só fatos medidos**: cada item sai de uma leitura real do GPS da Prefeitura ou
de um quadro oficial da SMTR, e o mapa diz de quando é. Nada é estimado, previsto ou "sentido". Código: `site/src/lib/mapa-radar.js`
(sem tela, testado em `site/tests/mapa-radar.test.mjs`) e `site/src/components/ilhas/useRadar.js`.

### 1. Linhas críticas agora
São as mesmas regras de "Alertas operacionais" (acima), só o nível **atenção**, aplicadas a todas as linhas com arquivo de traçado:

| Situação no Radar | Regra (a mesma do alerta da linha) | Marca no mapa |
|---|---|---|
| **Frota abaixo do normal** | ônibus em circulação agora abaixo de **50% da mediana das últimas 8 semanas** para esta faixa de horário e tipo de dia | aro âmbar nos ônibus da linha |
| **Grande vão** ("Trecho sem ônibus") | trecho do traçado sem nenhum ônibus com **50% ou mais** da extensão do sentido | aro âmbar |
| **Sem sinal** | **partidas programadas na faixa** (quadro oficial) e **nenhum ônibus** da linha com sinal agora | aro âmbar |

A lista ordena **sem sinal, depois vão maior, depois frota**; no empate, mais ônibus e depois o código. As linhas que **não** estão
críticas ficam **esmaecidas** no mapa enquanto o Radar está ligado. A frota habitual só vale para ônibus e só quando o retrato está
íntegro (se o feed de ônibus está atrasado ou incompleto, o alerta de frota **não é emitido**: um falso alarme na cidade inteira é pior
que o silêncio). **Limitação:** a linha de base de 8 semanas (`habitual`) vem do BigQuery; sem ela, o alerta de frota não existe e o
Radar só mostra vão e sem sinal.

### 2. Retenção medida no asfalto
Mede **onde vários ônibus em viagem andaram quase nada em dois intervalos seguidos do GPS**. Regra exata (calibrada em 11/12/2026, ver "Rodada de 11/12/2026" abaixo):

1. **Leituras que contam.** Para cada ônibus (linha + código do veículo, `ordem`), guarda-se a leitura anterior. Só forma um **par** quando
   a **hora do próprio GPS do veículo mudou** (hora do GPS = hora do retrato − idade da leitura); retrato repetido ou fora de ordem não
   cria par. O intervalo entre as duas leituras tem de ser de **20 a 180 segundos**.
2. **Ônibus retido** = **velocidade média abaixo de 5 km/h** (deslocamento em linha reta entre duas leituras ÷ tempo entre elas) em **2 intervalos seguidos**, ou seja, **3 leituras** do mesmo ônibus. Um intervalo mais rápido, um intervalo longo demais ou a troca de sentido zera a contagem.
3. **Quem entra na conta.** Só ônibus **em viagem** (sentido ida ou volta) e **com código do veículo**; ônibus sem viagem atribuída (garagem,
   deslocamento vazio) ficam de fora. Leitura mais velha que **120 s** não conta como "agora" (era 240 s) e o ônibus tem de estar com o **sinal vivo**: se a hora do GPS dele fica parada por
   **90 s sem hora nova do GPS** (medido em tempo, não em número de retratos, desde 12/12/2026, quando o retrato passou a vir a cada 12 s), ele perdeu o sinal e a medida antiga é descartada. Sem **traçado conhecido** da linha, o ônibus também não conta
   (não dá para provar que não está num terminal, ponto final ou regulador).
4. **Trecho.** Os retidos são agrupados em **células de ~275 m** (0,0025° de latitude); células vizinhas (8 direções) com retidos se
   unem, porque um engarrafamento passa de uma célula para outra.
5. **Quando vira "retenção".** O trecho precisa ter **pelo menos 3 ônibus retidos**, de **pelo menos 2 linhas diferentes**, e os retidos
   têm de ser **60% ou mais** dos ônibus medidos ali (rua cheia de ônibus andando normalmente não é retenção). Isso evita confundir
   uma parada de ponto com engarrafamento.
6. **Quando mostra.** A primeira medida aparece depois de **três leituras do mesmo ônibus** (cerca de 2 minutos depois de abrir o mapa);
   antes disso o painel diz "Medindo…". Medida com leitura de mais de 2 minutos deixa de valer; se nenhum ônibus tem leitura mais
   nova que isso (GPS da Prefeitura congelado), o painel diz há quanto tempo não vem leitura, em vez de "Medindo…" (23/12/2026).

**Limitação conhecida:** o GPS não diz se o ônibus está parado por ordem ou por engarrafamento. Os primeiros e últimos **200 m** do traçado
(terminais, pontos reguladores) ficam fora da conta, mas uma garagem sem traçado conhecido ainda pode aparecer. O painel mostra o número de
ônibus e as linhas para a pessoa julgar. O Radar não substitui o COR-Rio.

### 3. Interdições oficiais
Lista as interdições e avisos de trânsito do **COR-Rio** (mesma fonte e mesmas regras de "Fonte dos avisos de trânsito" do painel); o
Radar só repete o texto oficial.

## Dados e privacidade

- "Ver dados" e "Baixar CSV" trazem só contagens por linha (veículos com sinal, ida, volta), sem posição e sem
  código de veículo.
- O código do veículo (ordem) aparece só no cartão do ônibus tocado, com o aviso de que pode não ser o número
  pintado na lateral. Placas não saem do robô.
- A localização da pessoa nunca sai do aparelho; a busca por bairro, linha e estação roda toda no navegador.

## Rodada de 10/12/2026: o que mudou nas regras

- **Retenção medida** (regra de 10/12; as pontas passaram a 200 m e o critério mudou em 11/12): veículos parados nos primeiros e últimos 150 m do traçado (terminais e pontos finais) não contam
  como retidos, nem entram nos "medidos".
- **Trajetos congestionados** (regra de 10/12, **substituída em 11/12/2026**, veja abaixo): só trechos com retenção ou espaço grande medido. Retenção: ≥ 8 veículos parados = vermelho,
  6–7 = laranja, 4–5 = amarelo. Vão entre ônibus: ≥ 60% do traçado = vermelho, ≥ 40% = laranja; com frota abaixo de 50% do
  habitual, o traçado todo fica vermelho. VLT fica fora. "Sem sinal" aparece só na lista do Radar, não como trajeto.
- **Linguagem:** "passa a cada ~13 min (previsto: 10 min)", "demora 30% a mais que o previsto"; a metodologia fica em
  "Entenda o cálculo". Os números continuam os mesmos, só mudou a forma de dizer.
- **IQT:** faixas de cor em `lib/mapa-iqt.js` (ver `docs/OPERACAO.md`). A nota é a oficial da Prefeitura, sem alteração.
- **Endereço de Casa/Trabalho:** a geocodificação era explícita e sob demanda (regra de 10/12; em 11/12 passou a sugerir enquanto a pessoa digita, veja abaixo).

## Rodada de 10/12/2026 (3): linha, relatos e avisos

- **Distância ao próximo ponto**: calculada sobre o traçado oficial da linha, a partir da posição do ônibus. Não mostramos minutos de espera, porque não há previsão oficial.
- **Como costuma ser**: espera média medida pelo robô (dia útil, manhã) comparada ao intervalo previsto do quadro oficial. Sábado e domingo só aparecem quando há dado.
- **Selo de ar-condicionado**: aparece com 90% ou mais de frota com ar no cartão oficial da linha.
- **Melhor opção agora**: entre as linhas que passam no ponto, ordena por proximidade do ônibus mais perto, depois IQT e depois % de ar. É uma sugestão e não um ranking oficial.
- **Relatos**: avisos anônimos de quem espera a linha, válidos por 1 hora. Não são dados oficiais e aparecem sempre como "relatos". Limite por hash de IP diário; nada de identificação pessoal.
- **Sino**: aviso quando o ônibus fica a menos de 500 m do ponto ou a 2 pontos; silêncio de 10 min por linha/ponto depois de avisar.
- **Como chegar**: coordenadas dos destinos são de referência; a distância a pé usa o OSRM/OpenStreetMap com coordenadas arredondadas.

## Rodada de 10/12/2026 (4): ônibus, gráfico e avisos da linha

- **Pelo caminho**: a posição do ônibus é projetada no traçado oficial; a distância até cada ponto é medida ao longo do traçado. Sem minutos de espera.
  Ônibus a mais de ~150 m do traçado: não se mostram próximos pontos.
- **Situação do ônibus**: "Em movimento" se andou 25 m ou mais entre duas leituras com 20 s ou mais de intervalo; "Parado" se ficou em até 12 m;
  nos demais casos, só "Sinal · há N s". O retrato do GPS não traz velocidade.
- **Gráfico por hora**: saídas previstas na faixa do quadro oficial ÷ horas da faixa (média). Nada além dessa divisão.
- **Avisos da linha**: (1) alertas operacionais já descritos acima; (2) boletins vigentes do COR cujo título cita um bairro por onde a linha passa ou
  uma ponta do trajeto. É um cruzamento de nomes: o aviso mostra o título do COR sem resumir, o motivo ("a linha passa por X") e o link.
- **Endereços**: a base oficial (IPP) é a primeira fonte; "só a rua" e "aproximado" são avisados na lista. O pino arrastável é a correção final.
- **VLT**: nomes, cores e extremos informados pelo gabinete; sentido do trem inferido pela direção ao longo do trilho.

## Rodada de 11/12/2026: calibração dos "Trajetos congestionados" (branch `mapa-ao-vivo`)

**O defeito que havia.** O modo pintava quase a cidade inteira porque o critério antigo marcava como congestionamento situações normais:

1. **Vão entre ônibus.** Qualquer linha com 2 ou mais ônibus num sentido e um espaço de 40% do traçado entre dois ônibus seguidos era
   pintada. Em linha comprida com poucos ônibus isso é o normal (é pouca frota, não trânsito); quase toda linha passava no teste.
2. **Frota abaixo do normal.** Com menos de 50% da mediana habitual (mesmo com mediana de 4 ônibus), o **traçado inteiro** da linha era
   pintado de vermelho, de ponta a ponta, por causa de um número e não de um lugar.
3. **Retenção.** Bastava **uma leitura** com até 25 m de deslocamento (~3 km/h em 30 s, o que é um ônibus no ponto ou no semáforo) em 4
   ônibus de 3 linhas, e cada linha retida era pintada ±300 m, sem limite de quantos trechos.

**A regra nova** (só anomalias reais, constantes em `site/src/lib/mapa-radar.js` e `mapa-congestionamento.js`):

| Situação | Critério | Cor |
|---|---|---|
| **Retenção medida** | **3 ou mais ônibus** de **2 ou mais linhas**, na mesma região (~275 m), com **velocidade média abaixo de 5 km/h em 2 intervalos seguidos** do GPS (3 leituras), fora de **200 m das pontas do traçado** (terminais e pontos reguladores), e os retidos são **60% ou mais** dos ônibus medidos ali | 3–5 ônibus amarelo, 6–7 laranja, 8 ou mais vermelho |
| **Desvio grave: vão extremo** | **só com a base habitual da própria linha** (ônibus; mediana de 6 ou mais): frota agora abaixo de **60%** do habitual **e** vão sem ônibus de **70% ou mais** do traçado e **4 km ou mais** | laranja de 70%, vermelho a partir de 85% |
| **Desvio grave: frota severa** | frota abaixo de **30%** do habitual (mediana de 6 ou mais) | laranja; vermelho abaixo de 15% |

- O desvio grave pinta **só o pedaço sem ônibus**, nunca o traçado todo. Sem base habitual (sem matriz de 8 semanas ou sem calendário
  válido) ou com o retrato incompleto, **nada é pintado**: falso alarme na cidade inteira é pior que o silêncio.
- A retenção pinta o traçado de cada linha retida só ±**200 m** em volta dos ônibus parados.
- **Limite:** o mapa mostra no máximo as **15 anomalias** mais graves da cidade (ordem: nível e depois severidade). Uma retenção que pinta
  várias linhas conta como uma anomalia. O painel avisa quando há mais que isso.
- BRT, VLT e "sem sinal" não viram trajeto (continuam na lista de linhas críticas do Radar).

**Pontos do Radar.** Os pontos de retenção e de linha crítica agora são camadas nativas do mapa (círculos e um halo pulsante desenhados pelo
próprio MapLibre, a partir de GeoJSON), presos às coordenadas em qualquer zoom ou arrasto. Eles não têm foco de teclado; os mesmos itens
estão como botões na lista do painel do Radar. Com "reduzir movimento", o halo fica parado.

**Endereços de Casa e Trabalho.** A busca devolve na hora sugestões locais (índice de logradouros do próprio site) e, depois de uma pausa
na digitação (~240 ms), consulta o servidor, que pergunta em paralelo à Prefeitura (IPP) e ao Photon, com prazos curtos (IPP 2 s; CEP 1,5 s;
reserva 2 s). Resultado do IPP com número da porta tem prioridade; o Nominatim só entra se tudo mais vier vazio. O texto digitado sai do
aparelho para o servidor (e do servidor para esses serviços), nunca a localização da pessoa; a resposta fica em cache de borda por texto normalizado.

## Rodada de 11/12/2026 (3): Radar de trânsito simplificado e retenções só com sinal vivo (branch `mapa-ao-vivo`)

**Defeito dos círculos laranja vazios.** Com o Radar ligado, o quadro do movimento suave (`useMovimentoSuave.js`) regravava a fonte `radar`
com **um ponto por ônibus de cada linha crítica** (função antiga `dadosDoRadar`). Esses pontos não tinham número nem item na lista e, por
cima, o clique não fazia nada. A função foi apagada: a fonte `radar` só recebe os itens da lista (`radarItens` em `MapaVivo.jsx`).

**O que o Radar mostra agora** (só três blocos no painel):

1. **Trânsito lento agora** (era "Trechos com retenção de ônibus, medida agora"): cada retenção real vira **um item na lista e um ponto no mapa**,
   com o número de ônibus dentro. Tocar no ponto do mapa seleciona o item na lista (que rola até ele, contorno vermelho; o ponto ganha aro
   amarelo) e aproxima o mapa; tocar no item da lista faz o mesmo. **Não há mais teto**: toda retenção que passa nas regras aparece (antes: 12 no mapa
   e 6 na lista).
2. **Linhas com maior demora agora**: as linhas críticas da seção 1, com texto direto ("Grande intervalo sem ônibus (Ida)", "Poucos ônibus rodando
   agora", "Sem ônibus com sinal agora") e o nome da linha. A lista mostra 8 e tem "Ver mais N linhas". As linhas **não têm ponto no mapa** (uma linha não é
   um lugar): os ônibus delas ficam em destaque e as demais linhas esmaecem.
3. **Avisos do COR de hoje** (recolhido): o número no selo é a quantidade real de avisos do dia.

**Retenção só com sinal vivo e fora de terminais.** Regras novas, além das já descritas na seção 2:

- Leitura com mais de **120 s** não conta (antes 240 s).
- Ônibus cuja **hora do GPS não avança por 90 s** (medido em tempo; era "3 retratos seguidos" quando o retrato vinha a cada 30 s) perde a medida: transmissor parado ou congelado não é trânsito.
- Ônibus **sem traçado conhecido** da linha não entra (o Radar não consegue provar que ele está fora de terminal, ponto final ou regulador); ele
  volta à conta quando o arquivo do traçado chega. Garagem e deslocamento vazio já ficavam de fora por não terem viagem atribuída.
- A velocidade e o agrupamento seguem os de antes (menos de 5 km/h em 2 intervalos seguidos; 3 ônibus de 2 linhas; 60% dos medidos).

**Saiu da tela:** a opção "Trajetos congestionados" (linhas pintadas, legenda e o teto de 15 anomalias) e o bloco "Entenda o cálculo". O módulo
`lib/mapa-congestionamento.js` **foi apagado em 12/12/2026** (junto com o teste); a seção "calibração dos Trajetos congestionados" abaixo é só histórico.
O mesmo vale para as regras de linhas pintadas citadas nela.

## Rodada de 12/12/2026: Radar em duas abas (branch `mapa-ao-vivo`)

O painel do Radar tem agora duas abas, cada uma com o seu contador:

- **Trânsito lento:** as retenções medidas (regras acima). Só nesta aba o mapa mostra os pontos numerados de retenção. Subtítulo: "Trechos com ônibus quase parados agora".
- **Linhas demorando:** as linhas com grande intervalo, frota muito baixa ou sem ônibus com sinal (mesmas regras de antes). Só nesta aba os ônibus dessas linhas ficam em destaque e as demais esmaecem. Subtítulo: "Linhas com poucos carros ou grande vão agora".

Nada mudou nos critérios (GPS vivo em até 120 s, 90 s com a mesma hora do GPS zeram a medida, traçado exigido, fora de garagem e terminal). A faixa "Avisos do COR de hoje" é o mesmo componente da tela inicial (`AvisosTransito.jsx`, com selo de contagem), e só conta avisos vigentes de hoje.

## Rodada de 14/12/2026: posição "anterior" e GPS contínuo

- **Par anterior → atual.** O `/api/vivo` passou a informar, para cada veículo que andou mais de 15 m, a **penúltima leitura real** do GPS (`ant`, com a idade em segundos). Não há extrapolação:
  o mapa só desliza entre duas posições que a Prefeitura de fato informou. A leitura anterior vale até 3 minutos de diferença; veículos parados ou sem par aparecem na posição atual, como antes.
  O intervalo da animação é o intervalo real entre as duas leituras (limitado entre 12 e 60 s).
- **Minha localização.** Dados do GPS do aparelho ficam só no aparelho: nada é enviado a servidor nem guardado. O rastreio liga só com o toque do botão, pausa com a aba escondida e desliga
  ao limpar. Distâncias a pé e pontos em volta são recalculados apenas depois de andar mais de 45 m.
- **Volta à aba.** Sem novo pedido se a leitura na tela tem menos de 12 s ou se a ausência foi menor que 15 s; o aviso "Atualizando..." só aparece com sinal realmente atrasado (> 60 s) ou pedido lento (> 4 s).

## Previsto × real e ônibus previstos (18/12/2026, branch `etapa-1`, Rodada A)

É **estimativa**, rotulada assim no cartão da linha e no mapa. Código: `site/src/lib/mapa-previsto.js` (testes em
`site/tests/mapa-previsto.test.mjs`); dados gerados no build por `pipeline/src/painel/mapa.py` (`quadro_previsto`).

**De onde vem cada número**
1. **"Agora o seu ônibus deveria passar a cada X minutos"**: o quadro oficial de saídas da SMTR que o cartão já mostra
   (`planejado`: partidas por faixa horária de 3 h, sentido e tipo de dia). Intervalo = duração da faixa ÷ partidas
   (ex.: 20 saídas entre 18:00 e 20:59 = a cada 9 min). Só quando a linha **não tem** quadro oficial no painel é que vale o
   intervalo do GTFS (`frequencies.txt`), e o cartão diz qual fonte usou.
2. **Duração da viagem**: a viagem-modelo do GTFS da SMTR (`stop_times` da viagem de cada janela de `frequencies`),
   por sentido, tipo de dia (útil, sábado, domingo) e faixa horária. Com variantes, média pesada pela frequência de cada uma.
   Viagens acima de 300 min são descartadas (erro de cadastro). **Desde a Rodada B (18/12/2026)** a cópia do BigQuery
   (`rj-smtr.gtfs.stop_times` com `arrival_time`/`departure_time`, `rj-smtr.gtfs.frequencies` e `trips.service_id`, sempre
   filtrados por `feed_start_date = @feed`) traz esses horários: o build da `main` (`PAINEL_EXIGIR_BIGQUERY=1`) usa a versão
   mais nova do feed. O ZIP público fica de reserva só quando a versão escolhida não tem horários (build local sem acesso ao
   BigQuery, por exemplo), e aí vale o feed do ZIP (hoje 01/01/2024 a 31/12/2026). `rotas.json` diz qual versão foi usada
   (`previsto_gtfs`).
3. **"X no GPS agora · Y previstos na faixa"**: X é a contagem real do GPS no sentido; Y = duração ÷ intervalo, isto é, a
   média de ônibus rodando ao mesmo tempo num sentido se o quadro for cumprido (lei de Little), arredondada.
4. **Ônibus previstos no mapa** (chave "Mostrar ônibus previstos (estimativa)", desligada por padrão): saídas espaçadas pelo
   intervalo de agora, ancoradas no início da faixa horária; cada uma é posta no traçado oficial na fração
   (agora − saída) ÷ duração. A posição depende só do relógio, então avança sozinha (de 1 em 1 s; de 30 em 30 s com "reduzir
   movimento"; parada com a aba oculta). Desenho: anel tracejado e oco, com miolo translúcido e rótulo "previsto" de perto,
   bem diferente da pílula cheia do GPS; legenda "Posição prevista · estimativa pelo quadro oficial da Prefeitura". Teto de
   60 marcadores.

**Quando não aparece:** sem faixa do quadro para o horário de agora (madrugada, dia sem quadro), o cartão diz "Sem quadro
previsto para este horário" e a chave fica desligada; sem duração do GTFS, aparece o intervalo, mas nenhum previsto é
desenhado. Nada é preenchido por suposição.

**Limites (dizer sempre que alguém perguntar):**
- O quadro é o **planejado**, não o que a operadora prometeu cumprir no dia; não considera trânsito, garagem nem quebra.
- A duração vem do GTFS da Prefeitura (a versão mais nova do BigQuery no build da `main`; o ZIP de 2024 só como reserva); é a
  programada, não o tempo real medido.
- Os previstos supõem que o intervalo de agora valeu durante toda a viagem e partem do ponto inicial do sentido; na troca de
  faixa (ex.: 20:59 → 21:00) os marcadores se reorganizam.
- O número de marcadores no mapa oscila ±1 em relação ao "Y previstos", que é uma média.
- Não é previsão de chegada no ponto. "X a menos que o previsto" não é afirmado em lugar nenhum: o cartão só põe os dois
  números lado a lado.

## "A X min daqui" (18/12/2026, branch `etapa-1`, Rodada B)

É **estimativa**, sempre escrita "a X min daqui (estimativa)" ou "chegando (estimativa)", ao lado dos fatos medidos ("a N
pontos daqui", distância pelo traçado e idade do sinal). Aparece no cartão do ponto (quadro de chegadas) e no ponto escolhido
dentro de uma linha. Código: `site/src/lib/mapa-estimativa.js` (testes em `site/tests/mapa-rodada-b.test.mjs`).

**Conta:**
1. Distância que falta: do ônibus até o ponto, **ao longo do traçado oficial** do sentido (a mesma de "a 1,2 km").
2. Velocidade: a **média programada** da linha agora = comprimento do traçado do sentido ÷ duração da viagem-modelo do GTFS na
   faixa horária de agora (a mesma duração do "Previsto × real").
3. Minutos = (distância − velocidade × idade do sinal) ÷ velocidade, arredondado para cima. Abaixo de 150 m: "chegando".

**Quando não aparece (só a distância e os pontos que faltam):** sem nenhuma velocidade plausível na cascata abaixo; sinal com
mais de 5 min; espera maior que 60 min. (Até 18/12/2026: sem duração do GTFS para o horário, sinal com mais de 3 min ou espera
maior que 45 min; ver "Cascata de velocidade" abaixo.)

**Limites:** é a velocidade média programada, não a real do ônibus; não considera trânsito, semáforo, parada longa nem
desvio. Pode errar para mais ou para menos, sobretudo no horário de pico. Não usamos nenhum dado individual de passageiro.

### Cascata de velocidade e limites revistos (pente-fino de 18/12/2026, branch `fix-pos-main`)

**Problema medido:** com o retrato real de `/api/vivo` às 23h18 de 18/12/2026 (1.244 veículos, 331 linhas; arquivos de linha da
produção), só **74,6%** das chegadas de ônibus aos pontos ganhavam minutos (21.484 de 28.814; 237 de 320 linhas). Quase toda a
falta (7.296 chegadas) era "sem faixa do GTFS neste horário": de noite e de madrugada muitas linhas não têm viagem-modelo na
hora. Mais 34 chegadas caíam pela espera acima de 45 min.

**Velocidade, na ordem (a primeira que existir e for plausível, de 8 a 45 km/h):**
1. `gtfs-agora`: a média programada da faixa de agora (a conta de antes).
2. `gtfs-dia`: a média programada da **faixa mais próxima de agora no mesmo tipo de dia** (dia útil, sábado ou domingo), pela
   distância no relógio. Cobre a noite depois da última faixa e a madrugada antes da primeira. Não usa faixa de outro tipo de dia.
3. `gps`: a velocidade **medida** do próprio ônibus entre a leitura anterior e a atual, **ao longo do traçado**, só com 20 s ou
   mais entre as leituras e só se ele andou para a frente. Depende da leitura anterior (`ant`) do retrato, que só vem com o
   coletor contínuo (`coletor-vivo`, Etapa 3) ligado; até lá esta fonte fica parada.
4. `tipica`: a **velocidade típica da cidade**, a mediana das velocidades programadas de todas as faixas plausíveis do GTFS.
   Gerada no build por `site/scripts/gerar-velocidade-tipica.mjs` em `dados/mapa/velocidade-tipica.json`; em 18/12/2026,
   **22,4 km/h** (mediana de 17.216 faixas de 485 linhas). É conservadora: não é medida na rua.

**Limites revistos:** sinal até **300 s** (antes 180 s; é a janela do próprio `/api/vivo`, que já descarta o que é mais velho) e
espera até **60 min** (antes 45). A faixa de 8 a 45 km/h e o "chegando" abaixo de 150 m continuam. O texto continua "a X min daqui
(estimativa)" em todas as fontes.

**Antes × depois** (mesmos retratos; "depois" com a cascata e os limites novos):

| Retrato | Antes | Depois |
|---|---|---|
| Real, 23h18 | 74,6% (21.484 de 28.814; 237 de 320 linhas) | 100,0% (28.810; 320 de 320 linhas) |
| Simulado, 17h30 de dia útil | 79,8% | 99,6% |
| Simulado, 00h30 | 40,7% | 100,0% |

No retrato das 23h18, depois: 21.514 chegadas pela faixa de agora, 7.294 pela faixa mais próxima do dia, 2 pela típica e 4 sem
número por espera acima de 60 min. Os retratos simulados reusam as posições reais com o relógio trocado (às 17h30 aparecem
linhas noturnas, um artefato da simulação). Com os arquivos de linha do ZIP local antigo, que não tem 27 das linhas, a conta foi
de 70,0% para 100,0%; a publicação usa o GTFS do BigQuery e tem todas. Testes: `site/tests/estimativa-cascata.test.mjs`.

## Busca, pontos favoritos, "Tô no ponto!" e aviso de todas as linhas (18/12/2026, Rodada B)

- **Busca do mapa:** além de linha, bairro e estação, acha **ponto de ônibus** pelo nome (índice
  `/dados/vivo/pontos-busca.json`, gerado no build com o bairro de cada ponto, baixado só quando a pessoa digita) e **endereço**
  (ruas dos pontos no aparelho; com número ou "Rua…", também `/api/enderecos`, a base oficial do IPP, com pausa de 240 ms, um
  pedido por vez, cache da sessão e o limite por IP do servidor). Escolher um endereço mostra os pontos e ônibus em volta dele.
- **"Digito a linha, depois o ponto dela":** no cartão da linha, "Qual é o seu ponto nesta linha?" filtra as paradas do sentido
  aberto; ao escolher, o mapa centraliza no ponto e lista os ônibus da linha que ainda vão passar ali.
- **Pontos favoritos:** ★ no cartão do ponto; a lista "Seus pontos" fica na abertura do mapa. Ficam só no aparelho
  (`localStorage`, chave `painel-mapa-pontos-favoritos`: id, célula e nome; no máximo 12).
- **"Tô no ponto!":** um toque pede a localização uma vez, acha o ponto de ônibus mais perto (até 600 m, cadastro GTFS), abre o
  cartão e liga o aviso de todas as linhas. A posição não sai do aparelho: só as células H3 em volta são baixadas.
- **Aviso de todas as linhas do ponto:** um alerta só (ocupa uma das 8 vagas), que vale para cada linha no sentido em que ela
  para ali. Avisa quando um ônibus chega a 500 m em linha reta do ponto, cada ônibus uma vez a cada 10 min.

## Linhas parecidas, "sua linha" no ranking e esboço do traçado (18/12/2026, Rodada B)

- **Linhas parecidas** (cartão da linha no mapa e página `/linha/<código>/`): contagem sobre o GTFS oficial dos arquivos de linha,
  feita no build (`site/scripts/gerar-linhas-parecidas.mjs` → `/dados/mapa/parecidas.json`; regra em `site/src/lib/linhas-parecidas.js`).
  Para a linha A, entra a linha B que divide **pelo menos 3 pontos de ônibus** e, além disso, **20% dos pontos de A ou 20% do
  trajeto de A** (células de ~170 m cobertas pelos traçados dos dois sentidos). Ordem: % dos pontos + % do trajeto + um bônus
  pequeno quando um terminal de B fica a até 300 m de um terminal de A. Até 5 por linha, cada uma com o motivo ("Divide 41 pontos
  (47%) · 50% do trajeto em comum · mesmo terminal"). Não diz que uma substitui a outra: horário, sentido e tarifa podem mudar.
- **"Sua linha" no ranking** (Rankings do mapa com uma linha aberta, página da linha e `/rankings/?linha=`): se a linha está
  entre as mostradas, ela é destacada (contorno e o texto "sua linha"); fora delas, aparece depois de "⋯" com a **posição real**
  no mesmo ranking. Sem a amostra mínima para entrar no ranking, só o aviso de que ela não entra: nunca uma posição estimada.
- **Esboço do traçado** (página da linha): SVG estático feito no build a partir do traçado oficial, sem mapa por trás, sem escala.
  Mostra os dois sentidos (a volta tracejada), a saída e a chegada do sentido de ida e o botão "Abrir no mapa ao vivo".

## Comboio (19/12/2026, Rodada C)

**Ao vivo (cartão da linha e Radar):** `lib/mapa-comboio.js`. Para o sentido escolhido, cada ônibus com sinal de até 3 minutos é
projetado no traçado oficial (distância percorrida desde o início). Dois ônibus seguidos formam um comboio quando a distância
entre eles, **medida ao longo do traçado**, é menor que o limite: 400 m ou um quarto da distância que o ônibus percorre num
intervalo programado (o que for menor; o intervalo e a duração da viagem vêm do quadro programado da hora). Só se avalia quando o programado é de um ônibus a cada 5 minutos ou mais: com intervalos menores, 400 m é a distância normal. Ônibus a menos de 300 m das
pontas (garagem e ponto final) não contam, porque lá eles se juntam de propósito. O aviso é "Possível comboio: X ônibus juntos
neste sentido", sempre com "possível": é uma leitura do GPS, não uma constatação. No Radar, o aviso só aparece em linhas que já
estão na lista por atraso ou lentidão (não cria entrada nova).

**Indício recorrente (painel e cartão "Como costuma ser"):** `pipeline/src/painel/landing.py`. Em cada faixa de 3 horas dos
picos (manhã 6h–8h59 e tarde 15h–17h59) de cada dia útil, há indício quando a mediana do tempo entre partidas registradas é
**no máximo metade** do intervalo programado e a linha **não** fez mais partidas que as planejadas (com pelo menos 3 partidas).
Ou seja: os ônibus saíram juntos sem que houvesse ônibus a mais. A linha tem indício recorrente quando isso acontece em pelo
menos 25% de no mínimo 10 faixas avaliadas. Como olha só as partidas, o indicador é conservador: o comboio que se forma no meio
do trajeto (o caso mais comum) não aparece. Na base gerada em 19/12/2026, só 2 das 319 linhas avaliadas passaram do critério.

**Faixa pós-pico (9h–12h):** o mesmo cálculo do "Tempo entre um ônibus e outro" no bloco de 9h às 11h59, usado na troca
"9h às 12h" da página da linha, no "Como costuma ser" do mapa e no comparativo "pico × pós-pico × contrato" do painel
(`/qualidade/`). O ranking e os números da cidade continuam só com a manhã.


## Polimento da Rodada C (19/12/2026)

- **Ritmo da linha (cartão do mapa; refeito em 19/12/2026):** placar Previsto agora × No GPS agora. "Previsto agora" é o mesmo
  previsto da seção "Previsto × real" acima (quadro oficial ou GTFS), escrito "a cada X min", com o tempo de viagem programado no GTFS embaixo
  ("Duração do trajeto: ~N min", do primeiro ao último ponto de **um** sentido; rótulo de 23/12/2026). "No GPS agora" é a **contagem** de
  ônibus desta linha com sinal neste sentido nos últimos 5 minutos (a mesma da faixa de status), comparada com os previstos na faixa
  ("contra N previstos na faixa · HH:MM às HH:MM", estimativa) quando existem; sem nenhum, "Nenhum sinal". Abaixo, só quando existe, o histórico da
  faixa: o intervalo mediano **medido** no GPS (o mesmo da página da linha) na faixa de dia útil que contém a hora de agora, 6h–9h
  (`intervalo`), 9h–12h (`intervalo_pos_pico`) ou 15h–18h (`intervalo_tarde`), no sentido aberto. A diferença é medido ÷
  programado da MESMA faixa − 1: até 10% vira "no ritmo"; acima, "+X% de espera"; abaixo, "X% mais rápido". Fora das faixas, no fim
  de semana ou sem medição, a linha não aparece e não há aviso de "sem medição" (`lib/mapa-linha.js`: `realRegistradoAgora`,
  `placarNoGps`, `textoHistoricoDaFaixa`).
- **Avisos da linha:** mesmas regras de antes (`lib/mapa-alertas.js`), só o texto mudou: título curto ("Trecho longo sem ônibus
  (Ida)", "Frota abaixo do normal", "Sem sinal", "Possível comboio"), uma frase ("15,6 km vazios entre dois ônibus · 52% do
  trajeto") e o método em letra menor ("3 ônibus com sinal neste sentido · medido pelo traçado oficial"). A frase completa antiga
  continua em `texto` (Radar). Desde 19/12/2026, a caixa amarela do cartão só abre para alerta de nível "atenção" (trecho sem
  ônibus com 50% ou mais do trajeto, frota abaixo do normal, sem sinal com quadro ativo, possível comboio) ou aviso vigente do COR;
  o espaço entre ônibus menor que 50% é fato neutro e fica fora da caixa (`alertasDoCartao`).
- **Relatos:** um voto por pessoa, por tipo e por linha na janela de 1 hora (servidor: código embaralhado do IP; aparelho: lista
  local). A contagem mostrada é de pessoas que avisaram, não de toques. O 2º toque no chip marcado desfaz o voto (19/12/2026): sai da conta do
  aparelho e, com o banco, o servidor apaga o relato mais recente do mesmo código de IP, tipo e linha na última hora.

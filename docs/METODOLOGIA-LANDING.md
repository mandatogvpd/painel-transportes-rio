# Metodologia da landing "Como está a sua linha?" (rascunho)

Padrões aprovados pelo gabinete na Fase 0 (01/12/2026), dados na Fase 1 e páginas na Fase 2, na
branch `landing-diario-do-rio`. Nada disto está no site publicado ainda. Os limites marcados com
*(proposta)* são escolhas, não dados: o gabinete confirmou todos eles em 22/12/2026, e a página pública não usa mais essa marca.
Detalhes de cada fonte em [FONTES.md](FONTES.md); código em `pipeline/src/painel/landing.py`
(indicadores do histórico), `functions/_lib/agora.js` (ônibus agora) e
`site/src/lib/landing-comum.js` (regras de exibição). Para o público, a mesma explicação em
linguagem simples fica na página `/como-calculamos/`.

## Regras gerais

- Todo número sai do histórico (`dados/historico/`) ou da API de GPS. Sem dado, o cartão diz
  "sem dado agora" ou "em construção".
- Cada indicador mostra o período e a data e hora do dado.
- Linha sem a amostra mínima mostra "dados insuficientes no período" e não entra em ranking.
- Abrangência: o subsídio e a classificação das viagens cobrem só os ônibus do SPPO. BRT, VLT e
  vans aparecem só onde há fonte (GPS e Jaé).
- Texto simples, sem sigla na primeira dobra (IQT e afins só no glossário).

## Lista de linhas

Linhas de ônibus que a SMTR acompanha: as que aparecem nos últimos 28 dias das viagens válidas
(`viagens_servico_dia`, sistemas SPPO e Rio) ou do subsídio. Em 01/12/2026: 433 linhas (410 do
SPPO e 23 do Sistema Rio). O nome é o do cadastro da SMTR em vigor (ou, sem cadastro, o do Jaé); o
consórcio vem das viagens, do subsídio ou do IQT.

- No Jaé, as linhas do Sistema Rio levam um "R" no fim (`804` vira `804R`); o painel liga as duas.
- Ficam de fora desta versão: linhas que só existem no Jaé (executivos como a 2110, variantes,
  terminais e um registro de teste), BRT, VLT, metrô e vans.

## Cartão da linha

### 1. Ônibus agora

- **Definição:** quantos veículos diferentes mandaram posição informando esta linha nos últimos
  5 minutos, separados pelo sentido da posição mais recente de cada um.
- **Fonte:** API its.mobilidade.rio, sempre pela camada de cache (`/api/agora?linha=...`), nunca
  direto do navegador. A resposta só tem contagens e horários: nenhuma posição ou número de veículo.
- **Janela:** a função pede à API os 4 últimos minutos e junta tudo, porque a API atrasa cerca de
  um minuto e às vezes devolve um minuto vazio (ver FONTES.md). O cache guarda a resposta por 30 s
  (15 s quando a API falha).
- **Situações:** "ok"; "sem ônibus" (a API respondeu e nenhum veículo da linha mandou posição);
  "sem dado agora" (algum fornecedor fora do ar, ou só posições antigas); "fonte fora do ar" (a API
  não respondeu em nenhum dos 4 minutos). Fornecedor "fora do ar" é o que não vem `ok` em nenhum
  dos 4 minutos (o `pending` do minuto em carga não conta). A tela mostra sempre o horário do dado
  mais recente.
- **Amostra mínima:** não se aplica. Só linhas da lista do painel são consultadas.
- **Comparação com o planejado:** partidas planejadas nesta hora e sentido
  (`planejamento.servico_planejado_faixa_horaria`). A frota planejada por linha não está em
  nenhuma tabela encontrada, por isso não comparamos com "ônibus que deveriam estar rodando".
  Na tela (Fase 2), as saídas programadas da faixa horária de agora aparecem como informação ao
  lado, nunca como conta: o tipo de dia vem do dia da semana no horário do Rio, e a frase avisa
  que em feriado vale o quadro de domingo (o site não sabe quais dias são feriado).
- **Atualização:** não há atualização automática (cada consulta conta na cota diária de funções
  da Cloudflare). A consulta é feita ao abrir o cartão; o botão "Atualizar" libera a cada 30 s, o
  tempo do cache.
- **Cuidados:** GPS ligado não quer dizer ônibus em serviço; sentido vazio vira "sentido não
  informado"; posições com horário no futuro ou antigo são descartadas.

### 2. Como é × como deveria (quilometragem)

- **Definição:** quilometragem que a linha rodou ÷ quilometragem planejada, somando todas as
  faixas horárias e os dois sentidos, com cada faixa limitada a 100% *(proposta: assim, sobra numa
  hora não esconde falta em outra)*. Junto, quantas faixas ficaram em 60% ou menos (regra de
  penalidade da SMTR). Na tela, a "faixa horária" aparece como "período do dia" (um bloco de horas de um dia): "Em
  1 de cada 14 períodos do dia (32 de 448), a linha rodou 60% ou menos do previsto: nessas horas, passaram bem menos
  ônibus." É a mesma fração com outras palavras (`periodosComPoucoServico`, `landing-comum.js`); os números de
  verdade ficam entre parênteses.
- **Fonte:** `rj-smtr.subsidio.percentual_operacao_faixa_horaria`. Já está no histórico
  (`subsidio_operacao_servico_dia`), mas sem o limite por faixa: a Fase 1 acrescenta essa coluna.
- **Janela:** 28 dias até o último dia com dado. O subsídio chega com cerca de uma semana de
  atraso, por isso o cartão mostra as datas.
- **Amostra mínima:** 14 dias com dado no período *(proposta)*.
- **Cuidados:** só SPPO; a SMTR revisa a apuração (o robô relê 60 dias).

### 3. Intervalo entre ônibus (regularidade)

- **Definição:** tempo entre duas partidas seguidas, no mesmo sentido, comparado com o intervalo
  planejado (duração da faixa ÷ partidas planejadas). Para cada dia e faixa, a consulta calcula a
  mediana dos intervalos; o valor típico do período é a mediana dessas medianas diárias. Junto: a
  parte dos intervalos acima do dobro do planejado e as faixas planejadas sem nenhuma partida
  registrada.
- **Fonte:** partidas registradas em `monitoramento.viagem_valida` (a mesma tabela de viagens que
  o robô já lê, com horário de saída e sentido) e partidas planejadas em
  `planejamento.servico_planejado_faixa_horaria`, na fonte nova `regularidade_servico_dia`.
- **Janela:** dias úteis dos últimos 28 dias, nas faixas que começam das 6h às 8h59 *(proposta)*.
  Só entram os dias que o robô aceitou nas viagens válidas (`viagens_servico_dia`, mesma tabela,
  com a trava de volume): os dias que a SMTR ainda não processou chegam sem partidas, e os dias
  retidos por volume muito baixo (em 02/12/2026: 16/11 e 24 a 26/11, com cerca de 4% do normal)
  aumentariam o intervalo sem motivo. A janela termina no último dia aceito. As partidas
  planejadas do "ônibus agora" não dependem do GPS e seguem o dia mais recente de cada tipo.
- **Amostra mínima:** 20 intervalos por sentido no período, só em faixas com pelo menos 2 partidas
  planejadas por hora (intervalo planejado de até 30 min) *(proposta)*.
- **Pico da tarde (pedido do gabinete em 04/12/2026):** a SMTR planeja o dia em blocos fixos de 3 horas (6h,
  9h, 12h, 15h e 18h; antes das 6h e depois das 21h, de hora em hora) e só informa o intervalo programado por
  bloco, então o pico segue um bloco inteiro, sem cortar no meio (isso exigiria estimar). O gabinete pediu o pico
  da tarde "das 16h às 20h"; como esse horário não bate com os blocos, a decisão foi usar o bloco das **15h às
  17h59**. Ele é calculado como a manhã (mediana das medianas diárias, só dias úteis aceitos, planejado de até
  30 min, 20 intervalos por sentido). Em 04/12/2026: 298 linhas têm a tarde (310 têm a manhã). O dado fica em
  `intervalo_tarde` de cada linha (mesma estrutura de `intervalo`) e o horário em `criterios.pico_tarde`, em
  `landing/linhas.json`. O Mapa de calor usa "pico da tarde" das 16h às 19h59 porque lá o dado é de embarques
  por hora; aqui o dado vem em blocos, por isso os horários não coincidem.
- **Na tela:** a página da linha mostra a tarde com a troca "Manhã | Tarde" no mesmo bloco (ilha
  `IntervaloLinha.jsx`, mesmo seletor do movimento por horário; abre na manhã). O selo com a posição no ranking
  só aparece na manhã. O relatório executivo (resumo, quadro de números, lista e uma tabela por pico), o cartão
  de compartilhar (um quadro à tarde, sem posição) e o texto do WhatsApp também trazem a manhã e a tarde.
  Ranking e números da cidade seguem só com a manhã.
- **Cuidados:** viagem que o GPS não reconheceu não aparece e aumenta o intervalo; linhas
  circulares e trajetos alternativos pedem tratamento próprio. Por isso o texto fala em
  "intervalo entre partidas registradas", não em tempo de espera no ponto.

### 4. Pontualidade: não usar

As linhas de ônibus operam por frequência (um intervalo planejado), não por horário fixo em cada
ponto. Sem horário fixo, não há base defensável para medir pontualidade. No lugar, usamos a
regularidade (item 3).

### 5. Ar-condicionado

- **Definição proposta:** viagens apuradas da linha que a SMTR classificou como "Licenciado com ar
  e não autuado" ÷ todas as viagens apuradas da linha. No site: "das viagens registradas, quantas
  foram feitas com ônibus com ar-condicionado".
- **Fonte:** `rj-smtr.dashboard_subsidio_sppo.viagens_remuneradas`, coluna `tipo_viagem`
  (classificação oficial do subsídio, viagem a viagem). A consulta não lê nenhum identificador de
  veículo.
- **Alternativa do briefing:** porcentagem da frota com ar, ligando os veículos que fizeram
  viagens da linha ao cadastro `cadastro.veiculo_licenciamento_dia.indicador_ar_condicionado`
  pelo `id_veiculo` (nunca pela placa), com a soma por linha feita dentro da consulta. Mede a
  frota, não a viagem.
- **Por que a proposta:** é o que o passageiro sente (a chance de pegar um ônibus com ar), usa a
  classificação oficial e não precisa ligar viagem a veículo.
- **Janela:** 28 dias. **Amostra mínima:** 100 viagens apuradas *(proposta)*.
- **Grupos:** "com ar" (exatamente "Licenciado com ar e não autuado"); "ar com problema" (com ar e
  autuado, ou ar inoperante); "sem ar"; "outros" (não licenciado, lacrado etc.). Todos entram no
  total. A lista de tipos encontrados, com o grupo de cada um, sai em `landing/linhas.json`
  (`tipos_viagem`) para conferência.
- **Cuidados:** a lista completa de valores de `tipo_viagem` só aparece na primeira execução (o
  teste de 25/11 mostrou um só). Só SPPO. O monitoramento de temperatura
  (`subsidio.viagem_regularidade_temperatura`) talvez mostre se o ar funcionou de fato; fica para
  estudo.

### 6. Movimento por horário (não é lotação)

- **Definição:** média de embarques registrados no Jaé por hora, na linha, em cada tipo de dia
  (dia útil, sábado, domingo), nos últimos 28 dias.
- **Tipo de dia:** o do calendário da SMTR, como vem nas fontes de viagens. Feriado segue o quadro
  de domingo (20/11/2026 aparece como domingo); "Ponto Facultativo" fica fora das médias; dia sem
  calendário fica fora (ex.: 14 a 16/11/2026, sem dado de viagens). Por isso a janela termina no
  último dia que tem Jaé e calendário.
- **Fonte:** `jae_linha_hora_dia` (já no histórico).
- **Amostra mínima:** 14 dias com embarque *(proposta)*.
- **Na tela:** gráfico de barras por hora, com troca entre dia útil, sábado e domingo; a frase do
  gráfico traz o total aproximado por dia (soma das médias de cada hora) e a hora com mais
  embarques.
- **Cuidados:** embarque não é ocupação. O GPS não mede lotação e o painel não estima passageiros
  dentro do ônibus. Gratuidade sem validação e evasão não aparecem. A palavra "lotação" não é usada.

### 7. Nota da Prefeitura (camada secundária)

- **Definição:** nota de qualidade que a SMTR deu à linha no último trimestre publicado, de 0 a 1,
  com uma frase de explicação e link para a aba Qualidade.
- **Fonte:** relatórios do IQT (já no histórico). O nome IQT só aparece no glossário.

## Resumo de um minuto (números da cidade)

Em `landing/cidade.json`, cada número com o período:

- **Embarques por dia em ônibus:** média por tipo de dia de todos os embarques que o Jaé registra
  como ônibus (inclui linhas fora da lista, como os executivos).
- **Quilometragem cumprida e viagens com ar:** todas as linhas somadas (não a média das linhas).
- **Nota média:** média das notas do último trimestre ponderada pela quilometragem planejada, a
  mesma regra que a SMTR usa para a nota dos consórcios.
- **Ônibus com GPS agora (cidade inteira):** ficou de fora na Fase 2. Contar a frota toda exige
  ler a API inteira (cerca de 13,5 MB por minuto), acima do que uma função do plano gratuito
  processa. Pode voltar com o plano pago ou com um servidor próprio.
- Número sem dado não aparece no resumo; a frase "em construção" diz qual falta.

## Arquivos e o que já tem dado

Gerados no build em `site/public/dados/landing/`: `indice.json` (busca: código, nome, consórcio,
sistema), `linhas.json` (todos os indicadores por linha, com períodos e critérios), `cidade.json` e
`rankings.json` (ordem completa de cada ranking, para "Ver dados" e "Baixar CSV").

Páginas geradas a partir deles (Fase 2): `/linha/<código>/` (uma por linha da lista), com título,
descrição e imagem `/linha/<código>.png` que trazem a data do dado ("Dados até ...": a data mais
recente entre os indicadores que a linha tem; sem indicador diário, o trimestre da nota).

Em 02/12/2026, depois das consultas novas (rodadas no computador do gabinete, com login do Google
Cloud), das 433 linhas: quilometragem limitada (405), ar-condicionado (400), intervalo (310; em
04/12/2026, 263 também têm o pico da tarde), movimento por horário (425), nota (423) e partidas planejadas (428). As demais não atingem a
amostra mínima e mostram "sem dado". Conferências feitas: a quilometragem limitada nunca passa da
rodada nem da planejada; o total de viagens por tipo é igual ao total de viagens apuradas da fonte
do subsídio; as partidas registradas de um dia completo batem com as viagens válidas.

## Rankings (aprovar antes de publicar)

| Ranking | Critério | Período | Amostra mínima *(proposta)* |
|---|---|---|---|
| Intervalo | intervalo registrado ÷ planejado no pico da manhã de dia útil, média dos sentidos (menor é melhor; abaixo de 1, os ônibus saíram mais vezes que o planejado). No site, aparece como diferença: 1,6 vira "+60%", 0,5 vira "−50%" (`esperaComparada` em `landing-comum.js`). Só a manhã: a tarde aparece na página da linha, sem ranking | 28 dias | 20 intervalos por sentido |
| Cumprimento | porcentagem da quilometragem planejada cumprida (cada faixa limitada a 100%) | 28 dias com dado | 14 dias |
| Ar-condicionado | porcentagem das viagens com ar | 28 dias | 100 viagens |

Regras *(proposta)*: 10 melhores e 10 piores; critério e período sempre disponíveis (no celular, o cartão
"Critério" começa recolhido e abre com um toque); linha sem dado ou
sem amostra não entra; empates aparecem como empate; consórcio ao lado do nome da linha; "Ver como
calculamos". A landing não tem "Ver dados" nem "Baixar CSV" (isso fica no painel).

Como a Fase 2 mostra (`recortarRanking` em `site/src/lib/landing-comum.js`):

- Com até 10 linhas no ranking, vai tudo numa lista só; com até 20, os "piores" são só as que
  sobram (nenhuma linha aparece nas duas listas).
- Linhas empatadas têm a mesma posição (1º, 2º, 2º, 4º). Se o empate cai na borda de uma lista e
  deixa linhas de fora, a página avisa quantas empatam e termina com o link "Ver o ranking completo"
  (`/rankings/?ranking=<critério>#ranking-linhas`). Esse texto fica em `RankingsPassos.astro`.
- Os três rankings da landing estão inteiros na aba Rankings do painel (`/rankings/`, seção "Tempo
  entre ônibus, quilometragem e ar-condicionado", ilha `RankingsLinhas.jsx`): todas as linhas
  ranqueadas, filtro por consórcio, 10 ou 20 de cada lado ou todas, "Ver dados" e "Baixar CSV" da
  lista na tela. A posição é sempre a do ranking da cidade inteira. Quem muda um ranking na landing
  precisa conferir a mesma mudança lá (os dois leem `rankings.json`).
- O ranking completo continua gerado em `/dados/landing/ranking-<critério>.csv`, mas a landing não
  tem mais link para ele (sem "Baixar CSV"; pedido do gabinete, dez/2026).
- Os rankings da landing não têm "Ver como calculamos" (nem link, nem dica no celular; pedido do gabinete,
  dez/2026): o cartão "Critério" fica no próprio ranking, sem link nem dica. No computador ele fica aberto; no
  celular (até 759 px) começa recolhido, para não ocupar a tela, e abre com um toque (pedido do gabinete, 03/12/2026).
  O único "Ver como calculamos" da landing está no cartão "Quer ver mais?", no fim da página inicial
  (`Fechamento.astro`).
- O cartão "Critério" de cada ranking mostra uma frase curta (texto em `RankingsPassos.astro`, com os
  números vindos dos critérios do robô), o período, o mínimo para entrar e a quantidade de linhas.
- Na página de uma linha, cada passo diz a posição dela ("8º lugar entre 374") ou que ela não
  entrou, e a linha aparece destacada se estiver numa das listas.
- No ranking de intervalo, a barra é proporcional ao maior valor mostrado (menor é melhor); nos
  outros, à porcentagem.

## Outras fontes encontradas (não pedidas no briefing)

- **Reclamações no 1746 por linha** (`monitoramento.sppo_reclamacao`): contagem por categoria.
  Poderia entrar no cartão da linha.
- **Ficha da linha** como a do site de referência: tarifa, horários planejados por tipo de dia
  com intervalos, pontos e quilômetros por sentido, itinerário, bairros e linhas com pontos em
  comum. Tudo isso existe no GTFS e nas tabelas de planejamento.

## A conferir na primeira execução das consultas novas

- Custo (simulação) e tipos das colunas de horário (`faixa_horaria_inicio`, `datetime_partida`).
- Como `servico_planejado_faixa_horaria` divide as faixas (de hora em hora ou maiores) e escreve o
  sentido e o tipo de dia; se não for como esperado, ajustar o pico e a leitura do calendário.
- Valores de `tipo_viagem` e o grupo de cada um.
- Unidade de velocidade e direção na API de GPS (perguntar à SMTR; o painel ainda não mostra).

## Números da cidade na página inicial (dez/2026)

Somas de todas as linhas, com as mesmas janelas e filtros dos indicadores por linha
(`landing.py`, gravados em `landing/cidade.json`):

- `intervalo_pico`: intervalos do pico da manhã de dia útil (mesmas faixas do indicador 3) e quantos
  passaram do dobro do planejado. Na página: "das vezes, o tempo entre um ônibus e o seguinte passou
  do dobro do que a Prefeitura programou", com "cerca de 1 em cada N" (N = 1 ÷ fração, arredondado).
  O texto fala em tempo entre ônibus, não em espera no ponto (ver os cuidados do indicador 3).
- `km_faixas`: faixas horárias da apuração do subsídio e quantas rodaram 60% ou menos do planejado.
- `ar_viagens`: viagens apuradas em cada grupo de ar-condicionado (com ar, ar com problema, sem ar,
  outras).
- `embarques_por_hora_onibus`: média de embarques em ônibus em cada hora, por tipo de dia (gráfico
  "A que horas mais gente embarca nos ônibus da cidade").

Não entram: ônibus rodando agora na cidade inteira (o GPS da cidade toda não é guardado) e
quilometragem que faltou em cada hora do dia (a apuração não traz a quilometragem por faixa).

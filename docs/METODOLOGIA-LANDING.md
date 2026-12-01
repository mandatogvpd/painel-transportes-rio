# Metodologia da landing "Como está a sua linha?" (rascunho)

Proposta da Fase 0 (01/12/2026) para aprovação do gabinete. Nada disto está no site ainda. Os
limites marcados com *(proposta)* são escolhas a aprovar, não dados. Detalhes de cada fonte em
[FONTES.md](FONTES.md).

## Regras gerais

- Todo número sai do histórico (`dados/historico/`) ou da API de GPS. Sem dado, o cartão diz
  "sem dado agora" ou "em construção".
- Cada indicador mostra o período e a data e hora do dado.
- Linha sem a amostra mínima mostra "dados insuficientes no período" e não entra em ranking.
- Abrangência: o subsídio e a classificação das viagens cobrem só os ônibus do SPPO. BRT, VLT e
  vans aparecem só onde há fonte (GPS e Jaé).
- Texto simples, sem sigla na primeira dobra (IQT e afins só no glossário).

## Cartão da linha

### 1. Ônibus agora

- **Definição:** quantos veículos diferentes mandaram posição informando esta linha no último
  minuto completo, separados por sentido, contando só registros com até 5 minutos *(proposta)*.
- **Fonte:** API its.mobilidade.rio, sempre pela camada de cache, nunca direto do navegador.
- **Janela:** último minuto completo; o cache guarda a resposta por 30 s *(proposta)*.
- **Amostra mínima:** não se aplica. Se a API falhar, ou se o fornecedor da linha não estiver "ok"
  em `providers_status`, o cartão mostra "sem dado agora".
- **Comparação com o planejado:** partidas planejadas nesta hora e sentido
  (`planejamento.servico_planejado_faixa_horaria`). A frota planejada por linha não está em
  nenhuma tabela encontrada, por isso não comparamos com "ônibus que deveriam estar rodando".
- **Cuidados:** GPS ligado não quer dizer ônibus em serviço; sentido vazio vira "sentido não
  informado"; posições com horário no futuro ou antigo são descartadas.

### 2. Como é × como deveria (quilometragem)

- **Definição:** quilometragem que a linha rodou ÷ quilometragem planejada, somando todas as
  faixas horárias e os dois sentidos, com cada faixa limitada a 100% *(proposta: assim, sobra numa
  hora não esconde falta em outra)*. Junto, quantas faixas ficaram em 60% ou menos (regra de
  penalidade da SMTR).
- **Fonte:** `rj-smtr.subsidio.percentual_operacao_faixa_horaria`. Já está no histórico
  (`subsidio_operacao_servico_dia`), mas sem o limite por faixa: a Fase 1 acrescenta essa coluna.
- **Janela:** 28 dias até o último dia com dado. O subsídio chega com cerca de uma semana de
  atraso, por isso o cartão mostra as datas.
- **Amostra mínima:** 14 dias com dado no período *(proposta)*.
- **Cuidados:** só SPPO; a SMTR revisa a apuração (o robô relê 60 dias).

### 3. Intervalo entre ônibus (regularidade)

- **Definição:** mediana do tempo entre duas partidas seguidas, no mesmo sentido e na mesma faixa
  horária, comparada com o intervalo planejado (duração da faixa ÷ partidas planejadas).
- **Fonte:** partidas realizadas numa tabela de viagens da SMTR (escolha na Fase 1 entre
  `projeto_subsidio_sppo.viagem_completa` e `subsidio.viagem_classificada`, conferindo qual está
  em dia) e partidas planejadas em `planejamento.servico_planejado_faixa_horaria`.
- **Janela:** dias úteis dos últimos 28 dias, nas faixas de pico (horas exatas a definir na
  Fase 1, a partir das faixas da SMTR, e sempre mostradas na tela).
- **Amostra mínima:** 20 intervalos observados na faixa e pelo menos 2 partidas planejadas por
  hora *(proposta)*.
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
- **Cuidados:** a lista completa de valores de `tipo_viagem` sai na Fase 1 (o teste de 25/11
  mostrou um só). Viagem "com ar e autuado" entra como "ar com problema registrado". Só SPPO. O
  monitoramento de temperatura (`subsidio.viagem_regularidade_temperatura`) talvez mostre se o ar
  funcionou de fato; fica para estudo.

### 6. Movimento por horário (não é lotação)

- **Definição:** média de embarques registrados no Jaé por hora, na linha, nos dias úteis dos
  últimos 28 dias (sábado e domingo à parte).
- **Fonte:** `jae_linha_hora_dia` (já no histórico).
- **Amostra mínima:** 14 dias com dado *(proposta)*.
- **Cuidados:** embarque não é ocupação. O GPS não mede lotação e o painel não estima passageiros
  dentro do ônibus. Gratuidade sem validação e evasão não aparecem. A palavra "lotação" não é usada.

### 7. Nota da Prefeitura (camada secundária)

- **Definição:** nota de qualidade que a SMTR deu à linha no último trimestre publicado, de 0 a 1,
  com uma frase de explicação e link para a aba Qualidade.
- **Fonte:** relatórios do IQT (já no histórico). O nome IQT só aparece no glossário.

## Resumo de um minuto (números da cidade)

Candidatos, todos já no histórico ou na API: embarques por dia no Jaé, porcentagem da
quilometragem planejada cumprida no sistema, porcentagem das viagens com ar, ônibus com GPS agora
e nota média do último trimestre. Cada cartão traz período e fonte.

## Rankings (aprovar antes de publicar)

| Ranking | Critério | Período | Amostra mínima *(proposta)* |
|---|---|---|---|
| Intervalo | intervalo registrado ÷ planejado no pico da manhã de dia útil (mais perto de 1 é melhor) | 28 dias | 20 intervalos |
| Cumprimento | porcentagem da quilometragem planejada cumprida (cada faixa limitada a 100%) | 28 dias com dado | 14 dias |
| Ar-condicionado | porcentagem das viagens com ar | 28 dias | 100 viagens |

Regras *(proposta)*: 10 melhores e 10 piores; critério e período sempre à vista; linha sem dado ou
sem amostra não entra; empates aparecem como empate; consórcio ao lado do nome da linha; "Ver como
calculamos", "Ver dados" e "Baixar CSV" no padrão do painel.

## Outras fontes encontradas (não pedidas no briefing)

- **Reclamações no 1746 por linha** (`monitoramento.sppo_reclamacao`): contagem por categoria.
  Poderia entrar no cartão da linha.
- **Ficha da linha** como a do site de referência: tarifa, horários planejados por tipo de dia
  com intervalos, pontos e quilômetros por sentido, itinerário, bairros e linhas com pontos em
  comum. Tudo isso existe no GTFS e nas tabelas de planejamento.

## A conferir na Fase 1

- Unidade de velocidade e direção na API (perguntar à SMTR).
- Valores de `tipo_viagem` e qual tabela de viagens realizadas está em dia.
- Custo de cada consulta nova (simulação antes de rodar).

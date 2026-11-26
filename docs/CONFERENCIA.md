# Lista de conferência dos dados do painel

Para conferir, aba por aba, se os números do site batem com as fontes oficiais. Marque cada item
(`[x]`) quando conferir. Situação dos arquivos do site em 26/11/2026.

O documento tem três partes principais:
- **Seção 1:** cada fonte do data lake, com links, consulta de conferência e onde ver no site.
- **Seção 2:** o IQT e os PDFs da SMTR.
- **Seção 3:** **como cada número é calculado**, cartão por cartão e gráfico por gráfico, na
  ordem do menu.

## Como achar cada informação no site

O caminho de cada informação vem escrito assim:

> **Onde ver:** Menu **Uso** → aba **Demanda e horários de pico** → seção **Embarques no tempo** → gráfico **Embarques por mês** → botão **Ver dados**

- **Menu:** os grupos do menu do topo e da barra lateral. São eles:
  - **Início**
  - **Qualidade**
  - **Uso**
  - **Dinheiro e fiscalização**
  - **Entenda os dados**
- **Aba:** a página dentro do grupo.
- **Seção:** o título grande dentro da página. Na barra lateral, as seções aparecem em cinza
  embaixo do nome da aba; clicar numa seção leva até ela.
- **Gráfico ou tabela:** o título do cartão.
- **Ver dados** abre a tabela com os números do gráfico. **Baixar CSV** salva esses números
  numa planilha.
- **Cartões do topo:** os números grandes logo abaixo do aviso "Como ler", no começo da aba.

Os links `http://localhost:4321/...` abrem a página direto na seção, com o servidor ligado.

### Mapa do menu

| Menu | Aba | Endereço |
|---|---|---|
| Início | Visão geral | <http://localhost:4321/> |
| Qualidade | Nota das linhas (IQT) | <http://localhost:4321/qualidade/> |
| Qualidade | IQT por consórcio e empresa | <http://localhost:4321/consorcios/> |
| Qualidade | Rankings | <http://localhost:4321/rankings/> |
| Uso | Mapa de calor | <http://localhost:4321/mapa-de-calor/> |
| Uso | Demanda e horários de pico | <http://localhost:4321/demanda/> |
| Uso | Gratuidade e integração | <http://localhost:4321/gratuidade-e-integracao/> |
| Uso | BRT | <http://localhost:4321/brt/> |
| Dinheiro e fiscalização | Subsídio | <http://localhost:4321/subsidio/> |
| Dinheiro e fiscalização | Fiscalização | <http://localhost:4321/fiscalizacao/> |
| Dinheiro e fiscalização | Frota (uso interno) | <http://localhost:4321/frota/>, só no computador do gabinete |
| Entenda os dados | Glossário | <http://localhost:4321/glossario/> |
| Entenda os dados | Sobre os dados | <http://localhost:4321/sobre-os-dados/> |

## Como conferir com a fonte oficial

- **Tabelas do data lake da Prefeitura (BigQuery):** cada fonte tem dois links.
  - **Tabela:** abre a tabela no console do Google Cloud. Precisa entrar com uma conta Google que
    tenha um projeto do Google Cloud; o projeto do painel serve. Na aba **Visualizar** dá para ver
    as linhas sem gastar nada.
  - **Código da SMTR:** mostra como a Secretaria monta a tabela.
- **Consultas de conferência:** cole no console do BigQuery e clique em **Executar**. Todas leem
  só um mês ou um dia, então o custo é baixo.
- **Período recente:** os cartões e rankings "do período" usam os **últimos 28 dias** com dado
  completo, de 28/10/2026 a 24/11/2026.

---

## 1. Fontes do data lake (BigQuery)

### 1.1 Embarques do Jaé por linha e hora: `jae_linha_hora_dia`
- Tabela: [rj-smtr.bilhetagem.passageiro_hora](https://console.cloud.google.com/bigquery?p=rj-smtr&d=bilhetagem&t=passageiro_hora&page=table)
- Código da SMTR: [passageiro_hora.sql](https://github.com/prefeitura-rio/pipelines_rj_smtr/blob/main/queries/models/bilhetagem/passageiro_hora.sql)
- O que o painel guarda: soma de `quantidade_passageiros` por dia, hora, modo, consórcio e linha.
- Guardado de 01/10/2024 a 25/11/2026. O robô relê os últimos 10 dias a cada execução.
- Usada nas abas **Demanda e horários de pico**, **BRT** e **Nota das linhas (IQT)**. Nesta
  última, só nos passageiros por dia.

- [ ] Total de outubro de 2026 por modo.
  **Onde ver:** Menu **Uso** → aba **Demanda e horários de pico** → seção **Embarques no tempo** →
  deixe **Modo: Todos** e nenhuma linha escolhida → gráfico **Embarques por mês · …** → **Ver
  dados**. Há uma coluna por modo; olhe a linha "out/26".
  ([abrir](http://localhost:4321/demanda/#graficos))
  ```sql
  SELECT modo, SUM(quantidade_passageiros) AS embarques
  FROM `rj-smtr.bilhetagem.passageiro_hora`
  WHERE data BETWEEN '2026-10-01' AND '2026-10-31'
  GROUP BY modo ORDER BY embarques DESC
  ```
- [ ] Uma linha específica (troque `'100'` por qualquer linha).
  **Onde ver:** Menu **Uso** → aba **Demanda e horários de pico** → seção **Embarques por linha** →
  tabela **Embarques por linha …** → digite a linha na busca → coluna de **média por dia**.
  ([abrir](http://localhost:4321/demanda/#linhas))
  ```sql
  SELECT SUM(quantidade_passageiros) / 28 AS media_por_dia
  FROM `rj-smtr.bilhetagem.passageiro_hora`
  WHERE data BETWEEN '2026-10-28' AND '2026-11-24' AND servico_jae = '100'
  ```
- [ ] Horário de pico. Compare a hora de maior soma na consulta acima, agrupada por `hora`.
  **Onde ver:** Menu **Uso** → aba **Demanda e horários de pico** → cartão do topo **"hora com
  mais embarques"**. O gráfico é **Embarques por hora do dia · …**, na seção **Embarques no tempo**.
- [ ] BRT.
  **Onde ver:** Menu **Uso** → aba **BRT**:
  - Cartão do topo **"embarques por dia no BRT, em média"**.
  - Seção **Embarques no tempo** → gráfico **Embarques por mês · BRT**.
  - Seção **Embarques por estação** → tabela.

  ([abrir](http://localhost:4321/brt/#graficos))
  Use a primeira consulta, filtrando `AND modo = 'BRT'`.

### 1.2 Embarques por tipo de transação, usuário e pagamento: `jae_linha_tipo_dia`
- Tabela: a mesma [rj-smtr.bilhetagem.passageiro_hora](https://console.cloud.google.com/bigquery?p=rj-smtr&d=bilhetagem&t=passageiro_hora&page=table)
- O que o painel guarda: embarques e valor por dia, modo, consórcio, linha, tipo de transação,
  tipo de usuário, produto e meio de pagamento.
- Guardado de 01/10/2024 a 25/11/2026.
- Usada na aba **Gratuidade e integração**.

- [ ] Gratuidades e integrações de outubro de 2026.
  **Onde ver:** Menu **Uso** → aba **Gratuidade e integração** → seção **Como se embarca** → sem
  escolher linha → gráfico **Embarques por tipo de transação, por mês · …** → **Ver dados**.
  ([abrir](http://localhost:4321/gratuidade-e-integracao/#graficos))
  ```sql
  SELECT tipo_transacao, SUM(quantidade_passageiros) AS embarques
  FROM `rj-smtr.bilhetagem.passageiro_hora`
  WHERE data BETWEEN '2026-10-01' AND '2026-10-31'
  GROUP BY tipo_transacao ORDER BY embarques DESC
  ```
- [ ] Estudantes e idosos no período recente.
  **Onde ver:** Menu **Uso** → aba **Gratuidade e integração**:
  - Cartões do topo **"embarques de estudantes…"** e **"embarques de idosos…"**.
  - Seção **Como se embarca** → gráfico **Quem embarca: tipo de usuário · …** → **Ver dados**.
  ```sql
  SELECT tipo_usuario, SUM(quantidade_passageiros) AS embarques
  FROM `rj-smtr.bilhetagem.passageiro_hora`
  WHERE data BETWEEN '2026-10-28' AND '2026-11-24'
  GROUP BY tipo_usuario ORDER BY embarques DESC
  ```
- [ ] Meio de pagamento (RioCard, cartão Jaé, QR Code): mesma consulta, trocando `tipo_usuario`
  por `meio_pagamento`.
  **Onde ver:** mesma aba → seção **Como se embarca** →
  - gráfico **Como se paga: meio de pagamento** (período recente);
  - gráfico **Meio de pagamento mês a mês (parte de cada um)** (mês a mês).
- [ ] Produtos. Mesma consulta com `produto, meio_pagamento`.
  **Onde ver:** mesma aba → seção **Como se embarca** → gráfico **Os 10 produtos mais usados** →
  **Ver dados**.
- [ ] Tipo de transação por modo. Mesma consulta com `modo, tipo_transacao`.
  **Onde ver:** mesma aba → seção **Como se embarca** → gráfico **Tipo de transação em cada modo
  (parte de cada um)** → **Ver dados**.
- [ ] Por linha.
  **Onde ver:** mesma aba → seção **Por linha** → tabela **Gratuidade e integração por linha …** →
  busque a linha. ([abrir](http://localhost:4321/gratuidade-e-integracao/#linhas))

### 1.3 Embarques por hexágono (mapa de calor): `jae_hexagono_dia`, `jae_hexagono_linha_dia` e `jae_mapa_resumo_dia`
- Tabela: [rj-smtr.bilhetagem.passageiro_tile_hora](https://console.cloud.google.com/bigquery?p=rj-smtr&d=bilhetagem&t=passageiro_tile_hora&page=table)
- Código da SMTR: [passageiro_tile_hora.sql](https://github.com/prefeitura-rio/pipelines_rj_smtr/blob/main/queries/models/bilhetagem/passageiro_tile_hora.sql)
- O que o painel guarda:
  - **Por hexágono:** embarques por dia, por faixa de horário e por modo.
  - **Por hexágono e linha:** desde 25/10/2026.
  - **Totais do dia:** incluem o que ficou de fora.
- Regra de privacidade: hexágono (ou hexágono + linha) com **menos de 10 embarques no dia** fica de fora.
- Faixas de horário:
  - madrugada: 0h–4h
  - pico da manhã: 5h–8h
  - entrepico: 9h–15h
  - pico da tarde: 16h–19h
  - noite: 20h–23h
- Usada na aba **Mapa de calor**.

- [ ] Totais do mapa.
  **Onde ver:** Menu **Uso** → aba **Mapa de calor** → cartões do topo:
  - **"embarques por dia nos hexágonos do mapa"**
  - **"hexágonos com embarque"**
  - **"dos embarques acontecem no pico da manhã"**

  ([abrir](http://localhost:4321/mapa-de-calor/))
- [ ] Quanto ficou de fora pelo limite de 10 embarques num dia (deve ser uma parte pequena do total):
  ```sql
  SELECT COUNT(*) AS hexagonos, SUM(e) AS embarques,
         COUNTIF(e < 10) AS hexagonos_omitidos, SUM(IF(e < 10, e, 0)) AS embarques_omitidos
  FROM (SELECT tile_id, SUM(quantidade_passageiros) AS e
        FROM `rj-smtr.bilhetagem.passageiro_tile_hora`
        WHERE data = '2026-11-20' AND tile_id IS NOT NULL GROUP BY tile_id)
  ```
- [ ] Detalhe de um ponto. Compare as linhas listadas com a tabela, filtrando pelo `tile_id` do
  hexágono.
  **Onde ver:** Menu **Uso** → aba **Mapa de calor** → seção **Mapa** → clique num hexágono. Abaixo
  do mapa aparecem:
  - gráfico **Por horário do dia**;
  - gráfico **Por modo**;
  - gráfico **As linhas com mais embarques aqui**.
- [ ] Bairros.
  **Onde ver:** mesma seção → botão **Desenho: Bairros** → gráfico **Os 15 bairros com mais
  embarques · …**. Os botões **Horário** (Dia inteiro, Madrugada, Pico manhã…) e **Modo** (Todos,
  Ônibus, BRT…) mudam o mapa e esse gráfico.

### 1.4 Receita das passagens: `jae_receita_dia`
- Tabela: [rj-smtr.financeiro.bilhetagem_servico_operador_dia](https://console.cloud.google.com/bigquery?p=rj-smtr&d=financeiro&t=bilhetagem_servico_operador_dia&page=table)
- Código da SMTR: [bilhetagem_servico_operador_dia.sql](https://github.com/prefeitura-rio/pipelines_rj_smtr/blob/main/queries/models/financeiro/bilhetagem_servico_operador_dia.sql)
- O que o painel guarda: transações, gratuidades, integrações e valor bruto, taxa, líquido e rateios,
  por dia, consórcio, empresa e linha.
- **A data é a da ordem de pagamento, não a do embarque.** Por isso há 739 dias com dado, e não 784:
  nem todo dia tem ordem de pagamento.
- Usada na aba **Subsídio**, na seção **Receita das passagens no Jaé**.

- [ ] Valor bruto de outubro de 2026 por consórcio.
  **Onde ver:** Menu **Dinheiro e fiscalização** → aba **Subsídio** → seção **Receita das passagens
  no Jaé** →
  - gráfico **Valor bruto das passagens por mês** (total do mês);
  - gráfico **Valor bruto por consórcio** (por consórcio, no período recente).

  ([abrir](http://localhost:4321/subsidio/#receita))
  ```sql
  SELECT consorcio, ROUND(SUM(valor_total_transacao_bruto), 2) AS valor_bruto,
         SUM(quantidade_total_transacao) AS transacoes
  FROM `rj-smtr.financeiro.bilhetagem_servico_operador_dia`
  WHERE data_ordem BETWEEN '2026-10-01' AND '2026-10-31'
  GROUP BY consorcio ORDER BY valor_bruto DESC
  ```
- [ ] Por linha.
  **Onde ver:** mesma seção → tabela **Receita das passagens por linha …** → busque a linha.
- [ ] Total recente.
  **Onde ver:** mesma aba → cartão do topo **"em passagens no Jaé …"**.
- [ ] **Julho de 2025 aparece menor.** Há dias retidos na conferência do robô. Confirmar com a
  consulta acima, trocando as datas para julho de 2025.
  **Onde ver:** gráfico **Valor bruto das passagens por mês** → **Ver dados** → linha "jul/25".

### 1.5 Subsídio apurado: `subsidio_valor_servico_dia`
- Tabela: [rj-smtr.dashboard_subsidio_sppo.viagens_remuneradas](https://console.cloud.google.com/bigquery?p=rj-smtr&d=dashboard_subsidio_sppo&t=viagens_remuneradas&page=table)
- Código da SMTR: [viagens_remuneradas.sql](https://github.com/prefeitura-rio/pipelines_rj_smtr/blob/main/queries/models/dashboard_subsidio_sppo/viagens_remuneradas.sql)
- O valor **é reconstruído pelo painel** com a regra da SMTR: distância planejada × subsídio por km,
  somado só nas viagens dentro do limite. A tabela oficial com o valor pago (`dashboard_subsidio_sppo_v2`)
  não é pública. As **penalidades não estão descontadas**.
- Guardado até 13/11/2026. A apuração da SMTR sai com atraso e é revista; o robô relê 60 dias.
- Referência oficial para comparar: o [Painel de Subsídios da Prefeitura (Power BI)](https://app.powerbi.com/view?r=eyJrIjoiMGU4MGFkZDctMjljOC00YmNmLTgyY2MtOTFmZjMxZTBmODk3IiwidCI6IjkwNzI2YWVlLWQwMmMtNDlmZS05ODlmLTQ1ZGVmM2QwNjlkYyJ9).
- Usada na aba **Subsídio**.

- [x] Linha 100 em 31/10/2026: R$ 7.153,59, 242 viagens e 3.651,21 km, iguais ao painel oficial
  (conferido em 25/11/2026).
- [ ] Repetir para mais duas ou três linhas e dias no Power BI.
  **Onde ver:** Menu **Dinheiro e fiscalização** → aba **Subsídio** → seção **Subsídio por linha em
  …** → tabela → busque a linha. ([abrir](http://localhost:4321/subsidio/#linhas))
- [ ] Total de um mês (ex.: outubro de 2026) contra o mesmo mês no Power BI.
  **Onde ver:** mesma aba → seção **Subsídio apurado** → gráfico **Subsídio apurado por mês (antes
  das penalidades)** → **Ver dados**. ([abrir](http://localhost:4321/subsidio/#subsidio))
- [ ] Último mês.
  **Onde ver:** mesma aba → cartões do topo:
  - **"subsídio apurado em …"**
  - **"viagens remuneradas no mês"**
  - **"glosado por tecnologia do ônibus no mês"**

### 1.6 Quilometragem e faixas horárias: `subsidio_operacao_servico_dia`
- Tabela: [rj-smtr.subsidio.percentual_operacao_faixa_horaria](https://console.cloud.google.com/bigquery?p=rj-smtr&d=subsidio&t=percentual_operacao_faixa_horaria&page=table)
- Código da SMTR: [percentual_operacao_faixa_horaria.sql](https://github.com/prefeitura-rio/pipelines_rj_smtr/blob/main/queries/models/subsidio/percentual_operacao_faixa_horaria.sql)
- O que o painel guarda: viagens e km planejada e apurada por dia, consórcio e linha, e quantas
  faixas horárias ficaram com operação (POF) até 60%. O valor das penalidades em reais não é
  público e **não é estimado**.
- Guardado até 16/11/2026.
- Usada na aba **Subsídio**, na seção **Operação por consórcio**.

- [ ] Km planejada × apurada de outubro de 2026 por consórcio.
  **Onde ver:** Menu **Dinheiro e fiscalização** → aba **Subsídio** → seção **Operação por
  consórcio** → ([abrir](http://localhost:4321/subsidio/#consorcios))
  - gráfico **Km planejada × rodada em …**
  - gráfico **Faixas horárias abaixo de 60% em …**
  - gráfico **Km rodada ÷ km planejada, mês a mês**
  ```sql
  SELECT consorcio, ROUND(SUM(km_planejada_faixa), 2) AS km_planejada,
         ROUND(SUM(km_apurada_faixa), 2) AS km_apurada, COUNTIF(pof <= 60) AS faixas_ate_60
  FROM `rj-smtr.subsidio.percentual_operacao_faixa_horaria`
  WHERE data BETWEEN '2026-10-01' AND '2026-10-31' AND servico IS NOT NULL
  GROUP BY consorcio
  ```

### 1.7 Viagens e velocidade: `viagens_servico_dia`
- Tabela: [rj-smtr.monitoramento.viagem_valida](https://console.cloud.google.com/bigquery?p=rj-smtr&d=monitoramento&t=viagem_valida&page=table)
- Código da SMTR: [viagem_valida.sql](https://github.com/prefeitura-rio/pipelines_rj_smtr/blob/main/queries/models/monitoramento/viagem_valida.sql)
- O que o painel guarda: viagens, veículos distintos, km e velocidade média por dia, sistema, tipo
  de dia, consórcio e linha. É uma tabela de monitoramento interno da SMTR e **não serve para
  apurar subsídio**.
- Usada na aba **Subsídio**, na seção **Viagens e velocidade**.

- [ ] Viagens e velocidade de uma linha.
  **Onde ver:** Menu **Dinheiro e fiscalização** → aba **Subsídio** → seção **Viagens e velocidade** →
  ([abrir](http://localhost:4321/subsidio/#viagens))
  - gráfico **Velocidade média por consórcio e tipo de dia**;
  - tabela **Viagens por linha …**.
- [ ] **Guardado só desde 01/08/2026**, embora a documentação diga 01/10/2024. Conferir se o
  data lake tem dados antes de agosto de 2026:
  ```sql
  SELECT MIN(data), MAX(data) FROM `rj-smtr.monitoramento.viagem_valida`
  WHERE data >= '2024-10-01'
  ```

### 1.8 Autuações: `autuacoes_servico_dia`
- Tabela: [rj-smtr.monitoramento.autuacao_disciplinar_historico](https://console.cloud.google.com/bigquery?p=rj-smtr&d=monitoramento&t=autuacao_disciplinar_historico&page=table)
- Código da SMTR: [autuacao_disciplinar_historico.sql](https://github.com/prefeitura-rio/pipelines_rj_smtr/blob/main/queries/models/monitoramento/autuacao_disciplinar_historico.sql)
- O que o painel guarda: autos por dia, modo, linha, infração e situação, com valor e quantos foram
  pagos. Cada auto entra uma vez, na última atualização.
- Só modos de transporte público: ônibus, BRT, STPL, complementar e especial complementar.
  Táxi e outros ficam de fora.
- Guardado de 01/10/2024 a 21/11/2026. O robô relê 90 dias, porque os autos mudam de situação com atraso.
- Usada na aba **Fiscalização**.

- [ ] Autos de outubro de 2026 por modo.
  **Onde ver:** Menu **Dinheiro e fiscalização** → aba **Fiscalização** → seção **Autuações** →
  ([abrir](http://localhost:4321/fiscalizacao/#autuacoes))
  - gráfico **Autuações por mês, pela situação do auto** → **Ver dados** → linha "out/26";
  - gráfico **Situação dos autos**;
  - gráfico **As 12 infrações mais frequentes**.
  ```sql
  SELECT UPPER(modo) AS modo, COUNT(*) AS autos, COUNTIF(data_pagamento IS NOT NULL) AS pagas
  FROM `rj-smtr.monitoramento.autuacao_disciplinar_historico`
  WHERE data BETWEEN '2026-10-01' AND '2026-10-31'
    AND UPPER(modo) IN ('ONIBUS','BRT','STPL','COMPLEMENTAR','ESPECIAL COMPLEMENTA')
  QUALIFY ROW_NUMBER() OVER (PARTITION BY id_auto_infracao ORDER BY datetime_ultima_atualizacao DESC) = 1
  ```
  Esta consulta lista um auto por linha. Para o total, some ou conte as linhas no próprio console.
- [ ] Totais dos últimos 12 meses.
  **Onde ver:** mesma aba → cartões do topo:
  - **"autuações …"**
  - **"valor das autuações no mesmo período"**
  - **"das autuações já foram pagas"**
- [ ] Por linha.
  **Onde ver:** mesma aba → seção **Por linha** → ([abrir](http://localhost:4321/fiscalizacao/#linhas))
  - gráfico **As 12 linhas com mais autuações**;
  - tabela **Autuações por linha …** → **Buscar linha**.
- [ ] **Autos sem linha:** a fiscalização tem 3.446 autos sem linha informada. Falta confirmar se
  são de vans.
  **Onde ver:** tabela **Autuações por linha** → linha "(não informado)".

### 1.9 Lacres: `lacres`
- Tabela: [rj-smtr.monitoramento.veiculo_fiscalizacao_lacre](https://console.cloud.google.com/bigquery?p=rj-smtr&d=monitoramento&t=veiculo_fiscalizacao_lacre&page=table)
- Código da SMTR: [veiculo_fiscalizacao_lacre.sql](https://github.com/prefeitura-rio/pipelines_rj_smtr/blob/main/queries/models/monitoramento/veiculo_fiscalizacao_lacre.sql)
- Retrato da tabela inteira, de 25/11/2026, com os lacres desde 01/10/2024. O site mostra só
  contagens por mês e consórcio, nunca o veículo.
- Usada na aba **Fiscalização**, na seção **Ônibus lacrados**.

- [ ] Lacres por consórcio, e quantos ainda estão sem data de liberação. O painel conta lacres,
  não veículos: um ônibus lacrado duas vezes conta duas.
  **Onde ver:** Menu **Dinheiro e fiscalização** → aba **Fiscalização**:
  - cartão do topo **"ônibus lacrados ainda sem data de liberação"**;
  - seção **Ônibus lacrados** → gráficos **Lacres por mês de início** e **Lacres por consórcio**.

  ([abrir](http://localhost:4321/fiscalizacao/#lacres))
  ```sql
  SELECT consorcio, COUNT(*) AS lacres, COUNTIF(data_fim_lacre IS NULL) AS sem_liberacao
  FROM `rj-smtr.monitoramento.veiculo_fiscalizacao_lacre`
  WHERE data_inicio_lacre >= '2024-10-01' GROUP BY consorcio
  ```

### 1.10 Cadastros: `cadastro_servico_operadora` e `cadastro_servicos`
- Tabelas:
  - [rj-smtr.cadastro.servico_operadora](https://console.cloud.google.com/bigquery?p=rj-smtr&d=cadastro&t=servico_operadora&page=table) + [rj-smtr.cadastro.operadoras](https://console.cloud.google.com/bigquery?p=rj-smtr&d=cadastro&t=operadoras&page=table)
  - [rj-smtr.cadastro.servicos](https://console.cloud.google.com/bigquery?p=rj-smtr&d=cadastro&t=servicos&page=table)
- Código da SMTR:
  - [servico_operadora.sql](https://github.com/prefeitura-rio/pipelines_rj_smtr/blob/main/queries/models/cadastro/servico_operadora.sql)
  - [operadoras.sql](https://github.com/prefeitura-rio/pipelines_rj_smtr/blob/main/queries/models/cadastro/operadoras.sql)
  - [servicos.sql](https://github.com/prefeitura-rio/pipelines_rj_smtr/blob/main/queries/models/cadastro/servicos.sql)
- Para que servem:
  - **Consórcio e empresa de cada linha** (`cadastro_servico_operadora`): o robô coleta, mas
    **nenhuma aba usa ainda**. O consórcio que aparece nas tabelas vem das próprias tabelas do Jaé
    e da receita.
  - Coordenadas do BRT (`cadastro_servicos`): **152 dos 167 pontos do BRT com embarque** (estações e serviços) têm
    coordenada no cadastro. Os outros 15 não aparecem no mapa do BRT.
- O nome da empresa vem mascarado pela SMTR quando o operador é pessoa física (vans).

- [ ] Escolher 3 linhas e ver se o consórcio do site bate com o do cadastro.
  **Onde ver:** Menu **Uso** → aba **Demanda e horários de pico** → seção **Embarques por linha** →
  tabela → coluna **Consórcio**. A empresa de cada linha ainda não aparece em nenhuma aba.
- [ ] Ver quais pontos do BRT ficaram sem coordenada (deve dar cerca de 15).
  **Onde ver:** Menu **Uso** → aba **BRT** → seção **Onde se embarca no BRT** → mapa **Estações do
  BRT: tamanho e horário de cada uma**. Também o cartão do topo **"estações e serviços com
  embarque"** (167). ([abrir](http://localhost:4321/brt/#mapa))
  ```sql
  SELECT DISTINCT p.servico_jae, p.descricao_servico_jae
  FROM `rj-smtr.bilhetagem.passageiro_hora` AS p
  LEFT JOIN `rj-smtr.cadastro.servicos` AS s
    ON s.servico_jae = p.servico_jae AND s.latitude IS NOT NULL
  WHERE p.data BETWEEN '2026-10-28' AND '2026-11-24' AND p.modo = 'BRT' AND s.servico_jae IS NULL
  ```

### 1.11 Bairros: `bairros`
- Tabela: [datario.dados_mestres.bairro](https://console.cloud.google.com/bigquery?p=datario&d=dados_mestres&t=bairro&page=table) (Escritório de Dados, [data.rio](https://www.data.rio/))
- Retrato de 25/11/2026. O desenho dos bairros é simplificado para o mapa ficar leve.
- Usada nas abas **Mapa de calor** (desenho por bairros e ranking de bairros) e **BRT** (mapa de fundo).

- [ ] O mapa tem 167 bairros.
  **Onde ver:** Menu **Uso** → aba **Mapa de calor** → cartão do topo **"bairros no mapa"**.
  ```sql
  SELECT COUNT(*) FROM `datario.dados_mestres.bairro`
  ```

---

## 2. IQT: Índice de Qualidade do Transporte (PDFs da SMTR)

- Página oficial: <https://transportes.prefeitura.rio/indicequalidadesppo/>
- Os PDFs ficam guardados no repositório, em `dados/fontes/iqt/`. A origem de cada arquivo (link,
  data e código de conferência SHA-256) está em `dados/fontes/iqt/origem.json`.
- Usado nas abas **Visão geral** (Início) e nas três do menu **Qualidade**.

| Trimestre | Relatório |
|---|---|
| 4T/2024 | [Resultado 4T_2024](https://transportes.prefeitura.rio/wp-content/uploads/sites/31/2025/05/SMTR-_-Resultado-do-Indice-de-Qualidade-de-Transportes-do-SPPO-4T_2024-1.pdf) |
| 1T/2025 | [Resultado 1T_2025](https://transportes.prefeitura.rio/wp-content/uploads/sites/31/2025/06/SMTR-_-Resultado-do-Indice-de-Qualidade-de-Transportes-do-SPPO-1T_2025.pdf) |
| 2T/2025 | [Resultado 2T_2025 v1](https://transportes.prefeitura.rio/wp-content/uploads/sites/31/2025/09/SMTR-_-Resultado-do-Indice-de-Qualidade-de-Transportes-do-SPPO-2T_2025-v1.pdf) |
| 3T/2025 | [Resultado 3T_2025 v0](https://transportes.prefeitura.rio/wp-content/uploads/sites/31/2025/12/SMTR-_-Resultado-do-Indice-de-Qualidade-de-Transportes-do-SPPO-3T_2025-v0.pdf) |
| 4T/2025 | [Resultado 4T_2025 v0](https://transportes.prefeitura.rio/wp-content/uploads/sites/31/2026/03/SMTR-_-Resultado-do-Indice-de-Qualidade-de-Transportes-do-SPPO-4T_2025-v0-1.pdf) |
| 1T/2026 | [Resultados Agregados 1T_2026](https://transportes.prefeitura.rio/wp-content/uploads/sites/31/2026/05/SMTR-_-Resultados-Agregados-do-Indice-de-Qualidade-de-Transportes-do-SPPO-1T_2026.pdf) |
| 2T/2026 | [Resultados Agregados 2T_2026 (Apuração SMTR)](https://transportes.prefeitura.rio/wp-content/uploads/sites/31/2026/08/SMTR-_-Resultados-Agregados-do-Indice-de-Qualidade-de-Transportes-do-SPPO-2T_2026-Apuracao-SMTR.pdf) |
| Metodologia | [Nota Técnica 01/2025](https://transportes.prefeitura.rio/wp-content/uploads/sites/31/2025/09/Nota-Tecnica-01_2025-Calculo-e-Metodologia-do-Indice-de-Qualidade-de-Transportes-do-SPPO.pdf) e [tabela do índice](https://transportes.prefeitura.rio/wp-content/uploads/sites/31/2026/06/tabela_indice_qualidade_.pdf) |

- [ ] **Resumo da página inicial:** quantos serviços foram avaliados e quantos ficaram abaixo de 0,80.
  **Onde ver:** Menu **Início** → aba **Visão geral** → seção **Nota das linhas no …**. Compare
  com o total de linhas da tabela do PDF do último trimestre. ([abrir](http://localhost:4321/#resumo-iqt))
- [ ] **Por linha:** escolher 5 linhas, uma com nota baixa e uma com nota alta. Conferir o IQT e as
  sete notas no PDF do trimestre.
  **Onde ver:** Menu **Qualidade** → aba **Nota das linhas (IQT)** → seção **Todas as linhas** →
  tabela → busque a linha. As colunas são o IQT e as sete notas.
  ([abrir](http://localhost:4321/qualidade/#tabela))
- [ ] **Variação:** conferir a variação de uma linha entre dois trimestres, a partir dos dois PDFs.
  **Onde ver:** mesma tabela → coluna **Variação do IQT**.
- [ ] **Panorama:** os quatro cartões do topo:
  - **IQT médio (média simples)**
  - **IQT médio ponderado pela km planejada**
  - **serviços abaixo de 0,80**
  - **serviços avaliados no trimestre**

  **Onde ver:** Menu **Qualidade** → aba **Nota das linhas (IQT)** → topo da aba e seção
  **Panorama no …** → ([abrir](http://localhost:4321/qualidade/#panorama))
  - gráfico **IQT médio por trimestre**
  - gráfico **As sete notas: … × …**
  - gráfico **Quantos serviços em cada faixa de nota**
  - gráfico **Serviços por faixa de nota**
  - gráfico **Nota da linha × passageiros por dia** (passageiros vêm da fonte 1.1)
- [ ] **Médias calculadas pelo painel:** a média simples, a média ponderada pela km e os trimestres
  anteriores a 2026 **não vêm prontas no PDF**, saem das notas por linha. Avaliar se o texto de
  cada gráfico deixa isso claro.
  **Onde ver:** a descrição embaixo do título de cada gráfico do **Panorama**.
- [ ] **Por consórcio e por empresa (2026):** estes números são os da SMTR. Comparar com as tabelas
  agregadas dos PDFs de 1T e 2T/2026.
  **Onde ver:** Menu **Qualidade** → aba **IQT por consórcio e empresa** →
  - seção **Por consórcio** → gráficos **IQT por consórcio: … × …**, **Tamanho de cada consórcio
    no …**, **O perfil das sete notas em cada consórcio** e a tabela **IQT por consórcio, do maior
    para o menor…**;
  - seção **Por empresa (sociedade consorciada)** → gráfico **IQT de cada empresa no …** e a
    tabela **IQT por empresa, da maior para a menor…**.

  ([abrir](http://localhost:4321/consorcios/#por-consorcio))
- [ ] **Valores fora de 0 a 1** (ex.: IR = 1,01 no 3T/2025) foram mantidos como a SMTR publicou.
  Conferir no PDF.
  **Onde ver:** aba **Nota das linhas (IQT)** → tabela → ordene pela coluna **IR**.
- [ ] **Rankings:** conferir no PDF as 3 piores e as 3 melhores linhas do último trimestre.
  **Onde ver:** Menu **Qualidade** → aba **Rankings** → seção **Piores e melhores no …**. Os botões
  **Índice** (IQT ou cada uma das sete notas), **Consórcio** e **Quantos** mudam as listas
  **… piores** e **… melhores**. Clique num serviço para ver as sete notas dele e a evolução por
  trimestre. ([abrir](http://localhost:4321/rankings/#ranking))

---

## 3. Como cada número é calculado, aba por aba

### 3.0 O caminho de um número, da Prefeitura até a tela

1. **Consulta oficial.** Todo dia o robô roda, no data lake da Prefeitura, a consulta de cada
   fonte. As consultas ficam na pasta `pipeline/src/painel/consultas/`, e as consultas da seção 1
   são versões simplificadas delas. A consulta já chega somada: por exemplo, embarques por dia,
   hora e linha. Nada individual, como passageiro, cartão ou placa, é baixado.
2. **Histórico.** O resultado é guardado como um arquivo por dia em `dados/historico/<fonte>/`.
   A cada execução o robô relê os últimos dias (10 a 90, conforme a fonte), porque a Prefeitura
   corrige dados recentes.
3. **Resumos.** O robô junta os dias em resumos para o site, no arquivo
   `pipeline/src/painel/paineis.py`. Só soma e divide; nada é estimado. As contas usadas em todas
   as abas são:
   - **Por mês:** soma de todos os dias do mês. **O último mês costuma estar incompleto**: nov/26
     vai só até o último dia com dado.
   - **Período recente:** os 28 dias que terminam no último dia guardado da fonte. Hoje é de
     28/10 a 24/11/2026 na maioria das fontes.
   - **Média por dia:** soma do período ÷ número de dias **com dado** no período, normalmente 28.
     Arredondada para número inteiro, ou para uma casa decimal no mapa e nas viagens.
   - **Período anterior:** os 28 dias logo antes do período recente. Serve para a variação.
4. **Site.** Ao montar as páginas, cada aba lê os resumos e faz só somas, divisões e percentuais
   simples, descritos abaixo. Os cartões mostram o número arredondado (ex.: "1,2 mi"); o número
   exato está no **Ver dados** e no **Baixar CSV**.
5. **IQT.** O robô lê as tabelas de cada PDF da SMTR: trimestre, serviço, consórcio (desde 2026),
   km planejada, as sete notas e o IQT, como publicados. Em cada PDF, ele confere três coisas:
   - pelo menos 200 linhas lidas;
   - nenhuma linha repetida com valores diferentes;
   - IQT igual à média das sete notas, com tolerância de 0,011 pelo arredondamento.

**Termos usados em todas as abas:**
- **Variação (%)** = (período recente − período anterior) ÷ período anterior × 100.
- **Linha de picos e vales** (gráficos de barras verticais): uma linha liga o topo das barras.
  - "Pico" é a barra mais alta; "vale", a mais baixa acima de zero.
  - Com mais de 14 barras, o número aparece só no pico, no vale e na última barra; os outros
    estão no **Ver dados**.
- **Rosca:** com muitas categorias, as menores se juntam numa fatia cinza "Outros".
- **Cores com alerta:** vermelho com ⚠ = IQT abaixo de 0,80. Variação ▲ azul = subiu,
  ▼ vermelha = caiu.

### 3.1 Menu Início → aba Visão geral

**Seção "Nota das linhas no …"** (fonte: IQT, último trimestre)
- **"serviços de ônibus avaliados pelo IQT":** quantos serviços aparecem na tabela do PDF do
  último trimestre.
- **"⚠ serviços com IQT abaixo de 0,80 (x% do total)":** quantos desses serviços têm IQT menor
  que 0,80. O percentual é esse número ÷ total de serviços, arredondado.
- **"maior nota entre os consórcios"** e **"menor nota entre os consórcios":** a maior e a menor
  nota da tabela de IQT por consórcio do PDF. A SMTR só publica essa tabela desde o 1T/2026.

**Seção "Situação dos dados":** para cada fonte, a primeira e a última data guardadas e quantos
dias existem no histórico. Sai direto do histórico, sem conta.

### 3.2 Menu Qualidade → aba Nota das linhas (IQT)

**Cartões do topo** (último trimestre). O painel calcula as médias a partir das notas publicadas.
- **"IQT médio (média simples)":** soma do IQT dos serviços ÷ número de serviços com nota, com
  duas casas.
  - Ao lado vem a diferença para a média simples do trimestre anterior.
  - Serviços sem nota (N.A.) ficam fora da conta.
- **"IQT médio ponderado pela km planejada":** soma de (IQT × km planejada) ÷ soma das km
  planejadas. Uma linha que roda mais pesa mais. Só entram serviços com km informada.
- **"⚠ serviços abaixo de 0,80":** contagem; o percentual é ÷ total de serviços avaliados.
- **"serviços avaliados no trimestre":** número de linhas da tabela do PDF.

**Seção "Panorama no …"**
- **IQT médio por trimestre:** as duas médias acima (simples e ponderada), calculadas para cada
  trimestre desde o 4T/2024.
- **As sete notas: último × primeiro trimestre** (radar): média simples de cada um dos sete
  indicadores entre todos os serviços, no último trimestre e no 4T/2024.
- **Quantos serviços em cada faixa de nota** (barras): os serviços do último trimestre contados
  em faixas de 0,05 de IQT.
  - A primeira faixa começa na menor nota publicada.
  - A última inclui o 1,00 e os raros valores acima de 1,00.
  - Em vermelho, as faixas abaixo de 0,80.
- **Serviços por faixa de nota** (rosca): contagem em três faixas, abaixo de 0,80, de 0,80 a 0,89
  e 0,90 ou mais.
- **Nota da linha × passageiros por dia:**
  - Cada ponto é uma linha de ônibus. Na horizontal, o IQT do último trimestre; na vertical, a
    média de embarques por dia no Jaé no período recente (fonte 1.1), da linha **de ônibus com o
    mesmo código**.
  - Linhas sem embarque com o mesmo código ficam de fora.
  - Os períodos são diferentes: o trimestre do IQT e os últimos 28 dias.

**Seção "Todas as linhas"** (tabela):
- Km planejada, as sete notas e o IQT **como publicados no PDF**.
- **Variação do IQT** = IQT do trimestre − IQT do mesmo serviço no trimestre anterior, com duas
  casas. Fica vazia se o serviço não tinha nota antes.

### 3.3 Menu Qualidade → aba IQT por consórcio e empresa

**Seção "Por consórcio"**
- **IQT por consórcio** (barras) e a tabela **IQT por consórcio, do maior para o menor…:** nota
  publicada pela SMTR para cada consórcio. Nenhuma conta do painel; a SMTR pondera pela km
  planejada.
- **Tamanho de cada consórcio:** número de serviços e milhões de km planejados, como publicados.
- **O perfil das sete notas em cada consórcio** (um radar por consórcio): **calculado pelo
  painel**. É a média simples de cada nota entre os serviços daquele consórcio no último
  trimestre (azul), contra a média simples de todos os serviços (cinza).

**Seção "Por empresa (sociedade consorciada)"**
- **IQT de cada empresa** (barras) e a tabela **IQT por empresa…:** notas publicadas pela SMTR,
  sem conta. Em vermelho, abaixo de 0,80.

### 3.4 Menu Qualidade → aba Rankings

- Usa as notas do último trimestre, como publicadas.
- **Ordem:**
  - "Piores": da menor nota para a maior. "Melhores": da maior para a menor.
  - Serviços sem nota (N.A.) ficam fora.
- **Empate na nota:** passa na frente quem tem mais km planejada; depois, pelo código.
  - Se todos os empatados na última posição couberem numa lista do dobro do tamanho (20 para
    "10"), todos aparecem.
  - Se não couberem, aparecem os de maior km planejada, e um aviso diz quantos empataram.
- **Botões:**
  - **Índice** troca a nota usada: o IQT ou uma das sete notas.
  - **Consórcio** filtra os serviços. Só funciona onde o PDF traz o consórcio, ou seja, desde 2026.
  - **Quantos** escolhe 10 ou 20.
- **Barra de cada serviço:** o comprimento é a própria nota, de 0 a 1.
- **Ao clicar num serviço:**
  - Radar com as sete notas do serviço, contra a média simples de todos os serviços do trimestre.
  - Linha com o IQT do serviço em cada trimestre; fica vazia onde ele não foi avaliado.

### 3.5 Menu Uso → aba Mapa de calor

Fonte 1.3. Cada hexágono mostra a **média de embarques por dia** no período recente: soma dos 28
dias ÷ dias com dado, com uma casa.
- A Prefeitura não entrega hexágono com menos de 10 embarques num dia. Nesses dias, ele conta
  como zero na média.
- O total do mapa fica, por isso, um pouco abaixo do total real.

**Cartões do topo**
- **"embarques por dia nos hexágonos do mapa":** soma das médias por dia de todos os hexágonos.
- **"hexágonos com embarque":** quantos hexágonos tiveram pelo menos um dia acima do limite no
  período.
- **"dos embarques acontecem no pico da manhã (5h–8h)":** soma do pico da manhã de todos os
  hexágonos ÷ soma do dia inteiro.
- **"bairros no mapa":** quantos bairros há no cadastro oficial (fonte 1.11).

**Seção "Mapa"**
- **Cores:** cinco tons. Cada tom reúne cerca de 1/5 das áreas com embarque, das menores para as
  maiores. A legenda mostra os limites de cada tom, que mudam quando se troca horário ou modo.
- **Botão Horário:** troca a medida pela faixa do dia: madrugada 0h–4h, pico da manhã 5h–8h,
  entrepico 9h–15h, pico da tarde 16h–19h, noite 20h–23h. A hora é a do embarque.
- **Botão Modo:** troca para os embarques de ônibus, BRT, van ou outros.
  - "Outros" é qualquer outro modo ou embarque sem modo.
  - A divisão por modo só existe para o dia inteiro, por isso escolher um modo volta o horário
    para "Dia inteiro".
- **Botão Desenho:**
  - **Hexágonos:** cada hexágono pintado.
  - **Círculos:** a área do círculo é proporcional aos embarques.
  - **Bairros:** soma dos hexágonos cujo **centro** fica dentro do bairro. Hexágonos com o centro
    fora de todos os bairros (ex.: em cima da água) só aparecem nos desenhos de hexágono e
    círculo.
- **Ao clicar num hexágono ou bairro:**
  - **Por horário do dia:** a média por dia em cada faixa de horário.
  - **Por modo:** a média por dia de ônibus, BRT, van e outros.
  - **As linhas com mais embarques aqui:** usa a fonte hexágono + linha (desde 25/10/2026).
    - O robô guarda as **12 linhas com mais embarques de cada hexágono**, em média por dia.
    - Combinações hexágono + linha com menos de 10 embarques no dia não chegam da Prefeitura.
    - Num bairro, a lista soma as listas dos hexágonos do bairro. Uma linha que não está entre as
      12 de nenhum hexágono não aparece, por isso, **para bairros, essa lista é aproximada**.
  - A posição do bairro é a ordem dele entre todos os bairros, pela medida escolhida.
- **Os 15 bairros com mais embarques:** os 15 maiores valores do desenho por bairros, na medida
  escolhida.

### 3.6 Menu Uso → aba Demanda e horários de pico

Fonte 1.1.

**Cartões do topo**
- **"embarques em 28 dias, todos os modos":** soma dos embarques de todas as linhas e estações no
  período recente.
- **"embarques por dia, em média":** o número acima ÷ dias com dado.
- **"em relação aos 28 dias anteriores":** variação (%) entre o total do período recente e o dos
  28 dias anteriores.
  - O total anterior soma **só as linhas que tiveram embarque no período recente**.
  - Uma linha que deixou de existir não entra.
- **"hora com mais embarques":** a hora com a maior média de embarques por dia, somando todos os
  modos.

**Seção "Embarques no tempo"**
- **Botão Modo:** mostra só um modo. **Escolha uma ou mais linhas:** troca os gráficos pelas
  linhas escolhidas, até 8.
- **Embarques por mês · …:**
  - Sem linha escolhida: soma de cada mês, em barras empilhadas por modo.
  - Com uma linha: o total dela em cada mês, em barras. Com várias: uma linha do gráfico para cada.
- **Embarques por hora do dia · …:** média de embarques por dia em cada hora: soma daquela hora
  nos 28 dias ÷ dias com dado.
- **Rosca de divisão.** O título muda com a escolha:
  - **Embarques por modo** (sem escolha): total do período recente de cada modo.
  - **As linhas com mais embarques** (com modo escolhido): as 6 de maior total.
  - **Divisão entre as linhas escolhidas:** total de cada linha escolhida.
- **Média por dia da semana · …:** usa as **últimas 12 semanas** (84 dias). É a soma de cada dia
  da semana ÷ quantos daqueles dias tiveram dado. Feriados entram como dia normal.
- **As 10 linhas com mais embarques · …:** as 10 maiores médias por dia no período recente.

**Seção "Embarques por linha"** (tabela)
- **Média por dia:** total ÷ dias com dado. **Total (28 dias):** soma do período recente.
- **Variação:** total recente ÷ total dos 28 dias anteriores − 1. Fica vazia se a linha não teve
  embarque antes.
- **Hora de pico:** a hora com a maior média por dia daquela linha.
- **"(não informado)":** embarques que o Jaé registrou sem linha ou sem modo.

### 3.7 Menu Uso → aba Gratuidade e integração

Fonte 1.2. "Gratuidade" e "Integração" são valores do campo **tipo de transação** do Jaé.
"Estudante", "Idoso" etc. são do campo **tipo de usuário**.

**Cartões do topo** (período recente)
- **"dos embarques são gratuidade":** embarques com tipo de transação "Gratuidade" ÷ todos os
  embarques.
- **"dos embarques são integração":** a mesma conta com "Integração".
- **"embarques de estudantes"** e **"embarques de idosos":** soma dos embarques com tipo de
  usuário "Estudante" e "Idoso".

**Seção "Como se embarca"**
- **Embarques por tipo de transação, por mês · …:**
  - Sem linha escolhida: soma de cada mês, empilhada por tipo de transação.
  - Com uma linha: gratuidades, integrações e "demais embarques" (o total menos os dois).
  - Com várias linhas o gráfico vira **Parte de gratuidades por mês**: gratuidades ÷ embarques de
    cada linha, mês a mês.
- **Quem embarca: tipo de usuário · …:** total do período recente por tipo de usuário. Com linhas
  escolhidas, só as delas.
- **Como se paga: meio de pagamento:** total do período recente por meio de pagamento, todas as
  linhas.
- **Meio de pagamento mês a mês:** em cada mês, embarques de cada meio ÷ total do mês. Cada barra
  soma 100%.
- **Tipo de transação em cada modo:** em cada modo, a parte de cada tipo de transação no período
  recente. Cada barra soma 100%.
- **Os 10 produtos mais usados:** os 10 pares produto + meio de pagamento com mais embarques no
  período recente.

**Seção "Por linha"** (tabela)
- Embarques, gratuidades e integrações somados no período recente.
- **% gratuidade** = gratuidades ÷ embarques; **% integração** = integrações ÷ embarques.

### 3.8 Menu Uso → aba BRT

Fontes 1.1, só o modo BRT, e 1.10 para as coordenadas.

**Cartões do topo**
- **"embarques por dia no BRT, em média":** soma do período recente de todas as estações e
  serviços do BRT ÷ dias com dado.
- **"em relação aos 28 dias anteriores":** variação (%). Tem o mesmo cuidado da Demanda: o
  anterior soma só quem teve embarque no período recente.
- **"estações e serviços com embarque":** quantos códigos do BRT tiveram embarque no período
  recente.
- **"dos embarques de pico são de manhã":** soma da média por dia das 5h às 8h ÷ (essa soma + a
  das 16h às 19h), em todas as estações.

**Seção "Onde se embarca no BRT"**
- **Estações do BRT: tamanho e horário de cada uma** (mapa):
  - A área de cada bolinha é proporcional à média de embarques por dia.
  - A cor compara os dois picos. O saldo é (manhã − tarde) ÷ (manhã + tarde):
    - azul: mais de manhã;
    - laranja: mais à tarde;
    - cinza: equilibrado, com saldo entre −0,15 e +0,15.
  - Só aparecem as estações com coordenada no cadastro (152 de 167).
- **Pico da manhã × pico da tarde nas 15 estações mais movimentadas:** as 15 maiores médias por
  dia. Manhã = soma das médias por dia das 5h às 8h; tarde = das 16h às 19h.

**Seções "Embarques no tempo" e "Embarques por estação":** as mesmas contas da Demanda (3.6),
só com o BRT.

### 3.9 Menu Dinheiro e fiscalização → aba Subsídio

- **Mês de referência dos cartões e da tabela por linha:** o **penúltimo** mês com dado,
  out/2026. O último mês costuma estar pela metade, porque a apuração é quinzenal.
- **Período recente da receita:** 28/10 a 24/11/2026.

**Cartões do topo**
- **"subsídio apurado em … (antes das penalidades)":** soma, em todas as linhas e dias do mês,
  de **distância planejada × subsídio por km** de cada viagem dentro do limite. É a regra da
  SMTR, reconstruída pelo painel (fonte 1.5).
- **"viagens remuneradas no mês":** quantas viagens ficaram dentro do limite.
- **"glosado por tecnologia do ônibus no mês":** soma do valor glosado por tecnologia, como vem
  na tabela da SMTR.
- **"em passagens no Jaé …":** soma do valor bruto de todos os consórcios no período recente da
  receita. Consórcios com valor até R$ 1 ficam fora. A data é a da ordem de pagamento (fonte 1.4).

**Seção "Subsídio apurado"**
- **Subsídio apurado por mês:** a soma do primeiro cartão, para cada mês.

**Seção "Operação por consórcio"** (fonte 1.6, mês de referência)
- **Km planejada × rodada:** soma da km planejada e da km apurada de todas as faixas horárias de
  cada consórcio.
- **Faixas horárias abaixo de 60%:** quantas faixas horárias de cada consórcio tiveram percentual
  de operação **até 60%**. A consulta usa "menor ou igual a 60", então o título "abaixo de 60%"
  inclui as faixas com exatamente 60%.
- **Km rodada ÷ km planejada, mês a mês:** km apurada ÷ km planejada de cada consórcio em cada
  mês. 100% = rodou tudo o que foi planejado.

**Seção "Receita das passagens no Jaé"** (fonte 1.4)
- **Valor bruto das passagens por mês:** soma do valor bruto das transações por mês da ordem de
  pagamento.
- **Valor bruto por consórcio** (rosca): soma do período recente por consórcio.
- **Receita das passagens por linha** (tabela):
  - Valor bruto, transações, gratuidades e integrações, somados no período recente.
  - **Valor por transação** = valor bruto ÷ transações. As gratuidades estão nas transações,
    por isso linhas com muita gratuidade têm valor por transação menor.

**Seção "Viagens e velocidade"** (fonte 1.7, período de 25/10 a 21/11/2026, só **25 dias com
dado** nesse intervalo)
- **Velocidade média por consórcio e tipo de dia:**
  - A conta é soma de (velocidade média do dia × viagens) ÷ soma das viagens: uma média que dá
    mais peso a quem fez mais viagens.
  - **Atenção:** o gráfico mostra só os três primeiros tipos de dia que aparecem nos dados (Dia
    útil, Domingo e Ponto facultativo) e **deixa o Sábado de fora**. Precisa de correção.
- **Viagens por linha** (tabela):
  - **Viagens por dia** = viagens ÷ dias com dado.
  - **Veículos por dia** = soma dos veículos diferentes de cada dia ÷ dias com dado.
  - **Velocidade média:** a média ponderada pelas viagens, como acima.

**Seção "Subsídio por linha em …"** (tabela, mês de referência)
- Subsídio apurado, viagens remuneradas, km remunerada e glosa: somas do mês, fonte 1.5.
- **Rodada / planejada** = km apurada nas faixas ÷ km planejada, fonte 1.6.
- **Faixas abaixo de 60%:** "x de y" faixas do mês com operação até 60%.

### 3.10 Menu Dinheiro e fiscalização → aba Fiscalização

Fontes 1.8 e 1.9. **Um auto é "pago" quando tem data de pagamento**; a situação (status) vem como
a SMTR publica.

**Cartões do topo.** Os três primeiros usam os últimos 365 dias até o último dia guardado, de
22/11/2025 a 21/11/2026.
- **"autuações …":** total de autos.
- **"valor das autuações no mesmo período":** soma do valor dos autos.
- **"das autuações já foram pagas":** autos pagos ÷ total.
- **"ônibus lacrados ainda sem data de liberação":** quantos **lacres** não têm data de fim.
  Conta lacres, não ônibus: um ônibus com dois lacres abertos contaria duas vezes.

**Seção "Autuações"**
- **Autuações por mês, pela situação do auto:**
  - Autos contados pelo mês da data do auto, desde out/2024.
  - Empilhados pelas 4 situações mais comuns; o resto vai para "Outras".
  - Meses recentes ainda mudam, por recurso e pagamento.
- **Situação dos autos** (rosca): total de autos por situação, desde out/2024.
- **As 12 infrações mais frequentes:** total por código de infração da SMTR, nos últimos 365 dias.

**Seção "Por linha"**
- **As 12 linhas com mais autuações:** os 12 maiores totais dos últimos 365 dias. Autos sem
  linha ficam fora do gráfico.
- **Autuações por linha** (tabela):
  - Autuações, valor e pagas, somados nos últimos 365 dias.
  - **% pagas** = pagas ÷ autuações.
  - "(não informado)" = autos sem linha.

**Seção "Ônibus lacrados"**
- **Lacres por mês de início:** quantos lacres começaram em cada mês.
- **Lacres por consórcio:** quantos lacres cada consórcio teve desde out/2024.

### 3.11 Fontes e período de cada aba

| Menu → Aba | Fontes | Período |
|---|---|---|
| Início → Visão geral | IQT + situação de todas as fontes | último trimestre |
| Qualidade → Nota das linhas (IQT) | IQT + embarques (1.1) | trimestres; passageiros: 28 dias |
| Qualidade → IQT por consórcio e empresa | IQT agregado (PDFs de 2026) | 1T e 2T/2026 |
| Qualidade → Rankings | IQT | último trimestre |
| Uso → Mapa de calor | 1.3 + 1.11 | 28/10 a 24/11/2026 |
| Uso → Demanda e horários de pico | 1.1 | mensal desde out/2024; recente: 28/10 a 24/11/2026 |
| Uso → Gratuidade e integração | 1.2 | mensal desde out/2024; recente: 28/10 a 24/11/2026 |
| Uso → BRT | 1.1 + 1.10 + 1.11 | mensal desde out/2024; recente: 28/10 a 24/11/2026 |
| Dinheiro e fiscalização → Subsídio | 1.4 + 1.5 + 1.6 + 1.7 | valor até 13/11; km até 16/11; viagens até 21/11/2026 |
| Dinheiro e fiscalização → Fiscalização | 1.8 + 1.9 | autuações até 21/11/2026; lacres: retrato de 25/11/2026 |
| Entenda os dados → Sobre os dados | descrição de todas as fontes | — |

Em cada aba:
- [ ] Os cartões do topo batem com o **Ver dados** dos gráficos da própria aba.
- [ ] O período escrito no texto da aba é o mesmo da tabela acima.
- [ ] O **Baixar CSV** de um gráfico abre no Excel com os mesmos números da tela.
- [ ] Nenhum dado de táxi, frete ou escolar aparece nas tabelas.
- [ ] **Situação dos dados:** a data da última atualização de cada fonte bate com as datas deste
  documento.
  **Onde ver:** Menu **Início** → aba **Visão geral** → seção **Situação dos dados**.
  ([abrir](http://localhost:4321/#situacao-dados))

---

## 4. Privacidade

- [ ] Nenhuma tabela do site mostra placa, CPF/CNPJ, cartão ou passageiro individual. A
  verificação automática do robô (`test_nenhuma_consulta_traz_dados_pessoais`) barra essas consultas.
- [ ] A aba **Frota (uso interno)** só tem conteúdo no computador do gabinete, no menu **Dinheiro
  e fiscalização**. As consultas internas leem placa e permissão e gravam em `dados-sensiveis/`,
  que nunca vai para o Git nem para o site. Fontes dessas consultas, só para conferência interna:
  - [veiculo_licenciamento_dia](https://console.cloud.google.com/bigquery?p=rj-smtr&d=cadastro&t=veiculo_licenciamento_dia&page=table)
  - [autuacao_disciplinar_historico](https://console.cloud.google.com/bigquery?p=rj-smtr&d=monitoramento&t=autuacao_disciplinar_historico&page=table)
  - [veiculo_fiscalizacao_lacre](https://console.cloud.google.com/bigquery?p=rj-smtr&d=monitoramento&t=veiculo_fiscalizacao_lacre&page=table)
  - [viagem_classificada](https://console.cloud.google.com/bigquery?p=rj-smtr&d=subsidio&t=viagem_classificada&page=table)
- [ ] O mapa de calor não mostra hexágono com menos de 10 embarques no dia.

---

## 5. Pendências já conhecidas (decisão do gabinete)

- [ ] **Dias retidos:** dias de dado retidos na conferência do robô, entre eles os embarques do
  Jaé de 25/10/2026 e dias de julho de 2025 na receita.
- [ ] **Autos sem linha:** 3.446 autos sem linha informada. São vans?
- [ ] **Exceções do `CLAUDE.md`:** confirmar a camada interna da frota e o repositório privado.
- [ ] **Coletor do IQT:** reinstalar no computador do gabinete.
- [ ] **Textos:** revisar os textos do site; todos são rascunho.
- [ ] **Velocidade sem sábado:** o gráfico *Velocidade média por consórcio e tipo de dia* não
  mostra o sábado (ver 3.9). Precisa de correção no site.
- [ ] **"Abaixo de 60%":** a conta das faixas horárias inclui as faixas com exatamente 60% (ver
  3.9). Decidir se o texto vira "até 60%" ou se a conta muda para "menos de 60%".
- [ ] **"Ônibus lacrados":** o cartão conta lacres, não ônibus (ver 3.10). Decidir se o texto
  muda para "lacres" ou se a conta passa a contar ônibus.
- [ ] **Publicação:** só com aprovação do gabinete.

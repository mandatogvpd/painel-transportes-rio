# Lista de conferência dos dados do painel

Para conferir, aba por aba, se os números do site batem com as fontes oficiais. Marque cada item
(`[x]`) quando conferir. Situação dos arquivos do site em 26/11/2026.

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

## 3. Resumo: aba por aba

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
- [ ] **Publicação:** só com aprovação do gabinete.

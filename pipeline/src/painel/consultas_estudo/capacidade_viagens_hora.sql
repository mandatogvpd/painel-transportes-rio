-- Estudo da estimativa de lotação (Rodada C, 19/12/2026; docs/ESTUDO-LOTACAO.md). NÃO é fonte diária do site.
-- Por linha e hora de partida, nos dias úteis do período: viagens válidas e a capacidade média (lugares sentados + em pé,
-- do cadastro de licenciamento da SMTR) dos ônibus que fizeram essas viagens. O veículo só serve para ligar a viagem ao
-- cadastro: a saída é agregada (nenhuma placa, nenhum veículo, nenhum dado de pessoa).
-- @servicos: códigos separados por vírgula (ex.: "232,474").
WITH viagens AS (
  SELECT
    data,
    servico,
    EXTRACT(HOUR FROM datetime_partida) AS hora,
    id_veiculo
  FROM `rj-smtr.monitoramento.viagem_valida`
  WHERE data BETWEEN @inicio AND @fim
    AND tipo_dia = 'Dia Útil'
    AND servico IN UNNEST(SPLIT(@servicos, ','))
),

cadastro AS (
  SELECT
    data,
    id_veiculo,
    ANY_VALUE(quantidade_lotacao_sentado) AS sentados,
    ANY_VALUE(quantidade_lotacao_pe) AS em_pe,
    ANY_VALUE(tipo_veiculo) AS tipo_veiculo
  FROM `rj-smtr.cadastro.veiculo_licenciamento_dia`
  WHERE data BETWEEN @inicio AND @fim
  GROUP BY data, id_veiculo
)

SELECT
  v.servico,
  v.hora,
  COUNT(DISTINCT v.data) AS dias,
  COUNT(*) AS viagens,
  COUNTIF(c.sentados IS NOT NULL AND c.em_pe IS NOT NULL) AS viagens_com_capacidade,
  ROUND(AVG(c.sentados), 1) AS sentados_medio,
  ROUND(AVG(c.em_pe), 1) AS em_pe_medio,
  ROUND(AVG(c.sentados + c.em_pe), 1) AS capacidade_media,
  COUNT(DISTINCT c.tipo_veiculo) AS tipos_de_veiculo
FROM viagens AS v
LEFT JOIN cadastro AS c
  ON v.data = c.data
  AND v.id_veiculo = c.id_veiculo
GROUP BY v.servico, v.hora

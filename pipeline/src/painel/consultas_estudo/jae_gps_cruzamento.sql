-- Cruzamento Jaé x GPS (Etapa 1B, dossiê interno; não vai para o site).
-- Pergunta: há linha, dia e hora com embarques no Jaé e nenhum ônibus com sinal de GPS?
-- Uma linha por (data, hora, código) com: embarques do Jaé (ônibus), veículos distintos com sinal
-- nas DUAS fontes de GPS da SMTR (conecta e zirix), em operação e em qualquer situação, e viagens
-- válidas do dia. Só contagens: o id do veículo é usado apenas dentro do COUNT(DISTINCT) e nunca
-- sai daqui; nada de cartão, cliente ou transação individual (passageiro_hora já é agregada).
-- O código do Jaé (804R no Sistema Rio) é casado com o do GPS no Python, pelo cadastro.
WITH jae AS (
  SELECT data, hora, servico_jae AS codigo, SUM(quantidade_passageiros) AS embarques
  FROM `rj-smtr.bilhetagem.passageiro_hora`
  WHERE data BETWEEN @inicio AND @fim
    AND modo = 'Ônibus'
    AND servico_jae IS NOT NULL
  GROUP BY data, hora, codigo
),
gps AS (
  SELECT
    data,
    EXTRACT(HOUR FROM datetime_gps) AS hora,
    TRIM(servico) AS codigo,
    COUNT(DISTINCT IF(fonte = 'conecta' AND STARTS_WITH(status, 'Em opera'), id_veiculo, NULL))
      AS conecta_em_operacao,
    COUNT(DISTINCT IF(fonte = 'conecta', id_veiculo, NULL)) AS conecta_qualquer,
    COUNT(DISTINCT IF(fonte = 'zirix' AND STARTS_WITH(status, 'Em opera'), id_veiculo, NULL))
      AS zirix_em_operacao,
    COUNT(DISTINCT IF(fonte = 'zirix', id_veiculo, NULL)) AS zirix_qualquer
  FROM (
    SELECT data, datetime_gps, servico, status, id_veiculo, 'conecta' AS fonte
    FROM `rj-smtr.monitoramento.gps_onibus_conecta`
    WHERE data BETWEEN @inicio AND @fim
    UNION ALL
    SELECT data, datetime_gps, servico, status, id_veiculo, 'zirix' AS fonte
    FROM `rj-smtr.monitoramento.gps_onibus_zirix`
    WHERE data BETWEEN @inicio AND @fim
  )
  WHERE servico IS NOT NULL AND DATE(datetime_gps) = data
  GROUP BY data, hora, codigo
),
viagens AS (
  SELECT data, servico AS codigo, COUNT(*) AS viagens_validas
  FROM `rj-smtr.monitoramento.viagem_valida`
  WHERE data BETWEEN @inicio AND @fim
  GROUP BY data, codigo
)
SELECT
  j.data,
  j.hora,
  'jae' AS lado,
  j.codigo,
  j.embarques,
  CAST(NULL AS INT64) AS conecta_em_operacao,
  CAST(NULL AS INT64) AS conecta_qualquer,
  CAST(NULL AS INT64) AS zirix_em_operacao,
  CAST(NULL AS INT64) AS zirix_qualquer,
  CAST(NULL AS INT64) AS viagens_validas
FROM jae AS j
UNION ALL
SELECT g.data, g.hora, 'gps', g.codigo, NULL,
  g.conecta_em_operacao, g.conecta_qualquer, g.zirix_em_operacao, g.zirix_qualquer, NULL
FROM gps AS g
UNION ALL
SELECT v.data, NULL, 'viagens', v.codigo, NULL, NULL, NULL, NULL, NULL, v.viagens_validas
FROM viagens AS v

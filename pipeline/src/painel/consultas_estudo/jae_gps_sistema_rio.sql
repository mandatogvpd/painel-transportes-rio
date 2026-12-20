-- Complemento do cruzamento Jaé x GPS (Etapa 1B, dossiê interno; não vai para o site).
-- As linhas do Sistema Rio não mandam sinal para as tabelas conecta e zirix usadas pelo mapa:
-- o GPS delas chega por outras APIs da SMTR (cittati, conecta do Sistema Rio e maxtrack). Mesma
-- saída da consulta principal: veículos distintos com sinal por (data, hora, código), só
-- contagens; o id do veículo fica dentro do COUNT(DISTINCT) e nunca sai daqui.
SELECT
  data,
  EXTRACT(HOUR FROM datetime_gps) AS hora,
  TRIM(servico) AS codigo,
  COUNT(DISTINCT IF(fonte = 'cittati', id_veiculo, NULL)) AS cittati_qualquer,
  COUNT(DISTINCT IF(fonte = 'sistema_rio', id_veiculo, NULL)) AS sistema_rio_qualquer,
  COUNT(DISTINCT IF(fonte = 'maxtrack', id_veiculo, NULL)) AS maxtrack_qualquer
FROM (
  SELECT data, datetime_gps, servico, id_veiculo, 'cittati' AS fonte
  FROM `rj-smtr.monitoramento.gps_onibus_cittati`
  WHERE data BETWEEN @inicio AND @fim
  UNION ALL
  SELECT data, datetime_gps, servico, id_veiculo, 'sistema_rio' AS fonte
  FROM `rj-smtr.monitoramento.gps_v2_onibus_conecta_sistema_rio`
  WHERE data BETWEEN @inicio AND @fim
  UNION ALL
  SELECT data, datetime_gps, servico, id_veiculo, 'maxtrack' AS fonte
  FROM `rj-smtr.monitoramento.gps_v2_onibus_maxtrack`
  WHERE data BETWEEN @inicio AND @fim
)
WHERE servico IS NOT NULL AND DATE(datetime_gps) = data
GROUP BY data, hora, codigo

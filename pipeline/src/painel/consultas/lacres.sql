-- Veículos lacrados pela fiscalização (sem placa).
SELECT
  id_veiculo,
  COALESCE(consorcio, '(não informado)') AS consorcio,
  data_inicio_lacre,
  data_fim_lacre,
  id_auto_infracao
FROM `rj-smtr.monitoramento.veiculo_fiscalizacao_lacre`
WHERE data_inicio_lacre >= @inicio

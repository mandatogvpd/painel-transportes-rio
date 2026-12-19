-- Frota por veículo: dado público, publicado no site desde 17/12/2026 (aba /frota/).
-- Veículos lacrados pela fiscalização, com placa. Fica a versão mais recente de cada lacre.
SELECT
  id_veiculo,
  placa,
  consorcio,
  data_inicio_lacre,
  data_fim_lacre,
  id_auto_infracao
FROM `rj-smtr.monitoramento.veiculo_fiscalizacao_lacre`
WHERE data_inicio_lacre BETWEEN @inicio AND @fim
QUALIFY ROW_NUMBER() OVER (
  PARTITION BY id_veiculo, data_inicio_lacre
  ORDER BY datetime_ultima_atualizacao DESC
) = 1

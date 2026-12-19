-- Frota por veículo: dado público, publicado no site desde 17/12/2026 (aba /frota/).
-- Cada auto de infração disciplinar, com placa e permissão. A tabela guarda versões;
-- fica só a mais recente de cada auto.
SELECT
  data,
  datetime_autuacao,
  id_auto_infracao,
  CAST(id_infracao AS STRING) AS infracao,
  modo,
  servico,
  permissao,
  placa,
  valor,
  status AS situacao,
  data_pagamento
FROM `rj-smtr.monitoramento.autuacao_disciplinar_historico`
WHERE data BETWEEN @inicio AND @fim
  -- Só transporte público: ônibus, BRT e vans. Fora: táxi, frete e escolar.
  AND UPPER(modo) IN ('ONIBUS', 'BRT', 'STPL', 'COMPLEMENTAR', 'ESPECIAL COMPLEMENTA')
QUALIFY ROW_NUMBER() OVER (
  PARTITION BY id_auto_infracao
  ORDER BY datetime_ultima_atualizacao DESC
) = 1

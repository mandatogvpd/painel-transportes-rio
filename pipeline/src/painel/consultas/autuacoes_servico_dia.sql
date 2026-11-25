-- Autuações disciplinares do transporte público por linha, dia, modo, infração e situação.
-- A tabela de origem guarda versões; fica só a mais recente de cada auto.
WITH autos AS (
  SELECT data, UPPER(modo) AS modo, servico, id_infracao, status, valor, data_pagamento
  FROM `rj-smtr.monitoramento.autuacao_disciplinar_historico`
  WHERE data BETWEEN @inicio AND @fim
    -- Só transporte público: ônibus, BRT e vans. Fora: táxi, frete e escolar.
    AND UPPER(modo) IN ('ONIBUS', 'BRT', 'STPL', 'COMPLEMENTAR', 'ESPECIAL COMPLEMENTA')
  QUALIFY ROW_NUMBER() OVER (
    PARTITION BY id_auto_infracao
    ORDER BY datetime_ultima_atualizacao DESC
  ) = 1
)
SELECT
  data,
  modo,
  COALESCE(servico, '(não informado)') AS servico,
  COALESCE(CAST(id_infracao AS STRING), '(não informado)') AS infracao,
  COALESCE(status, '(não informado)') AS situacao,
  COUNT(*) AS autuacoes,
  ROUND(SUM(valor), 2) AS valor,
  COUNTIF(data_pagamento IS NOT NULL) AS pagas
FROM autos
GROUP BY data, modo, servico, infracao, situacao

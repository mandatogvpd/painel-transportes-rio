-- Quanto da quilometragem planejada cada linha rodou, por dia (soma das faixas horárias).
-- faixas_pof_ate_60: faixas em que a linha rodou 60% ou menos do planejado (sujeitas a penalidade).
SELECT
  data,
  ANY_VALUE(tipo_dia) AS tipo_dia,
  COALESCE(consorcio, '(não informado)') AS consorcio,
  servico,
  SUM(viagens_faixa) AS viagens,
  ROUND(SUM(km_planejada_faixa), 2) AS km_planejada,
  ROUND(SUM(km_apurada_faixa), 2) AS km_apurada,
  COUNT(*) AS faixas,
  COUNTIF(pof <= 60) AS faixas_pof_ate_60
FROM `rj-smtr.subsidio.percentual_operacao_faixa_horaria`
WHERE data BETWEEN @inicio AND @fim
  AND servico IS NOT NULL
GROUP BY data, consorcio, servico

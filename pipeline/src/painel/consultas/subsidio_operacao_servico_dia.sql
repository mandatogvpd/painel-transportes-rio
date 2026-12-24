-- Quanto da quilometragem planejada cada linha rodou, por dia (soma das faixas horárias).
-- faixas_pof_abaixo_60: faixas em que a linha rodou menos de 60% do planejado (sujeitas a penalidade).
-- km_apurada_limitada: a mesma soma com cada faixa limitada ao planejado, para que o que sobra numa
-- hora não esconda o que faltou em outra (landing, ver docs/METODOLOGIA-LANDING.md).
SELECT
  data,
  ANY_VALUE(tipo_dia) AS tipo_dia,
  COALESCE(consorcio, '(não informado)') AS consorcio,
  servico,
  SUM(viagens_faixa) AS viagens,
  ROUND(SUM(km_planejada_faixa), 2) AS km_planejada,
  ROUND(SUM(km_apurada_faixa), 2) AS km_apurada,
  ROUND(SUM(LEAST(km_apurada_faixa, km_planejada_faixa)), 2) AS km_apurada_limitada,
  COUNT(*) AS faixas,
  COUNTIF(pof < 60) AS faixas_pof_abaixo_60
FROM `rj-smtr.subsidio.percentual_operacao_faixa_horaria`
WHERE data BETWEEN @inicio AND @fim
  AND servico IS NOT NULL
GROUP BY data, consorcio, servico

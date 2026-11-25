-- Viagens remuneradas por linha e dia e o valor glosado (descontado) por tecnologia do ônibus.
SELECT
  data,
  servico,
  COUNT(*) AS viagens,
  COUNTIF(valor_glosado_tecnologia > 0) AS viagens_com_glosa,
  ROUND(SUM(valor_glosado_tecnologia), 2) AS valor_glosado_tecnologia
FROM `rj-smtr.dashboard_subsidio_sppo.viagens_remuneradas`
WHERE data BETWEEN @inicio AND @fim
  AND servico IS NOT NULL
GROUP BY data, servico

-- Quilômetro planejado e rodado de cada linha no dia inteiro e nos dois picos (6h–9h e 15h–18h).
-- Conta igual à do dia: soma das faixas, sem limitar ao planejado (a sobra de uma linha compensa a falta de outra).
-- Os picos só existem como faixa própria desde 01/11/2024 (Resolução SMTR 3.777/2024): antes disso saem vazios.
SELECT
  data,
  ANY_VALUE(tipo_dia) AS tipo_dia,
  COALESCE(consorcio, '(não informado)') AS consorcio,
  servico,
  ROUND(SUM(km_planejada_faixa), 2) AS km_planejada,
  ROUND(SUM(km_apurada_faixa), 2) AS km_apurada,
  ROUND(SUM(IF(data >= '2024-11-01' AND EXTRACT(HOUR FROM faixa_horaria_inicio) BETWEEN 6 AND 8, km_planejada_faixa, NULL)), 2) AS km_planejada_manha,
  ROUND(SUM(IF(data >= '2024-11-01' AND EXTRACT(HOUR FROM faixa_horaria_inicio) BETWEEN 6 AND 8, km_apurada_faixa, NULL)), 2) AS km_apurada_manha,
  ROUND(SUM(IF(data >= '2024-11-01' AND EXTRACT(HOUR FROM faixa_horaria_inicio) BETWEEN 15 AND 17, km_planejada_faixa, NULL)), 2) AS km_planejada_tarde,
  ROUND(SUM(IF(data >= '2024-11-01' AND EXTRACT(HOUR FROM faixa_horaria_inicio) BETWEEN 15 AND 17, km_apurada_faixa, NULL)), 2) AS km_apurada_tarde
FROM `rj-smtr.subsidio.percentual_operacao_faixa_horaria`
WHERE data BETWEEN @inicio AND @fim
  AND servico IS NOT NULL
GROUP BY data, consorcio, servico

-- Viagens apuradas por linha, dia e tipo de viagem, a classificação oficial do subsídio da SMTR.
-- O tipo diz, por exemplo, se o ônibus tinha ar-condicionado licenciado e se foi autuado por causa
-- do ar ("Licenciado com ar e não autuado"). É a base do indicador de ar-condicionado da landing
-- (docs/METODOLOGIA-LANDING.md). A soma de `viagens` por dia e linha bate com `viagens_apuradas`
-- de subsidio_valor_servico_dia (mesma tabela e mesmo filtro). Nenhum identificador de veículo.
SELECT
  data,
  servico,
  COALESCE(tipo_viagem, '(não informado)') AS tipo_viagem,
  COUNT(*) AS viagens,
  COUNTIF(indicador_viagem_dentro_limite) AS viagens_remuneradas,
  ROUND(SUM(distancia_planejada), 2) AS km
FROM `rj-smtr.dashboard_subsidio_sppo.viagens_remuneradas`
WHERE data BETWEEN @inicio AND @fim
  AND servico IS NOT NULL
GROUP BY data, servico, tipo_viagem

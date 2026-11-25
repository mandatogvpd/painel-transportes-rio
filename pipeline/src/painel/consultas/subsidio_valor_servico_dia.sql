-- Subsídio por linha e dia, reconstruído com a regra da SMTR a partir das viagens remuneradas:
-- valor apurado = soma de (distância planejada x subsídio por km) das viagens dentro do limite.
-- Conferido com o Painel Subsídios oficial (serviço 100, 31/10/2026: R$ 7.153,59, igual ao centavo).
-- Não inclui as penalidades por faixa horária (POF), que ficam em subsidio_operacao_servico_dia.
SELECT
  data,
  servico,
  COUNT(*) AS viagens_apuradas,
  COUNTIF(indicador_viagem_dentro_limite) AS viagens_remuneradas,
  ROUND(SUM(distancia_planejada), 2) AS km_apurada,
  ROUND(SUM(IF(indicador_viagem_dentro_limite, distancia_planejada, 0)), 2) AS km_remunerada,
  ROUND(SUM(IF(indicador_viagem_dentro_limite, distancia_planejada * subsidio_km, 0)), 2)
    AS valor_apurado,
  COUNTIF(IFNULL(valor_glosado_tecnologia, 0) > 0) AS viagens_com_glosa,
  ROUND(SUM(IFNULL(valor_glosado_tecnologia, 0)), 2) AS valor_glosado_tecnologia
FROM `rj-smtr.dashboard_subsidio_sppo.viagens_remuneradas`
WHERE data BETWEEN @inicio AND @fim
  AND servico IS NOT NULL
GROUP BY data, servico

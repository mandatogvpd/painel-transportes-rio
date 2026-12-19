-- Frota por veículo: dado público, publicado no site desde 17/12/2026 (aba /frota/).
-- Viagens de cada ônibus nos últimos dias, como a SMTR as classificou para o subsídio:
-- por linha e tipo de viagem, e quantas foram feitas com tecnologia abaixo da exigida.
SELECT
  id_veiculo,
  ANY_VALUE(placa) AS placa,
  servico,
  tipo_viagem,
  COUNT(*) AS viagens,
  ROUND(SUM(distancia_planejada), 2) AS km,
  COUNTIF(tecnologia_apurada != tecnologia_remunerada) AS viagens_tecnologia_diferente,
  MIN(data) AS primeira,
  MAX(data) AS ultima
FROM `rj-smtr.subsidio.viagem_classificada`
WHERE data BETWEEN @inicio AND @fim
GROUP BY id_veiculo, servico, tipo_viagem

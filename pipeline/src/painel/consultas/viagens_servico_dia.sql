-- Viagens realizadas por linha e dia, separando SPPO, BRT e Sistema Rio.
-- A SMTR avisa que esta tabela é de monitoramento interno e não serve para apurar subsídio.
SELECT
  data,
  COALESCE(sistema, '(não informado)') AS sistema,
  COALESCE(tipo_dia, '(não informado)') AS tipo_dia,
  COALESCE(consorcio, '(não informado)') AS consorcio,
  COALESCE(servico, '(não informado)') AS servico,
  COUNT(*) AS viagens,
  COUNT(DISTINCT id_veiculo) AS veiculos,
  ROUND(SUM(distancia_planejada), 2) AS km_planejada_viagens,
  ROUND(AVG(velocidade_media), 2) AS velocidade_media
FROM `rj-smtr.monitoramento.viagem_valida`
WHERE data BETWEEN @inicio AND @fim
GROUP BY data, sistema, tipo_dia, consorcio, servico

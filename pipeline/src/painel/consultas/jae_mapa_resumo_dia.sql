-- Totais diários do mapa de calor, incluindo o que ficou de fora pela regra de privacidade.
SELECT
  data,
  COUNT(*) AS hexagonos,
  SUM(embarques) AS embarques,
  COUNTIF(embarques < @limiar) AS hexagonos_omitidos,
  SUM(IF(embarques < @limiar, embarques, 0)) AS embarques_omitidos
FROM (
  SELECT data, tile_id, SUM(quantidade_passageiros) AS embarques
  FROM `rj-smtr.bilhetagem.passageiro_tile_hora`
  WHERE data BETWEEN @inicio AND @fim
    AND tile_id IS NOT NULL
  GROUP BY data, tile_id
)
GROUP BY data

-- Embarques do Jaé por hexágono (H3, resolução 9) e dia, com faixas horárias e modos.
-- Fonte: rj-smtr.bilhetagem.passageiro_tile_hora (particionada por data).
-- Hexágonos com menos de @limiar embarques no dia ficam de fora (privacidade);
-- o total deles é guardado em jae_mapa_resumo_dia.
SELECT
  data,
  tile_id,
  SUM(quantidade_passageiros) AS embarques,
  SUM(IF(hora BETWEEN 0 AND 4, quantidade_passageiros, 0)) AS madrugada,
  SUM(IF(hora BETWEEN 5 AND 8, quantidade_passageiros, 0)) AS pico_manha,
  SUM(IF(hora BETWEEN 9 AND 15, quantidade_passageiros, 0)) AS entrepico,
  SUM(IF(hora BETWEEN 16 AND 19, quantidade_passageiros, 0)) AS pico_tarde,
  SUM(IF(hora BETWEEN 20 AND 23, quantidade_passageiros, 0)) AS noite,
  SUM(IF(modo = 'Ônibus', quantidade_passageiros, 0)) AS onibus,
  SUM(IF(modo = 'BRT', quantidade_passageiros, 0)) AS brt,
  SUM(IF(modo = 'Van', quantidade_passageiros, 0)) AS van,
  SUM(IF(modo NOT IN ('Ônibus', 'BRT', 'Van') OR modo IS NULL, quantidade_passageiros, 0))
    AS outros_modos
FROM `rj-smtr.bilhetagem.passageiro_tile_hora`
WHERE data BETWEEN @inicio AND @fim
  AND tile_id IS NOT NULL
GROUP BY data, tile_id
HAVING embarques >= @limiar

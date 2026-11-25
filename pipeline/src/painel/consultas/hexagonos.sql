-- Grade de hexágonos H3 (resolução 9) usada pela SMTR no mapa de embarques.
SELECT
  tile_id,
  ST_ASTEXT(geometry) AS geometria_wkt,
  ROUND(ST_Y(ST_CENTROID(geometry)), 6) AS latitude,
  ROUND(ST_X(ST_CENTROID(geometry)), 6) AS longitude
FROM `rj-smtr.br_rj_riodejaneiro_geo.h3_res9`

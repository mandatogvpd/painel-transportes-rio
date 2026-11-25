-- Bairros do Rio com Área de Planejamento (AP), Região de Planejamento e Região Administrativa.
-- Geometria simplificada (tolerância de 10 m) para o site ficar leve.
SELECT
  * EXCEPT (geometry),
  ST_ASTEXT(ST_SIMPLIFY(geometry, 10)) AS geometria_wkt
FROM `datario.dados_mestres.bairro`

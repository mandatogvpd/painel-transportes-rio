-- Embarques do Jaé por hexágono (H3, resolução 9), linha e dia: "linhas que passam aqui" no mapa
-- de calor. Fonte: rj-smtr.bilhetagem.passageiro_tile_hora (particionada por data).
-- Só agregados: nenhum cartão, cliente ou transação individual.
-- Combinações hexágono + linha com menos de @limiar embarques no dia ficam de fora (privacidade).
SELECT
  data,
  tile_id,
  modo,
  servico_jae,
  SUM(quantidade_passageiros) AS embarques
FROM `rj-smtr.bilhetagem.passageiro_tile_hora`
WHERE data BETWEEN @inicio AND @fim
  AND tile_id IS NOT NULL
  AND servico_jae IS NOT NULL
GROUP BY data, tile_id, modo, servico_jae
HAVING embarques >= @limiar

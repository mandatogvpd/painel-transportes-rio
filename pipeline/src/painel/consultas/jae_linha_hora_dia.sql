-- Embarques do Jaé por linha (ou estação de BRT), hora e dia.
-- Base das abas Demanda (horários de pico), Linhas, BRT e série histórica.
SELECT
  data,
  hora,
  COALESCE(modo, '(não informado)') AS modo,
  COALESCE(consorcio, '(não informado)') AS consorcio,
  COALESCE(servico_jae, '(não informado)') AS servico_jae,
  COALESCE(descricao_servico_jae, '(não informado)') AS descricao_servico_jae,
  SUM(quantidade_passageiros) AS embarques
FROM `rj-smtr.bilhetagem.passageiro_hora`
WHERE data BETWEEN @inicio AND @fim
GROUP BY data, hora, modo, consorcio, servico_jae, descricao_servico_jae

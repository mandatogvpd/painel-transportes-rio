-- Quem opera cada linha: serviço (nome na Jaé) -> consórcio -> empresa, com datas de validade.
-- A tabela rj-smtr.cadastro.servico_operadora não tem o código do serviço da SMTR, só o da Jaé
-- (servico_jae) e o do GTFS (id_servico_gtfs), que liga ao cadastro de serviços.
SELECT
  so.servico_jae,
  so.id_servico_jae,
  so.id_servico_gtfs,
  so.descricao_servico_jae,
  so.modo,
  so.id_consorcio,
  so.consorcio,
  so.id_operadora_jae,
  o.operadora AS empresa,
  so.data_inicio_validade,
  so.data_fim_validade,
  so.tarifa_ida,
  so.tarifa_volta
FROM `rj-smtr.cadastro.servico_operadora` AS so
LEFT JOIN `rj-smtr.cadastro.operadoras` AS o
  ON o.id_operadora_jae = so.id_operadora_jae

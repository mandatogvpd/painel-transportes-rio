-- Quem opera cada linha: serviço -> consórcio -> empresa, com datas de validade.
SELECT
  so.servico,
  so.servico_jae,
  so.descricao_servico,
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

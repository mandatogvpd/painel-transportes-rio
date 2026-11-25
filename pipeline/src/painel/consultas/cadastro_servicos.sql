-- Cadastro unificado de linhas e estações (coordenadas das estações de BRT).
SELECT
  id_servico_jae,
  id_servico_gtfs,
  servico,
  servico_jae,
  descricao_servico,
  latitude,
  longitude,
  tabela_origem_gtfs,
  data_inicio_vigencia,
  data_fim_vigencia
FROM `rj-smtr.cadastro.servicos`

-- Frota por veículo: dado público, publicado no site desde 17/12/2026 (aba /frota/).
-- Cadastro de cada veículo licenciado no dia mais recente disponível: placa, permissão,
-- idade, tipo, última vistoria, ar-condicionado e se está lacrado.
SELECT
  data,
  id_veiculo,
  placa,
  modo,
  permissao,
  ano_fabricacao,
  carroceria,
  nome_chassi,
  tipo_veiculo,
  status,
  data_ultima_vistoria,
  ultima_situacao,
  tecnologia,
  tipo_combustivel,
  indicador_ar_condicionado,
  indicador_elevador,
  indicador_veiculo_lacrado
FROM `rj-smtr.cadastro.veiculo_licenciamento_dia`
WHERE data BETWEEN @inicio AND @fim
QUALIFY
  data = MAX(data) OVER ()
  AND ROW_NUMBER() OVER (PARTITION BY id_veiculo ORDER BY datetime_ultima_atualizacao DESC) = 1

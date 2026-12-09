-- Frota com sinal por linha, em janelas de 5 minutos (mesma ideia do retrato ao vivo do mapa:
-- veículos distintos com posição recente), resumida por dia, hora e linha. Nunca sai daqui o
-- id do veículo nem a posição: só contagens.
--
-- Tabela: gps_onibus_conecta. A gps_onibus_zirix traz os MESMOS ~3.800 veículos por outro
-- caminho (3.758 ids em comum num dia medido): somar as duas contaria cada ônibus duas vezes.
-- Só conta "Em operação"; garagem e fora do trajeto ficam de fora.
-- Janelas sem nenhum veículo contam como zero (a mediana precisa delas); a linha que não
-- apareceu em nenhuma janela da hora não gera linha.
WITH por_janela AS (
  SELECT
    data,
    EXTRACT(HOUR FROM datetime_gps) AS hora,
    TRIM(servico) AS servico,
    DIV(EXTRACT(MINUTE FROM datetime_gps), 5) AS janela,
    COUNT(DISTINCT id_veiculo) AS veiculos
  FROM `rj-smtr.monitoramento.gps_onibus_conecta`
  WHERE data BETWEEN @inicio AND @fim
    AND STARTS_WITH(status, 'Em opera')
    AND servico IS NOT NULL
    AND DATE(datetime_gps) = data
  GROUP BY data, hora, servico, janela
),
completas AS (
  SELECT
    c.data,
    c.hora,
    c.servico,
    COALESCE(p.veiculos, 0) AS veiculos
  FROM (SELECT DISTINCT data, hora, servico FROM por_janela) AS c
  CROSS JOIN UNNEST(GENERATE_ARRAY(0, 11)) AS janela
  LEFT JOIN por_janela AS p
    ON p.data = c.data AND p.hora = c.hora AND p.servico = c.servico AND p.janela = janela
)
SELECT DISTINCT
  data,
  hora,
  servico,
  PERCENTILE_CONT(veiculos, 0.5) OVER (PARTITION BY data, hora, servico) AS mediana,
  MIN(veiculos) OVER (PARTITION BY data, hora, servico) AS minimo,
  MAX(veiculos) OVER (PARTITION BY data, hora, servico) AS maximo
FROM completas

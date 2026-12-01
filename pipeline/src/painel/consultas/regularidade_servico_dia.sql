-- Intervalo entre partidas registradas x planejado, por linha, sentido, faixa horária e dia
-- (landing "Como está a sua linha?", ver docs/METODOLOGIA-LANDING.md).
-- Planejado: partidas de cada faixa em planejamento.servico_planejado_faixa_horaria.
-- Registrado: partidas das viagens válidas da SMTR (monitoramento.viagem_valida, a mesma tabela de
-- viagens_servico_dia). Cada intervalo é o tempo entre uma partida e a anterior da mesma linha e
-- sentido no mesmo dia, e conta na faixa da partida mais recente.
-- O sentido vira a primeira letra ("I", "V", "C") porque as tabelas da SMTR escrevem de jeitos
-- diferentes. Só sai agregado por faixa: nenhuma viagem nem veículo.
WITH planejado AS (
  SELECT
    data,
    servico,
    UPPER(SUBSTR(sentido, 1, 1)) AS sentido_letra,
    faixa_horaria_inicio,
    faixa_horaria_fim,
    ANY_VALUE(tipo_dia) AS tipo_dia,
    SUM(partidas) AS partidas_planejadas,
    ROUND(SUM(quilometragem), 2) AS km_planejada
  FROM `rj-smtr.planejamento.servico_planejado_faixa_horaria`
  WHERE data BETWEEN @inicio AND @fim
    AND servico IS NOT NULL
    AND sentido IS NOT NULL
  GROUP BY 1, 2, 3, 4, 5
),

partidas AS (
  SELECT
    data,
    servico,
    UPPER(SUBSTR(sentido, 1, 1)) AS sentido_letra,
    datetime_partida,
    DATETIME_DIFF(
      datetime_partida,
      LAG(datetime_partida) OVER (
        PARTITION BY data, servico, UPPER(SUBSTR(sentido, 1, 1))
        ORDER BY datetime_partida
      ),
      SECOND
    ) / 60 AS intervalo_min
  FROM `rj-smtr.monitoramento.viagem_valida`
  WHERE data BETWEEN @inicio AND @fim
    AND servico IS NOT NULL
    AND sentido IS NOT NULL
),

na_faixa AS (
  SELECT
    p.data,
    p.servico,
    p.sentido_letra,
    f.faixa_horaria_inicio,
    p.intervalo_min,
    SAFE_DIVIDE(
      DATETIME_DIFF(f.faixa_horaria_fim, f.faixa_horaria_inicio, SECOND) / 60,
      f.partidas_planejadas
    ) AS intervalo_planejado_min
  FROM partidas AS p
  INNER JOIN planejado AS f
    ON p.data = f.data
    AND p.servico = f.servico
    AND p.sentido_letra = f.sentido_letra
    AND p.datetime_partida >= f.faixa_horaria_inicio
    AND p.datetime_partida < f.faixa_horaria_fim
),

com_mediana AS (
  SELECT
    *,
    PERCENTILE_CONT(intervalo_min, 0.5) OVER (
      PARTITION BY data, servico, sentido_letra, faixa_horaria_inicio
    ) AS mediana
  FROM na_faixa
),

registrado AS (
  SELECT
    data,
    servico,
    sentido_letra,
    faixa_horaria_inicio,
    COUNT(*) AS partidas_registradas,
    COUNTIF(intervalo_min IS NOT NULL) AS intervalos,
    ROUND(ANY_VALUE(mediana), 2) AS intervalo_mediano_min,
    ROUND(AVG(intervalo_min), 2) AS intervalo_medio_min,
    COUNTIF(intervalo_min > 2 * intervalo_planejado_min) AS intervalos_acima_do_dobro
  FROM com_mediana
  GROUP BY 1, 2, 3, 4
)

SELECT
  f.data,
  f.tipo_dia,
  f.servico,
  f.sentido_letra AS sentido,
  FORMAT_DATETIME('%Y-%m-%d %H:%M', f.faixa_horaria_inicio) AS faixa_inicio,
  FORMAT_DATETIME('%Y-%m-%d %H:%M', f.faixa_horaria_fim) AS faixa_fim,
  f.partidas_planejadas,
  f.km_planejada,
  ROUND(
    SAFE_DIVIDE(
      DATETIME_DIFF(f.faixa_horaria_fim, f.faixa_horaria_inicio, SECOND) / 60,
      f.partidas_planejadas
    ),
    2
  ) AS intervalo_planejado_min,
  IFNULL(r.partidas_registradas, 0) AS partidas_registradas,
  IFNULL(r.intervalos, 0) AS intervalos,
  r.intervalo_mediano_min,
  r.intervalo_medio_min,
  IFNULL(r.intervalos_acima_do_dobro, 0) AS intervalos_acima_do_dobro
FROM planejado AS f
LEFT JOIN registrado AS r
  ON f.data = r.data
  AND f.servico = r.servico
  AND f.sentido_letra = r.sentido_letra
  AND f.faixa_horaria_inicio = r.faixa_horaria_inicio

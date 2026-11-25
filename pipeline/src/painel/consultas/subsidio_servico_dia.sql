-- Apuração do subsídio do SPPO por linha e dia (soma das faixas horárias).
-- faixas_pof_ate_60: faixas em que a linha rodou 60% ou menos do planejado (sujeitas a penalidade).
SELECT
  data,
  ANY_VALUE(tipo_dia) AS tipo_dia,
  COALESCE(consorcio, '(não informado)') AS consorcio,
  servico,
  SUM(viagens_faixa) AS viagens,
  ROUND(SUM(km_planejada_faixa), 2) AS km_planejada,
  ROUND(SUM(km_apurada_faixa), 2) AS km_apurada,
  ROUND(SUM(km_subsidiada_faixa), 2) AS km_subsidiada,
  COUNT(*) AS faixas,
  COUNTIF(pof <= 60) AS faixas_pof_ate_60,
  ROUND(SUM(km_apurada_sem_transacao), 2) AS km_sem_passageiro_registrado,
  ROUND(SUM(km_apurada_n_vistoriado), 2) AS km_veiculo_nao_vistoriado,
  ROUND(SUM(km_apurada_autuado_ar_inoperante), 2) AS km_autuado_ar_inoperante,
  ROUND(SUM(valor_total_apurado), 2) AS valor_apurado,
  ROUND(SUM(valor_total_glosado), 2) AS valor_glosado,
  ROUND(SUM(valor_acima_limite), 2) AS valor_acima_limite,
  ROUND(SUM(valor_penalidade), 2) AS valor_penalidade,
  ROUND(SUM(valor_judicial), 2) AS valor_em_juizo,
  ROUND(SUM(valor_a_pagar), 2) AS valor_a_pagar
FROM `rj-smtr.dashboard_subsidio_sppo_v2.sumario_faixa_servico_dia_pagamento`
WHERE data BETWEEN @inicio AND @fim
  AND servico IS NOT NULL
GROUP BY data, consorcio, servico

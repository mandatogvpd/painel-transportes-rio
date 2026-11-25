-- Valores pagos pela Jaé por linha e empresa, pela data da ordem de pagamento (não do embarque).
SELECT
  data_ordem AS data,
  COALESCE(consorcio, '(não informado)') AS consorcio,
  COALESCE(operadora, '(não informado)') AS empresa,
  COALESCE(servico_jae, '(não informado)') AS servico_jae,
  COALESCE(descricao_servico_jae, '(não informado)') AS descricao_servico_jae,
  SUM(quantidade_total_transacao) AS transacoes,
  SUM(quantidade_transacao_gratuidade) AS gratuidades,
  SUM(quantidade_transacao_integracao) AS integracoes,
  SUM(quantidade_transacao_especie) AS transacoes_especie,
  ROUND(SUM(valor_total_transacao_bruto), 2) AS valor_bruto,
  ROUND(SUM(valor_desconto_taxa), 2) AS valor_taxa,
  ROUND(SUM(valor_total_transacao_liquido), 2) AS valor_liquido,
  ROUND(SUM(valor_rateio_credito), 2) AS valor_rateio_credito,
  ROUND(SUM(valor_rateio_debito), 2) AS valor_rateio_debito
FROM `rj-smtr.financeiro.bilhetagem_servico_operador_dia`
WHERE data_ordem BETWEEN @inicio AND @fim
GROUP BY data, consorcio, empresa, servico_jae, descricao_servico_jae

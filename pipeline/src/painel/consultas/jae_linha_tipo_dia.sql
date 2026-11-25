-- Embarques do Jaé por linha, dia e tipo de transação/usuário/produto.
-- Base de gratuidade, integração e meios de pagamento por linha.
SELECT
  data,
  COALESCE(modo, '(não informado)') AS modo,
  COALESCE(consorcio, '(não informado)') AS consorcio,
  COALESCE(servico_jae, '(não informado)') AS servico_jae,
  COALESCE(tipo_transacao, '(não informado)') AS tipo_transacao,
  COALESCE(tipo_usuario, '(não informado)') AS tipo_usuario,
  COALESCE(produto, '(não informado)') AS produto,
  COALESCE(meio_pagamento, '(não informado)') AS meio_pagamento,
  SUM(quantidade_passageiros) AS embarques,
  ROUND(SUM(valor_total_transacao), 2) AS valor
FROM `rj-smtr.bilhetagem.passageiro_hora`
WHERE data BETWEEN @inicio AND @fim
GROUP BY data, modo, consorcio, servico_jae, tipo_transacao, tipo_usuario, produto, meio_pagamento

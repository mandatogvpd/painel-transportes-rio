# Inventário do data lake da Prefeitura no BigQuery

Gerado em 01/12/2026 a partir do fluxo **Explorar data lake** (execução 46741283685), que tenta abrir
cada tabela dos projetos `rj-smtr` (Secretaria de Transportes) e `datario` (dados gerais da
Prefeitura) com a conta do robô. É um retrato: tabelas novas ou bloqueadas depois dessa data não
aparecem. Para atualizar, rode o fluxo de novo (Actions → Explorar data lake) e gere este arquivo.

- **Abre?** ✅ a conta do robô consegue ler; ❌ bloqueada (403) ou outro erro.
- **Leitura simulada:** quanto custaria ler a tabela inteira, numa simulação gratuita. O robô
  nunca lê a tabela inteira: filtra sempre um período pela coluna de partição.
- **Linhas:** total da tabela no dia do retrato ("—" em visões, que não informam).
- No BigQuery do gabinete não fica nenhum dado: ele só paga as consultas. Os dados do painel
  ficam no próprio repositório, em `dados/historico/`.

## Resumo

| Projeto | Conjuntos | Tabelas e visões | Abrem |
|---|---|---|---|
| `rj-smtr` | 24 | 176 | 171 |
| `datario` | 6 | 35 | 35 |
| **Total** | 30 | 211 | 206 |

Usadas pelo painel hoje: ver [FONTES.md](FONTES.md).

## Por tema

| Tema | Conjuntos | O que tem | O painel usa |
|---|---|---|---|
| Passagens e embarques (Jaé) | `bilhetagem`, `br_rj_riodejaneiro_bilhetagem`, `dashboard_bilhetagem_*`, `financeiro`, `controle_financeiro` | embarques por linha, hora e hexágono; integrações; repasses às operadoras. As transações individuais não abrem (403) | embarques por linha e hora, mapa de calor, gratuidade, receita |
| GPS dos veículos | `br_rj_riodejaneiro_veiculos`, `monitoramento` (tabelas `gps_*`), `datario.transporte_rodoviario_municipal` | posições de ônibus, BRT e validadores (inclusive de vans), com bilhões de linhas | ainda não (a landing usa a API ao vivo) |
| Viagens realizadas | `monitoramento`, `projeto_subsidio_sppo`, `subsidio` | cada viagem: saída, chegada, linha, sentido e veículo | viagens por linha (`viagem_valida`); intervalo entre partidas (landing) |
| Planejamento e GTFS | `planejamento`, `gtfs` | linhas, pontos, itinerários, horários e intervalos planejados, ordem de serviço, tarifa | partidas planejadas por faixa (landing) |
| Subsídio | `subsidio`, `dashboard_subsidio_sppo`, `projeto_subsidio_sppo*` | viagens remuneradas, quilometragem por faixa horária, parâmetros, encontro de contas | subsídio por linha; tipo de viagem com ou sem ar (landing) |
| Cadastro, veículos e fiscalização | `cadastro`, `veiculo`, `monitoramento` | linhas e operadoras, veículos licenciados (ar, idade, tecnologia), autuações, lacres, reclamações do 1746 por linha, regularidade da temperatura (ar-condicionado) | consórcio e empresa, autuações, lacres; frota na camada interna |
| Operação informada pelas empresas | `br_rj_riodejaneiro_rdo`, `br_rj_riodejaneiro_recursos`, `br_rj_riodejaneiro_viagem_zirix` | relatórios de operação (RDO/RHO) e recursos das operadoras contra a apuração | não |
| Mapas e territórios | `br_rj_riodejaneiro_geo`, `datario.dados_mestres` | hexágonos, bairros, regiões, logradouros | bairros (filtros e mapa) |

## Conjuntos

| Conjunto | Tabelas | Abrem | Observação |
|---|---|---|---|
| `rj-smtr.bilhetagem` | 8 | 8 |  |
| `rj-smtr.br_rj_riodejaneiro_bilhetagem` | 2 | 2 |  |
| `rj-smtr.br_rj_riodejaneiro_geo` | 4 | 4 |  |
| `rj-smtr.br_rj_riodejaneiro_rdo` | 6 | 6 |  |
| `rj-smtr.br_rj_riodejaneiro_recursos` | 5 | 5 |  |
| `rj-smtr.br_rj_riodejaneiro_veiculos` | 3 | 3 |  |
| `rj-smtr.br_rj_riodejaneiro_viagem_zirix` | 1 | 1 |  |
| `rj-smtr.cadastro` | 11 | 9 |  |
| `rj-smtr.controle_financeiro` | 1 | 1 |  |
| `rj-smtr.dashboard_bilhetagem_implantacao_jae` | 4 | 4 |  |
| `rj-smtr.dashboard_bilhetagem_jae` | 4 | 4 |  |
| `rj-smtr.dashboard_subsidio_sppo` | 12 | 12 |  |
| `rj-smtr.dashboard_subsidio_sppo_v2` | 1 | 0 | a lista de tabelas é bloqueada (403); o valor oficial pago também dá 403 (ver FONTES.md) |
| `rj-smtr.datario` | 4 | 4 |  |
| `rj-smtr.financeiro` | 1 | 0 | a lista de tabelas é bloqueada (403); o robô lê `bilhetagem_servico_operador_dia` (receita) normalmente |
| `rj-smtr.gtfs` | 16 | 16 |  |
| `rj-smtr.monitoramento` | 27 | 27 |  |
| `rj-smtr.planejamento` | 18 | 18 |  |
| `rj-smtr.projeto_subsidio_sppo` | 12 | 12 |  |
| `rj-smtr.projeto_subsidio_sppo_encontro_contas` | 12 | 12 |  |
| `rj-smtr.projeto_subsidio_sppo_encontro_contas_v2` | 11 | 11 |  |
| `rj-smtr.subsidio` | 7 | 7 |  |
| `rj-smtr.subsidio_v2` | 1 | 0 | o conjunto não existe (404) |
| `rj-smtr.veiculo` | 5 | 5 |  |
| `datario.adm_central_atendimento_1746` | 1 | 1 | fora do tema transporte (só listado) |
| `datario.adm_cor_comando` | 4 | 4 | fora do tema transporte (só listado) |
| `datario.clima_pluviometro` | 9 | 9 | fora do tema transporte (só listado) |
| `datario.dados_mestres` | 16 | 16 |  |
| `datario.transporte_rodoviario_municipal` | 4 | 4 |  |
| `datario.turismo_fluxo_visitantes` | 1 | 1 | fora do tema transporte (só listado) |

## `rj-smtr.bilhetagem`

| Tabela | Abre? | Tipo | Linhas | Partição | Leitura simulada | Colunas |
|---|---|---|---|---|---|---|
| `dicionario` | ✅ | TABLE | 110 | — | ❌ sem permissão de leitura (403) | chave, cobertura_temporal, id_tabela, coluna, valor |
| `integracao` | ✅ | TABLE | 477,9 milhões | data | ❌ exige filtro de período | data, hora, datetime_processamento_integracao, datetime_captura, datetime_transacao, intervalo_integracao, id_integracao, sequencia_integracao, modo, id_consorcio, consorcio, id_operadora, id_operadora_jae, operadora, id_servico_jae, servico_jae, descricao_servico_jae, id_transacao, sentido, percentual_rateio, valor_rateio_compensacao, valor_rateio, valor_transacao, valor_transacao_total, texto_adicional, id_ordem_rateio, data_ordem, id_ordem_pagamento, id_ordem_pagamento_consorcio_dia, id_ordem_pagamento_consorcio_operador_dia, versao, datetime_ultima_atualizacao, id_execucao_dbt |
| `passageiro_hora` | ✅ | TABLE | 141,3 milhões | data | ✅ 24.50 GB | data, hora, modo, consorcio, id_servico_jae, servico_jae, descricao_servico_jae, sentido, cadastro_cliente, produto, tipo_transacao, tipo_usuario, meio_pagamento, quantidade_passageiros, valor_total_transacao, versao |
| `passageiro_tile_hora` | ✅ | TABLE | 819,1 milhões | data | ✅ 150.07 GB | data, hora, modo, consorcio, id_servico_jae, servico_jae, descricao_servico_jae, sentido, cadastro_cliente, produto, tipo_transacao, tipo_usuario, meio_pagamento, tile_id, quantidade_passageiros, versao |
| `transacao` | ✅ | TABLE | 1,3 bilhões | data | ❌ sem permissão de leitura (403) | data, hora, id_transacao, datetime_transacao, datetime_processamento, datetime_captura, modo, id_consorcio, consorcio, id_operadora, id_operadora_jae, operadora, documento_operadora, tipo_documento_operadora, id_servico_jae, servico_jae, descricao_servico_jae, sentido, id_veiculo, id_validador, id_cliente, hash_cliente, documento_cliente, tipo_documento_cliente, hash_cartao, saldo_cartao, cadastro_cliente, produto, produto_jae, tipo_transacao, tipo_transacao_jae, tipo_usuario, subtipo_usuario, subtipo_usuario_protegido, meio_pagamento, meio_pagamento_jae, id_cre_escola, latitude, longitude, geo_point_transacao, valor_transacao, valor_pagamento, data_ordem, id_ordem_pagamento_servico_operador_dia, id_ordem_pagamento_consorcio_operador_dia, id_ordem_pagamento_consorcio_dia, id_ordem_pagamento, versao, datetime_ultima_atualizacao, id_execucao_dbt |
| `transacao_retificada` | ✅ | TABLE | 283 | data | ✅ 0.00 GB | id_retificacao, data, id_transacao, tipo_transacao_jae_original, valor_transacao_original, tipo_transacao_jae_retificada, valor_transacao_retificada, datetime_retificacao, versao, datetime_ultima_atualizacao, id_execucao_dbt |
| `transacao_riocard` | ✅ | TABLE | 918,3 milhões | data | ❌ exige filtro de período | data, hora, id_transacao, datetime_transacao, datetime_processamento, datetime_captura, modo, id_consorcio, consorcio, id_operadora_jae, id_operadora, operadora, id_servico_jae, servico_jae, descricao_servico_jae, sentido, id_veiculo, id_validador, latitude, longitude, geo_point_transacao, valor_transacao, versao |
| `transacao_valor_ordem` | ✅ | TABLE | 1,2 bilhões | data_ordem | ❌ exige filtro de período | data_ordem, data_transacao, id_transacao, modo, consorcio, id_operadora, id_servico_jae, valor_transacao_rateio, id_ordem_pagamento, id_ordem_pagamento_consorcio_dia, id_ordem_pagamento_consorcio_operador_dia, versao, datetime_ultima_atualizacao |

## `rj-smtr.br_rj_riodejaneiro_bilhetagem`

| Tabela | Abre? | Tipo | Linhas | Partição | Leitura simulada | Colunas |
|---|---|---|---|---|---|---|
| `ordem_pagamento_consorcio_operador_dia` | ✅ | VIEW | — | — | ❌ sem permissão de leitura (403) | data_ordem, id_ordem_pagamento_consorcio_operador_dia, id_consorcio, consorcio, id_operadora, operadora, id_ordem_pagamento, quantidade_transacao_debito, valor_debito, quantidade_transacao_especie, valor_especie, quantidade_transacao_gratuidade, valor_gratuidade, quantidade_transacao_integracao, valor_integracao, quantidade_transacao_rateio_credito, valor_rateio_credito, quantidade_transacao_rateio_debito, valor_rateio_debito, quantidade_total_transacao, valor_total_transacao_bruto, valor_desconto_taxa, valor_total_transacao_liquido_ordem, valor_total_transacao_liquido, data_pagamento, valor_pago, datetime_captura, versao, datetime_ultima_atualizacao |
| `transacao` | ✅ | VIEW | — | — | ❌ sem permissão de leitura (403) | data, hora, datetime_transacao, datetime_processamento, datetime_captura, modo, id_consorcio, consorcio, id_operadora, operadora, id_servico_jae, servico_jae, descricao_servico_jae, sentido, id_veiculo, id_validador, id_cliente, hash_cliente, id_transacao, tipo_pagamento, tipo_transacao, tipo_transacao_smtr, tipo_gratuidade, id_tipo_integracao, id_integracao, latitude, longitude, geo_point_transacao, stop_id, stop_lat, stop_lon, valor_transacao, valor_pagamento, data_ordem, id_ordem_pagamento_servico_operador_dia, id_ordem_pagamento_consorcio_operador_dia, id_ordem_pagamento_consorcio_dia, id_ordem_pagamento, versao, datetime_ultima_atualizacao |

## `rj-smtr.br_rj_riodejaneiro_geo`

| Tabela | Abre? | Tipo | Linhas | Partição | Leitura simulada | Colunas |
|---|---|---|---|---|---|---|
| `garagem_polygon` | ✅ | VIEW | — | — | ❌ sem permissão de leitura (403) | wkt, nm_municip, cd_geocmu |
| `h3_res8` | ✅ | VIEW | — | — | ❌ sem permissão de leitura (403) | tile_id, resolution, parent_id, geometry_wkt |
| `h3_res9` | ✅ | VIEW | — | — | ❌ sem permissão de leitura (403) | tile_id, resolution, parent_id, geometry_wkt |
| `limite_geografico_caixa` | ✅ | VIEW | — | — | ❌ sem permissão de leitura (403) | max_latitude, min_latitude, max_longitude, min_longitude |

## `rj-smtr.br_rj_riodejaneiro_rdo`

| Tabela | Abre? | Tipo | Linhas | Partição | Leitura simulada | Colunas |
|---|---|---|---|---|---|---|
| `dicionario` | ✅ | TABLE | 65 | — | ✅ 0.00 GB | chave, cobertura_temporal, id_tabela, coluna, valor |
| `rdo40_registros` | ✅ | VIEW | — | — | ✅ 0.77 GB | data, ano, mes, dia, id_consorcio, consorcio, servico, linha, tipo_servico, ordem_servico, codigo_veiculo, tarifa_codigo, tarifa_valor, frota_determinada, frota_licenciada, frota_operante, qtd_viagens, qtd_km_cobertos, qtd_grt_idoso, qtd_grt_especial, qtd_grt_estud_federal, qtd_grt_estud_estadual, qtd_grt_estud_municipal, qtd_grt_rodoviario, qtd_buc_1_perna, qtd_buc_2_perna_integracao, receita_buc, qtd_buc_supervia_1_perna, qtd_buc_supervia_2_perna_integracao, receita_buc_supervia, qtd_cartoes_perna_unica_e_demais, receita_cartoes_perna_unica_e_demais, qtd_pagamentos_especie, receita_especie, qtd_grt_passe_livre_universitario, class_servico, qtd_passageiros_total |
| `rdo40_tratado` | ✅ | TABLE | 3,1 milhões | — | ✅ 0.77 GB | data, termo, linha, tipo_servico, ordem_servico, codigo_veiculo, ano, mes, dia, tarifa_codigo, tarifa_valor, frota_determinada, frota_licenciada, frota_operante, qtd_viagens, qtd_km_cobertos, qtd_grt_idoso, qtd_grt_especial, qtd_grt_estud_federal, qtd_grt_estud_estadual, qtd_grt_estud_municipal, qtd_grt_rodoviario, qtd_buc_1_perna, qtd_buc_2_perna_integracao, receita_buc, qtd_buc_supervia_1_perna, qtd_buc_supervia_2_perna_integracao, receita_buc_supervia, qtd_cartoes_perna_unica_e_demais, receita_cartoes_perna_unica_e_demais, qtd_pagamentos_especie, receita_especie, qtd_grt_passe_livre_universitario, class_servico |
| `rdo_registros_stpl` | ✅ | TABLE | 4,6 milhões | data_transacao | ✅ 1.63 GB | data_transacao, data_arquivo_rdo, servico_riocard, linha_riocard, operadora, quantidade_transacao_gratuidade_idoso, quantidade_transacao_gratuidade_especial, quantidade_transacao_gratuidade_estudante_federal, quantidade_transacao_gratuidade_estudante_estadual, quantidade_transacao_gratuidade_estudante_municipal, quantidade_transacao_buc_universitario, quantidade_transacao_buc_perna_1, quantidade_transacao_buc_perna_2, valor_buc, quantidade_transacao_buc_supervia_perna_1, quantidade_transacao_buc_supervia_perna_2, valor_buc_supervia, quantidade_transacao_buc_van_perna_1, quantidade_transacao_buc_van_perna_2, valor_buc_van, quantidade_transacao_buc_brt_perna_1, quantidade_transacao_buc_brt_perna_2, quantidade_transacao_buc_brt_perna_3, valor_buc_brt, quantidade_transacao_buc_inter_perna_1, quantidade_transacao_buc_inter_perna_2, valor_buc_inter, quantidade_transacao_buc_metro_perna_1, quantidade_transacao_buc_metro_perna_2, valor_buc_metro, quantidade_transacao_cartao, valor_cartao, quantidade_transacao_especie, valor_especie, data_processamento, datetime_captura, versao, datetime_ultima_atualizacao |
| `rho_registros_sppo` | ✅ | TABLE | 17,8 milhões | data_transacao | ✅ 1.42 GB | data_transacao, hora_transacao, data_processamento, data_arquivo_rho, servico_riocard, linha_riocard, operadora, quantidade_transacao_cartao, quantidade_transacao_especie, quantidade_transacao_gratuidade, registro_processado, datetime_captura |
| `rho_registros_stpl` | ✅ | TABLE | 27,7 milhões | data_transacao | ✅ 1.09 GB | data_transacao, hora_transacao, servico_riocard, operadora, quantidade_transacao_pagante, quantidade_transacao_gratuidade |

## `rj-smtr.br_rj_riodejaneiro_recursos`

| Tabela | Abre? | Tipo | Linhas | Partição | Leitura simulada | Colunas |
|---|---|---|---|---|---|---|
| `recursos_sppo_bloqueio_via` | ✅ | TABLE | 24.768 | data | ✅ 0.00 GB | id_recurso, data, datetime_captura, datetime_recurso, datetime_update, consorcio, servico, sentido, data_viagem, numero_relatorio_cimu, julgamento, motivo_julgamento, observacao_julgamento, data_julgamento |
| `recursos_sppo_reprocessamento` | ✅ | TABLE | 164 | data | ✅ 0.00 GB | id_recurso, data, datetime_captura, datetime_recurso, datetime_update, data_hora_inicio_viagem, data_hora_fim_viagem, julgamento, motivo_julgamento, observacao_julgamento, data_julgamento |
| `recursos_sppo_servico_dia_avaliacao` | ✅ | TABLE | 3.214 | — | ✅ 0.00 GB | data, id_recurso, tipo_recurso, servico |
| `recursos_sppo_servico_dia_pago` | ✅ | TABLE | 20.496 | — | ✅ 0.00 GB | data, tipo_dia, id_recurso, tipo_recurso, quinzena_ocorrencia, quinzena_pagamento, consorcio, servico, valor_pago |
| `recursos_sppo_viagens_individuais` | ✅ | TABLE | 173.084 | data | ✅ 0.02 GB | id_recurso, data, datetime_captura, datetime_recurso, datetime_update, consorcio, servico, sentido, id_veiculo_numeral, datetime_partida, datetime_chegada, motivo_recurso, julgamento, motivo_julgamento, observacao_julgamento, data_julgamento |

## `rj-smtr.br_rj_riodejaneiro_veiculos`

| Tabela | Abre? | Tipo | Linhas | Partição | Leitura simulada | Colunas |
|---|---|---|---|---|---|---|
| `gps_brt` | ✅ | TABLE | 656,9 milhões | data | ❌ exige filtro de período | modo, timestamp_gps, data, hora, id_veiculo, servico, latitude, longitude, flag_em_operacao, flag_em_movimento, tipo_parada, flag_linha_existe_sigmob, flag_trajeto_correto, flag_trajeto_correto_hist, status, velocidade_instantanea, velocidade_estimada_10_min, distancia, versao |
| `gps_sppo` | ✅ | TABLE | 13,9 bilhões | data | ❌ exige filtro de período | modo, timestamp_gps, data, hora, id_veiculo, servico, latitude, longitude, flag_em_operacao, flag_em_movimento, tipo_parada, flag_linha_existe_sigmob, flag_trajeto_correto, flag_trajeto_correto_hist, status, velocidade_instantanea, velocidade_estimada_10_min, distancia, versao |
| `gps_sppo_15_minutos` | ✅ | VIEW | — | — | ✅ 0.00 GB | data, servico, id_veiculo, latitude, longitude, posicao_veiculo, timestamp_gps, indicador_veiculo_parado |

## `rj-smtr.br_rj_riodejaneiro_viagem_zirix`

| Tabela | Abre? | Tipo | Linhas | Partição | Leitura simulada | Colunas |
|---|---|---|---|---|---|---|
| `viagem_informada` | ✅ | TABLE | 17,7 milhões | data | ✅ 2.77 GB | data, datetime_partida, datetime_chegada, datetime_processamento, datetime_captura, id_veiculo, trip_id, route_id, shape_id, servico, sentido, id_viagem, versao, datetime_ultima_atualizacao |

## `rj-smtr.cadastro`

| Tabela | Abre? | Tipo | Linhas | Partição | Leitura simulada | Colunas |
|---|---|---|---|---|---|---|
| `consorcios` | ✅ | TABLE | 18 | — | ✅ 0.00 GB | id_consorcio, consorcio, modo, cnpj, razao_social, id_consorcio_stu, id_consorcio_jae, id_processo |
| `estacao_brt` | ❌ Forbidden | | | | | — |  |  |
| `garagem` | ✅ | TABLE | 39 | — | ✅ 0.00 GB | inicio_vigencia, fim_vigencia, endereco, bairro, geometry_wkt, geometry |
| `modos` | ✅ | TABLE | 15 | — | ✅ 0.00 GB | id_modo, modo, fonte |
| `operadora_historico` | ✅ | TABLE | 2.802 | — | ❌ sem permissão de leitura (403) | datetime_inicio_validade, datetime_fim_validade, id_operadora_jae, id_operadora_stu, id_cliente, modo_jae, modo_stu, tipo_documento, documento, operadora_jae, operadora_stu, operadora_completo_jae, operadora_completo_stu, razao_social, nome_fantasia, situacao_cadastral, situacao_especial, indicador_operador_ativo_jae, versao, datetime_ultima_atualizacao, id_execucao_dbt |
| `operadoras` | ✅ | VIEW | — | — | ❌ sem permissão de leitura (403) | id_operadora, operadora, operadora_completo, modo, modo_stu, modo_jae, documento, tipo_documento, id_operadora_stu, id_operadora_jae, indicador_operador_ativo_jae |
| `operadoras_contato` | ✅ | TABLE | 7.409 | — | ❌ sem permissão de leitura (403) | id_operadora, contato, ramal, telefone, email |
| `servico_operadora` | ✅ | TABLE | 17.110 | — | ✅ 0.00 GB | modo, id_consorcio, consorcio, id_operadora_jae, id_servico_jae, servico_jae, descricao_servico_jae, id_servico_gtfs, tabela_origem_gtfs, tarifa_ida, tarifa_volta, data_inicio_validade, data_fim_validade, versao |
| `servicos` | ✅ | TABLE | 4.148 | — | ✅ 0.00 GB | id_servico_gtfs, id_servico_jae, servico, servico_gtfs, servico_jae, descricao_servico, descricao_servico_gtfs, descricao_servico_jae, latitude, longitude, tabela_origem_gtfs, data_inicio_vigencia, data_fim_vigencia, versao |
| `validador_operadora` | ❌ Forbidden | | | | | — |  |  |
| `veiculo_licenciamento_dia` | ✅ | TABLE | 6,1 milhões | data | ✅ 1.95 GB | data, data_processamento, id_veiculo, placa, modo, permissao, ano_fabricacao, id_carroceria, id_interno_carroceria, carroceria, id_chassi, id_fabricante_chassi, nome_chassi, id_planta, tipo_veiculo, status, data_inicio_vinculo, data_ultima_vistoria, ano_ultima_vistoria, ultima_situacao, tecnologia, quantidade_lotacao_pe, quantidade_lotacao_sentado, tipo_combustivel, indicador_ar_condicionado, indicador_elevador, indicador_usb, indicador_wifi, indicador_veiculo_lacrado, indicador_data_ultima_vistoria_tratada, data_arquivo_fonte, versao, datetime_ultima_atualizacao, id_execucao_dbt |

## `rj-smtr.controle_financeiro`

| Tabela | Abre? | Tipo | Linhas | Partição | Leitura simulada | Colunas |
|---|---|---|---|---|---|---|
| `controle_cct` | ✅ | TABLE | 5.226 | — | ✅ 0.00 GB | data, tipo, operacao, favorecido, modal, valor, ano_competencia, mes_competencia, quinzena_semana_competencia, numero_processo, observacoes, numero_nf, tipo_conta, datetime_captura, versao, datetime_ultima_atualizacao, id_execucao_dbt |

## `rj-smtr.dashboard_bilhetagem_implantacao_jae`

| Tabela | Abre? | Tipo | Linhas | Partição | Leitura simulada | Colunas |
|---|---|---|---|---|---|---|
| `gps_agregado_brt` | ✅ | TABLE | 681 | — | ✅ 0.00 GB | servico, id_validador, latitude, longitude, data, estado_equipamento, primeiro_datetime_gps, ultimo_datetime_gps, qtde_min_entre_a_prim_e_ultima_transmissao, qtde_min_distintos_houve_transmissao, qtde_registros_gps, qtde_registros_gps_georreferenciados, percentual_registros_gps_georreferenciados, percentual_transmissao_a_cada_min |
| `gps_agregado_onibus` | ✅ | TABLE | 5.330 | — | ✅ 0.00 GB | operadora, id_validador, latitude, longitude, data, estado_equipamento, primeiro_datetime_gps, ultimo_datetime_gps, qtde_min_entre_a_prim_e_ultima_transmissao, qtde_min_distintos_houve_transmissao, qtde_registros_gps, qtde_registros_gps_georreferenciados, percentual_registros_gps_georreferenciados, percentual_transmissao_a_cada_min |
| `gps_agregado_van` | ✅ | TABLE | 1.787 | — | ✅ 0.00 GB | id_operadora, id_validador, data, estado_equipamento, primeiro_datetime_gps, ultimo_datetime_gps, qtde_min_entre_a_prim_e_ultima_transmissao, qtde_min_distintos_houve_transmissao, qtde_registros_gps, qtde_registros_gps_georreferenciados, percentual_registros_gps_georreferenciados, percentual_transmissao_a_cada_min |
| `gps_agregado_vlt` | ✅ | TABLE | 856 | — | ✅ 0.00 GB | servico, id_validador, latitude, longitude, data, estado_equipamento, primeiro_datetime_gps, ultimo_datetime_gps, qtde_min_entre_a_prim_e_ultima_transmissao, qtde_min_distintos_houve_transmissao, qtde_registros_gps, qtde_registros_gps_georreferenciados, percentual_registros_gps_georreferenciados, percentual_transmissao_a_cada_min |

## `rj-smtr.dashboard_bilhetagem_jae`

| Tabela | Abre? | Tipo | Linhas | Partição | Leitura simulada | Colunas |
|---|---|---|---|---|---|---|
| `ultimo_datetime_captura_confiavel` | ✅ | VIEW | — | — | ❌ sem permissão de leitura (403) | datetime_confiavel |
| `view_integracao` | ✅ | VIEW | — | — | ✅ 33.78 GB | data, hora, id_integracao, perna_origem, modo_origem, modo_origem_perna, consorcio_origem, descricao_servico_origem, descricao_servico_origem_perna, perna_destino, modo_destino, modo_destino_perna, consorcio_destino, descricao_servico_destino, descricao_servico_destino_perna, tempo_integracao_minutos |
| `view_passageiro_hora` | ✅ | VIEW | — | — | ✅ 14.44 GB | data, hora, modo, consorcio, id_servico_jae, servico, descricao_servico, nome_completo_servico, latitude_servico, longitude_servico, sentido, cadastro_cliente, produto, tipo_transacao, tipo_usuario, meio_pagamento, quantidade_passageiros, valor_total_transacao |
| `view_passageiro_tile_hora` | ✅ | VIEW | — | — | ✅ 91.27 GB | data, hora, modo, consorcio, id_servico_jae, servico, descricao_servico, nome_completo_servico, sentido, cadastro_cliente, produto, tipo_transacao, tipo_usuario, meio_pagamento, tile_id, quantidade_passageiros |

## `rj-smtr.dashboard_subsidio_sppo`

| Tabela | Abre? | Tipo | Linhas | Partição | Leitura simulada | Colunas |
|---|---|---|---|---|---|---|
| `aux_viagem_remunerada_excecao` | ✅ | VIEW | — | — | ✅ 0.00 GB | data_inicio, data_fim, faixa_horaria_inicio, faixa_horaria_fim, servico, indicador_viagem_dentro_limite, priority |
| `dicionario` | ✅ | TABLE | 18 | — | ✅ 0.00 GB | chave, cobertura_temporal, id_tabela, coluna, valor |
| `subsidio_parametros` | ✅ | TABLE | 120 | — | ✅ 0.00 GB | indicador_licenciado, indicador_ar_condicionado, indicador_autuacao_ar_condicionado, indicador_autuacao_seguranca, indicador_autuacao_limpeza, indicador_autuacao_equipamento, indicador_sensor_temperatura, indicador_validador_sbd, indicador_registro_agente_verao_ar_condicionado, status, subsidio_km, irk, data_inicio, data_fim, legislacao, ordem |
| `sumario_dia` | ✅ | VIEW | — | — | ✅ 0.37 GB | consorcio, data, tipo_dia, servico, viagens_planejadas, viagens_subsidio, distancia_total_planejada, distancia_total_subsidio, valor_subsidio_por_km, valor_total_aferido, perc_distancia_total_subsidio, valor_total_subsidio |
| `sumario_servico_dia` | ✅ | TABLE | 287.474 | data | ✅ 0.02 GB | data, tipo_dia, consorcio, servico, viagens, km_apurada, km_planejada, perc_km_planejada, valor_subsidio_pago, valor_penalidade |
| `sumario_servico_dia_historico` | ✅ | TABLE | 287.474 | data | ✅ 0.03 GB | data, tipo_dia, consorcio, servico, vista, viagens, km_apurada, km_planejada, perc_km_planejada, valor_subsidio_pago, valor_penalidade, datetime_ultima_atualizacao |
| `sumario_servico_dia_tipo` | ✅ | TABLE | 287.474 | data | ✅ 0.03 GB | data, tipo_dia, consorcio, servico, viagens, km_apurada, km_planejada, perc_km_planejada, valor_subsidio_pago, valor_penalidade, viagens_registrado_com_ar_inoperante, km_apurada_registrado_com_ar_inoperante, viagens_n_licenciado, km_apurada_n_licenciado, viagens_autuado_ar_inoperante, km_apurada_autuado_ar_inoperante, viagens_autuado_seguranca, km_apurada_autuado_seguranca, viagens_autuado_limpezaequipamento, km_apurada_autuado_limpezaequipamento, viagens_licenciado_sem_ar_n_autuado, km_apurada_licenciado_sem_ar_n_autuado, viagens_licenciado_com_ar_n_autuado, km_apurada_licenciado_com_ar_n_autuado, viagens_n_vistoriado, km_apurada_n_vistoriado, viagens_sem_transacao, km_apurada_sem_transacao |
| `sumario_servico_dia_tipo_sem_glosa` | ✅ | VIEW | — | — | ❌ sem permissão de leitura (403) | consorcio, data, tipo_dia, servico, viagens_subsidio, distancia_total_planejada, distancia_total_subsidio, valor_total_aferido, perc_distancia_total_subsidio, valor_total_subsidio, viagens_n_licenciado, km_apurada_n_licenciado, viagens_autuado_ar_inoperante, km_apurada_autuado_ar_inoperante, viagens_autuado_seguranca, km_apurada_autuado_seguranca, viagens_autuado_limpezaequipamento, km_apurada_autuado_limpezaequipamento, viagens_licenciado_sem_ar_n_autuado, km_apurada_licenciado_sem_ar_n_autuado, viagens_licenciado_com_ar_n_autuado, km_apurada_licenciado_com_ar_n_autuado, viagens_registrado_com_ar_inoperante, km_apurada_registrado_com_ar_inoperante, viagens_n_vistoriado, km_apurada_n_vistoriado, viagens_sem_transacao, km_apurada_sem_transacao |
| `sumario_servico_tipo_viagem_dia` | ✅ | VIEW | — | — | ✅ 1.44 GB | data, tipo_dia, consorcio, servico, tipo_viagem, indicador_ar_condicionado, viagens, km_apurada |
| `valor_tipo_penalidade` | ✅ | TABLE | 6 | data_inicio | ✅ 0.00 GB | perc_km_inferior, perc_km_superior, tipo_penalidade, valor, data_inicio, data_fim |
| `viagens_realizadas` | ✅ | VIEW | — | — | ✅ 8.93 GB | consorcio, data, tipo_dia, id_empresa, id_veiculo, id_viagem, servico_informado, servico_realizado, vista, trip_id, shape_id, sentido, datetime_partida, datetime_chegada, inicio_periodo, fim_periodo, tipo_viagem, tempo_viagem, tempo_planejado, distancia_planejada, distancia_aferida, n_registros_shape, n_registros_total, n_registros_minuto, velocidade_media, perc_conformidade_shape, perc_conformidade_distancia, perc_conformidade_registros, perc_conformidade_tempo, versao_modelo, datetime_ultima_atualizacao |
| `viagens_remuneradas` | ✅ | TABLE | 44,1 milhões | data | ✅ 8.01 GB | data, servico, sentido, tipo_viagem, id_viagem, distancia_planejada, tecnologia_apurada, tecnologia_remunerada, subsidio_km, subsidio_km_teto, valor_glosado_tecnologia, indicador_penalidade_tecnologia, indicador_viagem_dentro_limite, indicador_penalidade_judicial, versao, datetime_ultima_atualizacao, id_execucao_dbt |

## `rj-smtr.dashboard_subsidio_sppo_v2`

| Tabela | Abre? | Tipo | Linhas | Partição | Leitura simulada | Colunas |
|---|---|---|---|---|---|---|
| (todas) | ❌ lista bloqueada (403) | — | — | — | — | — |

## `rj-smtr.datario`

| Tabela | Abre? | Tipo | Linhas | Partição | Leitura simulada | Colunas |
|---|---|---|---|---|---|---|
| `gps_brt` | ✅ | VIEW | — | — | ❌ exige filtro de período | modo, datetime_gps, data, hora, id_veiculo, servico, latitude, longitude, flag_em_movimento, tipo_parada, velocidade_instantanea, velocidade_estimada_10_min, distancia, versao |
| `gps_onibus` | ✅ | VIEW | — | — | ❌ sem permissão de leitura (403) | modo, sistema, datetime_gps, data, hora, id_veiculo, servico, latitude, longitude, flag_em_movimento, tipo_parada, velocidade_instantanea, velocidade_estimada_10_min, distancia, fonte_gps, versao |
| `licenciamento_veiculo` | ✅ | VIEW | — | — | ✅ 2.80 GB | data, data_processamento, id_veiculo, placa, modo, permissao, ano_fabricacao, id_carroceria, id_interno_carroceria, carroceria, id_chassi, id_fabricante_chassi, nome_chassi, id_planta, tipo_veiculo, status, data_inicio_vinculo, data_ultima_vistoria, ano_ultima_vistoria, ultima_situacao, tecnologia, quantidade_lotacao_pe, quantidade_lotacao_sentado, tipo_combustivel, indicador_ar_condicionado, indicador_elevador, indicador_usb, indicador_wifi, indicador_veiculo_lacrado, indicador_data_ultima_vistoria_tratada, data_arquivo_fonte, versao, datetime_ultima_atualizacao, id_execucao_dbt, ano_ultima_vistoria_atualizado |
| `viagem_onibus` | ✅ | VIEW | — | — | ✅ 10.61 GB | data, id_viagem, datetime_partida, datetime_chegada, modo, consorcio, sistema, vista, tipo_dia, servico, route_id, trip_id, shape_id, sentido, id_veiculo, distancia_planejada, tempo_viagem |

## `rj-smtr.financeiro`

| Tabela | Abre? | Tipo | Linhas | Partição | Leitura simulada | Colunas |
|---|---|---|---|---|---|---|
| (todas) | ❌ lista bloqueada (403) | — | — | — | — | — |

## `rj-smtr.gtfs`

| Tabela | Abre? | Tipo | Linhas | Partição | Leitura simulada | Colunas |
|---|---|---|---|---|---|---|
| `agency` | ✅ | TABLE | 647 | feed_start_date | ✅ 0.00 GB | feed_version, feed_start_date, feed_end_date, agency_id, agency_name, agency_url, agency_timezone, agency_lang, versao_modelo |
| `calendar` | ✅ | TABLE | 1.092 | feed_start_date | ✅ 0.00 GB | feed_version, feed_start_date, feed_end_date, service_id, monday, tuesday, wednesday, thursday, friday, saturday, sunday, start_date, end_date, versao_modelo |
| `calendar_dates` | ✅ | TABLE | 45.595 | feed_start_date | ✅ 0.00 GB | feed_version, feed_start_date, feed_end_date, service_id, DATE, exception_type, versao_modelo |
| `fare_attributes` | ✅ | TABLE | 1.849 | feed_start_date | ✅ 0.00 GB | feed_version, feed_start_date, feed_end_date, fare_id, price, currency_type, payment_method, transfers, agency_id, transfer_duration, versao_modelo |
| `fare_rules` | ✅ | TABLE | 41.352 | feed_start_date | ✅ 0.00 GB | feed_version, feed_start_date, feed_end_date, fare_id, route_id, origin_id, destination_id, contains_id, versao_modelo |
| `feed_info` | ✅ | TABLE | 113 | feed_start_date | ✅ 0.00 GB | feed_version, feed_start_date, feed_end_date, feed_publisher_name, feed_publisher_url, feed_lang, default_lang, feed_contact_email, feed_contact_url, feed_update_datetime, versao_modelo |
| `frequencies` | ✅ | TABLE | 2,3 milhões | feed_start_date | ✅ 0.31 GB | feed_version, feed_start_date, feed_end_date, trip_id, start_time, end_time, headway_secs, exact_times, versao_modelo |
| `ordem_servico` | ✅ | TABLE | 138.205 | feed_start_date | ✅ 0.03 GB | feed_version, feed_start_date, feed_end_date, tipo_os, servico, vista, consorcio, horario_inicio, horario_fim, extensao_ida, extensao_volta, partidas_ida, partidas_volta, viagens_planejadas, distancia_total_planejada, tipo_dia, versao_modelo |
| `ordem_servico_trajeto_alternativo` | ✅ | TABLE | 4.467 | feed_start_date | ✅ 0.00 GB | feed_version, feed_start_date, feed_end_date, tipo_os, servico, consorcio, vista, ativacao, descricao, evento, extensao_ida, extensao_volta, inicio_periodo, fim_periodo, versao_modelo |
| `ordem_servico_trips_shapes` | ✅ | TABLE | 2,8 milhões | feed_start_date | ✅ 22.41 GB | feed_version, feed_start_date, feed_end_date, tipo_os, tipo_dia, servico, vista, consorcio, sentido, partidas_total_planejada, distancia_planejada, distancia_total_planejada, inicio_periodo, fim_periodo, faixa_horaria_inicio, faixa_horaria_fim, trip_id_planejado, trip_id, shape_id, shape_id_planejado, shape, sentido_shape, start_pt, end_pt, id_tipo_trajeto, id_execucao_dbt |
| `routes` | ✅ | TABLE | 59.241 | feed_start_date | ✅ 0.01 GB | feed_version, feed_start_date, feed_end_date, route_id, agency_id, route_short_name, route_long_name, route_desc, route_type, route_url, route_color, route_text_color, route_sort_order, continuous_pickup, continuous_drop_off, network_id, versao_modelo |
| `shapes` | ✅ | TABLE | 54,6 milhões | feed_start_date | ✅ 5.70 GB | feed_version, feed_start_date, feed_end_date, shape_id, shape_pt_lat, shape_pt_lon, shape_pt_sequence, shape_dist_traveled, versao_modelo |
| `shapes_geom` | ✅ | TABLE | 147.745 | feed_start_date | ✅ 1.24 GB | feed_version, feed_start_date, feed_end_date, shape_id, shape, shape_distance, start_pt, end_pt, versao_modelo |
| `stop_times` | ✅ | TABLE | 140,8 milhões | feed_start_date | ✅ 19.98 GB | feed_version, feed_start_date, feed_end_date, trip_id, arrival_time, departure_time, stop_id, stop_sequence, stop_headsign, pickup_type, drop_off_type, continuous_pickup, continuous_drop_off, shape_dist_traveled, timepoint, versao_modelo |
| `stops` | ✅ | TABLE | 895.847 | feed_start_date | ✅ 0.11 GB | feed_version, feed_start_date, feed_end_date, stop_id, stop_code, stop_name, tts_stop_name, stop_desc, stop_lat, stop_lon, zone_id, stop_url, location_type, parent_station, stop_timezone, wheelchair_boarding, level_id, platform_code, versao_modelo |
| `trips` | ✅ | TABLE | 2,4 milhões | feed_start_date | ✅ 0.37 GB | feed_version, feed_start_date, feed_end_date, route_id, service_id, trip_id, trip_headsign, trip_short_name, direction_id, block_id, shape_id, wheelchair_accessible, bikes_allowed, versao_modelo |

## `rj-smtr.monitoramento`

| Tabela | Abre? | Tipo | Linhas | Partição | Leitura simulada | Colunas |
|---|---|---|---|---|---|---|
| `autuacao_disciplinar_historico` | ✅ | TABLE | 221.489 | data | ✅ 0.04 GB | data, datetime_autuacao, id_auto_infracao, id_infracao, modo, servico, permissao, placa, valor, status, data_pagamento, data_inclusao_stu, data_inclusao_datalake, versao, datetime_ultima_atualizacao, id_execucao_dbt |
| `dicionario` | ✅ | TABLE | 18 | — | ❌ sem permissão de leitura (403) | chave, cobertura_temporal, id_tabela, coluna, valor |
| `gps_15_minutos_onibus_cittati` | ✅ | TABLE | 4.329 | data | ✅ 0.00 GB | data, hora, datetime_gps, id_veiculo, servico, latitude, longitude, status, velocidade_instantanea, velocidade_estimada_10_min, distancia, versao, datetime_ultima_atualizacao |
| `gps_15_minutos_onibus_conecta` | ✅ | TABLE | 11.502 | data | ✅ 0.00 GB | data, hora, datetime_gps, id_veiculo, servico, latitude, longitude, status, velocidade_instantanea, velocidade_estimada_10_min, distancia, versao, datetime_ultima_atualizacao |
| `gps_15_minutos_onibus_sppo` | ✅ | TABLE | — | data | ✅ 0.00 GB | data, hora, datetime_gps, id_veiculo, servico, latitude, longitude, status, velocidade_instantanea, velocidade_estimada_10_min, distancia, versao, datetime_ultima_atualizacao |
| `gps_15_minutos_onibus_zirix` | ✅ | TABLE | — | data | ✅ 0.00 GB | data, hora, datetime_gps, id_veiculo, servico, latitude, longitude, status, velocidade_instantanea, velocidade_estimada_10_min, distancia, versao, datetime_ultima_atualizacao |
| `gps_brt_sonda` | ✅ | TABLE | 20,9 milhões | data | ✅ 2.68 GB | data, hora, datetime_gps, id_veiculo, servico, latitude, longitude, status, velocidade_instantanea, velocidade_estimada_10_min, distancia, versao, datetime_ultima_atualizacao |
| `gps_onibus_cittati` | ✅ | TABLE | 253,5 milhões | data | ❌ exige filtro de período | data, hora, datetime_gps, id_veiculo, servico, latitude, longitude, status, velocidade_instantanea, velocidade_estimada_10_min, distancia, versao, datetime_ultima_atualizacao |
| `gps_onibus_conecta` | ✅ | TABLE | 4,1 bilhões | data | ❌ exige filtro de período | data, hora, datetime_gps, id_veiculo, servico, latitude, longitude, status, velocidade_instantanea, velocidade_estimada_10_min, distancia, versao, datetime_ultima_atualizacao |
| `gps_onibus_sppo` | ✅ | TABLE | 774,8 milhões | data | ❌ exige filtro de período | data, hora, datetime_gps, id_veiculo, servico, latitude, longitude, status, velocidade_instantanea, velocidade_estimada_10_min, distancia, versao, datetime_ultima_atualizacao |
| `gps_onibus_zirix` | ✅ | TABLE | 4,4 bilhões | data | ❌ exige filtro de período | data, hora, datetime_gps, id_veiculo, servico, latitude, longitude, status, velocidade_instantanea, velocidade_estimada_10_min, distancia, versao, datetime_ultima_atualizacao |
| `gps_v2_onibus_conecta_sistema_rio` | ✅ | TABLE | 24,1 milhões | data | ❌ exige filtro de período | data, hora, id_registro, datetime_gps, datetime_envio, datetime_servidor, id_veiculo, id_equipamento, sequencial_equipamento, route_id, servico, id_viagem_planejada, trip_id, shape_id, direction_id, sentido, status, qualidade_sinal, fonte_posicao, fonte_velocidade, latitude, longitude, altitude, direcao, velocidade_instantanea, velocidade_estimada_10_min, distancia, quantidade_satelites, hdop, vdop, pdop, datetime_captura, datetime_ultima_atualizacao, versao |
| `gps_v2_onibus_maxtrack` | ✅ | TABLE | 91,9 milhões | data | ❌ exige filtro de período | data, hora, id_registro, datetime_gps, datetime_envio, datetime_servidor, id_veiculo, id_equipamento, sequencial_equipamento, route_id, servico, id_viagem_planejada, trip_id, shape_id, direction_id, sentido, status, qualidade_sinal, fonte_posicao, fonte_velocidade, latitude, longitude, altitude, direcao, velocidade_instantanea, velocidade_estimada_10_min, distancia, quantidade_satelites, hdop, vdop, pdop, datetime_captura, datetime_ultima_atualizacao, versao |
| `gps_validador` | ✅ | TABLE | 8,7 bilhões | data | ❌ exige filtro de período | modo, data, hora, datetime_gps, datetime_captura, id_operadora, id_operadora_jae, operadora, id_servico_jae, servico_jae, descricao_servico_jae, id_veiculo, id_validador, id_transmissao_gps, latitude, longitude, sentido, estado_equipamento, temperatura, versao_app, versao, datetime_ultima_atualizacao, id_execucao_dbt |
| `gps_validador_van` | ✅ | TABLE | 1,4 bilhões | data | ❌ sem permissão de leitura (403) | modo, data, hora, datetime_gps, datetime_captura, id_operadora, id_operadora_jae, operadora, id_servico_jae, servico_jae, descricao_servico_jae, id_veiculo, id_validador, id_transmissao_gps, latitude, longitude, sentido, estado_equipamento, temperatura, versao_app, versao, datetime_ultima_atualizacao, id_execucao_dbt |
| `monitoramento_viagem_transacao` | ✅ | TABLE | 26,2 milhões | data | ✅ 4.48 GB | data, id_viagem, id_veiculo, id_validador, servico, tipo_viagem, sentido, distancia_planejada, quantidade_transacao, quantidade_transacao_riocard, percentual_estado_equipamento_aberto, indicador_estado_equipamento_aberto, datetime_partida_bilhetagem, datetime_partida, datetime_chegada, datetime_ultima_atualizacao |
| `sppo_reclamacao` | ✅ | TABLE | 73.006 | data | ✅ 0.00 GB | data, ticket, categoria, linha, datetime_ultima_atualizacao |
| `temperatura` | ✅ | TABLE | 11.985 | data | ✅ 0.00 GB | data, hora, temperatura, fonte, datetime_ultima_atualizacao, versao, id_execucao_dbt |
| `veiculo_dia` | ✅ | TABLE | 2,5 milhões | data | ✅ 0.58 GB | data, id_veiculo, placa, modo, tecnologia, tipo_veiculo, ano_fabricacao, status, indicadores, datetime_ultima_atualizacao, versao, id_execucao_dbt |
| `veiculo_fiscalizacao_lacre` | ✅ | TABLE | 2.297 | data_inicio_lacre | ✅ 0.00 GB | id_veiculo, placa, data_inicio_lacre, data_fim_lacre, id_consorcio, consorcio, id_auto_infracao, datetime_ultima_atualizacao_fonte, datetime_ultima_atualizacao, versao, id_execucao_dbt |
| `veiculo_regularidade_temperatura_dia` | ✅ | TABLE | 59.779 | data | ✅ 0.03 GB | data, id_veiculo, ano_fabricacao, indicadores, quantidade_dia_falha_operacional, motivo, datetime_ultima_atualizacao, versao, id_execucao_dbt |
| `viagem_informada` | ✅ | TABLE | 26,8 milhões | data | ✅ 5.76 GB | data, id_viagem, id_viagem_planejada, sequencial_viagem, datetime_partida, datetime_chegada, datetime_processamento, modo, servico, route_id, trip_id, shape_id, direction_id, sentido, id_veiculo, tipo_viagem, tipo_execucao_viagem, fonte_gps, fonte_viagem, datetime_captura, datetime_ultima_atualizacao, versao, id_execucao_dbt |
| `viagem_valida` | ✅ | TABLE | 4,2 milhões | data | ✅ 1.27 GB | data, id_viagem, id_viagem_planejada, datetime_partida, datetime_chegada, modo, consorcio, sistema, vista, tipo_dia, servico, route_id, trip_id, shape_id, sentido, id_veiculo, feed_start_date, distancia_planejada, velocidade_media, datetime_ultima_atualizacao, versao, id_execucao_dbt |
| `viagem_validacao` | ✅ | TABLE | 4,9 milhões | data | ✅ 1.86 GB | data, id_viagem, id_viagem_planejada, datetime_partida_informada, datetime_chegada_informada, datetime_partida_automatica, datetime_chegada_automatica, datetime_partida_considerada, datetime_chegada_considerada, modo, consorcio, sistema, vista, tipo_dia, servico, route_id, trip_id, shape_id, sentido, id_veiculo, distancia_planejada, velocidade_media, quantidade_segmentos_considerados, quantidade_segmentos_validos, quantidade_segmentos_necessarios, indice_validacao, indicador_viagem_nao_sobreposta, indicador_trajeto_valido, indicador_servico_planejado_gtfs, indicador_servico_planejado_os, indicador_primeiro_segmento_valido, indicador_ultimo_segmento_valido, indicador_servico_convergente, indicador_shape_valido, indicador_campos_obrigatorios, indicador_chegada_posterior_partida, indicador_trajeto_alternativo, indicador_abaixo_velocidade_max, indicador_sem_alteracao_retroativa, indicador_processamento_apos_chegada, indicador_prazo_envio, indicador_viagem_valida, feed_start_date, datetime_ultima_atualizacao, versao, id_execucao_dbt |
| `view_gps_brt_completo` | ✅ | VIEW | — | — | ❌ exige filtro de período | data, hora, datetime_gps, id_veiculo, servico, latitude, longitude, status, velocidade_instantanea, velocidade_estimada_10_min, distancia, versao, datetime_ultima_atualizacao |
| `view_gps_onibus` | ✅ | VIEW | — | — | ❌ sem permissão de leitura (403) | data, hora, fonte_gps, sistema, id_registro, datetime_gps, datetime_envio, datetime_servidor, id_veiculo, id_equipamento, sequencial_equipamento, route_id, servico, id_viagem_planejada, trip_id, shape_id, direction_id, sentido, status, qualidade_sinal, fonte_posicao, fonte_velocidade, latitude, longitude, altitude, direcao, velocidade_instantanea, velocidade_estimada_10_min, distancia, quantidade_satelites, hdop, vdop, pdop, datetime_captura, datetime_ultima_atualizacao, versao |
| `view_gps_sppo_completo` | ✅ | VIEW | — | — | ❌ sem permissão de leitura (403) | data, hora, timestamp_gps, id_veiculo, servico, latitude, longitude, status, velocidade_instantanea, velocidade_estimada_10_min, distancia, versao, datetime_ultima_atualizacao |

## `rj-smtr.planejamento`

| Tabela | Abre? | Tipo | Linhas | Partição | Leitura simulada | Colunas |
|---|---|---|---|---|---|---|
| `calendario` | ✅ | TABLE | 853 | data | ✅ 0.00 GB | data, tipo_dia, subtipo_dia, tipo_os, service_ids, feed_version, feed_start_date, versao, datetime_ultima_atualizacao |
| `dicionario_lecd` | ✅ | TABLE | 1.300 | — | ✅ 0.00 GB | inicio_vigencia, fim_vigencia, lecd, servico, status |
| `extensao_shape` | ✅ | TABLE | 33.549 | feed_start_date | ✅ 0.00 GB | feed_start_date, shape_id, extensao, datetime_ultima_atualizacao, versao, id_execucao_dbt |
| `matriz_integracao` | ✅ | TABLE | 405 | data_inicio | ✅ 0.00 GB | data_inicio, data_fim, integracao, modo_origem, id_servico_jae_origem, id_servico_gtfs_origem, tabela_gtfs_origem, servico_origem, descricao_servico_origem, integracao_origem, modo_destino, id_servico_jae_destino, id_servico_gtfs_destino, tabela_gtfs_destino, servico_destino, descricao_servico_destino, tempo_integracao_minutos, valor_integracao, tipo_integracao, tipo_bilhete_unico, indicador_integracao, versao |
| `matriz_integracao_servico_modo` | ✅ | TABLE | 48 | — | ✅ 0.00 GB | data_inicio_validade, data_fim_validade, id_servico_jae, servico_jae, descricao_servico_jae, modos |
| `matriz_reparticao_tarifaria` | ✅ | TABLE | 63 | data_inicio_matriz | ✅ 0.00 GB | data_inicio_matriz, data_fim_matriz, integracao, sequencia_modo, sequencia_rateio, tempo_integracao_minutos, tipo_bilhete_unico, versao |
| `ordem_servico_faixa_horaria` | ✅ | TABLE | 697.888 | feed_start_date | ✅ 0.12 GB | feed_version, feed_start_date, feed_end_date, tipo_os, servico, vista, consorcio, extensao_ida, extensao_volta, tipo_dia, horario_inicio, horario_fim, partidas_ida_dia, partidas_volta_dia, viagens_dia, quilometragem_dia, faixa_horaria_inicio, faixa_horaria_fim, partidas_ida, partidas_volta, partidas, quilometragem, versao, datetime_ultima_atualizacao, id_execucao_dbt |
| `ordem_servico_faixa_horaria_sentido` | ✅ | TABLE | 3,8 milhões | feed_start_date | ✅ 0.83 GB | feed_version, feed_start_date, feed_end_date, tipo_os, servico, vista, consorcio, sentido, extensao, tipo_dia, faixa_horaria_inicio, faixa_horaria_fim, partidas, quilometragem, versao, datetime_ultima_atualizacao, id_execucao_dbt |
| `ordem_servico_trajeto_alternativo_sentido` | ✅ | TABLE | 19.723 | feed_start_date | ✅ 0.00 GB | feed_version, feed_start_date, feed_end_date, tipo_os, servico, consorcio, sentido, vista, ativacao, evento, extensao, versao_modelo |
| `segmento_shape` | ✅ | TABLE | 2,8 milhões | feed_start_date | ✅ 17.74 GB | feed_start_date, feed_end_date, feed_version, shape_id, id_segmento, segmento, wkt_segmento, comprimento_segmento, buffer_completo, buffer, inicio_vigencia_tunel, fim_vigencia_tunel, indicador_tunel, indicador_area_prejudicada, indicador_segmento_pequeno, indicador_segmento_desconsiderado, versao |
| `servico_planejado_faixa_horaria` | ✅ | TABLE | 2,5 milhões | data | ✅ 0.68 GB | data, feed_start_date, tipo_dia, tipo_os, servico, consorcio, sistema, vista, sentido, extensao, partidas, quilometragem, faixa_horaria_inicio, faixa_horaria_fim, modo, trip_info, trajetos_alternativos, versao, datetime_ultima_atualizacao |
| `shapes_geom` | ✅ | TABLE | 138.453 | feed_start_date | ✅ 2.26 GB | feed_start_date, feed_end_date, feed_version, shape_id, shape, wkt_shape, start_pt, end_pt, versao |
| `tarifa_publica` | ✅ | TABLE | 3 | — | ✅ 0.00 GB | data_inicio, data_fim, valor_tarifa, legislacao |
| `tecnologia_prioridade` | ✅ | TABLE | 4 | — | ✅ 0.00 GB | tecnologia, prioridade, modo |
| `tecnologia_servico` | ✅ | TABLE | 32.304 | — | ✅ 0.00 GB | inicio_vigencia, fim_vigencia, servico, modo, codigo_tecnologia, maior_tecnologia_permitida, menor_tecnologia_permitida |
| `tunel` | ✅ | TABLE | 64 | — | ✅ 0.00 GB | inicio_vigencia, fim_vigencia, id_logradouro, bairro, nome_parcial, nome_completo, id_trecho, id_tipo, tipo_logradouro, tipo_logradouro_abreviado, id_nobreza, nobreza, preposicao, nome_mapa, id_bairro, inicio_numero_porta_par, final_numero_porta_par, inicio_numero_porta_impar, final_numero_porta_impar, hierarquia, oneway, tipo_trecho, objectid, datetime_ultima_atualizacao, geometry_wkt, geometry |
| `viagem_planejada` | ✅ | TABLE | 6,1 milhões | feed_start_date | ✅ 2.15 GB | id_viagem, horario_partida, modo, consorcio, sistema, vista, service_id, trip_id, route_id, shape_id, servico, sentido, feed_start_date, tipo_dia, tipo_os, extensao, trajetos_alternativos, versao, datetime_ultima_atualizacao, id_execucao_dbt |
| `viagem_planejada_dia` | ✅ | TABLE | 11,4 milhões | data | ✅ 3.97 GB | data, id_viagem, datetime_partida, modo, consorcio, sistema, vista, service_id, trip_id, route_id, shape_id, servico, sentido, extensao, trajetos_alternativos, data_referencia, tipo_dia, subtipo_dia, tipo_os, feed_start_date, versao, datetime_ultima_atualizacao, id_execucao_dbt |

## `rj-smtr.projeto_subsidio_sppo`

| Tabela | Abre? | Tipo | Linhas | Partição | Leitura simulada | Colunas |
|---|---|---|---|---|---|---|
| `aux_registros_status_trajeto` | ✅ | VIEW | — | — | ❌ sem permissão de leitura (403) | data, id_veiculo, id_empresa, timestamp_gps, timestamp_minuto_gps, posicao_veiculo_geo, servico_informado, servico_realizado, shape_id, sentido_shape, shape_id_planejado, trip_id, trip_id_planejado, sentido, start_pt, end_pt, distancia_planejada, distancia, status_viagem, versao_modelo |
| `aux_viagem_circular` | ✅ | VIEW | — | — | ❌ sem permissão de leitura (403) | id_viagem, data, id_empresa, id_veiculo, servico_informado, servico_realizado, trip_id, shape_id, sentido_shape, distancia_inicio_fim, distancia_planejada, shape_id_planejado, trip_id_planejado, sentido, datetime_partida, datetime_chegada, versao_modelo |
| `aux_viagem_inicio_fim` | ✅ | VIEW | — | — | ❌ sem permissão de leitura (403) | id_viagem, data, id_empresa, id_veiculo, servico_informado, servico_realizado, trip_id, shape_id, sentido_shape, distancia_inicio_fim, distancia_planejada, shape_id_planejado, trip_id_planejado, sentido, datetime_partida, datetime_chegada, versao_modelo |
| `aux_viagem_registros` | ✅ | VIEW | — | — | ✅ 2.33 GB | id_viagem, distancia_aferida, distancia_inicio_fim, n_registros_middle, n_registros_start, n_registros_end, n_registros_out, n_registros_total, n_registros_minuto, n_registros_shape, versao_modelo |
| `registros_status_viagem` | ✅ | TABLE | 8,1 bilhões | data | ❌ exige filtro de período | data, id_veiculo, id_empresa, timestamp_gps, timestamp_minuto_gps, posicao_veiculo_geo, servico_informado, servico_realizado, shape_id, sentido_shape, shape_id_planejado, trip_id, trip_id_planejado, sentido, start_pt, end_pt, distancia_planejada, distancia, status_viagem, datetime_partida, datetime_chegada, distancia_inicio_fim, id_viagem, versao_modelo |
| `subsidio_data_versao_efetiva` | ✅ | TABLE | 1.522 | data | ✅ 0.00 GB | data, tipo_dia, subtipo_dia, data_versao_trips, data_versao_shapes, data_versao_frequencies, valor_subsidio_por_km, feed_version, feed_start_date, tipo_os |
| `subsidio_quadro_horario` | ✅ | VIEW | — | — | ❌ sem permissão de leitura (403) | data_versao, servico, vista, consorcio, horario_inicio, horario_fim, trip_id, sentido, distancia_planejada, tipo_dia, distancia_total_planejada |
| `subsidio_shapes_geom` | ✅ | TABLE | 50.451 | data_versao | ✅ 0.55 GB | shape_id, shape, shape_distance, start_pt, end_pt, data_versao, versao_modelo |
| `subsidio_trips_desaninhada` | ✅ | VIEW | — | — | ❌ sem permissão de leitura (403) | trip_id, route_id, trip_headsign, trip_short_name, shape_id, variacao_itinerario, data_versao |
| `viagem_completa` | ✅ | TABLE | 55,1 milhões | data | ✅ 18.30 GB | consorcio, data, tipo_dia, id_empresa, id_veiculo, id_viagem, servico_informado, servico_realizado, vista, trip_id, shape_id, sentido, datetime_partida, datetime_chegada, inicio_periodo, fim_periodo, tipo_viagem, tempo_viagem, tempo_planejado, distancia_planejada, distancia_aferida, n_registros_shape, n_registros_total, n_registros_minuto, velocidade_media, perc_conformidade_shape, perc_conformidade_distancia, perc_conformidade_registros, perc_conformidade_tempo, versao_modelo, datetime_ultima_atualizacao |
| `viagem_conformidade` | ✅ | TABLE | 58,8 milhões | data | ✅ 16.13 GB | id_viagem, data, id_empresa, id_veiculo, servico_informado, servico_realizado, distancia_planejada, sentido, datetime_partida, datetime_chegada, trip_id, shape_id, tempo_viagem, distancia_aferida, distancia_inicio_fim, n_registros_middle, n_registros_start, n_registros_end, n_registros_out, n_registros_total, n_registros_minuto, n_registros_shape, velocidade_media, perc_conformidade_shape, perc_conformidade_distancia, perc_conformidade_registros, versao_modelo, datetime_ultima_atualizacao |
| `viagem_planejada` | ✅ | TABLE | 5,1 milhões | data | ✅ 42.38 GB | data, tipo_dia, servico, vista, consorcio, sentido, partidas_total_planejada, distancia_planejada, distancia_total_planejada, inicio_periodo, fim_periodo, faixa_horaria_inicio, faixa_horaria_fim, trip_id_planejado, trip_id, shape_id, shape_id_planejado, data_shape, shape, sentido_shape, start_pt, end_pt, id_tipo_trajeto, feed_version, feed_start_date, datetime_ultima_atualizacao, id_execucao_dbt |

## `rj-smtr.projeto_subsidio_sppo_encontro_contas`

| Tabela | Abre? | Tipo | Linhas | Partição | Leitura simulada | Colunas |
|---|---|---|---|---|---|---|
| `balanco_consorcio_ano` | ✅ | TABLE | 8 | — | ✅ 0.00 GB | ano, consorcio, km_subsidiada, receita_total_esperada, receita_tarifaria_esperada, subsidio_esperado, subsidio_glosado, receita_total_aferida, receita_tarifaria_aferida, subsidio_pago, saldo |
| `balanco_consorcio_ano_pos_gt` | ✅ | TABLE | 8 | — | ✅ 0.00 GB | ano, consorcio, km_subsidiada, receita_total_esperada, receita_tarifaria_esperada, subsidio_esperado, subsidio_glosado, receita_total_aferida, receita_tarifaria_aferida, subsidio_pago, saldo |
| `balanco_consorcio_dia` | ✅ | TABLE | 2.264 | — | ✅ 0.00 GB | data, consorcio, km_subsidiada, receita_total_esperada, receita_tarifaria_esperada, subsidio_esperado, subsidio_glosado, receita_total_aferida, receita_tarifaria_aferida, subsidio_pago, saldo |
| `balanco_consorcio_dia_pos_gt` | ✅ | TABLE | 2.264 | — | ✅ 0.00 GB | data, consorcio, km_subsidiada, receita_total_esperada, receita_tarifaria_esperada, subsidio_esperado, subsidio_glosado, receita_total_aferida, receita_tarifaria_aferida, subsidio_pago, saldo |
| `balanco_servico_ano` | ✅ | TABLE | 757 | — | ✅ 0.00 GB | ano, consorcio, servico, km_subsidiada, receita_total_esperada, receita_tarifaria_esperada, subsidio_esperado, subsidio_glosado, receita_total_aferida, receita_tarifaria_aferida, subsidio_pago, saldo |
| `balanco_servico_ano_pos_gt` | ✅ | TABLE | 757 | — | ✅ 0.00 GB | ano, consorcio, servico, km_subsidiada, receita_total_esperada, receita_tarifaria_esperada, subsidio_esperado, subsidio_glosado, receita_total_aferida, receita_tarifaria_aferida, subsidio_pago, saldo |
| `balanco_servico_dia` | ✅ | TABLE | 150.202 | — | ✅ 0.01 GB | DATA, consorcio, servico, km_subsidiada, receita_total_esperada, receita_tarifaria_esperada, subsidio_esperado, subsidio_glosado, receita_total_aferida, receita_tarifaria_aferida, subsidio_pago, saldo |
| `balanco_servico_dia_pos_gt` | ✅ | TABLE | 150.202 | — | ✅ 0.01 GB | data, consorcio, servico, km_subsidiada, receita_total_esperada, receita_tarifaria_esperada, subsidio_esperado, subsidio_glosado, receita_total_aferida, receita_tarifaria_aferida, subsidio_pago, saldo |
| `balanco_servico_quinzena` | ✅ | TABLE | 12.315 | — | ✅ 0.00 GB | quinzena, data_inicial_quinzena, data_final_quinzena, consorcio, servico, quantidade_dias_subsidiado, km_subsidiada, receita_total_esperada, receita_tarifaria_esperada, subsidio_esperado, subsidio_glosado, receita_total_aferida, receita_tarifaria_aferida, subsidio_pago, saldo |
| `balanco_servico_quinzena_pos_gt` | ✅ | TABLE | 12.315 | — | ✅ 0.00 GB | quinzena, data_inicial_quinzena, data_final_quinzena, consorcio, servico, quantidade_dias_subsidiado, km_subsidiada, receita_total_esperada, receita_tarifaria_esperada, subsidio_esperado, subsidio_glosado, receita_total_aferida, receita_tarifaria_aferida, subsidio_pago, saldo |
| `parametros_km` | ✅ | TABLE | 122 | — | ✅ 0.00 GB | status, data_inicio, data_fim, legislacao, irk, irk_tarifa_publica, desconto_subsidio_km, subsidio_km, ordem, indicador_licenciado, indicador_ar_condicionado, indicador_autuacao_ar_condicionado, indicador_autuacao_seguranca, indicador_autuacao_limpeza, indicador_autuacao_equipamento, indicador_sensor_temperatura, indicador_validador_sbd, indicador_registro_agente_verao_ar_condicionado |
| `receita_tarifaria_servico_nao_identificado_quinzena` | ✅ | TABLE | 561 | — | ✅ 0.00 GB | quinzena, data_inicial_quinzena, data_final_quinzena, consorcio_rdo, servico_tratado_rdo, linha_rdo, tipo_servico_rdo, ordem_servico_rdo, quantidade_dias_rdo, receita_tarifaria_aferida_rdo |

## `rj-smtr.projeto_subsidio_sppo_encontro_contas_v2`

| Tabela | Abre? | Tipo | Linhas | Partição | Leitura simulada | Colunas |
|---|---|---|---|---|---|---|
| `balanco_consorcio_ano` | ✅ | TABLE | 10 | — | ✅ 0.00 GB | ano, consorcio, datas_servico, datas_servico_pod_menor_80, datas_servico_excecao, datas_servico_atipicos, datas_servico_ausencia_receita_tarifaria, datas_servico_tipicos, percentual_datas_servico_pod_menor_80, percentual_datas_servico_excecao, percentual_datas_servico_atipicos, percentual_datas_servico_ausencia_receita, percentual_datas_servico_tipicos, km_apurada, receita_total_esperada, receita_tarifaria_esperada, subsidio_esperado, subsidio_glosado, receita_total_aferida, receita_tarifaria_aferida, subsidio_pago, saldo, versao, datetime_ultima_atualizacao, id_execucao_dbt |
| `balanco_consorcio_dia` | ✅ | TABLE | 1.756 | data | ✅ 0.00 GB | data, consorcio, km_apurada, receita_total_esperada, receita_tarifaria_esperada, subsidio_esperado, subsidio_glosado, receita_total_aferida, receita_tarifaria_aferida, subsidio_pago, saldo, versao, datetime_ultima_atualizacao, id_execucao_dbt |
| `balanco_consorcio_mes` | ✅ | TABLE | 75 | ano_mes | ✅ 0.00 GB | ano_mes, ano, mes, consorcio, datas_servico, datas_servico_pod_menor_80, datas_servico_excecao, datas_servico_atipicos, datas_servico_ausencia_receita_tarifaria, datas_servico_tipicos, percentual_datas_servico_pod_menor_80, percentual_datas_servico_excecao, percentual_datas_servico_atipicos, percentual_datas_servico_ausencia_receita, percentual_datas_servico_tipicos, km_apurada, receita_total_esperada, receita_tarifaria_esperada, subsidio_esperado, subsidio_glosado, receita_total_aferida, receita_tarifaria_aferida, subsidio_pago, saldo, versao, datetime_ultima_atualizacao, id_execucao_dbt |
| `balanco_servico_ano` | ✅ | TABLE | 937 | — | ✅ 0.00 GB | ano, servico, consorcio, km_apurada, receita_total_esperada, receita_tarifaria_esperada, subsidio_esperado, subsidio_glosado, receita_total_aferida, receita_tarifaria_aferida, subsidio_pago, saldo, versao, datetime_ultima_atualizacao, id_execucao_dbt |
| `balanco_servico_dia` | ✅ | TABLE | 153.204 | data | ✅ 0.03 GB | data, servico, consorcio, km_apurada, receita_total_esperada, receita_tarifaria_esperada, subsidio_esperado, subsidio_glosado, receita_total_aferida, receita_tarifaria_aferida, valor_subsidio_pago, saldo, versao, datetime_ultima_atualizacao, id_execucao_dbt |
| `balanco_servico_quinzena` | ✅ | TABLE | 12.070 | data_inicial_quinzena | ✅ 0.00 GB | quinzena, data_inicial_quinzena, data_final_quinzena, servico, consorcio, quantidade_dias_subsidiado, km_apurada, receita_total_esperada, receita_tarifaria_esperada, subsidio_esperado, subsidio_glosado, receita_total_aferida, receita_tarifaria_aferida, subsidio_pago, saldo, versao, datetime_ultima_atualizacao, id_execucao_dbt |
| `correcao_servico_rdo` | ✅ | TABLE | 16.460 | data | ✅ 0.00 GB | data, servico, servico_corrigido, tipo, versao, datetime_ultima_atualizacao, id_execucao_dbt |
| `encontro_contas_parametros` | ✅ | TABLE | 3 | data_inicio | ✅ 0.00 GB | data_inicio, data_fim, irk, irk_tarifa_publica, subsidio_km, versao, datetime_ultima_atualizacao, id_execucao_dbt |
| `encontro_contas_subsidio_sumario_servico_dia` | ✅ | TABLE | 186.598 | data | ✅ 0.03 GB | data, servico, consorcio, km_apurada_pod, km_apurada, km_planejada, perc_km_planejada, valor_subsidio_pago, versao, datetime_ultima_atualizacao, id_execucao_dbt |
| `receita_tarifaria_servico_dia_sem_associacao` | ✅ | TABLE | 313 | data | ✅ 0.00 GB | data, servico, consorcio, tipo, linha, servico_original_rdo, servico_original_subsidio, tipo_servico, ordem_servico, receita_tarifaria_aferida, justificativa, servico_correto, versao, datetime_ultima_atualizacao, id_execucao_dbt |
| `servico_dia_atipico` | ✅ | TABLE | 8.588 | data | ✅ 0.00 GB | data, servico, tipo, status, versao, datetime_ultima_atualizacao, id_execucao_dbt |

## `rj-smtr.subsidio`

| Tabela | Abre? | Tipo | Linhas | Partição | Leitura simulada | Colunas |
|---|---|---|---|---|---|---|
| `percentual_operacao_faixa_horaria` | ✅ | TABLE | 4,1 milhões | data | ✅ 0.73 GB | data, tipo_dia, faixa_horaria_inicio, faixa_horaria_fim, consorcio, servico, sentido, viagens_faixa, km_apurada_faixa, km_planejada_faixa, pof, versao, datetime_ultima_atualizacao, id_execucao_dbt |
| `servico_contrato_abreviado` | ✅ | TABLE | 93 | — | ✅ 0.00 GB | servico, empresa, fase, data |
| `valor_km_tipo_viagem` | ✅ | TABLE | 114 | — | ✅ 0.00 GB | status, tecnologia, subsidio_km, desconto_subsidio_km, irk, irk_tarifa_publica, data_inicio, data_fim, indicador_penalidade_judicial, indicador_conformidade, indicador_validade, legislacao, ordem |
| `valor_tipo_penalidade` | ✅ | TABLE | 8 | — | ✅ 0.00 GB | data_inicio, data_fim, perc_km_inferior, perc_km_superior, tipo_penalidade, valor, legislacao, datetime_ultima_atualizacao, versao, id_execucao_dbt |
| `viagem_classificada` | ✅ | TABLE | 19,1 milhões | data | ✅ 5.67 GB | data, id_viagem, id_veiculo, placa, ano_fabricacao, datetime_partida, datetime_chegada, modo, tecnologia_apurada, tecnologia_remunerada, tipo_viagem, indicadores, servico, sentido, distancia_planejada, datetime_ultima_atualizacao, versao, id_execucao_dbt |
| `viagem_regularidade_temperatura` | ✅ | TABLE | 17,8 milhões | data | ✅ 10.96 GB | data, id_viagem, id_veiculo, datetime_partida, datetime_chegada, modo, ano_fabricacao, tecnologia_apurada, tecnologia_remunerada, tipo_viagem, indicadores, servico, sentido, distancia_planejada, datetime_ultima_atualizacao, versao, id_execucao_dbt |
| `viagem_transacao` | ✅ | TABLE | 59,1 milhões | data | ✅ 10.44 GB | data, id_viagem, id_veiculo, servico, id_validador, tipo_viagem, modo, tecnologia_apurada, tecnologia_remunerada, sentido, distancia_planejada, quantidade_transacao, quantidade_transacao_riocard, percentual_estado_equipamento_aberto, indicador_estado_equipamento_aberto, datetime_partida_bilhetagem, datetime_partida, datetime_chegada, datetime_ultima_atualizacao |

## `rj-smtr.subsidio_v2`

| Tabela | Abre? | Tipo | Linhas | Partição | Leitura simulada | Colunas |
|---|---|---|---|---|---|---|
| (todas) | ❌ o conjunto não existe (404) | — | — | — | — | — |

## `rj-smtr.veiculo`

| Tabela | Abre? | Tipo | Linhas | Partição | Leitura simulada | Colunas |
|---|---|---|---|---|---|---|
| `infracao` | ✅ | TABLE | 35,6 milhões | data | ✅ 7.70 GB | id_infracao, modo, servico, permissao, placa, id_auto_infracao, data_infracao, infracao, valor, status, data_pagamento, timestamp_captura, data, datetime_ultima_atualizacao, versao |
| `licenciamento` | ✅ | TABLE | 3,4 milhões | data | ✅ 0.85 GB | data, modo, id_veiculo, ano_fabricacao, carroceria, data_ultima_vistoria, id_carroceria, id_chassi, id_fabricante_chassi, id_interno_carroceria, id_planta, indicador_ar_condicionado, indicador_elevador, indicador_usb, indicador_wifi, nome_chassi, permissao, placa, tecnologia, quantidade_lotacao_pe, quantidade_lotacao_sentado, tipo_combustivel, tipo_veiculo, status, data_inicio_vinculo, ano_ultima_vistoria_atualizado, datetime_ultima_atualizacao, versao |
| `sppo_licenciamento_solicitacao` | ✅ | TABLE | 2.007 | data | ✅ 0.00 GB | data, timestamp_captura, modo, id_veiculo, ano_fabricacao, carroceria, data_ultima_vistoria, id_carroceria, id_chassi, id_fabricante_chassi, id_interno_carroceria, id_planta, indicador_ar_condicionado, indicador_elevador, indicador_usb, indicador_wifi, nome_chassi, permissao, placa, quantidade_lotacao_pe, quantidade_lotacao_sentado, tipo_combustivel, tipo_veiculo, status, solicitacao |
| `sppo_registro_agente_verao` | ✅ | TABLE | 392 | data | ✅ 0.00 GB | data, datetime_registro, id_registro, id_veiculo, servico, link_foto, validacao, datetime_captura, versao |
| `sppo_veiculo_dia` | ✅ | TABLE | 3,2 milhões | data | ✅ 0.30 GB | data, id_veiculo, indicadores, status, tecnologia, placa, data_licenciamento, data_infracao, datetime_ultima_atualizacao, versao |

## `datario.dados_mestres`

| Tabela | Abre? | Tipo | Linhas | Partição | Leitura simulada | Colunas |
|---|---|---|---|---|---|---|
| `aeis` | ✅ | TABLE | 1.383 | — | ✅ 0.00 GB | id_aeis, nome_aeis, tipologia, item, nome_setor, nome_sigla, nome_ar, planta_cadastral, nome_regiao_administrativa, projeto_loteamento, referencia, data_cadastro, legislacao, limite_pavimentos_permitido, taxa_ocupacao, indice_aproveitamento_terreno, coeficiente_adensamento, afastamento, area, comprimento, geometry_wkt, geometry |
| `aeis_bairro_maravilha` | ✅ | TABLE | 478 | — | ✅ 0.00 GB | nome, caminho_pasta, id_simbolo, modo_altitude, base, fixado, extrudado, trecho, informacao_popup, nome_bairro, sequencia, nome_aeis, legislacao, id_aeis_bairro_maravilha, tipo, comprimento, geometry_wkt, geometry |
| `area_planejamento` | ✅ | TABLE | 5 | — | ✅ 0.00 GB | id_area_planejamento, id_area_planejamento_numerico, area, perimetro, geometry_wkt, geometry |
| `bairro` | ✅ | TABLE | 167 | — | ✅ 0.01 GB | id_bairro, nome, id_area_planejamento, id_regiao_planejamento, nome_regiao_planejamento, id_regiao_administrativa, nome_regiao_administrativa, subprefeitura, area, perimetro, geometry_wkt, geometry |
| `logradouro` | ✅ | TABLE | 132.000 | — | ✅ 0.11 GB | id_trecho, id_logradouro, inicio_numero_porta_par, final_numero_porta_par, inicio_numero_porta_impar, final_numero_porta_impar, id_tipo_logradouro, tipo_logradouro_abreviado, tipo_logradouro_extenso, id_nobreza, nobreza, preposicao, nome_parcial, nome_completo, nome_mapa, id_bairro, nome_bairro, hierarquia, sentido_unico, velocidade_regulamentada, tipo_trecho, data_ultima_edicao, geometry_wkt, geometry |
| `lote` | ✅ | TABLE | 999.757 | — | ✅ 0.90 GB | id_lote, observacao, id_quadra, id_numero_porta, id_trecho, area, perimetro, geometry_wkt, geometry |
| `numero_porta` | ✅ | TABLE | 785.822 | — | ✅ 0.17 GB | id_numero_porta, numero_porta, id_logradouro, codigo_logradouro_numero_porta, complemento_numero_porta, codigo_logradouro_numero_porta_associado, id_uso, nome_grupo, numero_adjacente_a, numero_adjacente_b, data_inclusao, data_integracao, id_chavegeo, id_tipologia, id_utilizacao, numero_pavimentos, flag_edificacao_ruinas, id_quadra, id_face, id_lote, id_trecho, y, cep, codigo_logradouro_numero_porta_tributario, x, numero_porta_inteiro, latitude, longitude, geometry_wkt, geometry |
| `regiao_administrativa` | ✅ | TABLE | 33 | — | ✅ 0.00 GB | id_regiao_administrativa, nome, id_area_planejamento, id_area_planejamento_numerico, id_area_planejamento_sms, area_total, area, perimetro, geometry_wkt, geometry |
| `regiao_planejamento` | ✅ | TABLE | 16 | — | ✅ 0.00 GB | id_regiao_planejamento, nome, id_area_planejamento, area, perimetro, geometry_wkt, geometry |
| `rio_janeiro` | ✅ | TABLE | 1 | — | ✅ 0.00 GB | id_municipio, sigla_uf, nome_municipio, area, perimetro, geometry_wkt, geometry |
| `subprefeitura` | ✅ | TABLE | 13 | — | ✅ 0.00 GB | subprefeitura, area, perimetro, geometry_wkt, geometria |
| `zoneamento_macro_zonas` | ✅ | TABLE | 732 | — | ✅ 0.03 GB | nome_macrozona, area, perimetro, geometry_wkt, geometry |
| `zoneamento_setores` | ✅ | TABLE | 57 | — | ✅ 0.00 GB | legenda_setor, sigla_setor, nome_setor, legislacao, abreviacao, observacao, legislacao_extenso, area, perimetro, geometry_wkt, geometry |
| `zoneamento_subzonas_subsetores` | ✅ | TABLE | 177 | — | ✅ 0.00 GB | sigla, nome, legislacao, abreviacao, legislacao_extenso, area, perimetro, legenda_abreviada, legenda, geometry_wkt, geometry |
| `zoneamento_urbano` | ✅ | TABLE | 2.216 | — | ✅ 0.05 GB | legislacao, nome_zona, nome_subzona, sigla, id_area_planejamento, coeficiente_aproveitamento_basico, observacao_coeficiente_aproveitamento_basico, coeficiente_aproveitamento_maximo, observacao_coeficiente_aproveitamento_maximo, taxa_ocupacao, observacao_taxa_ocupacao, lote_minimo, observacao_lote_minimo, testada_minima, observacao_testada_minima, gabarito_afastamento, observacao_gabarito_afastamento, gabarito_nao_afastamento, observacao_gabarito_nao_afastamento, afastamento_frontal, observacao_afastamento_frontal, indice_cobertura_solo, observacao_indice_cobertura_solo, observacao_regiao_interesse_urbanistico, observacao, usuario_criacao, data_criacao, usuario_ultima_edicao, data_ultima_edicao, area, perimetro, geometry_wkt, geometry |
| `zoneamento_zonas` | ✅ | TABLE | 812 | — | ✅ 0.04 GB | id_zona, sigla_zona, tipo_zona, nome, legislacao, abreviacao_zona, informacao_complementar, id_area_planejamento, area, comprimento, perimetro, geometry_wkt, geometria |

## `datario.transporte_rodoviario_municipal`

| Tabela | Abre? | Tipo | Linhas | Partição | Leitura simulada | Colunas |
|---|---|---|---|---|---|---|
| `gps_brt` | ✅ | VIEW | — | — | ❌ exige filtro de período | modo, datetime_gps, data, hora, id_veiculo, servico, latitude, longitude, flag_em_movimento, tipo_parada, velocidade_instantanea, velocidade_estimada_10_min, distancia, versao |
| `gps_onibus` | ✅ | VIEW | — | — | ❌ sem permissão de leitura (403) | modo, sistema, datetime_gps, data, hora, id_veiculo, servico, latitude, longitude, flag_em_movimento, tipo_parada, velocidade_instantanea, velocidade_estimada_10_min, distancia, fonte_gps, versao |
| `licenciamento_veiculo` | ✅ | VIEW | — | — | ✅ 2.80 GB | data, data_processamento, id_veiculo, placa, modo, permissao, ano_fabricacao, id_carroceria, id_interno_carroceria, carroceria, id_chassi, id_fabricante_chassi, nome_chassi, id_planta, tipo_veiculo, status, data_inicio_vinculo, data_ultima_vistoria, ano_ultima_vistoria, ultima_situacao, tecnologia, quantidade_lotacao_pe, quantidade_lotacao_sentado, tipo_combustivel, indicador_ar_condicionado, indicador_elevador, indicador_usb, indicador_wifi, indicador_veiculo_lacrado, indicador_data_ultima_vistoria_tratada, data_arquivo_fonte, versao, datetime_ultima_atualizacao, id_execucao_dbt, ano_ultima_vistoria_atualizado |
| `viagem_onibus` | ✅ | VIEW | — | — | ✅ 10.61 GB | data, id_viagem, datetime_partida, datetime_chegada, modo, consorcio, sistema, vista, tipo_dia, servico, route_id, trip_id, shape_id, sentido, id_veiculo, distancia_planejada, tempo_viagem |

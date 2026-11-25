# Fontes de dados

Cadastro completo em `pipeline/src/painel/fontes.py`; consultas em
`pipeline/src/painel/consultas/<fonte>.sql`. Rode `uv run --project pipeline python -m painel fontes`
para listar.

## Data lake da Prefeitura (BigQuery)

| Fonte | Tabela de origem | Tipo | Relê os últimos | Usada em |
|---|---|---|---|---|
| `jae_hexagono_dia` | `rj-smtr.bilhetagem.passageiro_tile_hora` | diária | 10 dias | Mapa de calor |
| `jae_mapa_resumo_dia` | `rj-smtr.bilhetagem.passageiro_tile_hora` | diária | 10 dias | Totais do mapa (inclui o que fica de fora) |
| `jae_linha_hora_dia` | `rj-smtr.bilhetagem.passageiro_hora` | diária | 10 dias | Demanda, pico, BRT, série histórica |
| `jae_linha_tipo_dia` | `rj-smtr.bilhetagem.passageiro_hora` | diária | 10 dias | Gratuidade, integração, meios de pagamento |
| `jae_receita_dia` | `rj-smtr.financeiro.bilhetagem_servico_operador_dia` | diária | 30 dias | Receita das passagens |
| `subsidio_servico_dia` | `rj-smtr.dashboard_subsidio_sppo_v2.sumario_faixa_servico_dia_pagamento` | diária | 60 dias | Subsídio, rankings |
| `autuacoes_servico_dia` | `rj-smtr.monitoramento.autuacao_disciplinar_historico` | diária | 90 dias | Fiscalização, rankings |
| `viagens_servico_dia` | `rj-smtr.monitoramento.viagem_valida` | diária | 15 dias | Fiscalização, Sistema Rio |
| `lacres` | `rj-smtr.monitoramento.veiculo_fiscalizacao_lacre` | retrato | — | Fiscalização |
| `cadastro_servico_operadora` | `rj-smtr.cadastro.servico_operadora` + `operadoras` | retrato | — | Consórcio e empresa de cada linha |
| `cadastro_servicos` | `rj-smtr.cadastro.servicos` | retrato | — | Coordenadas das estações de BRT |
| `bairros` | `datario.dados_mestres.bairro` | retrato | — | Filtros de bairro, AP e região |
| `hexagonos` | `rj-smtr.br_rj_riodejaneiro_geo.h3_res9` | retrato | — | Desenho do mapa de calor |

Todas as fontes diárias começam em 01/10/2024 (início do 4T/2024, linha de base do IQT).

## Relatórios do IQT (PDF)

Publicados pela SMTR em `transportes.prefeitura.rio`. Os originais ficam em `dados/fontes/iqt/`;
os endereços conhecidos estão em `dados/fontes/iqt/urls.txt`.

**O download automático não funciona.** Em 25/11/2025 o site da SMTR respondeu "Requisição
Negada" (uma página de 242 bytes no lugar do PDF) para o robô do GitHub, em todos os endereços.
Os servidores do GitHub são bloqueados pelo site; não há ajuste legítimo do robô que contorne isso.
O caminho é manual: uma pessoa baixa o PDF pelo navegador e envia para `dados/fontes/iqt/`.
O robô só lê o que está na pasta (toda segunda e a cada envio). Como são 4 relatórios por ano,
o esforço é pequeno.

Conferências feitas em cada PDF: pelo menos 200 linhas lidas, todas as notas entre 0 e 1,
nenhuma linha repetida com valores diferentes e IQT igual à média simples dos indicadores (com
tolerância de 0,011 pelo arredondamento; diferenças maiores viram aviso, não erro).

## Cuidados conhecidos

- `viagem_valida` é de monitoramento interno da SMTR e não serve para apurar subsídio.
- `bilhetagem.integracao` está marcada pela SMTR como em fase de teste (ainda não usada).
- `jae_receita_dia` usa a data da ordem de pagamento, não a do embarque.
- `operadora` vem mascarada pela SMTR quando o operador é pessoa física (vans).
- O acesso público a cada tabela é confirmado pelo fluxo **Testar acesso**. Registre aqui se
  alguma não abrir.

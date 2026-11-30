# Fontes de dados

Cadastro completo em `pipeline/src/painel/fontes.py`; consultas em
`pipeline/src/painel/consultas/<fonte>.sql`. Rode `uv run --project pipeline python -m painel fontes`
para listar.

## Data lake da Prefeitura (BigQuery)

| Fonte | Tabela de origem | Tipo | Relê os últimos | Usada em |
|---|---|---|---|---|
| `jae_hexagono_dia` | `rj-smtr.bilhetagem.passageiro_tile_hora` | diária | 10 dias | Mapa de calor |
| `jae_hexagono_linha_dia` | `rj-smtr.bilhetagem.passageiro_tile_hora` | diária (desde 25/10/2026) | 10 dias | Mapa de calor: linhas que passam em cada hexágono |
| `jae_mapa_resumo_dia` | `rj-smtr.bilhetagem.passageiro_tile_hora` | diária | 10 dias | Totais do mapa (inclui o que fica de fora) |
| `jae_linha_hora_dia` | `rj-smtr.bilhetagem.passageiro_hora` | diária | 10 dias | Demanda, pico, BRT, série histórica |
| `jae_linha_tipo_dia` | `rj-smtr.bilhetagem.passageiro_hora` | diária | 10 dias | Gratuidade, integração, meios de pagamento |
| `jae_receita_dia` | `rj-smtr.financeiro.bilhetagem_servico_operador_dia` | diária | 30 dias | Receita das passagens; empresa dos serviços do IQT que o cadastro não resolve |
| `subsidio_operacao_servico_dia` | `rj-smtr.subsidio.percentual_operacao_faixa_horaria` | diária | 60 dias | Subsídio (quilometragem rodada) |
| `subsidio_valor_servico_dia` | `rj-smtr.dashboard_subsidio_sppo.viagens_remuneradas` | diária | 60 dias | Subsídio (valor apurado e glosa) |
| `autuacoes_servico_dia` | `rj-smtr.monitoramento.autuacao_disciplinar_historico` | diária | 90 dias | Fiscalização, rankings |
| `viagens_servico_dia` | `rj-smtr.monitoramento.viagem_valida` | diária | 15 dias | Fiscalização, Sistema Rio |
| `lacres` | `rj-smtr.monitoramento.veiculo_fiscalizacao_lacre` | retrato | — | Fiscalização |
| `cadastro_servico_operadora` | `rj-smtr.cadastro.servico_operadora` + `operadoras` | retrato | — | Consórcio e empresa de cada linha |
| `cadastro_servicos` | `rj-smtr.cadastro.servicos` | retrato | — | Coordenadas das estações de BRT |
| `bairros` | `datario.dados_mestres.bairro` | retrato | — | Filtros de bairro, AP e região |

Todas as fontes diárias começam em 01/10/2024 (início do 4T/2024, linha de base do IQT).

## Camada de uso interno (por veículo, fora do Git)

Consultas em `pipeline/src/painel/consultas_internas/`. Leem placa e permissão, por isso o
resultado nunca entra no repositório nem no site publicado (ver `CLAUDE.md`).

| Consulta | Tabela de origem | Janela |
|---|---|---|
| `frota` | `rj-smtr.cadastro.veiculo_licenciamento_dia` (dia mais recente) | 15 dias |
| `autuacoes_veiculo` | `rj-smtr.monitoramento.autuacao_disciplinar_historico` | 365 dias |
| `lacres_veiculo` | `rj-smtr.monitoramento.veiculo_fiscalizacao_lacre` | 730 dias |
| `viagens_veiculo` | `rj-smtr.subsidio.viagem_classificada` | 30 dias |

Como usar: no GitHub, Actions → **Dados internos** → Run workflow (também roda todo dia às
7h41). Depois, no computador do gabinete:

```
uv run --project pipeline python -m painel baixar-interno
uv run --project pipeline python -m painel preparar-site
```

O artefato do GitHub é apagado em 3 dias. Os arquivos ficam em `dados-sensiveis/frota/`.

## Relatórios do IQT (PDF)

Publicados pela SMTR em `transportes.prefeitura.rio`. Os originais ficam em `dados/fontes/iqt/`;
os endereços conhecidos estão em `dados/fontes/iqt/urls.txt`.

**O download automático não funciona.** Em 25/11/2025 o site da SMTR respondeu "Requisição
Negada" (uma página de 242 bytes no lugar do PDF) para o robô do GitHub, em todos os endereços.
A sonda (fluxo **Sondar site da SMTR**) mostrou que o bloqueio vale para o site inteiro, inclusive
a página inicial e a API de mídia, e que não muda com o endereço do arquivo nem com o cabeçalho
`Referer`. O robô sai de um servidor da Microsoft nos EUA; a ferramenta de leitura de páginas do
Claude (servidores da Anthropic) também foi recusada. O que decide é o endereço de origem.

**Como o IQT entra de forma automática:** o site aceita o computador do gabinete (testado em
25/11/2025: 200, `application/pdf`, 1,7 MB). O **coletor do IQT** (`infra/coletor-iqt/`) roda
nesse computador toda segunda (o IQT é trimestral e a SMTR pode publicar ou corrigir um relatório
até 60 dias depois do fim do trimestre), lê a página pública
<https://transportes.prefeitura.rio/indicequalidadesppo/> e envia a `dados/fontes/iqt/` os
relatórios de resultado novos e, em `dados/fontes/iqt/complementares/`, os demais PDFs da página
(nota técnica, tabelas). Envia também `origem.json` (URL, data e SHA-256 de cada PDF) e o sinal de
vida `dados/fontes/coletor.json`. A API de mídia do WordPress do site responde 401 e não é usada.
O robô do GitHub lê os PDFs a cada envio (e toda segunda) e avisa se o coletor parar ou se o token
estiver para vencer. Se não houver coletor, ainda dá para enviar o PDF pelo navegador. A solução
definitiva continua sendo pedir à SMTR o IQT como tabela aberta.

Conferências feitas em cada PDF: pelo menos 200 linhas lidas, nenhuma linha repetida com valores
diferentes e IQT igual à média simples dos indicadores (com tolerância de 0,011 pelo
arredondamento; diferenças maiores viram aviso, não erro). Valores fora de 0 a 1 (ex.: IR = 1,01
no 3T/2025) são mantidos como a SMTR publicou, com aviso.

**Agregados (2026 em diante):** a tabela por serviço ganhou a coluna *Consórcio*, e os relatórios
trazem o IQT por consórcio e por sociedade consorciada (média ponderada pelo km planejado). Saem em
`dados/historico/iqt_consorcio/` e `iqt_sociedade/` e no site como `iqt/por_consorcio.json` e
`iqt/por_sociedade.json`, com os números da SMTR. O IQT por consórcio é conferido contra a média
dos serviços ponderada pelo km; o por sociedade não pode ser recalculado, porque o PDF não traz a
divisão dos serviços compartilhados.

## Cuidados conhecidos

- **Subsídio:** a tabela oficial com o valor pago (`dashboard_subsidio_sppo_v2`) não é pública (`403`), e as
  tabelas abertas `dashboard_subsidio_sppo.sumario_servico_dia*` terminam em 16/08/2024. O painel
  **reconstrói o valor apurado** com a regra da SMTR (documentada no código aberto da Secretaria):
  soma de `distancia_planejada x subsidio_km` das viagens com `indicador_viagem_dentro_limite` em
  `dashboard_subsidio_sppo.viagens_remuneradas`. Conferência: serviço 100 em 31/10/2026 dá
  R$ 7.153,59, 242 viagens e 3.651,21 km, iguais ao Painel Subsídios da SMTR (visto em 25/11/2026).
  As **penalidades** por faixa horária (POF até 60%) não estão em reais nas tabelas públicas: o painel
  mostra quantas faixas ficaram abaixo de 60% (`subsidio_operacao_servico_dia`), sem estimar o valor.
- **Hexágonos do mapa:** a fonte `hexagonos` foi retirada. A tabela `rj-smtr.br_rj_riodejaneiro_geo.h3_res9`
  é uma view sobre `rj-smtr-staging`, que o robô não pode ler (`403`). O desenho de cada hexágono sai do
  `tile_id` (índice H3), que já vem nos embarques, sem precisar dessa tabela.
- **Cadastro de operadoras:** `rj-smtr.cadastro.servico_operadora` traz o nome do serviço na Jaé
  (`servico_jae`) e o código do GTFS, não o código do serviço da SMTR.

- `viagem_valida` é de monitoramento interno da SMTR e não serve para apurar subsídio.
- `bilhetagem.integracao` está marcada pela SMTR como em fase de teste (ainda não usada).
- `jae_receita_dia` usa a data da ordem de pagamento, não a do embarque.
- `operadora` vem mascarada pela SMTR quando o operador é pessoa física (vans).
- O acesso público a cada tabela é confirmado pelo fluxo **Testar acesso**. Registre aqui se
  alguma não abrir.

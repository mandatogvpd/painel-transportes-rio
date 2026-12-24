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
| `subsidio_operacao_servico_dia` | `rj-smtr.subsidio.percentual_operacao_faixa_horaria` | diária | 60 dias | Subsídio (quilometragem rodada); landing (km com cada faixa limitada ao planejado, coluna `km_apurada_limitada`) |
| `subsidio_valor_servico_dia` | `rj-smtr.dashboard_subsidio_sppo.viagens_remuneradas` | diária | 60 dias | Subsídio (valor apurado). O desconto por tecnologia fica só no histórico, fora dos arquivos públicos |
| `subsidio_pico_servico_dia` | `rj-smtr.subsidio.percentual_operacao_faixa_horaria` | diária | 60 dias | Subsídio (cumprimento nos picos, 6h–9h e 15h–18h; picos desde 01/11/2024) |
| `autuacoes_servico_dia` | `rj-smtr.monitoramento.autuacao_disciplinar_historico` | diária | 90 dias | Fiscalização, rankings |
| `viagens_servico_dia` | `rj-smtr.monitoramento.viagem_valida` | diária | 15 dias | Fiscalização, Sistema Rio |
| `regularidade_servico_dia` | `rj-smtr.planejamento.servico_planejado_faixa_horaria` + `rj-smtr.monitoramento.viagem_valida` | diária (desde 01/09/2026) | 15 dias | Landing: intervalo entre partidas registradas × planejado (picos da manhã e da tarde) e partidas planejadas por faixa |
| `viagens_tipo_servico_dia` | `rj-smtr.dashboard_subsidio_sppo.viagens_remuneradas` | diária (desde 01/09/2026) | 60 dias | Landing: viagens com ar-condicionado (tipo de viagem do subsídio) |
| `lacres` | `rj-smtr.monitoramento.veiculo_fiscalizacao_lacre` | retrato | — | Fiscalização |
| `cadastro_servico_operadora` | `rj-smtr.cadastro.servico_operadora` + `operadoras` | retrato | — | Consórcio e empresa de cada linha |
| `cadastro_servicos` | `rj-smtr.cadastro.servicos` | retrato | — | Coordenadas das estações de BRT |
| `bairros` | `datario.dados_mestres.bairro` | retrato | — | Filtros de bairro, AP e região |

As fontes diárias começam em 01/10/2024 (início do 4T/2024, linha de base do IQT), exceto as
fontes da landing, que começam em 01/09/2026 (só precisam da janela de 28 dias).

**Ainda não simuladas no BigQuery (01/12/2026):** `regularidade_servico_dia`,
`viagens_tipo_servico_dia` e a coluna `km_apurada_limitada`. A conta do robô só entra no Google
Cloud a partir da `main`, e essas consultas estão na branch `landing-diario-do-rio`. A sintaxe e a
privacidade são conferidas pelos testes; tipos de coluna (ex.: se `faixa_horaria_inicio` e
`datetime_partida` são DATETIME), custo e valores reais só na primeira execução. Até lá, nas
páginas da landing (Fase 2), a quilometragem, o intervalo, o ar-condicionado e os três rankings
aparecem como "em construção".

**Onde a landing mostra cada fonte (Fase 2):** a página de cada linha (`/linha/<código>/`) usa
todas as fontes acima marcadas "Landing", mais `jae_linha_hora_dia` (movimento por horário) e o
IQT (nota); o resumo da cidade e os rankings usam as mesmas, somadas. Toda página e toda imagem de
compartilhamento trazem a data do dado.

## Mapa ao vivo: GTFS-RT e GTFS da SMTR (testado em 08/12/2026)

Usado pela página `/mapa/`. Plano completo em [PLANO-MAPA-AO-VIVO.md](PLANO-MAPA-AO-VIVO.md).

| Item | O que encontramos |
|---|---|
| APIs antigas | Em 07/10/2026 a SMTR descontinuou `/gps/sppo`, `/gps/brt` e as APIs de Zirix e Sistema RIO. Em 08/12/2026 `/gps/sppo` devolve 404; `/gps/brt` ainda responde, mas vai sair. **Não usar** |
| Feed de ônibus | `GET https://dados.mobilidade.rio/gtfs/realtime/onibus/vehicle-positions` (GTFS-RT VehiclePositions, protobuf, ~364 KB, `max-age=30`, beta, CC BY 4.0 segundo o catálogo data.rio). Sem CORS |
| Feed do BRT | `GET https://dados.mobilidade.rio/gtfs/realtime/brt/vehicle-positions` (~45 KB, mesma regra) |
| O que traz | `route_id` e `direction_id` (0 ou 1) já casados com a viagem do GTFS, posição, rumo, horário. A placa vem no `vehicle` e **nunca é lida** (`functions/_lib/gtfsrt.js` pula o campo) |
| Limites documentados | 5 requisições por segundo e 60 por minuto. A função `/api/vivo` faz ~2 por consulta e guarda 30 s |
| Idade dos sinais | mediana de 54 s no feed de ônibus e 36 s no BRT (medido em 08/12). O mapa mostra ~1 a 1,5 min atrás |
| **Cuidado: o feed oscila** | às 20h57 UTC de 08/12 o feed de ônibus veio com só 120 veículos; minutos antes e depois tinha 2.881 e 3.394. O mapa mostra o que o feed trouxe naquele minuto. Os veículos sem viagem válida somem do feed (a SMTR casa viagem e veículo) |
| GTFS estático | `GET https://dados.mobilidade.rio/gtfs/schedule` (ZIP de 25 MB, 494 rotas, CC BY 4.0). `Last-Modified` de 10/06/2026: **defasado**. 29 linhas do painel não têm traçado nele (`014`, `109`, `391`, `LECD152`, `SV774`, entre outras) e ~2% dos veículos ao vivo vêm de rotas que ele não conhece |
| Código da linha | o código do painel é o `route_short_name` do GTFS (mantém os zeros: `006`) |
| Fora do mapa | metrô, trem e barcas não têm posição aberta; o VLT só aparece na API `its.mobilidade.rio`, que o mapa ainda não usa. Vans: nenhum GPS aberto |
| Barcas (estações e trajeto) | A camada "Estações das Barcas" da Prefeitura (pgeo3, camada 1) cobre só o município do Rio e traz Praça XV, Cocotá e Paquetá; não há trajeto na água. Praça Araribóia e Charitas (Niterói) e os 4 trajetos curvilíneos (Praça XV a Araribóia, Charitas, Cocotá e Paquetá) são **coordenadas aproximadas, conferidas sobre o mapa-base OpenStreetMap/OpenFreeMap; não são dado oficial** (com apoio visual das rotas de balsa mapeadas no OSM, ODbL). Código e método de conferência em `site/src/lib/barcas-rotas.js`; o mapa marca as linhas como `aproximado` |
| Pendente | confirmar com a SMTR a unidade da velocidade (m/s ou km/h; o mapa **não mostra velocidade**) e o texto de atribuição exigido |

Os traçados e pontos saem do GTFS pelo comando `painel preparar-mapa` (módulo `pipeline/src/painel/mapa.py`),
que o `scripts/construir-site.sh` roda depois do `preparar-site`. Se o download falhar, o build segue e o
mapa fica sem traçados (aviso no registro). Arquivos em `site/public/dados/vivo/` (fora do Git).

## GPS ao vivo: API its.mobilidade.rio (testada em 01/12/2026; usada no "ônibus agora" da landing)

Levantamento da Fase 0 da landing com o Diário do Rio (branch `landing-diario-do-rio`). As medidas
abaixo são de um teste, não números do painel.

| Item | O que encontramos |
|---|---|
| Endereço | `GET https://its.mobilidade.rio/v1/geolocalizacao/veiculos` (único endpoint). Documentação em <https://its.mobilidade.rio/docs>; especificação em `/openapi.json` (título "its", versão 0.3.1b0) |
| Autenticação | nenhuma: sem chave e sem cadastro |
| Parâmetros | `minuto_utc` (opcional, sempre em UTC: a API devolve o minuto inteiro que contém o instante, filtrado pelo horário em que a posição chegou ao fornecedor); `sistema` (`sppo`, `rio`); `modo` (`onibus`, `brt`, `vlt`); `fornecedor`; `id_veiculo`; `servico`; `limit` (de 1 a 5.000; padrão 500); `cursor` |
| Paginação | por cursor: cada página traz `next_cursor`; a lista acaba quando ele vem vazio |
| Resposta | `minuto_utc`, `data` (as posições), `next_cursor` e `providers_status` (situação de cada fornecedor: conecta, conecta_sistema_rio, jae, maxtrack, sonda e zirix) |
| Campos de cada posição | `id_veiculo`, `fornecedor`, `sistema`, `modo`, `servico`, `sentido` (`ida`, `volta`, `circular` ou vazio), `latitude` e `longitude` (graus decimais), `velocidade`, `direcao`, `route_id`, `trip_id` e `shape_id` (códigos do GTFS), `datetime` (quando o veículo registrou a posição), `datetime_servidor` (quando o fornecedor a recebeu) e campos técnicos do equipamento (satélites, precisão), que só parte dos fornecedores preenche |
| Unidades | a especificação não diz a unidade de `velocidade` nem de `direcao`. No teste, os valores foram de 0 a 65 e de 0 a 359, o que indica km/h e graus. **Confirmar com a SMTR antes de mostrar velocidade** |
| Fuso | todos os horários vêm em UTC (terminam em `Z`); o site converte para o horário de Brasília (UTC−3) |
| Frequência | a maioria dos veículos manda cerca de 4 posições por minuto (uma a cada 15 s, mais ou menos). Atraso entre o registro e o fim do minuto: mediana de 16 s; 90% em até 31 s |
| Volume medido | minuto das 19h37 UTC de 01/12/2026 (terça): 22.669 posições de 4.660 veículos (ônibus do SPPO, ônibus do sistema "rio", BRT e VLT). Com `limit=5000`, foram 5 páginas, 828 KB pela rede (gzip), 13,5 MB de JSON e 7,4 s. Uma linha só (`servico=247`): 91 posições de 16 veículos, 2,9 KB, 0,6 s |
| Histórico | a API respondeu para 1 h, 6 h e 24 h atrás, mas avisa que alguns fornecedores só guardam a posição atual ou poucas horas. Para histórico, a própria documentação aponta o BigQuery (`rj-smtr.monitoramento`) |
| Limites de uso | nenhum documentado e nenhum cabeçalho de limite na resposta. Mesmo assim, o leitor nunca chama a API direto (ver a camada de cache em [ARQUITETURA.md](ARQUITETURA.md)) |
| CORS | **não liberado**: a resposta não traz `Access-Control-Allow-Origin` e o `OPTIONS` devolve 405. O navegador do leitor não consegue chamar a API direto |
| Termos de uso | não encontrados: a raiz do site devolve 404 e não há `robots.txt` nem licença na especificação. **Pendente:** perguntar à SMTR se há termos e se as posições podem ser exibidas |
| Cuidados | (1) há veículos com `datetime` de dias ou anos atrás: só vale posição com registro recente; (2) no minuto medido, 248 veículos vieram sem `servico` e 438 sem `sentido`; (3) GPS ligado não quer dizer ônibus em serviço com passageiros, e a API não informa isso; (4) o BRT (fornecedor sonda) vem sem `datetime_servidor` |

**Comportamento visto ao montar a camada ao vivo (01/12/2026, Fase 1)**

- A API espelha os fornecedores com cerca de um minuto de atraso: às 20h23min19s UTC, o minuto das
  20h22 ainda vinha quase vazio (registro mais recente das 20h22min03s); meio minuto depois, cheio.
- O mesmo minuto pode vir vazio numa chamada e cheio na seguinte (linha 249, minuto das 20h23: 26
  veículos, depois 0, depois 26). Por isso a camada ao vivo pede os últimos 4 minutos e junta.
- No minuto que ainda está sendo carregado, `providers_status` marca fornecedores como `pending`.
  Isso não é falha: a camada ao vivo só considera um fornecedor com problema quando ele não vem
  `ok` em nenhum dos 4 minutos.
- Códigos de linha: os mesmos do subsídio e do Jaé, com zeros à esquerda (`006`). O Sistema Rio vem
  sem o "R" que o Jaé usa (`804`). BRT e VLT também aparecem (`10`, `VLT-Linha 1`). Linhas especiais
  (`LECD126`, `SP324`, `SVB901`) não trouxeram nenhum veículo no teste; não deu para saber se não
  estavam rodando ou se usam outro código.

**De onde foi testada**

| Origem | Resultado |
|---|---|
| Computador do gabinete (01/12/2026) | ✅ 200, JSON, sem bloqueio |
| GitHub Actions (servidor da Amazon nos EUA) | ✅ 500 posições na 1ª página em 0,8 s; todos os fornecedores "ok". Fluxo **Sondar site da SMTR**, execução 46729369230, rodado na branch `landing-diario-do-rio` |
| Cloudflare (Worker ou Pages Function) | **não testado**: exige acesso à conta da Cloudflare, que o Claude não tem. Teste para o administrador logo abaixo |

Teste para o administrador da Cloudflare: Workers & Pages → Create → Worker ("Hello World") →
Edit code, colar o código abaixo, Deploy e abrir o endereço do Worker. Ele devolve só contagens,
nenhuma posição. Depois do teste, o Worker pode ser apagado.

```js
export default {
  async fetch() {
    const minuto = new Date(Date.now() - 60_000).toISOString().slice(0, 16) + ":00Z";
    const url =
      "https://its.mobilidade.rio/v1/geolocalizacao/veiculos?limit=500&minuto_utc=" + minuto;
    const inicio = Date.now();
    try {
      const resposta = await fetch(url);
      const dados = await resposta.json();
      return Response.json({
        status: resposta.status,
        milissegundos: Date.now() - inicio,
        posicoes: dados.data?.length ?? 0,
        fornecedores: dados.providers_status,
      });
    } catch (erro) {
      return Response.json({ erro: String(erro) }, { status: 502 });
    }
  },
};
```

Lista completa do que existe no data lake (211 tabelas, com colunas e se a conta do robô consegue
ler): [INVENTARIO-BIGQUERY.md](INVENTARIO-BIGQUERY.md), retrato de 01/12/2026.

## Tabelas do data lake para a landing (inventário de 25/11/2026, ainda não usadas)

Saem da auditoria do fluxo **Explorar data lake** (execução de 25/11/2026), que tenta abrir cada
tabela de `rj-smtr` e `datario` com a conta do robô. A escolha de cada uma está em
[METODOLOGIA-LANDING.md](METODOLOGIA-LANDING.md).

| Para quê | Tabela | Observação |
|---|---|---|
| Partidas e km planejados | `rj-smtr.planejamento.servico_planejado_faixa_horaria` | por dia, linha, sentido e faixa horária |
| Cada partida planejada | `rj-smtr.planejamento.viagem_planejada_dia` | com o horário de saída |
| Ordem de serviço | `rj-smtr.gtfs.ordem_servico` | início e fim da operação, partidas e extensão por sentido, por tipo de dia |
| Intervalos planejados | `rj-smtr.gtfs.frequencies`, `trips`, `calendar`, `calendar_dates` | intervalo em segundos por faixa |
| Pontos, itinerário e km | `rj-smtr.gtfs.stops`, `stop_times`, `shapes_geom`, `rj-smtr.planejamento.extensao_shape` | `stop_times` tem 19 GB sem filtro: filtrar sempre pela versão do GTFS (`feed_start_date`) |
| Tarifa | `rj-smtr.planejamento.tarifa_publica`, `rj-smtr.gtfs.fare_attributes` | valor, vigência e legislação |
| Viagens realizadas | `rj-smtr.projeto_subsidio_sppo.viagem_completa`, `rj-smtr.subsidio.viagem_classificada` | saída e chegada de cada viagem. `viagem_classificada` também tem a coluna `placa`, que **nunca** é selecionada |
| Ar-condicionado por viagem | `rj-smtr.dashboard_subsidio_sppo.viagens_remuneradas` (coluna `tipo_viagem`) | já lida pelo robô; exemplo de valor: "Licenciado com ar e não autuado" |
| Ar-condicionado por veículo | `rj-smtr.cadastro.veiculo_licenciamento_dia` (`indicador_ar_condicionado`) | tem placa: só em consulta que agregue por linha dentro do BigQuery |
| Temperatura dentro do ônibus | `rj-smtr.subsidio.viagem_regularidade_temperatura`, `rj-smtr.monitoramento.veiculo_regularidade_temperatura_dia` | a coluna `indicadores` ainda não foi estudada |
| GPS histórico | `rj-smtr.br_rj_riodejaneiro_veiculos.gps_sppo` (13,9 bilhões de linhas), `rj-smtr.monitoramento.gps_onibus_*` e `gps_15_minutos_*` | a simulação de leitura da tabela inteira foi recusada; falta simular com filtro por `data`. `view_gps_onibus` dá 403 |
| Reclamações | `rj-smtr.monitoramento.sppo_reclamacao` | data, categoria e linha (o número do protocolo não seria lido) |

## Camada por veículo (`dados-sensiveis/frota/`, versionada)

Consultas em `pipeline/src/painel/consultas_internas/`. Leem placa e permissão dos veículos de
transporte público no data lake oficial da SMTR. **Decisão do gabinete (01/12/2026, reforçada em
17/12/2026):** são dados públicos oficiais de transporte público, por isso `dados-sensiveis/frota/`
fica **versionada no Git** (o nome da pasta ficou) e o build a copia como está para o site
publicado (`dados/interno/`, aba `/frota/`), com placa e permissão. A ficha do carro do mapa
(`veiculos.json`, "Ficha do carro" abaixo) descarta esses dois campos. Nenhum CPF, cartão, cliente
ou outro dado de pessoa entra nesta camada (ver `CLAUDE.md`).

**`dados-sensiveis/etapa-1b/` é diferente:** é o dossiê numérico interno da Etapa 1B
(`python -m painel dossie`), material de trabalho da equipe para a imprensa. Essa subpasta está no
`.gitignore` e nunca vai para o GitHub nem para o site (detalhes em `docs/OPERACAO.md`).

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
  As **penalidades** por faixa horária (POF abaixo de 60%) não estão em reais nas tabelas públicas: o painel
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

### GTFS no BigQuery x ZIP da SMTR (verificado em 08/12/2026)

O acesso ao BigQuery funciona neste computador (credencial do `gcloud` e `GCP_PROJECT=painel-transporte-rio`).
Resultado: o `rj-smtr.gtfs.feed_info` tem versões até `feed_start_date = 2026-12-05` (`feed_version`
2026-12-07 15:55); o ZIP público traz `feed_start_date` 2024-01-01 (cadastro bem mais velho). Usando o BigQuery,
as linhas do painel **sem traçado caíram de 29 para 5** (901, 915, SN805, SP324, SVB901) e 527 linhas ganharam
traçado.

`painel preparar-mapa` agora escolhe sozinho (`mapa.escolher_gtfs`): se `GCP_PROJECT` está definido e o
`feed_start_date` mais novo do BigQuery é maior que o do ZIP, monta um GTFS a partir de `routes`, `trips`,
`shapes`, `stops`, `stop_times` e `feed_info`, **sempre com `WHERE feed_start_date = @feed`** (coluna de partição;
~140 MB lidos por geração, dentro do limite de custo do `ClienteBigQuery`). Se falhar ou não houver credencial,
mantém o ZIP e diz o motivo no registro. `--so-zip` força o ZIP.

**Publicação (09/12/2026):** o fluxo `publicar.yml` agora entra no Google Cloud pela federação de identidade
antes do build, então `painel preparar-mapa` roda com o BigQuery e os arquivos do mapa vão direto ao
`wrangler pages deploy`, sem passar pelo Git. Na `main`, se o BigQuery não for usado o build falha (ver
`docs/OPERACAO.md`, "Mapa ao vivo: de onde vem o GTFS").

### Histórico de GPS no BigQuery (verificado em 08/12/2026)

`rj-smtr.monitoramento.gps_15_minutos_*` está **parado** (SPPO até 08/2026, Conecta até 04/2026, Cittati até
03/2026): não serve. As tabelas vivas são `gps_onibus_conecta`, `gps_onibus_zirix`,
`gps_v2_onibus_conecta_sistema_rio` e `gps_v2_onibus_maxtrack` (partição `data`; ~0,5 GB por dia). Elas trazem
`id_veiculo` (identifica o veículo: nunca sair do robô), `status` e posição.

### Fonte `gps_frota_5min` (frota por linha, hora e dia; criada em 09/12/2026)

| Item | Valor |
|---|---|
| Tabela | `rj-smtr.monitoramento.gps_onibus_conecta` (partição `data`; só colunas `data`, `datetime_gps`, `id_veiculo`, `servico`, `status`) |
| Por que não a `gps_onibus_zirix` | traz os mesmos veículos (3.758 de ~3.800 em comum): somar duplicaria |
| Consulta | `consultas/gps_frota_5min.sql`: veículos distintos "Em operação" por janela de 5 minutos, resumidos em mediana, mínimo e máximo por (dia, hora, linha) |
| Atualização | diária e incremental: só o dia novo e o último já guardado (`janela_revisao_dias=1`), cerca de 0,42 GB por dia |
| Carga inicial | 13/10 a 08/12/2026 = 19,82 GB lidos, 56 dias gravados (26/10 retido: a SMTR classificou o dia quase todo como "Operando fora trajeto") |
| Tamanho no Git | ~1,3 MB para as 8 semanas (só contagens, sem veículo nem posição) |
| Uso | `painel.frota.habitual` -> `habitual` no arquivo de cada linha do mapa; regra do alerta em `docs/METODOLOGIA-MAPA.md` |

### Fonte `endereços` do mapa (Casa e Trabalho; rodada de 10/12/2026)

| Item | Detalhe |
|---|---|
| Rota | `/api/enderecos?q=...` (`functions/_lib/enderecos.js`) |
| 1ª fonte | Prefeitura do Rio / IPP: `pgeo3.rio.rj.gov.br/arcgis/rest/services/Geocode/Geocode_composto_SIURB` e `Geocode_Logradouros_WGS84` (`findAddressCandidates`, `outSR=4326`) |
| CEP | `Geocode_CEP` (mesmo servidor) e ViaCEP (`viacep.com.br/ws/<cep>/json`, só o logradouro) |
| Reserva | Photon (`photon.komoot.io`) e Nominatim, dentro da caixa do Rio |
| Privacidade | só o texto digitado sai; resposta guardada 1 dia por texto normalizado; nada por pessoa |
| Paralelismo e prazos (11/12/2026) | IPP e Photon são consultados ao mesmo tempo; prazos: IPP 2 s, CEP/ViaCEP 1,5 s, reserva 2 s; resultado do IPP com número da porta vence; Nominatim só se tudo vier vazio |
| Cache | borda (`caches.default`, 1 dia) e `Cache-Control: public, max-age=300, s-maxage=86400, stale-while-revalidate=3600`; cabeçalho `X-Cache-Enderecos` |
| Sugestões locais | `site/public/dados/mapa/logradouros.json`, gerado no build por `site/scripts/gerar-indice-logradouros.mjs` a partir dos pontos de parada (nomes de rua, sem número da porta) |
| Precisão | `numero` (número da porta), `rua` (só o logradouro) ou `aproximado` (OSM); aparece escrito na lista |

### Ficha do carro (cartão "O carro" do ônibus; rodada de 10/12/2026)

| Item | Detalhe |
|---|---|
| Arquivo | `site/public/dados/vivo/veiculos.json`, gerado no build por `site/scripts/gerar-fichas-veiculos.mjs` |
| Origem | `rj-smtr.cadastro.veiculo_licenciamento_dia` (SMTR), via `dados-sensiveis/frota/frota.json` do robô "Dados internos" |
| Campos usados | id do carro, ano, carroceria, chassi, tecnologia, combustível, ar-condicionado, elevador, data da última vistoria |
| Descartado | placa, permissão e qualquer outro campo; o arquivo público não tem dado de pessoa nem de empresa |
| Não existe no cadastro | lugares (sentados/em pé), USB, Wi-Fi: não aparecem |
| Limite | o cadastro tem a data do robô (aparece no cartão); sem o arquivo de origem, o cartão diz "sem ficha" |

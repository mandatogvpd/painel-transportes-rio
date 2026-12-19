# Painel de Transportes do Rio

Painel público do **Gabinete do Vereador Pedro Duarte** com os dados abertos da Prefeitura do Rio
sobre ônibus, BRT e vans: a nota de qualidade de cada linha (IQT), onde e quando as pessoas
embarcam (Jaé), quanto a Prefeitura paga a cada linha (subsídio) e o que a fiscalização encontrou.

Tudo vem direto das fontes oficiais, é conferido por um robô e fica guardado com histórico
completo neste repositório.

**Tipo:** site + automação de dados · **Responsável:** equipe legislativa do Gabinete do Vereador Pedro Duarte.

## Como funciona

```
Fontes oficiais                     Robô (GitHub Actions, todo dia)            Site (Cloudflare Pages)
─────────────────                   ─────────────────────────────              ───────────────────────
Data lake da Prefeitura (BigQuery) ─┐  busca o que há de novo                   abas com menu, mapas,
Relatórios do IQT da SMTR (PDF) ────┼─ confere formato e volume  ─► dados/ ─►   tabelas com filtros,
                                    │  grava um arquivo por dia                 glossário e "sobre os dados"
                                    └─ avisa a equipe se algo sair do normal
```

| Pasta | O que tem |
|---|---|
| `pipeline/` | O robô de dados (Python): consultas, conferências, leitura dos PDFs do IQT |
| `dados/` | O histórico de dados (gerado pelo robô; não editar à mão) |
| `site/` | O site (Astro): a página inicial "Como está a sua linha?" e o painel completo em `/painel/` |
| `functions/` | A camada ao vivo do site ("ônibus agora"), que consulta o GPS da Prefeitura com cache |
| `.github/workflows/` | As rotinas automáticas: verificação, atualização diária, IQT, arquivo mensal |
| `infra/` | Configuração do acesso ao Google Cloud e o coletor do IQT (computador do gabinete) |
| `docs/` | Documentação: arquitetura, fontes, operação |

## Rotinas automáticas

| Fluxo | Quando roda | O que faz |
|---|---|---|
| **Verificar** | a cada mudança no código | testes do robô e build do site |
| **Atualizar dados** | todo dia às 6h23 (Brasília) | busca dados novos no data lake e grava em `dados/` |
| **IQT** | toda segunda e quando um PDF é enviado | baixa e lê os relatórios trimestrais do IQT |
| **Testar acesso** | à mão | mostra quais tabelas abrem e quanto custa ler cada uma |
| **Arquivar histórico** | todo dia 2 | guarda uma cópia completa dos dados como *release* |

Quando algo dá errado, o robô abre um aviso (issue com o rótulo `robo`) explicando o que fazer.

## Rodar no computador

Precisa de [uv](https://docs.astral.sh/uv/) e Node 22.

```bash
uv sync --project pipeline                 # instala o robô
uv run --project pipeline pytest            # testes (rodar de dentro de pipeline/)
bash scripts/construir-site.sh             # gera o site em site/dist
npm --prefix site run testar               # testes da landing e da camada ao vivo
npm --prefix site run dev                  # site em http://localhost:4321 (sem o "ônibus agora")
npx --yes wrangler@4.168.0 pages dev site/dist --port 8788 --ip 127.0.0.1
                                           # site pronto + "ônibus agora" em http://localhost:8788
```

Para buscar dados no computador é preciso estar logado no Google Cloud
(`gcloud auth application-default login`) e definir `GCP_PROJECT`.

## Dados e acessos

- **Fontes:** data lake da Prefeitura do Rio (BigQuery, projetos `rj-smtr` e `datario`) e relatórios
  trimestrais do IQT da SMTR (PDF). Lista completa em [docs/FONTES.md](docs/FONTES.md).
- **Acesso do robô:** feito por federação de identidade entre o GitHub e o Google Cloud, sem senha
  ou chave guardada. Só o fluxo deste repositório, na `main`, consegue entrar, e só com permissão
  de consulta. Passo a passo em [docs/CONFIGURAR-GOOGLE-CLOUD.md](docs/CONFIGURAR-GOOGLE-CLOUD.md).
- **Privacidade:** o site público usa só dados agregados; nenhuma consulta dele lê placa, CPF,
  cartão ou viagem individual. A camada de uso interno (`consultas_internas/`, por veículo) é
  separada e nunca entra no site publicado (ver `CLAUDE.md`).

## Publicação

- **Build:** `bash scripts/construir-site.sh`
- **Saída:** `site/dist`
- **Endereço:** <https://mapatransportes.com> (domínio próprio ligado ao projeto na Cloudflare Pages; o `publicar.json`, padrão do
  Mandato GVPD, segue com o nome `painel-transportes-rio`, e o endereço antigo `painel-transportes-rio.pages.dev` continua funcionando).
- **Situação:** publicado em 01/12/2026, com aprovação do gabinete. Cada commit na `main`
  (inclusive os do robô de dados) atualiza o site. Acompanhe em **Actions**, no fluxo
  "Publicar na Cloudflare Pages".
- **O que não vai ao ar:** a camada de uso interno (`dados-sensiveis/`, aba Frota) não entra no
  site: o build do GitHub não a copia. Para parar de publicar, apague o `publicar.json`; o site
  já publicado continua no ar até ser removido no painel da Cloudflare.

## Documentação

- [Arquitetura e decisões](docs/ARQUITETURA.md)
- [Fontes de dados](docs/FONTES.md)
- [Inventário do data lake no BigQuery](docs/INVENTARIO-BIGQUERY.md) (todas as tabelas, 01/12/2026)
- [Metodologia da landing "Como está a sua linha?"](docs/METODOLOGIA-LANDING.md) (rascunho).
  Na branch `landing-diario-do-rio`: dados por linha em `pipeline/src/painel/landing.py`, a
  camada ao vivo ("ônibus agora") em `functions/` e as páginas em `site/src/pages/index.astro`,
  `site/src/pages/linha/` e `site/src/components/landing/`. No site, a explicação para o público
  fica em `/como-calculamos/`.
- [Operação do dia a dia](docs/OPERACAO.md)
- [Configurar o Google Cloud](docs/CONFIGURAR-GOOGLE-CLOUD.md)

## Licença

- **Código:** MIT. Ver [`LICENSE`](LICENSE).
- **Dados tratados e textos do projeto:** CC BY 4.0, com crédito às fontes oficiais da Prefeitura do Rio. Ver
  [`LICENSE-DADOS.md`](LICENSE-DADOS.md).
- As logos (Pedro Duarte, Comissão de Assuntos Urbanos, Diário do Rio) e as fontes tipográficas não entram nessas
  licenças.

## Histórico de decisões

- **2026-11-25:** painel próprio, lendo direto das fontes oficiais (e não dos arquivos de outro
  painel), para controlar a qualidade, a visualização e o histórico completo dos dados.
- **2026-11-25:** escopo inicial só em transportes (ônibus, BRT e vans); outros temas viram
  painéis separados.
- **2026-11-25:** visual com a identidade do mandato (Poppins, azul-marinho e azul, ciano só em detalhes).
- **2026-11-25:** dados em arquivos Parquet diários e determinísticos no próprio repositório,
  para que reprocessar o mesmo dado nunca gere diferença falsa e nada se perca.
- **2026-12-01:** o repositório continua público ("estamos utilizando dados públicos"). Os
  arquivos da camada interna (`dados-sensiveis/frota/`) ficam no repositório, mas não no site.
- **2026-12-01:** parceria com o Diário do Rio: landing "Como está a sua linha?" em
  desenvolvimento na branch `landing-diario-do-rio`. Como cada envio para a `main` publica o site,
  o merge só acontece com aprovação explícita do gabinete.
- **2026-12-01:** a landing assume o endereço principal (`/`) e a visão geral do painel passa para
  `/painel/` (as demais abas mantêm o endereço). Cada linha ganha página própria
  (`/linha/<código>/`) com imagem de compartilhamento. A logo do Gabinete segue o brandbook; o
  resto do site mantém a identidade do painel.
- **2026-12-01:** formulário de contatos (Fase 3): só captação, sem envio de e-mails; e-mail
  opcional; contato para pedidos sobre os dados (LGPD): `equipemob.pd2026@gmail.com`, a confirmar
  pela assessoria jurídica.
- **2026-12-04:** o formulário de contatos pede Nome e WhatsApp (obrigatórios) e e-mail (opcional), guarda
  data/hora, origem e a linha vista, e pode enviar para uma planilha do Google Sheets além do banco D1 (como ligar:
  `docs/OPERACAO.md`); o e-mail de exclusão saiu do texto do site. Também: relatório executivo sem páginas em
  branco e com margens menores, entrada suave dos `<h2>` no celular e coluna do site 30% mais larga em 1920.
- **2026-12-03:** o relatório executivo segue a Nota Técnica do gabinete (capa azul, fontes Archivo e
  Source Sans 3, A4 com cabeçalho e rodapé). A logo do Diário do Rio chegou: fica numa placa branca no
  rodapé do site e no cartão de compartilhar, que ganhou, sem mudar a estrutura, as cores e fontes do
  relatório (detalhes em `docs/OPERACAO.md`).
- **2026-12-03:** o site inteiro (landing e painel) passa a seguir a identidade das Notas Técnicas, com
  mudanças sutis e sem mexer na estrutura: Source Sans 3 no texto e Archivo condensada em caixa alta nos
  títulos e números grandes (a Poppins sai), azul `#005A91`, ciano `#00BCE8` nos fios e amarelo só sobre
  fundo azul. As imagens que aparecem ao mandar o link no WhatsApp seguem o cartão de compartilhar, e o
  painel ganhou a sua (`/painel.png`). A decisão de 25/11 sobre a Poppins fica como histórico.
- **2026-12-03:** rodada "menos azul" na landing e no painel, sem perder a identidade: títulos das seções e
  "Visão geral" em amarelo no modo escuro (âmbar no claro, para ter contraste), e os ícones do menu, da busca e da
  visão geral na mesma lógica; a lateral e o "Como funciona" do painel ficam nas cores de antes; o nome do painel
  na barra do topo volta a ser exibido como antes (Poppins); os botões "Compartilhar" e "Relatório executivo"
  ficam brancos e só mudam de cor ao passar o mouse (amarelo e azul forte, com animação e sem anel); no painel
  escuro, os dois botões do cartão de abertura continuam brancos e ficam amarelos ao passar o mouse; as barras
  do gráfico de embarques ficam ciano no escuro; os dois cartões finais da landing viram vidro azul translúcido,
  com degradê lento e Border Glow (a borda acende perto do cursor). Toda animação respeita "reduzir movimento"
  (detalhes em `docs/OPERACAO.md`).
- **2026-12-03:** acabamento da landing e do painel, também sem mexer na estrutura: o hover dos cartões
  "Critério" e das listas dos rankings ficou mais suave, com um Border Glow bem sutil; a logo do Diário do Rio
  no rodapé é um link para o site do jornal; os dois cartões finais ficaram um pouco mais translúcidos (o contraste
  do texto foi medido de novo); no celular, o rodapé ficou bem menor, os cartões "Critério" começam recolhidos (na
  página inicial e na da linha) e o painel não mostra o campo de busca na barra do topo; na página da linha, a frase
  das faixas com pouco serviço virou "Em 1 de cada 14 períodos do dia (32 de 448), a linha rodou 60% ou menos do
  previsto…" (a mesma conta, em palavras mais simples) e "As melhores e as piores linhas" passou a entrar com
  transição ao rolar a página (detalhes em `docs/OPERACAO.md`).
- **2026-12-04:** na página da linha, o "Tempo entre um ônibus e outro" ganhou a troca "Manhã | Tarde": a manhã
  segue das 6h às 8h59 e a tarde vai das 15h às 17h59, porque a Prefeitura planeja o dia em blocos de 3 horas e só
  informa o intervalo programado por bloco (não dá para cortar das 16h às 20h sem estimar). A tarde também entra no
  relatório executivo, no cartão de compartilhar e no texto do WhatsApp; o ranking e o resumo da cidade continuam
  só com a manhã (regras em `docs/METODOLOGIA-LANDING.md`, item 3).

# Product

<!-- impeccable:product-schema 1 -->

Registro do produto para o Impeccable (ferramenta de design). Os títulos das seções ficam em inglês
porque a ferramenta os lê; o conteúdo segue as regras do `CLAUDE.md`, que prevalece em caso de
conflito.

## Platform

web

## Users

Público-alvo: o **usuário recorrente** (decisão do gabinete em 17/12/2026, no lugar dos "dois públicos
com peso igual" de 02/12/2026). É quem pega as mesmas 2 ou 3 linhas, no mesmo ponto, de 3 a 5 vezes
por semana, quer entender o transporte do dia a dia e está insatisfeito com o sistema. Já sabe o
caminho; quer saber se o ônibus vem, se a linha cumpre o planejado e se tem ar-condicionado. Entra pela
landing (`/`), pelo mapa ao vivo (`/mapa/`) e pelo cartão da linha (`/linha/<código>/`).

Equipe do gabinete, imprensa e pesquisadores continuam usando o painel completo (`/painel/` e as abas)
para fiscalizar, mas o desenho das telas parte do usuário recorrente.

## Product Purpose

Site público do Gabinete do Vereador Pedro Duarte com os dados abertos da Prefeitura do Rio sobre
ônibus, BRT e vans: nota de qualidade de cada linha (IQT), embarques (Jaé), subsídio pago,
fiscalização, quilometragem rodada, intervalo entre ônibus, ar-condicionado e ônibus agora (GPS).

Sucesso (decisão de 02/12/2026):

- a pessoa acha a própria linha e entende em segundos se ela está boa ou ruim;
- a pessoa compartilha o cartão ou a imagem da linha nas redes e no WhatsApp;
- o painel completo serve de ferramenta para fiscalizar e cobrar a Prefeitura.

Deixar contato (formulário da Fase 3) não foi marcado como critério de sucesso.

## Positioning

Todo número vem das fontes oficiais da Prefeitura (data lake da SMTR no BigQuery, relatórios do
IQT, API de GPS), é conferido por um robô diário e fica guardado com histórico completo num
repositório. Cada indicador traz critério, período e amostra mínima, e sem dado o site diz "em
construção" ou "sem dado". Estimativas (tempo de chegada, lotação) são permitidas desde 17/12/2026,
sempre rotuladas como estimativa e com o método explicado.

## Operating Context

- Endereços (17/12/2026): `/` (landing "Como está a sua linha?"; `/inicio/` redireciona para cá), `/mapa/`
  (mapa ao vivo), `/nossa-missao/`, `/linha/<código>/` (cartão de cada linha, com
  imagem de compartilhamento `/linha/<código>.png` gerada no build com a data do dado), `/linhas/`
  (lista), `/como-calculamos/` (regras) e `/painel/` com as abas do painel completo.
- Parceria com o Diário do Rio na landing (logo do jornal no rodapé do site e no cartão de compartilhar,
  recebida em 03/12/2026).
- Robô diário (GitHub Actions) atualiza `dados/`; cada envio para a `main` publica o site na
  Cloudflare Pages. A landing é desenvolvida na branch `landing-diario-do-rio` e só entra na
  `main` com aprovação explícita do gabinete.
- "Ônibus agora" passa pela função `/api/agora`, com cache; o navegador nunca chama a API da
  Prefeitura direto.

## Capabilities and Constraints

- Stack: Astro 7 com ilhas React; CSS próprio (`site/src/styles/global.css` e `landing.css`);
  robô em Python. Sem dependências pesadas novas sem necessidade.
- Nunca inventar ou digitar números; nenhum número de exemplo nas telas. Estimativa só com rótulo
  claro de estimativa e método documentado.
- Só transporte público (ônibus, BRT, vans, metrô, VLT).
- Serviço de informação: nada de pedido de voto, menção a candidatura ou pesquisa eleitoral.
  Textos são rascunho até revisão do gabinete; textos e política de privacidade passam pela
  assessoria jurídica.
- Formulário de contatos (Fase 3): só captação, sem envio de e-mails; dados de contato nunca
  entram no Git, em registros ou em exemplos (LGPD).
- Termos: dado medido é "intervalo entre partidas registradas" e "embarques"; "tempo de espera" e
  "lotação" só aparecem como estimativa rotulada (decisão de 17/12/2026).

## Brand Commitments

- Marca do site: "No Ponto Rio" (nome oficial desde 23/12/2026; logo provisória até o arquivo da Comunicação).
- Identidade do Gabinete do Vereador Pedro Duarte conforme o `CLAUDE.md` (seção Visual). A identidade
  2027 (logo "PEDRO DUARTE / O VEREADOR DA CIDADE", Tusker Grotesk nos títulos em caixa alta, GC Arturm
  no texto) entra quando os arquivos oficiais chegarem; até lá, logo pelo componente
  `site/src/components/marca/Logo.astro`.
- Padrões visuais do painel em `WEBSITE-REFERENCIAS.md` e `COMPONENTES-REFERENCIAS.md`.
- Voz: português do Brasil, linguagem simples, sem jargão nem sigla na primeira dobra.

## Evidence on Hand

- Dados reais gerados pelo robô em `dados/historico/` e, no build, em `site/public/dados/`.
- Metodologia em `docs/METODOLOGIA-LANDING.md`; fontes em `docs/FONTES.md`.
- Vídeos do mapa 3D isométrico do Rio (claro e escuro) em `site/src/raw-assets/` (fora do Git),
  convertidos em quadros WebP em `site/public/frames/` para o topo da landing (ver
  `docs/OPERACAO.md`).
- Não existem: depoimentos, números de audiência. Não fabricar.

## Product Principles

1. Dado oficial ou nada: nenhum número sem fonte, critério e período.
2. Entender em segundos: a resposta sobre a linha vem primeiro; o detalhe para quem fiscaliza vem
   logo atrás.
3. Para o usuário recorrente: a tela parte de quem pega a mesma linha todo dia; o painel completo
   continua servindo quem fiscaliza.
4. Compartilhável: cada linha tem endereço e imagem próprios, com a data do dado.
5. Informação, não campanha.

## Accessibility & Inclusion

- Contraste mínimo WCAG AA; o ciano não é usado em texto sobre branco.
- Cor com significado sempre acompanhada de ícone ou texto.
- Respeitar "reduzir movimento"; leitores de tela ouvem o valor final, não a contagem animada.
- Sem JavaScript, a busca cai na lista de todas as linhas.

# Auditoria dos dados, 30/11/2026

Conferência feita depois de trazer os dados do robô (execução de 30/11, 10h43) e o relatório do IQT
do 3T/2026. A ideia: **recalcular os números do site direto do histórico** (`dados/historico/`),
sem usar o código do painel, e comparar com o que o site carrega (`site/public/dados/`). O IQT foi
comparado linha a linha com o PDF da SMTR.

Não foi executada nenhuma consulta no BigQuery: o que se confere aqui é se o site mostra
exatamente o que está no histórico e se o histórico está íntegro. A conferência contra a fonte
(BigQuery e Power BI) continua sendo a da lista `CONFERENCIA.md`.

## 1. Frescor das fontes

| Fonte | Último dado | Atraso | Observação |
|---|---|---|---|
| Embarques, mapa, gratuidade, receita (Jaé) | 29/11/2026 | 1 dia | normal |
| Autuações | 28/11/2026 | 2 dias | normal |
| Subsídio (operação e valor) | 22/11/2026 | 8 dias | apuração quinzenal |
| Viagens | 23/11/2026 | 7 dias | atraso da fonte |
| Lacres, bairros, cadastros | retrato de 25 a 30/11 | — | só gera arquivo novo quando o conteúdo muda |

Dias sem arquivo no histórico: 25/10/2026 (Jaé, todas as fontes de embarque); 14, 15 e 16/11/2026
(subsídio valor e viagens); 46 dias de receita (39 em jul/ago 2025); 41 dias de autuação (sem
arquivo no histórico). Já eram conhecidos e estão em `CONFERENCIA.md` (Apêndice B).

Volumes recentes (embarques por dia): sem dia fora do padrão que o calendário não explique. 20/11
(feriado da Consciência Negra) caiu para 1,69 milhão, nível de fim de semana. Por isso 27/11
parece alto quando comparado com a semana anterior (e 09/11, com a semana do feriado de 02/11).

## 2. IQT do 3T/2026 contra o PDF da SMTR

- 454 serviços no PDF e 454 no histórico: mesmos serviços, mesmo consórcio, mesmo km planejado e
  os 7 indicadores (IA, IFPA, IMF, IR, ID, IAC, ISU) iguais; os 9 "N.A." do IR também.
- O IQT de cada serviço é a média dos indicadores disponíveis (tolerância de arredondamento 0,011).
- Consórcios (4) e sociedades consorciadas (25): iguais às tabelas 1 e 2 do relatório. O IQT dos
  consórcios, recalculado pela média dos serviços ponderada pelo km, dá o valor publicado (a
  diferença é só arredondamento).
- Estatísticas do texto do relatório: máximo 0,98, mínimo 0,29, média 0,82. No histórico: 0,98,
  0,29 e 0,818.
- O que o site carrega (`iqt/servicos.json`): 454 linhas do 2026T3, sem nenhuma diferença do
  histórico. Na primeira conferência, 17 serviços estavam sem empresa (item 3 da seção 5); foi
  corrigido no mesmo dia.
- Trimestres anteriores: releitura dos PDFs deu "igual" ao que já estava gravado.

## 3. Site contra o histórico

| Arquivo do site | Linhas comparadas | Resultado |
|---|---|---|
| `demanda/mensal` (mês × modo, 26 meses) | 120 | iguais |
| `demanda/horas` (28 dias) | 118 | iguais |
| `demanda/linhas` (28 dias) | 939 | iguais (depois da correção do item 2; antes, 2 linhas duplicadas) |
| `mapa/hexagonos` (28 dias) | 4.203 | iguais (tolerância do arredondamento a 1 casa) |
| `gratuidade/recente_modo` | 34 | iguais |
| `receita/mensal` | 26 | iguais |
| `receita/consorcio` | 14 | iguais |
| `subsidio/mensal_valor` | 26 | iguais |
| `subsidio/mensal_operacao` | 104 | iguais |
| `viagens/mensal` | 8 | iguais |
| `fiscalizacao/autuacoes_mensal` | 60 de 113 (meses sem arquivo excluído) | iguais |

No mapa: soma dos hexágonos 2.661.627 embarques/dia; resumo diário (inclui o que ficou de fora
pela regra de 10 embarques) 2.663.999; demanda total (todas as validações por linha e hora)
2.850.470. A diferença de cerca de 6,6% para a demanda é esperada: o mapa só tem as validações que
trazem posição (hexágono).

## 4. Integridade do histórico (desde 01/09/2026)

Nas 10 fontes diárias: nenhuma chave duplicada, nenhum valor negativo e nenhum campo obrigatório
vazio, exceto a coluna `modo` dos arquivos de autuação antigos (item 5).

## 5. O que a auditoria encontrou (para decisão do gabinete)

1. **Autuações: 30 dias ficam fora do site** porque o arquivo do dia não tem a coluna `modo`
   (92 autos de 21.074, 0,44%). 26 deles estão dentro da janela de 365 dias da Fiscalização.
   Para incluí-los é preciso reler esses dias na fonte.
2. **Demanda por linha: duas linhas apareciam duas vezes** (corrigido em 30/11/2026). O cadastro
   escrevia o nome de formas diferentes: o 946 ("Engenho Da Rainha" e "Engenho da Rainha") e o
   LECD151 (com e sem "(via Túnel Santa Bárbara)(Circular)"). O site passou a usar o nome mais
   recente de cada serviço, nas tabelas de Demanda, Receita e nas linhas do mapa. Depois da
   correção, a tabela da Demanda confere nas 939 linhas e a soma segue igual (79.813.164).
3. **IQT: 17 serviços do 3T/2026 sem empresa** (corrigido em 30/11/2026). Doze não tinham registro
   no cadastro de operadoras e cinco só apontavam para a "CBD Bilhete Digital", que não opera
   ônibus. O site agora usa, nesses casos, a empresa que recebeu pelas passagens da linha no
   trimestre (tabela de receita do Jaé, empresas com pelo menos 5% das transações), marcada com †.
   No 3T/2026, os 454 serviços têm empresa: 437 pelo cadastro e 17 pela receita. Nos trimestres
   anteriores ainda ficam sem empresa de 1 a 14 serviços por trimestre.
4. Os 3 pontos já registrados em `CONFERENCIA.md` continuam valendo (lacres contados por linha de
   auto, "abaixo de 60%" como `<= 60`, autos sem linha).

## Como repetir

Esta auditoria foi feita com scripts avulsos (não estão no repositório) que leem os parquet de
`dados/historico/` e os JSON de `site/public/dados/` e comparam os dois, e que releem o PDF do IQT
com um leitor independente do usado pelo robô. Para repetir, rode `preparar-site` antes, para os
JSON estarem na mesma data do histórico. Se o gabinete quiser, o script pode virar parte do
projeto.

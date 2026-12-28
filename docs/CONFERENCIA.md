# Lista de conferência dos dados do painel

Para refazer, fora do painel, **cada número do site** e ver se bate. O documento segue a ordem do
menu: **menu → aba → seção → cartão, gráfico ou tabela**. Para cada item há três coisas:

- **Onde ver:** o caminho no site.
- **Conta:** como o número é calculado.
- **Como reproduzir:**
  - uma **consulta pronta para o BigQuery**, quando o dado vem do data lake da Prefeitura;
  - ou o **passo a passo no Excel**, quando o dado vem dos PDFs do IQT.

Marque cada item (`[x]`) quando conferir. Situação dos arquivos do site em 26/11/2026.

---

## 0. Antes de começar

### 0.1 Como rodar uma consulta no BigQuery

1. Entre no [console do BigQuery](https://console.cloud.google.com/bigquery) com uma conta Google
   que tenha um projeto do Google Cloud. O projeto do painel serve.
2. Clique em **+** (nova consulta), cole a consulta inteira e clique em **Executar**.
3. O resultado aparece embaixo. Em **Salvar resultados**, dá para baixar em CSV ou mandar para o
   Google Planilhas.

**Custo:** o BigQuery cobra pelo volume lido. As consultas leem só o período necessário e custam
centavos; as que leem o histórico inteiro (mês a mês desde out/2024) leem mais. Antes de
executar, o canto direito do editor mostra quanto a consulta vai ler.

### 0.2 As datas no começo de cada consulta

Cada consulta começa com linhas `DECLARE`, que definem o período:

```sql
DECLARE inicio DATE DEFAULT '2026-10-28';
DECLARE fim DATE DEFAULT '2026-11-24';
```

As datas escritas são as dos arquivos do site em 26/11/2026. Quando o robô atualizar o site, o
período muda. **Use sempre o período escrito no texto da própria aba** (ex.: "de 28/10/2026 a
24/11/2026") e troque só essas duas datas.

### 0.3 Por que um número pode não bater exatamente

- **Correções da Prefeitura.** A SMTR corrige dados recentes. O robô relê os últimos dias (10 a
  90, conforme a fonte), mas, se a correção veio depois da última leitura, o BigQuery de hoje
  pode estar um pouco diferente do site.
- **Dias que ficaram fora do site.** Alguns dias foram retidos na conferência automática do robô
  ou gravados num formato antigo. As consultas já excluem esses dias, para dar o mesmo número do
  site. A lista completa está no **Apêndice B**.
- **Arredondamento.** O robô arredonda algumas médias antes de somar; a diferença fica nas casas
  decimais.
- **Último mês incompleto.** Nos gráficos mês a mês, o último mês (nov/26) vai só até o último dia
  com dado.

### 0.4 Termos usados em todo o documento

- **Período recente:** os 28 dias que terminam no último dia guardado da fonte. Hoje é de 28/10 a
  24/11/2026.
- **Média por dia:** soma do período ÷ número de dias **com dado** no período, normalmente 28.
- **Período anterior:** os 28 dias logo antes do período recente.
- **Variação (%)** = (período recente − período anterior) ÷ período anterior × 100.
- **Linha de picos e vales** (barras verticais): liga o topo das barras. "Pico" é a barra mais
  alta; "vale", a mais baixa acima de zero.
- **Rosca:** com muitas categorias, as menores se juntam numa fatia cinza "Outros".
- **Ver dados** abre a tabela com os números do gráfico. **Baixar CSV** salva esses números.

### 0.4.1 Regras antes de publicar uma conta

1. **Limite igual ao da tabela oficial.** A penalidade vale para **menos de** 60% do planejado, e a maior, para **menos
   de** 40%. Quem rodou exatamente 60% não entra; quem rodou exatamente 40% leva a menor. Contar à parte os casos iguais ao limite.
2. **Recorte escrito e aplicado igual nos dois lados.** Se o texto fala de "pico", filtrar dia útil e as faixas de 6h e 15h.
   Conferir: o total tem de ser a média das partes, com peso pelo tamanho de cada uma.
3. **Olhar o dia antes da média.** Listar o plano e o rodado de cada dia. Domingo de eleição, greve, Enem e grandes eventos
   mudam a média. A fonte marcou 04/10 e 25/10/2026 como "Domingo" comum. Dizer no texto quais dias saíram.
4. **O nome do tipo de dia varia** (ex.: "Domingo - Eleição", "Dia Útil - Copa"). Filtro exato exclui esses dias; decidir e anotar.
5. **Período ao lado do número**, também quando texto e tabela usam meses diferentes.
6. **Contagem com corte** ("abaixo de 80%"): escrever o limite por faixa, a unidade (sentido ou linha), o mínimo de dias e o
   que ficou fora. Testar regras vizinhas antes de publicar.
7. **Frota:** dizer a data, com ou sem BRT, e comparar o mesmo mês, porque a idade usa só o ano de fabricação.
8. **Multas:** dizer a data da consulta e se as canceladas entram.
9. **Valor por km:** até 03/01/2026 era R$ 4,08; desde 04/01/2026, R$ 3,06. Usar o valor de cada viagem.
10. **Variação:** calcular com os números inteiros e arredondar só no fim.
11. **Ranking:** se um item ficou fora da lista, dizer qual e por quê.

O robô trata o item 3 em `landing.py` (`dia_de_eleicao`), e os testes travam os itens 1, 3 e 8 no site.

### 0.5 Mapa do menu

| Menu | Aba | Endereço (com o servidor ligado) |
|---|---|---|
| Início | Visão geral | <http://localhost:4321/> |
| Qualidade | Nota das linhas (IQT) | <http://localhost:4321/qualidade/> |
| Qualidade | IQT por consórcio e empresa | <http://localhost:4321/consorcios/> |
| Qualidade | Rankings | <http://localhost:4321/rankings/> |
| Uso | Mapa de calor | <http://localhost:4321/mapa-de-calor/> |
| Uso | Demanda e horários de pico | <http://localhost:4321/demanda/> |
| Uso | Gratuidade e integração | <http://localhost:4321/gratuidade-e-integracao/> |
| Uso | BRT | <http://localhost:4321/brt/> |
| Dinheiro e fiscalização | Subsídio | <http://localhost:4321/subsidio/> |
| Dinheiro e fiscalização | Fiscalização | <http://localhost:4321/fiscalizacao/> |
| Dinheiro e fiscalização | Frota (uso interno) | <http://localhost:4321/frota/>, só no computador do gabinete |
| Entenda os dados | Glossário | <http://localhost:4321/glossario/> |
| Entenda os dados | Sobre os dados | <http://localhost:4321/sobre-os-dados/> |

### 0.6 A base do IQT no Excel (usada nas abas de Qualidade e no Início)

O IQT não está no BigQuery: vem dos PDFs da SMTR (links no **Apêndice A**). A conferência tem dois
passos.

1. **A planilha do site.**
   - Vá em **Qualidade → Nota das linhas (IQT) → Todas as linhas**, escolha o **Trimestre** no
     filtro e clique em **Baixar tabela em CSV**.
   - Abra o arquivo no Excel. As colunas são:

     | Coluna | Conteúdo |
     |---|---|
     | A | trimestre |
     | B | serviço |
     | C | consórcio (só a partir de 2026) |
     | D | empresas (do cadastro da SMTR, não do PDF; ver 2.3) |
     | E | km planejada |
     | F a L | as sete notas: IA, IFPA, IMF, IR, ID, IAC, ISU |
     | M | IQT |
     | N | variação do IQT |

   - "N.A." = sem nota. O Excel ignora esse texto nas médias, como o site.
2. **Conferir a planilha com o PDF.** Escolha umas 10 linhas e compare com a tabela por serviço do
   PDF do mesmo trimestre: km, as sete notas e o IQT. Inclua linhas com nota baixa e com nota alta.
   A coluna D (empresas) não está no PDF; ela é conferida no item 2.3.
   - [ ] Planilha conferida com o PDF.

Com a planilha conferida, as fórmulas de cada item abaixo refazem as contas do site. As fórmulas
estão no formato do Excel em português, com `;` entre os argumentos.

---

## 1. Menu Início → aba Visão geral

### 1.1 Seção "O que dá para ver"
Só atalhos para as outras abas. Nada a conferir.

### 1.2 Seção "Nota das linhas no …" (último trimestre do IQT)

- [ ] **Cartão "serviços de ônibus avaliados pelo IQT"**
  - **Conta:** número de serviços na tabela do PDF do último trimestre.
  - **Como reproduzir:** na planilha do último trimestre (0.6), `=CONT.VALORES(B:B)-1`.
- [ ] **Cartão "⚠ serviços com IQT abaixo de 0,80 (x% do total)"**
  - **Conta:** serviços com IQT menor que 0,80. O percentual é ÷ total de serviços, arredondado.
  - **Como reproduzir:**
    - Quantidade: `=CONT.SE(M:M;"<0,8")`.
    - Percentual: `=ARRED(CONT.SE(M:M;"<0,8")/(CONT.VALORES(B:B)-1)*100;0)`.
- [ ] **Cartões "maior nota entre os consórcios" e "menor nota entre os consórcios"**
  - **Conta:** a maior e a menor nota da tabela "IQT por consórcio" do PDF. A SMTR só publica essa
    tabela desde o 1T/2026.
  - **Como reproduzir:** leia a tabela de IQT por consórcio no PDF do último trimestre e escolha a
    maior e a menor nota.

### 1.3 Seção "Situação dos dados"

- [ ] **Primeira e última data de cada fonte**
  - **Conta:** datas do histórico do robô. Sem conta.
  - **Como reproduzir:** a consulta abaixo mostra até quando cada tabela da Prefeitura tem dado.
    - A última data do site costuma ser 1 dia antes, porque o robô lê o dia anterior.
    - No subsídio, a diferença é maior, porque a apuração é quinzenal.

```sql
SELECT 'passageiro_hora' AS tabela, MIN(data) AS primeira, MAX(data) AS ultima
FROM `rj-smtr.bilhetagem.passageiro_hora` WHERE data >= '2024-10-01'
UNION ALL
SELECT 'passageiro_tile_hora', MIN(data), MAX(data)
FROM `rj-smtr.bilhetagem.passageiro_tile_hora` WHERE data >= '2024-10-01'
UNION ALL
SELECT 'bilhetagem_servico_operador_dia', MIN(data_ordem), MAX(data_ordem)
FROM `rj-smtr.financeiro.bilhetagem_servico_operador_dia` WHERE data_ordem >= '2024-10-01'
UNION ALL
SELECT 'percentual_operacao_faixa_horaria', MIN(data), MAX(data)
FROM `rj-smtr.subsidio.percentual_operacao_faixa_horaria` WHERE data >= '2024-10-01'
UNION ALL
SELECT 'viagens_remuneradas', MIN(data), MAX(data)
FROM `rj-smtr.dashboard_subsidio_sppo.viagens_remuneradas` WHERE data >= '2024-10-01'
UNION ALL
SELECT 'autuacao_disciplinar_historico', MIN(data), MAX(data)
FROM `rj-smtr.monitoramento.autuacao_disciplinar_historico` WHERE data >= '2024-10-01'
UNION ALL
SELECT 'viagem_valida', MIN(data), MAX(data)
FROM `rj-smtr.monitoramento.viagem_valida` WHERE data >= '2024-10-01'
```

---

## 2. Menu Qualidade → aba Nota das linhas (IQT)

Todas as notas vêm dos PDFs. As médias e contagens são **calculadas pelo painel** a partir delas.
Use a planilha do item 0.6.

### 2.1 Cartões do topo (último trimestre)

- [ ] **"IQT médio (média simples)"**
  - **Conta:** soma do IQT ÷ número de serviços com nota, com duas casas. Ao lado vem a diferença
    para o trimestre anterior.
  - **Como reproduzir:**
    - Média: `=ARRED(MÉDIA(M:M);2)`.
    - Diferença: a mesma fórmula na planilha do trimestre anterior, e subtraia uma da outra.
- [ ] **"IQT médio ponderado pela km planejada de cada serviço"**
  - **Conta:** soma de (IQT × km planejada) ÷ soma das km planejadas, só com serviços que têm nota
    e km.
  - **Como reproduzir:** crie duas colunas auxiliares e faça a divisão.
    - Na coluna P: `=SE(E(ÉNÚM(M2);ÉNÚM(E2);E2>0);M2*E2;"")`, copiada para baixo.
    - Na coluna Q: `=SE(E(ÉNÚM(M2);ÉNÚM(E2);E2>0);E2;"")`, copiada para baixo.
    - Resultado: `=ARRED(SOMA(P:P)/SOMA(Q:Q);2)`.
- [ ] **"⚠ serviços abaixo de 0,80 (x% do total)"**
  - **Como reproduzir:** igual ao item 1.2, com `=CONT.SE(M:M;"<0,8")`.
- [ ] **"serviços avaliados no trimestre"**
  - **Como reproduzir:** `=CONT.VALORES(B:B)-1`.

### 2.2 Seção "Panorama no …"

- [ ] **Gráfico "IQT médio por trimestre"**
  - **Conta:** as duas médias do item 2.1 (simples e ponderada), para cada trimestre desde o
    4T/2024.
  - **Como reproduzir:** baixe a planilha de cada trimestre e repita as fórmulas do 2.1. Compare
    com **Ver dados**.
- [ ] **Gráfico "As sete notas: último × primeiro trimestre"** (radar)
  - **Conta:** média simples de cada nota entre todos os serviços, no último trimestre e no
    4T/2024.
  - **Como reproduzir:** nas duas planilhas, `=ARRED(MÉDIA(F:F);2)` para a IA. Repita trocando a
    coluna: G para IFPA, H para IMF, I para IR, J para ID, K para IAC e L para ISU.
- [ ] **Gráfico "Quantos serviços em cada faixa de nota"**
  - **Conta:** serviços do último trimestre contados em faixas de 0,05 de IQT.
    - A primeira faixa começa na menor nota.
    - A última inclui o 1,00 e os valores acima de 1,00.
  - **Como reproduzir:**
    - Uma faixa qualquer, de 0,75 a 0,79, por exemplo: `=CONT.SES(M:M;">=0,75";M:M;"<0,8")`.
    - A última faixa: `=CONT.SE(M:M;">=0,95")`.
- [ ] **Gráfico "Serviços por faixa de nota"** (rosca)
  - **Como reproduzir:**
    - Abaixo de 0,80: `=CONT.SE(M:M;"<0,8")`.
    - De 0,80 a 0,89: `=CONT.SES(M:M;">=0,8";M:M;"<0,9")`.
    - 0,90 ou mais: `=CONT.SE(M:M;">=0,9")`.
- [ ] **Gráfico "Nota da linha × passageiros por dia"**
  - **Conta:**
    - Cada ponto é uma linha de ônibus. Na horizontal, o IQT do último trimestre (planilha, coluna
      M).
    - Na vertical, a média de embarques por dia no Jaé no período recente, da linha **de ônibus**
      com o mesmo código.
    - Linhas sem embarque com o mesmo código ficam de fora.
  - **Como reproduzir a vertical:** rode a consulta abaixo e procure o código da linha.

```sql
DECLARE inicio DATE DEFAULT '2026-10-28';
DECLARE fim DATE DEFAULT '2026-11-24';
DECLARE dias INT64;
SET dias = (SELECT COUNT(DISTINCT data) FROM `rj-smtr.bilhetagem.passageiro_hora`
            WHERE data BETWEEN inicio AND fim);
SELECT servico_jae AS linha, ROUND(SUM(quantidade_passageiros) / dias) AS embarques_por_dia
FROM `rj-smtr.bilhetagem.passageiro_hora`
WHERE data BETWEEN inicio AND fim AND modo = 'Ônibus'
GROUP BY servico_jae
ORDER BY embarques_por_dia DESC;
```

### 2.3 Seção "Todas as linhas" (tabela)

- [ ] **Colunas Km planejada, IA, IFPA, IMF, IR, ID, IAC, ISU e IQT**
  - **Conta:** como publicadas no PDF.
  - **Como reproduzir:** é a conferência do passo 2 do item 0.6.
- [ ] **Coluna Empresa**
  - **Conta:** **não vem do relatório do IQT.** Sai do cadastro de operadoras da SMTR, na versão
    mais recente que o robô guardou. Onde o cadastro não resolve o serviço, o site usa a receita
    (ver "Quando o cadastro não resolve", abaixo).
    - Entram só os vínculos vigentes, sem data de fim.
    - Fica de fora a empresa de bilhetagem ("Bilhete Digital"), que aparece em quase toda linha
      do cadastro mas não opera ônibus.
    - Serviços com mais de uma empresa listam todas, em ordem alfabética, separadas por "; ".
    - O site encurta o nome: tira "LTDA", "S.A." etc. e põe em caixa de título. Por exemplo,
      "AUTO VIACAO JABOUR LTDA." vira "Auto Viação Jabour".
    - É a situação **de hoje**: num trimestre antigo, a empresa mostrada pode não ser a que
      operava a linha na época.
    - **Quando o cadastro não resolve** (linhas em teste, LECDs, serviços que já deixaram de
      operar, ou só a "Bilhete Digital"), o site mostra, **marcada com †**, a empresa que recebeu
      pelas passagens da linha **naquele trimestre**, se tiver pelo menos 5% das transações dela.
      Essa é a regra do painel, não um dado da SMTR sobre quem opera a linha. Em 30/11/2026, no
      3T/2026, 437 serviços vêm do cadastro e 17 da receita. Nos trimestres anteriores ainda ficam
      sem empresa (—) alguns serviços que não têm cadastro nem receita no período.
    - A coluna "empresas_fonte" do CSV diz de onde veio cada empresa ("cadastro" ou "receita").
  - **Como reproduzir:**

```sql
SELECT so.servico_jae AS servico,
  STRING_AGG(DISTINCT o.operadora, '; ' ORDER BY o.operadora) AS empresas
FROM `rj-smtr.cadastro.servico_operadora` AS so
JOIN `rj-smtr.cadastro.operadoras` AS o ON o.id_operadora_jae = so.id_operadora_jae
WHERE so.data_fim_validade IS NULL
  AND UPPER(o.operadora) NOT LIKE '%BILHETE DIGITAL%'
GROUP BY servico
ORDER BY servico;
```

  Para um serviço sem linha nessa consulta, a empresa pela receita do trimestre (troque as datas
  pelas do trimestre: 3T = 01/07 a 30/09):

```sql
WITH por_empresa AS (
  SELECT servico_jae, operadora AS empresa, SUM(quantidade_total_transacao) AS n
  FROM `rj-smtr.financeiro.bilhetagem_servico_operador_dia`
  WHERE data_ordem BETWEEN '2026-07-01' AND '2026-09-30'
    AND operadora IS NOT NULL AND UPPER(operadora) NOT LIKE '%BILHETE DIGITAL%'
  GROUP BY 1, 2
)
SELECT servico_jae, empresa, n,
  ROUND(n / SUM(n) OVER (PARTITION BY servico_jae), 3) AS parte
FROM por_empresa
WHERE servico_jae IN ('LECD143', 'LECD138')   -- troque pelos serviços que quer ver
ORDER BY servico_jae, n DESC;
-- O site mostra as empresas com parte >= 0,05.
```

- [ ] **Coluna Variação do IQT**
  - **Conta:** IQT do trimestre − IQT do mesmo serviço no trimestre anterior, com duas casas.
    Fica vazia se o serviço não tinha nota antes.
  - **Como reproduzir:**
    - Cole a planilha do trimestre anterior numa aba chamada `Anterior`.
    - Na planilha atual: `=SEERRO(ARRED(M2-PROCV(B2;Anterior!B:M;12;FALSO);2);"")`.
- [ ] **Valores fora de 0 a 1** (ex.: IR = 1,01 no 3T/2025): mantidos como a SMTR publicou.
  Ordene a coluna IR na tabela do site e confira no PDF.

---

## 3. Menu Qualidade → aba IQT por consórcio e empresa

### 3.1 Seção "Por consórcio"

- [ ] **Gráfico "IQT por consórcio: … × …" e tabela "IQT por consórcio, do maior para o menor…"**
  - **Conta:** nota publicada pela SMTR para cada consórcio. Nenhuma conta do painel.
  - **Como reproduzir:** compare com a tabela de IQT por consórcio dos PDFs de 1T, 2T e 3T/2026.
- [ ] **Gráfico "Tamanho de cada consórcio no …"**
  - **Conta:** número de serviços e milhões de km planejados, como publicados.
  - **Como reproduzir:** mesma tabela do PDF.
- [ ] **Radares "O perfil das sete notas em cada consórcio"**
  - **Conta (do painel):** média simples de cada nota entre os serviços do consórcio no último
    trimestre (azul), contra a média simples de todos os serviços (cinza).
  - **Como reproduzir:**
    - Na planilha do último trimestre, para o consórcio Intersul e a nota IA:
      `=ARRED(MÉDIASE(F:F;C:C;"Intersul");2)`. Troque o nome do consórcio e a coluna da nota
      (F a L).
    - A linha cinza: `=ARRED(MÉDIA(F:F);2)`.
    - O número de serviços embaixo do título: `=CONT.SE(C:C;"Intersul")`.

### 3.2 Seção "Por empresa (sociedade consorciada)"

- [ ] **Gráfico "IQT de cada empresa no …" e tabela "IQT por empresa…"**
  - **Conta:** notas publicadas pela SMTR. Nenhuma conta do painel.
  - **Como reproduzir:** compare com a tabela por sociedade consorciada dos PDFs de 2026.

---

## 4. Menu Qualidade → aba Rankings

### 4.1 Seção "Piores e melhores no …"

- [ ] **Listas "… piores" e "… melhores"**
  - **Conta:** notas do último trimestre, como publicadas.
    - "Piores": da menor nota para a maior. "Melhores": da maior para a menor.
    - Serviços sem nota (N.A.) ficam de fora.
    - **Empate:** passa na frente quem tem mais km planejada; depois, pelo código.
    - Se os empatados na última posição couberem numa lista de até 20 (para "10"), todos
      aparecem. Se não, aparecem os de maior km e um aviso diz quantos empataram.
  - **Botões:**
    - **Índice** troca a nota: o IQT ou uma das sete.
    - **Consórcio** filtra os serviços.
    - **Quantos** escolhe 10 ou 20.
  - **Como reproduzir no Excel**, na planilha do último trimestre:
    1. Filtre a coluna da nota escolhida (M para o IQT, F a L para as sete notas) tirando "N.A.".
       Para um consórcio, filtre também a coluna C.
    2. **Classificar:** primeiro pela coluna da nota (crescente para piores, decrescente para
       melhores), depois pela coluna E (km) decrescente, depois pela B.
    3. As 10 ou 20 primeiras linhas são o ranking.
- [ ] **Detalhe ao clicar num serviço**
  - **Radar:** as sete notas do serviço (colunas F a L da linha dele), contra a média de cada
    coluna (`=MÉDIA(F:F)` etc.).
  - **Linha do tempo:** o IQT do serviço em cada trimestre. Procure o serviço na planilha de cada
    trimestre; fica vazio onde ele não foi avaliado.

---

## 5. Menu Uso → aba Mapa de calor

**Base:** [rj-smtr.bilhetagem.passageiro_tile_hora](https://console.cloud.google.com/bigquery?p=rj-smtr&d=bilhetagem&t=passageiro_tile_hora&page=table).
- Cada hexágono (`tile_id`, padrão H3) tem cerca de 0,1 km².
- **Regra de privacidade:** a soma de um hexágono num dia só entra se tiver **10 embarques ou
  mais**; nos dias abaixo disso, ele conta como zero.
- A média por dia é: soma dos dias que entraram ÷ dias com dado no período.

### 5.1 Cartões do topo

- [ ] **"embarques por dia nos hexágonos do mapa"**, **"hexágonos com embarque"** e **"dos
  embarques acontecem no pico da manhã (5h–8h)"**
  - **Conta:**
    - Primeiro: soma das médias por dia de todos os hexágonos.
    - Segundo: quantos hexágonos tiveram pelo menos um dia acima do limite.
    - Terceiro: soma do pico da manhã ÷ soma do dia inteiro.

```sql
DECLARE inicio DATE DEFAULT '2026-10-28';
DECLARE fim DATE DEFAULT '2026-11-24';
WITH dia AS (
  SELECT data, tile_id,
    SUM(quantidade_passageiros) AS embarques,
    SUM(IF(hora BETWEEN 5 AND 8, quantidade_passageiros, 0)) AS pico_manha
  FROM `rj-smtr.bilhetagem.passageiro_tile_hora`
  WHERE data BETWEEN inicio AND fim AND tile_id IS NOT NULL
  GROUP BY data, tile_id
  HAVING embarques >= 10
)
SELECT
  ROUND(SUM(embarques) / COUNT(DISTINCT data)) AS embarques_por_dia,
  COUNT(DISTINCT tile_id) AS hexagonos_com_embarque,
  ROUND(100 * SUM(pico_manha) / SUM(embarques), 1) AS pct_pico_manha
FROM dia;
```

- [ ] **"bairros no mapa"**
  - **Conta:** quantos bairros há no cadastro oficial.

```sql
SELECT COUNT(*) AS bairros FROM `datario.dados_mestres.bairro`;
```

### 5.2 Seção "Mapa"

- [ ] **Valor de cada hexágono, por horário e por modo**
  - **Conta:** média por dia no período, em cada faixa de horário e em cada modo.
  - **Botão Horário:** madrugada 0h–4h, pico da manhã 5h–8h, entrepico 9h–15h, pico da tarde
    16h–19h, noite 20h–23h.
  - **Botão Modo:** ônibus, BRT, van ou outros. "Outros" é qualquer outro modo ou embarque sem
    modo. A divisão por modo só existe para o dia inteiro.
  - **Como reproduzir:** a consulta lista todos os hexágonos, do maior para o menor.
    - O site não mostra o código do hexágono. Para conferir um lugar específico, use o desenho
      por bairros (próximo item).

```sql
DECLARE inicio DATE DEFAULT '2026-10-28';
DECLARE fim DATE DEFAULT '2026-11-24';
DECLARE dias INT64;
SET dias = (SELECT COUNT(DISTINCT data) FROM `rj-smtr.bilhetagem.passageiro_tile_hora`
            WHERE data BETWEEN inicio AND fim AND tile_id IS NOT NULL);
WITH dia AS (
  SELECT data, tile_id,
    SUM(quantidade_passageiros) AS embarques,
    SUM(IF(hora BETWEEN 0 AND 4, quantidade_passageiros, 0)) AS madrugada,
    SUM(IF(hora BETWEEN 5 AND 8, quantidade_passageiros, 0)) AS pico_manha,
    SUM(IF(hora BETWEEN 9 AND 15, quantidade_passageiros, 0)) AS entrepico,
    SUM(IF(hora BETWEEN 16 AND 19, quantidade_passageiros, 0)) AS pico_tarde,
    SUM(IF(hora BETWEEN 20 AND 23, quantidade_passageiros, 0)) AS noite,
    SUM(IF(modo = 'Ônibus', quantidade_passageiros, 0)) AS onibus,
    SUM(IF(modo = 'BRT', quantidade_passageiros, 0)) AS brt,
    SUM(IF(modo = 'Van', quantidade_passageiros, 0)) AS van,
    SUM(IF(modo NOT IN ('Ônibus', 'BRT', 'Van') OR modo IS NULL, quantidade_passageiros, 0)) AS outros
  FROM `rj-smtr.bilhetagem.passageiro_tile_hora`
  WHERE data BETWEEN inicio AND fim AND tile_id IS NOT NULL
  GROUP BY data, tile_id
  HAVING embarques >= 10
)
SELECT tile_id,
  ROUND(SUM(embarques) / dias, 1) AS dia_inteiro,
  ROUND(SUM(madrugada) / dias, 1) AS madrugada,
  ROUND(SUM(pico_manha) / dias, 1) AS pico_manha,
  ROUND(SUM(entrepico) / dias, 1) AS entrepico,
  ROUND(SUM(pico_tarde) / dias, 1) AS pico_tarde,
  ROUND(SUM(noite) / dias, 1) AS noite,
  ROUND(SUM(onibus) / dias, 1) AS onibus,
  ROUND(SUM(brt) / dias, 1) AS brt,
  ROUND(SUM(van) / dias, 1) AS van,
  ROUND(SUM(outros) / dias, 1) AS outros
FROM dia
GROUP BY tile_id
ORDER BY dia_inteiro DESC;
```

- [ ] **Cores da legenda (cinco tons)**
  - **Conta:** cada tom reúne cerca de 1/5 dos hexágonos com embarque. Os quatro limites são os
    valores nas posições de 20%, 40%, 60% e 80% da lista ordenada.
  - **Como reproduzir** (dia inteiro):

```sql
DECLARE inicio DATE DEFAULT '2026-10-28';
DECLARE fim DATE DEFAULT '2026-11-24';
DECLARE dias INT64;
SET dias = (SELECT COUNT(DISTINCT data) FROM `rj-smtr.bilhetagem.passageiro_tile_hora`
            WHERE data BETWEEN inicio AND fim AND tile_id IS NOT NULL);
WITH dia AS (
  SELECT data, tile_id, SUM(quantidade_passageiros) AS embarques
  FROM `rj-smtr.bilhetagem.passageiro_tile_hora`
  WHERE data BETWEEN inicio AND fim AND tile_id IS NOT NULL
  GROUP BY data, tile_id
  HAVING embarques >= 10
),
hex AS (SELECT tile_id, ROUND(SUM(embarques) / dias, 1) AS media FROM dia GROUP BY tile_id),
ordem AS (
  SELECT media, ROW_NUMBER() OVER (ORDER BY media) - 1 AS pos, COUNT(*) OVER () AS total
  FROM hex WHERE media > 0
)
SELECT q AS posicao, MAX(IF(pos = CAST(FLOOR(q * (total - 1)) AS INT64), media, NULL)) AS limite
FROM ordem CROSS JOIN UNNEST([0.2, 0.4, 0.6, 0.8]) AS q
GROUP BY q
ORDER BY q;
```

- [ ] **Desenho por bairros, detalhe ao clicar e gráfico "Os 15 bairros com mais embarques"**
  - **Conta:**
    - Cada hexágono vai para o bairro onde fica o **centro** dele. O bairro soma esses hexágonos.
    - Hexágonos com o centro fora de todos os bairros (ex.: na água) ficam fora dos bairros.
    - No detalhe, **Por horário do dia** e **Por modo** são as mesmas somas, por faixa e por modo.
  - **Como reproduzir:**
    - O BigQuery não tem uma função própria para achar o centro de um hexágono H3. A consulta
      usa a função pública da CARTO (`carto-os.carto.H3_CENTER`).
    - Se o BigQuery recusar a função (por região ou permissão), a conferência por bairro não dá
      para ser feita só no BigQuery.
    - Para **desenhar** os bairros, o site usa um contorno simplificado (precisão de cerca de
      15 m). Para **decidir de qual bairro é cada hexágono**, usa o contorno completo, o mesmo
      critério do `ST_CONTAINS` acima. (Até 26/11/2026 usava o simplificado também, e hexágonos
      na divisa trocavam de bairro.)
    - **Use no `DECLARE` as mesmas datas que o mapa mostra** ("Validações no Jaé de … a …"). O
      site se atualiza todo dia, e o período anda um dia por vez.
    - **Diferença de 1 ou 2 por bairro é arredondamento e pode ser ignorada.** O arquivo do mapa
      guarda a média de cada hexágono com 1 casa decimal e o gráfico soma esses valores; a
      consulta soma o valor exato e arredonda no fim. Ex.: Barra da Tijuca deu 148.238 no SQL e
      148.239 no gráfico (soma exata 148.238,1; soma dos hexágonos arredondados 148.238,8).
    - Os dias mais recentes ainda recebem transações atrasadas; o robô relê os últimos 10 dias,
      então o BigQuery pode estar um pouco à frente do site.

```sql
DECLARE inicio DATE DEFAULT '2026-10-28';
DECLARE fim DATE DEFAULT '2026-11-24';
DECLARE dias INT64;
SET dias = (SELECT COUNT(DISTINCT data) FROM `rj-smtr.bilhetagem.passageiro_tile_hora`
            WHERE data BETWEEN inicio AND fim AND tile_id IS NOT NULL);
WITH dia AS (
  SELECT data, tile_id,
    SUM(quantidade_passageiros) AS embarques,
    SUM(IF(hora BETWEEN 5 AND 8, quantidade_passageiros, 0)) AS pico_manha,
    SUM(IF(hora BETWEEN 16 AND 19, quantidade_passageiros, 0)) AS pico_tarde
  FROM `rj-smtr.bilhetagem.passageiro_tile_hora`
  WHERE data BETWEEN inicio AND fim AND tile_id IS NOT NULL
  GROUP BY data, tile_id
  HAVING embarques >= 10
),
hex AS (
  SELECT tile_id,
    SUM(embarques) / dias AS embarques,
    SUM(pico_manha) / dias AS pico_manha,
    SUM(pico_tarde) / dias AS pico_tarde
  FROM dia GROUP BY tile_id
)
SELECT b.nome AS bairro,
  COUNT(*) AS hexagonos,
  ROUND(SUM(h.embarques)) AS embarques_por_dia,
  ROUND(SUM(h.pico_manha)) AS pico_manha,
  ROUND(SUM(h.pico_tarde)) AS pico_tarde
FROM hex AS h
JOIN `datario.dados_mestres.bairro` AS b
  ON ST_CONTAINS(b.geometry, `carto-os.carto.H3_CENTER`(h.tile_id))
GROUP BY b.nome
ORDER BY embarques_por_dia DESC;
```

- [ ] **Detalhe: "As linhas com mais embarques aqui"**
  - **Conta:**
    - Usa os embarques por hexágono e linha (desde 25/10/2026).
    - Uma combinação hexágono + linha só entra no dia em que tem 10 embarques ou mais.
    - O robô guarda as **12 linhas com mais embarques de cada hexágono**, em média por dia.
    - Num bairro, a lista soma as listas dos hexágonos do bairro, por isso é aproximada: uma linha
      que não está entre as 12 de nenhum hexágono não aparece.
  - **Como reproduzir** (as 12 linhas de cada hexágono):

```sql
DECLARE inicio DATE DEFAULT '2026-10-28';
DECLARE fim DATE DEFAULT '2026-11-24';
DECLARE dias INT64;
SET dias = (SELECT COUNT(DISTINCT data) FROM `rj-smtr.bilhetagem.passageiro_tile_hora`
            WHERE data BETWEEN inicio AND fim AND tile_id IS NOT NULL AND servico_jae IS NOT NULL);
WITH dia AS (
  SELECT data, tile_id, modo, servico_jae, SUM(quantidade_passageiros) AS embarques
  FROM `rj-smtr.bilhetagem.passageiro_tile_hora`
  WHERE data BETWEEN inicio AND fim AND tile_id IS NOT NULL AND servico_jae IS NOT NULL
  GROUP BY data, tile_id, modo, servico_jae
  HAVING embarques >= 10
),
por_linha AS (
  SELECT tile_id, modo, servico_jae, ROUND(SUM(embarques) / dias, 1) AS embarques_por_dia
  FROM dia GROUP BY tile_id, modo, servico_jae
)
SELECT *
FROM por_linha
WHERE TRUE
QUALIFY ROW_NUMBER() OVER (PARTITION BY tile_id ORDER BY embarques_por_dia DESC) <= 12
ORDER BY tile_id, embarques_por_dia DESC;
```

---

## 6. Menu Uso → aba Demanda e horários de pico

**Base:** [rj-smtr.bilhetagem.passageiro_hora](https://console.cloud.google.com/bigquery?p=rj-smtr&d=bilhetagem&t=passageiro_hora&page=table),
soma de `quantidade_passageiros`. **O dia 25/10/2026 ficou fora do site** (retido na conferência do
robô): as consultas mês a mês o excluem.

**Nome da linha:** o cadastro do Jaé às vezes escreve a mesma linha de duas formas (em 30/11/2026:
o 946, "Engenho Da Rainha" e "Engenho da Rainha", e o LECD151, com e sem "(via Túnel Santa
Bárbara)(Circular)"). O site usa o nome **mais recente** de cada serviço e mostra uma linha só. As
consultas abaixo que agrupam por `descricao` devolvem essas linhas duas vezes: some as duas.

### 6.1 Cartões do topo

- [ ] **"embarques em 28 dias, todos os modos"**, **"embarques por dia, em média"** e **"em
  relação aos 28 dias anteriores"**
  - **Conta:**
    - Primeiro: soma de todos os embarques no período recente.
    - Segundo: o primeiro ÷ dias com dado.
    - Terceiro: variação contra os 28 dias anteriores. O total anterior soma **só as linhas que
      tiveram embarque no período recente**; uma linha que deixou de existir não entra.

```sql
DECLARE inicio DATE DEFAULT '2026-10-28';
DECLARE fim DATE DEFAULT '2026-11-24';
WITH base AS (
  SELECT data,
    COALESCE(modo, '(não informado)') AS modo,
    COALESCE(consorcio, '(não informado)') AS consorcio,
    COALESCE(servico_jae, '(não informado)') AS servico_jae,
    COALESCE(descricao_servico_jae, '(não informado)') AS descricao,
    quantidade_passageiros AS q
  FROM `rj-smtr.bilhetagem.passageiro_hora`
  WHERE data BETWEEN DATE_SUB(inicio, INTERVAL 28 DAY) AND fim
),
atual AS (
  SELECT modo, consorcio, servico_jae, descricao, SUM(q) AS total
  FROM base WHERE data >= inicio GROUP BY 1, 2, 3, 4
),
anterior AS (
  SELECT modo, consorcio, servico_jae, descricao, SUM(q) AS total
  FROM base WHERE data < inicio GROUP BY 1, 2, 3, 4
)
SELECT
  SUM(a.total) AS embarques_28_dias,
  (SELECT COUNT(DISTINCT data) FROM base WHERE data >= inicio) AS dias,
  ROUND(SUM(a.total) / (SELECT COUNT(DISTINCT data) FROM base WHERE data >= inicio)) AS por_dia,
  SUM(b.total) AS embarques_28_dias_antes,
  ROUND(100 * (SUM(a.total) / SUM(b.total) - 1), 1) AS variacao_pct
FROM atual AS a
LEFT JOIN anterior AS b USING (modo, consorcio, servico_jae, descricao);
```

- [ ] **"hora com mais embarques (média do período)"**
  - **Conta:** a hora com a maior média de embarques por dia, somando todos os modos. É a
    primeira linha do resultado da consulta abaixo.

```sql
DECLARE inicio DATE DEFAULT '2026-10-28';
DECLARE fim DATE DEFAULT '2026-11-24';
DECLARE dias INT64;
SET dias = (SELECT COUNT(DISTINCT data) FROM `rj-smtr.bilhetagem.passageiro_hora`
            WHERE data BETWEEN inicio AND fim);
SELECT hora, ROUND(SUM(quantidade_passageiros) / dias) AS media_por_dia
FROM `rj-smtr.bilhetagem.passageiro_hora`
WHERE data BETWEEN inicio AND fim
GROUP BY hora
ORDER BY media_por_dia DESC;
```

### 6.2 Seção "Embarques no tempo"

Os botões **Modo** e **Escolha uma ou mais linhas** mudam os gráficos. As consultas abaixo mostram
como filtrar.

- [ ] **Gráfico "Embarques por mês · …"**
  - **Conta:**
    - Sem linha escolhida: soma de cada mês, por modo.
    - Com linhas escolhidas: soma de cada mês de cada linha.
  - **Como reproduzir:** as consultas abaixo leem o histórico inteiro e custam mais. Para conferir
    um mês, troque as datas. Para um modo, acrescente `AND modo = 'BRT'` (ou outro modo) no `WHERE`.

```sql
-- Por modo
SELECT FORMAT_DATE('%Y-%m', data) AS mes,
  COALESCE(modo, '(não informado)') AS modo,
  SUM(quantidade_passageiros) AS embarques
FROM `rj-smtr.bilhetagem.passageiro_hora`
WHERE data BETWEEN '2024-10-01' AND '2026-11-24'
  AND data != '2026-10-25'  -- dia que ficou fora do site
GROUP BY mes, modo
ORDER BY mes, modo;
```

```sql
-- Linhas escolhidas (troque os códigos)
SELECT FORMAT_DATE('%Y-%m', data) AS mes, servico_jae AS linha,
  SUM(quantidade_passageiros) AS embarques
FROM `rj-smtr.bilhetagem.passageiro_hora`
WHERE data BETWEEN '2024-10-01' AND '2026-11-24'
  AND data != '2026-10-25'
  AND servico_jae IN ('100', '232')
GROUP BY mes, linha
ORDER BY linha, mes;
```

- [ ] **Gráfico "Embarques por hora do dia · …"**
  - **Conta:** média de embarques por dia em cada hora e modo: soma da hora no período ÷ dias com
    dado.

```sql
DECLARE inicio DATE DEFAULT '2026-10-28';
DECLARE fim DATE DEFAULT '2026-11-24';
DECLARE dias INT64;
SET dias = (SELECT COUNT(DISTINCT data) FROM `rj-smtr.bilhetagem.passageiro_hora`
            WHERE data BETWEEN inicio AND fim);
SELECT hora, COALESCE(modo, '(não informado)') AS modo,
  ROUND(SUM(quantidade_passageiros) / dias) AS media_por_dia
FROM `rj-smtr.bilhetagem.passageiro_hora`
WHERE data BETWEEN inicio AND fim
  -- AND servico_jae IN ('100')   -- tire o "--" para ver uma linha
GROUP BY hora, modo
ORDER BY hora, modo;
```

- [ ] **Rosca "Embarques por modo"** (sem escolha), **"As linhas com mais embarques"** (com modo)
  e **"Divisão entre as linhas escolhidas"**
  - **Conta:** total do período recente por modo, as 6 linhas de maior total do modo, ou o total
    de cada linha escolhida.

```sql
DECLARE inicio DATE DEFAULT '2026-10-28';
DECLARE fim DATE DEFAULT '2026-11-24';
SELECT COALESCE(modo, '(não informado)') AS modo, SUM(quantidade_passageiros) AS embarques
FROM `rj-smtr.bilhetagem.passageiro_hora`
WHERE data BETWEEN inicio AND fim
GROUP BY modo
ORDER BY embarques DESC;
```

Para as linhas de um modo ou as linhas escolhidas, use a consulta da tabela do item 6.3 e olhe a
coluna `total_28_dias`.

- [ ] **Gráfico "Média por dia da semana · …"**
  - **Conta:** usa as **últimas 12 semanas** (84 dias, de 02/09 a 24/11/2026). É a soma de cada
    dia da semana ÷ quantos daqueles dias tiveram dado. Feriados entram como dia normal.
  - Na consulta, `dia_semana` vai de 1 (domingo) a 7 (sábado).

```sql
DECLARE inicio DATE DEFAULT '2026-09-02';  -- 83 dias antes do fim
DECLARE fim DATE DEFAULT '2026-11-24';
WITH dias AS (
  SELECT EXTRACT(DAYOFWEEK FROM data) AS dia_semana, COUNT(DISTINCT data) AS n
  FROM `rj-smtr.bilhetagem.passageiro_hora`
  WHERE data BETWEEN inicio AND fim
  GROUP BY dia_semana
)
SELECT EXTRACT(DAYOFWEEK FROM p.data) AS dia_semana,
  COALESCE(p.modo, '(não informado)') AS modo,
  ROUND(SUM(p.quantidade_passageiros) / ANY_VALUE(d.n)) AS media_por_dia
FROM `rj-smtr.bilhetagem.passageiro_hora` AS p
JOIN dias AS d ON d.dia_semana = EXTRACT(DAYOFWEEK FROM p.data)
WHERE p.data BETWEEN inicio AND fim
GROUP BY dia_semana, modo
ORDER BY dia_semana, modo;
```

- [ ] **Gráfico "As 10 linhas com mais embarques · …"**
  - **Conta:** as 10 maiores médias por dia no período recente (todas as linhas, ou só as do modo
    escolhido).
  - **Como reproduzir:** as 10 primeiras linhas da consulta do item 6.3. Para um modo, acrescente
    `WHERE a.modo = 'BRT'` antes do `ORDER BY`.

### 6.3 Seção "Embarques por linha" (tabela)

- [ ] **Colunas Média por dia, Total (28 dias), Variação e Hora de pico**
  - **Conta:**
    - Média por dia = total ÷ dias com dado.
    - Variação = total ÷ total dos 28 dias anteriores − 1. Fica vazia se a linha não teve
      embarque antes.
    - Hora de pico = hora com a maior média por dia daquela linha.
    - "(não informado)" = embarques que o Jaé registrou sem linha ou sem modo.

```sql
DECLARE inicio DATE DEFAULT '2026-10-28';
DECLARE fim DATE DEFAULT '2026-11-24';
DECLARE dias INT64;
SET dias = (SELECT COUNT(DISTINCT data) FROM `rj-smtr.bilhetagem.passageiro_hora`
            WHERE data BETWEEN inicio AND fim);
WITH base AS (
  SELECT data, hora,
    COALESCE(modo, '(não informado)') AS modo,
    COALESCE(consorcio, '(não informado)') AS consorcio,
    COALESCE(servico_jae, '(não informado)') AS servico_jae,
    COALESCE(descricao_servico_jae, '(não informado)') AS descricao,
    quantidade_passageiros AS q
  FROM `rj-smtr.bilhetagem.passageiro_hora`
  WHERE data BETWEEN DATE_SUB(inicio, INTERVAL 28 DAY) AND fim
),
atual AS (
  SELECT modo, consorcio, servico_jae, descricao, SUM(q) AS total
  FROM base WHERE data >= inicio GROUP BY 1, 2, 3, 4
),
anterior AS (
  SELECT modo, consorcio, servico_jae, descricao, SUM(q) AS total
  FROM base WHERE data < inicio GROUP BY 1, 2, 3, 4
),
por_hora AS (
  SELECT modo, consorcio, servico_jae, descricao, hora, SUM(q) AS total
  FROM base WHERE data >= inicio GROUP BY 1, 2, 3, 4, 5
),
pico AS (
  SELECT modo, consorcio, servico_jae, descricao,
    ARRAY_AGG(hora ORDER BY total DESC, hora LIMIT 1)[OFFSET(0)] AS hora_de_pico
  FROM por_hora GROUP BY 1, 2, 3, 4
)
SELECT a.servico_jae AS linha, a.descricao, a.modo, a.consorcio,
  ROUND(a.total / dias) AS media_por_dia,
  a.total AS total_28_dias,
  ROUND(100 * (a.total / b.total - 1), 1) AS variacao_pct,
  p.hora_de_pico
FROM atual AS a
LEFT JOIN anterior AS b USING (modo, consorcio, servico_jae, descricao)
LEFT JOIN pico AS p USING (modo, consorcio, servico_jae, descricao)
ORDER BY media_por_dia DESC;
```

---

## 7. Menu Uso → aba Gratuidade e integração

**Base:** a mesma `rj-smtr.bilhetagem.passageiro_hora`.
- "Gratuidade" e "Integração" são valores do campo `tipo_transacao`.
- "Estudante", "Idoso" etc. são valores do campo `tipo_usuario`.
- O dia 25/10/2026 ficou fora do site.

### 7.1 Cartões do topo (período recente)

- [ ] **"dos embarques são gratuidade"**, **"dos embarques são integração"**, **"embarques de
  estudantes"** e **"embarques de idosos"**
  - **Conta:**
    - Os dois primeiros: embarques do tipo ÷ todos os embarques.
    - Os dois últimos: soma dos embarques do tipo de usuário.

```sql
DECLARE inicio DATE DEFAULT '2026-10-28';
DECLARE fim DATE DEFAULT '2026-11-24';
SELECT
  SUM(quantidade_passageiros) AS embarques,
  SUM(IF(tipo_transacao = 'Gratuidade', quantidade_passageiros, 0)) AS gratuidades,
  ROUND(100 * SUM(IF(tipo_transacao = 'Gratuidade', quantidade_passageiros, 0))
        / SUM(quantidade_passageiros), 1) AS pct_gratuidade,
  SUM(IF(tipo_transacao = 'Integração', quantidade_passageiros, 0)) AS integracoes,
  ROUND(100 * SUM(IF(tipo_transacao = 'Integração', quantidade_passageiros, 0))
        / SUM(quantidade_passageiros), 1) AS pct_integracao,
  SUM(IF(tipo_usuario = 'Estudante', quantidade_passageiros, 0)) AS estudantes,
  SUM(IF(tipo_usuario = 'Idoso', quantidade_passageiros, 0)) AS idosos
FROM `rj-smtr.bilhetagem.passageiro_hora`
WHERE data BETWEEN inicio AND fim;
```

### 7.2 Seção "Como se embarca"

- [ ] **Gráfico "Embarques por tipo de transação, por mês · …"**
  - **Conta:**
    - Sem linha escolhida: soma de cada mês por tipo de transação.
    - Com uma linha: gratuidades, integrações e "demais embarques" (o total menos os dois).
    - Com várias linhas, o gráfico vira **"Parte de gratuidades por mês"**: gratuidades ÷
      embarques de cada linha.

```sql
-- Todas as linhas, por tipo de transação
SELECT FORMAT_DATE('%Y-%m', data) AS mes,
  COALESCE(tipo_transacao, '(não informado)') AS tipo_transacao,
  SUM(quantidade_passageiros) AS embarques
FROM `rj-smtr.bilhetagem.passageiro_hora`
WHERE data BETWEEN '2024-10-01' AND '2026-11-24'
  AND data != '2026-10-25'
GROUP BY mes, tipo_transacao
ORDER BY mes, tipo_transacao;
```

```sql
-- Linhas escolhidas (troque os códigos): gratuidades, integrações, demais e % de gratuidade
SELECT FORMAT_DATE('%Y-%m', data) AS mes, servico_jae AS linha,
  SUM(quantidade_passageiros) AS embarques,
  SUM(IF(tipo_transacao = 'Gratuidade', quantidade_passageiros, 0)) AS gratuidades,
  SUM(IF(tipo_transacao = 'Integração', quantidade_passageiros, 0)) AS integracoes,
  SUM(IF(tipo_transacao NOT IN ('Gratuidade', 'Integração') OR tipo_transacao IS NULL,
         quantidade_passageiros, 0)) AS demais,
  ROUND(100 * SUM(IF(tipo_transacao = 'Gratuidade', quantidade_passageiros, 0))
        / SUM(quantidade_passageiros), 1) AS pct_gratuidade
FROM `rj-smtr.bilhetagem.passageiro_hora`
WHERE data BETWEEN '2024-10-01' AND '2026-11-24'
  AND data != '2026-10-25'
  AND servico_jae IN ('100', '232')
GROUP BY mes, linha
ORDER BY linha, mes;
```

- [ ] **Rosca "Quem embarca: tipo de usuário · …"**, **rosca "Como se paga: meio de pagamento"**
  e **gráfico "Os 10 produtos mais usados"**
  - **Conta:** totais do período recente por tipo de usuário, por meio de pagamento e pelo par
    produto + meio. Com linhas escolhidas, o primeiro mostra só as delas: acrescente
    `AND servico_jae IN (...)`.

```sql
DECLARE inicio DATE DEFAULT '2026-10-28';
DECLARE fim DATE DEFAULT '2026-11-24';
SELECT 'tipo de usuário' AS grupo, COALESCE(tipo_usuario, '(não informado)') AS categoria,
  SUM(quantidade_passageiros) AS embarques
FROM `rj-smtr.bilhetagem.passageiro_hora`
WHERE data BETWEEN inicio AND fim GROUP BY categoria
UNION ALL
SELECT 'meio de pagamento', COALESCE(meio_pagamento, '(não informado)'),
  SUM(quantidade_passageiros)
FROM `rj-smtr.bilhetagem.passageiro_hora`
WHERE data BETWEEN inicio AND fim GROUP BY 2
UNION ALL
SELECT 'produto (meio)',
  CONCAT(COALESCE(produto, '(não informado)'), ' (', COALESCE(meio_pagamento, '(não informado)'), ')'),
  SUM(quantidade_passageiros)
FROM `rj-smtr.bilhetagem.passageiro_hora`
WHERE data BETWEEN inicio AND fim GROUP BY 2
ORDER BY grupo, embarques DESC;
```

- [ ] **Gráfico "Meio de pagamento mês a mês (parte de cada um)"**
  - **Conta:** em cada mês, embarques de cada meio ÷ total do mês. Cada barra soma 100%.

```sql
WITH mes_meio AS (
  SELECT FORMAT_DATE('%Y-%m', data) AS mes,
    COALESCE(meio_pagamento, '(não informado)') AS meio,
    SUM(quantidade_passageiros) AS embarques
  FROM `rj-smtr.bilhetagem.passageiro_hora`
  WHERE data BETWEEN '2024-10-01' AND '2026-11-24'
    AND data != '2026-10-25'
  GROUP BY mes, meio
)
SELECT mes, meio AS meio_pagamento, embarques,
  ROUND(100 * embarques / SUM(embarques) OVER (PARTITION BY mes), 1) AS pct_do_mes
FROM mes_meio
ORDER BY mes, embarques DESC;
```

- [ ] **Gráfico "Tipo de transação em cada modo (parte de cada um)"**
  - **Conta:** em cada modo, a parte de cada tipo de transação no período recente.

```sql
DECLARE inicio DATE DEFAULT '2026-10-28';
DECLARE fim DATE DEFAULT '2026-11-24';
WITH modo_tipo AS (
  SELECT COALESCE(modo, '(não informado)') AS m,
    COALESCE(tipo_transacao, '(não informado)') AS tipo,
    SUM(quantidade_passageiros) AS embarques
  FROM `rj-smtr.bilhetagem.passageiro_hora`
  WHERE data BETWEEN inicio AND fim
  GROUP BY m, tipo
)
SELECT m AS modo, tipo AS tipo_transacao, embarques,
  ROUND(100 * embarques / SUM(embarques) OVER (PARTITION BY m), 1) AS pct_do_modo
FROM modo_tipo
ORDER BY modo, embarques DESC;
```

### 7.3 Seção "Por linha" (tabela)

- [ ] **Colunas Embarques, Gratuidades, % gratuidade, Integrações e % integração**
  - **Conta:** somas do período recente por modo, consórcio e linha. % = tipo ÷ embarques.

```sql
DECLARE inicio DATE DEFAULT '2026-10-28';
DECLARE fim DATE DEFAULT '2026-11-24';
SELECT
  COALESCE(servico_jae, '(não informado)') AS linha,
  COALESCE(modo, '(não informado)') AS modo,
  COALESCE(consorcio, '(não informado)') AS consorcio,
  SUM(quantidade_passageiros) AS embarques,
  SUM(IF(tipo_transacao = 'Gratuidade', quantidade_passageiros, 0)) AS gratuidades,
  ROUND(100 * SUM(IF(tipo_transacao = 'Gratuidade', quantidade_passageiros, 0))
        / SUM(quantidade_passageiros), 1) AS pct_gratuidade,
  SUM(IF(tipo_transacao = 'Integração', quantidade_passageiros, 0)) AS integracoes,
  ROUND(100 * SUM(IF(tipo_transacao = 'Integração', quantidade_passageiros, 0))
        / SUM(quantidade_passageiros), 1) AS pct_integracao
FROM `rj-smtr.bilhetagem.passageiro_hora`
WHERE data BETWEEN inicio AND fim
GROUP BY linha, modo, consorcio
ORDER BY embarques DESC;
```

---

## 8. Menu Uso → aba BRT

**Base:** `rj-smtr.bilhetagem.passageiro_hora` com `modo = 'BRT'`, e as coordenadas de
[rj-smtr.cadastro.servicos](https://console.cloud.google.com/bigquery?p=rj-smtr&d=cadastro&t=servicos&page=table).

### 8.1 Cartões do topo

- [ ] **"embarques por dia no BRT, em média"**, **"em relação aos 28 dias anteriores"**,
  **"estações e serviços com embarque"** e **"dos embarques de pico são de manhã"**
  - **Conta:**
    - Primeiro: soma do BRT no período ÷ dias com dado.
    - Segundo: variação, com o mesmo cuidado da Demanda (o anterior soma só quem teve embarque no
      período recente).
    - Terceiro: quantas estações e serviços tiveram embarque.
    - Quarto: média das 5h às 8h ÷ (essa média + a das 16h às 19h). Pode diferir por
      arredondamento.

```sql
DECLARE inicio DATE DEFAULT '2026-10-28';
DECLARE fim DATE DEFAULT '2026-11-24';
WITH base AS (
  SELECT data, hora,
    COALESCE(consorcio, '(não informado)') AS consorcio,
    COALESCE(servico_jae, '(não informado)') AS servico_jae,
    COALESCE(descricao_servico_jae, '(não informado)') AS descricao,
    quantidade_passageiros AS q
  FROM `rj-smtr.bilhetagem.passageiro_hora`
  WHERE data BETWEEN DATE_SUB(inicio, INTERVAL 28 DAY) AND fim AND modo = 'BRT'
),
atual AS (
  SELECT consorcio, servico_jae, descricao, SUM(q) AS total,
    SUM(IF(hora BETWEEN 5 AND 8, q, 0)) AS manha,
    SUM(IF(hora BETWEEN 16 AND 19, q, 0)) AS tarde
  FROM base WHERE data >= inicio GROUP BY 1, 2, 3
),
anterior AS (
  SELECT consorcio, servico_jae, descricao, SUM(q) AS total
  FROM base WHERE data < inicio GROUP BY 1, 2, 3
)
SELECT
  ROUND(SUM(a.total) / (SELECT COUNT(DISTINCT data) FROM base WHERE data >= inicio)) AS por_dia,
  ROUND(100 * (SUM(a.total) / SUM(b.total) - 1), 1) AS variacao_pct,
  COUNT(*) AS estacoes_e_servicos,
  ROUND(100 * SUM(a.manha) / (SUM(a.manha) + SUM(a.tarde))) AS pct_pico_de_manha
FROM atual AS a
LEFT JOIN anterior AS b USING (consorcio, servico_jae, descricao);
```

### 8.2 Seção "Onde se embarca no BRT"

- [ ] **Mapa "Estações do BRT: tamanho e horário de cada uma"** e **gráfico "Pico da manhã ×
  pico da tarde nas 15 estações mais movimentadas"**
  - **Conta:**
    - Tamanho da bolinha = média por dia.
    - Cor = saldo (manhã − tarde) ÷ (manhã + tarde): azul acima de +0,15 (mais de manhã), laranja
      abaixo de −0,15 (mais à tarde), cinza entre os dois.
    - Manhã = média por dia das 5h às 8h; tarde = das 16h às 19h.
    - Só aparecem no mapa as estações com coordenada no cadastro: 152 de 167.
    - O gráfico usa as 15 maiores médias por dia.

```sql
DECLARE inicio DATE DEFAULT '2026-10-28';
DECLARE fim DATE DEFAULT '2026-11-24';
DECLARE dias INT64;
SET dias = (SELECT COUNT(DISTINCT data) FROM `rj-smtr.bilhetagem.passageiro_hora`
            WHERE data BETWEEN inicio AND fim);
WITH estacao AS (
  SELECT servico_jae, ANY_VALUE(descricao_servico_jae) AS descricao,
    ROUND(SUM(quantidade_passageiros) / dias) AS media_por_dia,
    ROUND(SUM(IF(hora BETWEEN 5 AND 8, quantidade_passageiros, 0)) / dias) AS manha,
    ROUND(SUM(IF(hora BETWEEN 16 AND 19, quantidade_passageiros, 0)) / dias) AS tarde
  FROM `rj-smtr.bilhetagem.passageiro_hora`
  WHERE data BETWEEN inicio AND fim AND modo = 'BRT'
  GROUP BY servico_jae
),
coordenada AS (
  SELECT servico_jae, ANY_VALUE(latitude) AS latitude, ANY_VALUE(longitude) AS longitude
  FROM `rj-smtr.cadastro.servicos`
  WHERE latitude IS NOT NULL AND longitude IS NOT NULL
  GROUP BY servico_jae
)
SELECT e.*,
  ROUND((e.manha - e.tarde) / GREATEST(e.manha + e.tarde, 1), 2) AS saldo,
  c.latitude, c.longitude
FROM estacao AS e
LEFT JOIN coordenada AS c USING (servico_jae)
ORDER BY media_por_dia DESC;
```

As estações com `latitude` vazia no resultado são as que não aparecem no mapa.

### 8.3 Seções "Embarques no tempo" e "Embarques por estação"

- [ ] Mesmas contas da Demanda (itens 6.2 e 6.3). Use as mesmas consultas, acrescentando
  `AND modo = 'BRT'` no `WHERE`. A consulta da tabela 6.3 com esse filtro dá a tabela de estações.

---

## 9. Menu Dinheiro e fiscalização → aba Subsídio

- **Mês de referência** dos cartões, da seção "Operação por consórcio" e da tabela por linha: o
  **penúltimo** mês com dado, **outubro de 2026**. O último mês costuma estar pela metade, porque a
  apuração é quinzenal.
- **Período recente da receita:** 28/10 a 24/11/2026.

### 9.1 Cartões do topo

- [ ] **"subsídio apurado em out/26 (antes das penalidades)"**, **"viagens remuneradas no mês"**
  e **"glosado por tecnologia do ônibus no mês"**
  - **Conta:**
    - O subsídio é a soma, em todas as viagens dentro do limite, de **distância planejada ×
      subsídio por km**. É a regra da SMTR, reconstruída pelo painel, porque a tabela oficial com
      o valor pago não é pública.
    - As penalidades não estão descontadas.
    - O robô arredonda por dia e linha; a diferença fica nos centavos.

```sql
DECLARE inicio DATE DEFAULT '2026-10-01';
DECLARE fim DATE DEFAULT '2026-10-31';
SELECT
  ROUND(SUM(IF(indicador_viagem_dentro_limite, distancia_planejada * subsidio_km, 0)), 2) AS subsidio_apurado,
  COUNTIF(indicador_viagem_dentro_limite) AS viagens_remuneradas,
  ROUND(SUM(IFNULL(valor_glosado_tecnologia, 0)), 2) AS glosado_tecnologia
FROM `rj-smtr.dashboard_subsidio_sppo.viagens_remuneradas`
WHERE data BETWEEN inicio AND fim AND servico IS NOT NULL;
```

- [ ] **"em passagens no Jaé de 28/10/2026 a 24/11/2026"**
  - **Conta:** soma do valor bruto de todos os consórcios no período recente. Consórcios com
    valor até R$ 1 ficam fora. A data é a da ordem de pagamento.

```sql
DECLARE inicio DATE DEFAULT '2026-10-28';
DECLARE fim DATE DEFAULT '2026-11-24';
SELECT ROUND(SUM(valor_bruto), 2) AS valor_bruto_total
FROM (
  SELECT COALESCE(consorcio, '(não informado)') AS consorcio,
    SUM(valor_total_transacao_bruto) AS valor_bruto
  FROM `rj-smtr.financeiro.bilhetagem_servico_operador_dia`
  WHERE data_ordem BETWEEN inicio AND fim
  GROUP BY consorcio
)
WHERE valor_bruto > 1;
```

### 9.2 Seção "Subsídio apurado"

- [ ] **Gráfico "Subsídio apurado por mês (antes das penalidades)"**
  - **Conta:** a soma do primeiro cartão, para cada mês.

```sql
SELECT FORMAT_DATE('%Y-%m', data) AS mes,
  ROUND(SUM(IF(indicador_viagem_dentro_limite, distancia_planejada * subsidio_km, 0)), 2) AS subsidio_apurado,
  COUNTIF(indicador_viagem_dentro_limite) AS viagens_remuneradas
FROM `rj-smtr.dashboard_subsidio_sppo.viagens_remuneradas`
WHERE data BETWEEN '2024-10-01' AND '2026-11-13' AND servico IS NOT NULL
GROUP BY mes
ORDER BY mes;
```

### 9.3 Seção "Operação por consórcio" (outubro de 2026)

- [ ] **Gráfico "Km planejada × rodada em out/26"**, **rosca "Faixas horárias abaixo de 60% em
  out/26"** e **gráfico "Km rodada ÷ km planejada, mês a mês"**
  - **Conta:**
    - Primeiro: soma da km planejada e da km apurada de todas as faixas horárias de cada
      consórcio.
    - Segundo: quantas faixas tiveram percentual de operação **abaixo de 60%**. Desde 24/12/2026 a consulta do robô usa
      "menor que 60": as de exatamente 60% ficam fora, como na tabela de penalidades da SMTR.
    - Terceiro: km apurada ÷ km planejada, por consórcio e mês.

```sql
SELECT FORMAT_DATE('%Y-%m', data) AS mes,
  COALESCE(consorcio, '(não informado)') AS consorcio,
  ROUND(SUM(km_planejada_faixa), 2) AS km_planejada,
  ROUND(SUM(km_apurada_faixa), 2) AS km_rodada,
  ROUND(100 * SUM(km_apurada_faixa) / SUM(km_planejada_faixa), 1) AS pct_rodada,
  COUNT(*) AS faixas,
  COUNTIF(pof < 60) AS faixas_abaixo_60
FROM `rj-smtr.subsidio.percentual_operacao_faixa_horaria`
WHERE data BETWEEN '2024-10-01' AND '2026-11-16' AND servico IS NOT NULL
GROUP BY mes, consorcio
ORDER BY mes, consorcio;
```

Para os dois primeiros gráficos, olhe as linhas de `2026-10`.

### 9.4 Seção "Receita das passagens no Jaé"

Base: [rj-smtr.financeiro.bilhetagem_servico_operador_dia](https://console.cloud.google.com/bigquery?p=rj-smtr&d=financeiro&t=bilhetagem_servico_operador_dia&page=table).
A data é a da **ordem de pagamento**. 46 dias ficaram fora do site, quase todos em julho e agosto
de 2025 (Apêndice B); a consulta mês a mês os exclui.

- [ ] **Gráfico "Valor bruto das passagens por mês"**

```sql
DECLARE fora ARRAY<DATE> DEFAULT [
  DATE '2024-11-15', DATE '2025-07-10', DATE '2025-07-11', DATE '2025-07-12', DATE '2025-07-13',
  DATE '2025-07-14', DATE '2025-07-15', DATE '2025-07-17', DATE '2025-07-18', DATE '2025-07-19',
  DATE '2025-07-20', DATE '2025-07-21', DATE '2025-07-22', DATE '2025-07-26', DATE '2025-07-27',
  DATE '2025-07-28', DATE '2025-07-29', DATE '2025-07-31', DATE '2025-08-01', DATE '2025-08-02',
  DATE '2025-08-03', DATE '2025-08-04', DATE '2025-08-05', DATE '2025-08-06', DATE '2025-08-07',
  DATE '2025-08-08', DATE '2025-08-09', DATE '2025-08-10', DATE '2025-08-11', DATE '2025-08-12',
  DATE '2025-08-13', DATE '2025-08-14', DATE '2025-08-15', DATE '2025-08-16', DATE '2025-08-17',
  DATE '2025-08-18', DATE '2025-08-19', DATE '2025-08-21', DATE '2025-08-22', DATE '2025-08-27',
  DATE '2025-09-03', DATE '2025-12-26', DATE '2026-03-07', DATE '2026-09-06', DATE '2026-10-05',
  DATE '2026-10-26'];
SELECT FORMAT_DATE('%Y-%m', data_ordem) AS mes,
  ROUND(SUM(valor_total_transacao_bruto), 2) AS valor_bruto,
  SUM(quantidade_total_transacao) AS transacoes
FROM `rj-smtr.financeiro.bilhetagem_servico_operador_dia`
WHERE data_ordem BETWEEN '2024-10-01' AND '2026-11-24'
  AND data_ordem NOT IN UNNEST(fora)
GROUP BY mes
ORDER BY mes;
```

- [ ] **Rosca "Valor bruto por consórcio"** e **tabela "Receita das passagens por linha"**
  - **Conta:**
    - Somas do período recente.
    - **Valor por transação** = valor bruto ÷ transações. As gratuidades estão nas transações, por
      isso linhas com muita gratuidade têm valor por transação menor.

```sql
DECLARE inicio DATE DEFAULT '2026-10-28';
DECLARE fim DATE DEFAULT '2026-11-24';
SELECT
  COALESCE(consorcio, '(não informado)') AS consorcio,
  COALESCE(servico_jae, '(não informado)') AS linha,
  COALESCE(descricao_servico_jae, '(não informado)') AS descricao,
  ROUND(SUM(valor_total_transacao_bruto), 2) AS valor_bruto,
  SUM(quantidade_total_transacao) AS transacoes,
  SUM(quantidade_transacao_gratuidade) AS gratuidades,
  SUM(quantidade_transacao_integracao) AS integracoes,
  ROUND(SUM(valor_total_transacao_bruto) / NULLIF(SUM(quantidade_total_transacao), 0), 2) AS valor_por_transacao
FROM `rj-smtr.financeiro.bilhetagem_servico_operador_dia`
WHERE data_ordem BETWEEN inicio AND fim
GROUP BY consorcio, linha, descricao
ORDER BY valor_bruto DESC;
```

Para a rosca por consórcio, some a coluna `valor_bruto` por consórcio. Também dá para trocar a
última parte por `GROUP BY consorcio`.

### 9.5 Seção "Viagens e velocidade"

Base: [rj-smtr.monitoramento.viagem_valida](https://console.cloud.google.com/bigquery?p=rj-smtr&d=monitoramento&t=viagem_valida&page=table).
- Período: **25/10 a 21/11/2026**, com só **25 dias com dado**; 14, 15 e 16/11 ficaram fora.
- É uma tabela de monitoramento da SMTR, não a base do subsídio.

- [ ] **Gráfico "Velocidade média por consórcio e tipo de dia"** e **tabela "Viagens por linha"**
  - **Conta:**
    - Viagens por dia = viagens ÷ dias com dado.
    - Veículos por dia = soma dos veículos diferentes de cada dia ÷ dias com dado.
    - **Velocidade média** = soma de (velocidade média do dia × viagens) ÷ soma das viagens.
  - **Atenção:** o gráfico do site mostra só três tipos de dia e deixa o **sábado de fora**
    (Pendências).

```sql
DECLARE inicio DATE DEFAULT '2026-10-25';
DECLARE fim DATE DEFAULT '2026-11-21';
DECLARE fora ARRAY<DATE> DEFAULT [DATE '2026-11-14', DATE '2026-11-15', DATE '2026-11-16'];
WITH dia AS (
  SELECT data,
    COALESCE(sistema, '(não informado)') AS sistema,
    COALESCE(tipo_dia, '(não informado)') AS tipo_dia,
    COALESCE(consorcio, '(não informado)') AS consorcio,
    COALESCE(servico, '(não informado)') AS servico,
    COUNT(*) AS viagens,
    COUNT(DISTINCT id_veiculo) AS veiculos,
    AVG(velocidade_media) AS velocidade
  FROM `rj-smtr.monitoramento.viagem_valida`
  WHERE data BETWEEN inicio AND fim AND data NOT IN UNNEST(fora)
  GROUP BY 1, 2, 3, 4, 5
)
-- Tabela "Viagens por linha"
SELECT servico AS linha, sistema, consorcio,
  ROUND(SUM(viagens) / (SELECT COUNT(DISTINCT data) FROM dia), 1) AS viagens_por_dia,
  ROUND(SUM(veiculos) / (SELECT COUNT(DISTINCT data) FROM dia), 1) AS veiculos_por_dia,
  ROUND(SUM(velocidade * viagens) / SUM(viagens), 1) AS velocidade_media
FROM dia
GROUP BY linha, sistema, consorcio
ORDER BY viagens_por_dia DESC;
```

Para o gráfico de velocidade, apague tudo o que vem depois de `-- Tabela "Viagens por linha"` e
ponha no lugar:

```sql
SELECT tipo_dia, consorcio,
  ROUND(SUM(velocidade * viagens) / SUM(viagens), 1) AS velocidade_media
FROM dia
GROUP BY tipo_dia, consorcio
ORDER BY consorcio, tipo_dia;
```

### 9.6 Seção "Subsídio por linha em out/26" (tabela)

- [ ] **Colunas Subsídio apurado, Viagens remuneradas, Km remunerada, Rodada / planejada, Faixas
  abaixo de 60% e Glosa por tecnologia**
  - **Conta:**
    - Somas do mês por linha, nas duas tabelas do subsídio.
    - Rodada / planejada = km apurada nas faixas ÷ km planejada.
    - Faixas = "x de y" com operação abaixo de 60%.

```sql
DECLARE inicio DATE DEFAULT '2026-10-01';
DECLARE fim DATE DEFAULT '2026-10-31';
WITH valor AS (
  SELECT servico,
    ROUND(SUM(IF(indicador_viagem_dentro_limite, distancia_planejada * subsidio_km, 0)), 2) AS subsidio_apurado,
    COUNTIF(indicador_viagem_dentro_limite) AS viagens_remuneradas,
    ROUND(SUM(IF(indicador_viagem_dentro_limite, distancia_planejada, 0)), 2) AS km_remunerada,
    ROUND(SUM(IFNULL(valor_glosado_tecnologia, 0)), 2) AS glosa_tecnologia
  FROM `rj-smtr.dashboard_subsidio_sppo.viagens_remuneradas`
  WHERE data BETWEEN inicio AND fim AND servico IS NOT NULL
  GROUP BY servico
),
operacao AS (
  SELECT servico, ANY_VALUE(COALESCE(consorcio, '(não informado)')) AS consorcio,
    SUM(km_planejada_faixa) AS km_planejada,
    SUM(km_apurada_faixa) AS km_apurada,
    COUNT(*) AS faixas,
    COUNTIF(pof < 60) AS faixas_abaixo_60
  FROM `rj-smtr.subsidio.percentual_operacao_faixa_horaria`
  WHERE data BETWEEN inicio AND fim AND servico IS NOT NULL
  GROUP BY servico
)
SELECT servico AS linha, o.consorcio, v.subsidio_apurado, v.viagens_remuneradas, v.km_remunerada,
  ROUND(100 * o.km_apurada / NULLIF(o.km_planejada, 0), 1) AS pct_rodada_planejada,
  CONCAT(CAST(o.faixas_abaixo_60 AS STRING), ' de ', CAST(o.faixas AS STRING)) AS faixas_abaixo_60,
  v.glosa_tecnologia
FROM valor AS v
FULL OUTER JOIN operacao AS o USING (servico)
ORDER BY v.subsidio_apurado DESC;
```

- [x] Conferido antes: linha 100 em 31/10/2026 dá R$ 7.153,59, 242 viagens e 3.651,21 km, iguais
  ao [Painel de Subsídios da Prefeitura](https://app.powerbi.com/view?r=eyJrIjoiMGU4MGFkZDctMjljOC00YmNmLTgyY2MtOTFmZjMxZTBmODk3IiwidCI6IjkwNzI2YWVlLWQwMmMtNDlmZS05ODlmLTQ1ZGVmM2QwNjlkYyJ9).
- [ ] Repetir com mais duas ou três linhas no Painel de Subsídios: troque o período da consulta
  acima por um dia só.

---

## 10. Menu Dinheiro e fiscalização → aba Fiscalização

**Base:** [rj-smtr.monitoramento.autuacao_disciplinar_historico](https://console.cloud.google.com/bigquery?p=rj-smtr&d=monitoramento&t=autuacao_disciplinar_historico&page=table).
- Só modos de transporte público: ônibus, BRT, STPL, complementar e especial complementar.
- Cada auto entra uma vez, na versão mais recente.
- "Pago" = tem data de pagamento.
- **71 dias ficaram fora do site** (Apêndice B): 41 que não estão no histórico e 30 gravados antes
  de existir a coluna "modo". As consultas os excluem.

### 10.1 Cartões do topo (de 22/11/2025 a 21/11/2026)

- [ ] **"autuações …"**, **"valor das autuações no mesmo período"** e **"das autuações já foram
  pagas"**

```sql
DECLARE inicio DATE DEFAULT '2025-11-22';
DECLARE fim DATE DEFAULT '2026-11-21';
DECLARE fora ARRAY<DATE> DEFAULT [
  DATE '2025-11-22', DATE '2025-11-30', DATE '2025-12-14', DATE '2025-12-21', DATE '2025-12-25',
  DATE '2026-01-02', DATE '2026-01-03', DATE '2026-01-17', DATE '2026-01-18', DATE '2026-02-07',
  DATE '2026-02-14', DATE '2026-02-22', DATE '2026-02-23', DATE '2026-02-27', DATE '2026-03-01',
  DATE '2026-03-07', DATE '2026-03-08', DATE '2026-03-14', DATE '2026-03-15', DATE '2026-03-20',
  DATE '2026-03-28', DATE '2026-03-29', DATE '2026-04-03', DATE '2026-04-04', DATE '2026-04-12',
  DATE '2026-04-18', DATE '2026-04-19', DATE '2026-04-21', DATE '2026-04-23', DATE '2026-04-25',
  DATE '2026-04-27', DATE '2026-05-02', DATE '2026-05-03', DATE '2026-05-10', DATE '2026-05-16',
  DATE '2026-05-23', DATE '2026-05-24', DATE '2026-05-31', DATE '2026-06-20', DATE '2026-06-28',
  DATE '2026-07-12', DATE '2026-07-17', DATE '2026-07-26', DATE '2026-08-02', DATE '2026-08-09',
  DATE '2026-08-15', DATE '2026-08-16', DATE '2026-08-22', DATE '2026-08-30', DATE '2026-09-05',
  DATE '2026-09-06', DATE '2026-09-07', DATE '2026-09-13', DATE '2026-09-14', DATE '2026-10-03',
  DATE '2026-10-04', DATE '2026-10-09', DATE '2026-10-11', DATE '2026-10-17', DATE '2026-10-18',
  DATE '2026-10-22', DATE '2026-11-02', DATE '2026-11-18'];
WITH autos AS (
  SELECT data, servico, id_infracao, status, valor, data_pagamento
  FROM `rj-smtr.monitoramento.autuacao_disciplinar_historico`
  WHERE data BETWEEN inicio AND fim AND data NOT IN UNNEST(fora)
    AND UPPER(modo) IN ('ONIBUS', 'BRT', 'STPL', 'COMPLEMENTAR', 'ESPECIAL COMPLEMENTA')
  QUALIFY ROW_NUMBER() OVER (PARTITION BY id_auto_infracao ORDER BY datetime_ultima_atualizacao DESC) = 1
)
SELECT COUNT(*) AS autuacoes,
  ROUND(SUM(valor), 2) AS valor,
  COUNTIF(data_pagamento IS NOT NULL) AS pagas,
  ROUND(100 * COUNTIF(data_pagamento IS NOT NULL) / COUNT(*), 1) AS pct_pagas
FROM autos;
```

- [ ] **"ônibus com lacre sem baixa no registro"**: ver item 10.4.

### 10.2 Seção "Autuações"

- [ ] **Gráfico "Autuações por mês, pela situação do auto"** e **rosca "Situação dos autos"**
  - **Conta:**
    - Autos por mês da data do auto, desde out/2024, empilhados pelas 4 situações mais comuns; o
      resto vai para "Outras".
    - A rosca soma o período todo.

```sql
DECLARE fora ARRAY<DATE> DEFAULT [
  DATE '2024-10-02', DATE '2024-12-22', DATE '2024-12-25', DATE '2025-08-02', DATE '2025-09-06',
  DATE '2025-09-21', DATE '2025-10-11', DATE '2025-10-29', DATE '2025-11-22', DATE '2025-11-30',
  DATE '2025-12-14', DATE '2025-12-21', DATE '2025-12-25', DATE '2026-01-02', DATE '2026-01-03',
  DATE '2026-01-17', DATE '2026-01-18', DATE '2026-02-07', DATE '2026-02-14', DATE '2026-02-22',
  DATE '2026-02-23', DATE '2026-02-27', DATE '2026-03-01', DATE '2026-03-07', DATE '2026-03-08',
  DATE '2026-03-14', DATE '2026-03-15', DATE '2026-03-20', DATE '2026-03-28', DATE '2026-03-29',
  DATE '2026-04-03', DATE '2026-04-04', DATE '2026-04-12', DATE '2026-04-18', DATE '2026-04-19',
  DATE '2026-04-21', DATE '2026-04-23', DATE '2026-04-25', DATE '2026-04-27', DATE '2026-05-02',
  DATE '2026-05-03', DATE '2026-05-10', DATE '2026-05-16', DATE '2026-05-23', DATE '2026-05-24',
  DATE '2026-05-31', DATE '2026-06-20', DATE '2026-06-28', DATE '2026-07-12', DATE '2026-07-17',
  DATE '2026-07-26', DATE '2026-08-02', DATE '2026-08-09', DATE '2026-08-15', DATE '2026-08-16',
  DATE '2026-08-22', DATE '2026-08-30', DATE '2026-09-05', DATE '2026-09-06', DATE '2026-09-07',
  DATE '2026-09-13', DATE '2026-09-14', DATE '2026-10-03', DATE '2026-10-04', DATE '2026-10-09',
  DATE '2026-10-11', DATE '2026-10-17', DATE '2026-10-18', DATE '2026-10-22', DATE '2026-11-02',
  DATE '2026-11-18'];
WITH autos AS (
  SELECT data, COALESCE(status, '(não informado)') AS situacao
  FROM `rj-smtr.monitoramento.autuacao_disciplinar_historico`
  WHERE data BETWEEN '2024-10-01' AND '2026-11-21' AND data NOT IN UNNEST(fora)
    AND UPPER(modo) IN ('ONIBUS', 'BRT', 'STPL', 'COMPLEMENTAR', 'ESPECIAL COMPLEMENTA')
  QUALIFY ROW_NUMBER() OVER (PARTITION BY id_auto_infracao ORDER BY datetime_ultima_atualizacao DESC) = 1
)
SELECT FORMAT_DATE('%Y-%m', data) AS mes, situacao, COUNT(*) AS autuacoes
FROM autos
GROUP BY mes, situacao
ORDER BY mes, autuacoes DESC;
```

Para a rosca, troque as três últimas linhas por
`SELECT situacao, COUNT(*) AS autuacoes FROM autos GROUP BY situacao ORDER BY autuacoes DESC;`.

- [ ] **Gráfico "As 12 infrações mais frequentes"**
  - **Conta:** total por código de infração da SMTR, de 22/11/2025 a 21/11/2026.
  - **Como reproduzir:** use a consulta do item 10.1 e troque o `SELECT` final por:

```sql
SELECT COALESCE(CAST(id_infracao AS STRING), '(não informado)') AS infracao,
  COUNT(*) AS autuacoes
FROM autos
GROUP BY infracao
ORDER BY autuacoes DESC
LIMIT 12;
```

### 10.3 Seção "Por linha"

- [ ] **Gráfico "As 12 linhas com mais autuações"** e **tabela "Autuações por linha"**
  - **Conta:**
    - Somas de 22/11/2025 a 21/11/2026. % pagas = pagas ÷ autuações.
    - O gráfico deixa de fora os autos sem linha; na tabela eles aparecem como "(não informado)".
  - **Como reproduzir:** use a consulta do item 10.1 e troque o `SELECT` final por:

```sql
SELECT COALESCE(servico, '(não informado)') AS linha,
  COUNT(*) AS autuacoes,
  ROUND(SUM(valor), 2) AS valor,
  COUNTIF(data_pagamento IS NOT NULL) AS pagas,
  ROUND(100 * COUNTIF(data_pagamento IS NOT NULL) / COUNT(*), 1) AS pct_pagas
FROM autos
GROUP BY linha
ORDER BY autuacoes DESC;
```

### 10.4 Seção "Ônibus lacrados" e o cartão de lacres

Base: [rj-smtr.monitoramento.veiculo_fiscalizacao_lacre](https://console.cloud.google.com/bigquery?p=rj-smtr&d=monitoramento&t=veiculo_fiscalizacao_lacre&page=table),
retrato de 25/11/2026, lacres desde 01/10/2024.
- **Atenção:** a tabela tem **uma linha por lacre e auto de infração**. Desde 24/12/2026 o site separa
  **ônibus diferentes** (número principal) de **registros** (linhas da tabela), em `pipeline/src/painel/lacracoes.py`.
  O número do ônibus é comparado sem espaços, porque a fonte traz alguns com espaço na frente.
- Registro sem data de fim é "sem baixa". Não prova que o ônibus siga lacrado nem que rode lacrado.
- Em 25/11/2026 eram 2.297 linhas para 1.418 lacres diferentes (veículo + data de início).

- [ ] **Gráfico "Ônibus lacrados por mês"**, **barras "Lacres sem baixa, por consórcio"** e **cartão "ônibus com
  lacre sem baixa no registro"**
  - **Conta:**
    - Ônibus diferentes por mês de início (registros em "Ver dados").
    - Ônibus diferentes e registros sem data de fim, por consórcio e no total.
    - Ônibus não se somam entre meses nem entre consórcios: o mesmo pode aparecer em mais de um.
  - **Referência:** no retrato de 18/12/2026, 123 ônibus em 217 registros (Nota Técnica v2). O site usa o último retrato.

```sql
SELECT FORMAT_DATE('%Y-%m', data_inicio_lacre) AS mes,
  COALESCE(consorcio, '(não informado)') AS consorcio,
  COUNT(*) AS registros,
  COUNT(DISTINCT TRIM(id_veiculo)) AS onibus,
  COUNTIF(data_fim_lacre IS NULL) AS registros_sem_baixa,
  COUNT(DISTINCT IF(data_fim_lacre IS NULL, TRIM(id_veiculo), NULL)) AS onibus_sem_baixa
FROM `rj-smtr.monitoramento.veiculo_fiscalizacao_lacre`
WHERE data_inicio_lacre >= '2024-10-01'
GROUP BY mes, consorcio
ORDER BY mes, consorcio;
```

Os registros podem ser somados. Os ônibus, não: para o gráfico por mês, tire o consórcio do `GROUP BY`; para as barras, tire o
mês; para o cartão, tire os dois.

---

## 11. Menu Dinheiro e fiscalização → aba Frota (uso interno)

Só tem conteúdo no computador do gabinete. Os dados são por veículo (placa e permissão), por isso
**nunca vão para o Git nem para o site publicado**.

- **Seções:**
  - Cartões do topo
  - Cada veículo
  - As 50 placas com mais autos de infração
  - Autos por permissão
  - Autos de infração
  - Lacres
- **Consultas:** as que o robô usa ficam em `pipeline/src/painel/consultas_internas/`:
  - `frota.sql`
  - `autuacoes_veiculo.sql`
  - `lacres_veiculo.sql`
  - `viagens_veiculo.sql`
- **Para reproduzir:**
  - Abra o arquivo, troque `@inicio` e `@fim` por datas entre aspas (ex.: `'2026-10-01'`) e rode no
    BigQuery.
  - O período de cada seção está escrito no título dela na aba.
- Não copie esses resultados para fora do computador do gabinete.

---

## 12. Menu Entenda os dados → abas Glossário e Sobre os dados

Só textos explicativos, sem números calculados.
- [ ] Revisar os textos; todos são rascunho até o gabinete aprovar.
- [ ] Na aba **Sobre os dados**, as fontes listadas batem com o **Apêndice A**.

---

## Apêndice A. Fontes oficiais

### A.1 Tabelas do data lake (BigQuery)

| Tabela | Abrir no BigQuery | Código da SMTR | Abas |
|---|---|---|---|
| `rj-smtr.bilhetagem.passageiro_hora` | [abrir](https://console.cloud.google.com/bigquery?p=rj-smtr&d=bilhetagem&t=passageiro_hora&page=table) | [passageiro_hora.sql](https://github.com/prefeitura-rio/pipelines_rj_smtr/blob/main/queries/models/bilhetagem/passageiro_hora.sql) | Demanda, Gratuidade, BRT, Nota das linhas |
| `rj-smtr.bilhetagem.passageiro_tile_hora` | [abrir](https://console.cloud.google.com/bigquery?p=rj-smtr&d=bilhetagem&t=passageiro_tile_hora&page=table) | [passageiro_tile_hora.sql](https://github.com/prefeitura-rio/pipelines_rj_smtr/blob/main/queries/models/bilhetagem/passageiro_tile_hora.sql) | Mapa de calor |
| `rj-smtr.financeiro.bilhetagem_servico_operador_dia` | [abrir](https://console.cloud.google.com/bigquery?p=rj-smtr&d=financeiro&t=bilhetagem_servico_operador_dia&page=table) | [bilhetagem_servico_operador_dia.sql](https://github.com/prefeitura-rio/pipelines_rj_smtr/blob/main/queries/models/financeiro/bilhetagem_servico_operador_dia.sql) | Subsídio (receita) |
| `rj-smtr.dashboard_subsidio_sppo.viagens_remuneradas` | [abrir](https://console.cloud.google.com/bigquery?p=rj-smtr&d=dashboard_subsidio_sppo&t=viagens_remuneradas&page=table) | [viagens_remuneradas.sql](https://github.com/prefeitura-rio/pipelines_rj_smtr/blob/main/queries/models/dashboard_subsidio_sppo/viagens_remuneradas.sql) | Subsídio |
| `rj-smtr.subsidio.percentual_operacao_faixa_horaria` | [abrir](https://console.cloud.google.com/bigquery?p=rj-smtr&d=subsidio&t=percentual_operacao_faixa_horaria&page=table) | [percentual_operacao_faixa_horaria.sql](https://github.com/prefeitura-rio/pipelines_rj_smtr/blob/main/queries/models/subsidio/percentual_operacao_faixa_horaria.sql) | Subsídio |
| `rj-smtr.monitoramento.viagem_valida` | [abrir](https://console.cloud.google.com/bigquery?p=rj-smtr&d=monitoramento&t=viagem_valida&page=table) | [viagem_valida.sql](https://github.com/prefeitura-rio/pipelines_rj_smtr/blob/main/queries/models/monitoramento/viagem_valida.sql) | Subsídio (viagens) |
| `rj-smtr.monitoramento.autuacao_disciplinar_historico` | [abrir](https://console.cloud.google.com/bigquery?p=rj-smtr&d=monitoramento&t=autuacao_disciplinar_historico&page=table) | [autuacao_disciplinar_historico.sql](https://github.com/prefeitura-rio/pipelines_rj_smtr/blob/main/queries/models/monitoramento/autuacao_disciplinar_historico.sql) | Fiscalização |
| `rj-smtr.monitoramento.veiculo_fiscalizacao_lacre` | [abrir](https://console.cloud.google.com/bigquery?p=rj-smtr&d=monitoramento&t=veiculo_fiscalizacao_lacre&page=table) | [veiculo_fiscalizacao_lacre.sql](https://github.com/prefeitura-rio/pipelines_rj_smtr/blob/main/queries/models/monitoramento/veiculo_fiscalizacao_lacre.sql) | Fiscalização |
| `rj-smtr.cadastro.servicos` | [abrir](https://console.cloud.google.com/bigquery?p=rj-smtr&d=cadastro&t=servicos&page=table) | [servicos.sql](https://github.com/prefeitura-rio/pipelines_rj_smtr/blob/main/queries/models/cadastro/servicos.sql) | BRT (coordenadas) |
| `rj-smtr.cadastro.servico_operadora` + `operadoras` | [abrir](https://console.cloud.google.com/bigquery?p=rj-smtr&d=cadastro&t=servico_operadora&page=table) | [servico_operadora.sql](https://github.com/prefeitura-rio/pipelines_rj_smtr/blob/main/queries/models/cadastro/servico_operadora.sql) | Nota das linhas (coluna Empresa) |
| `datario.dados_mestres.bairro` | [abrir](https://console.cloud.google.com/bigquery?p=datario&d=dados_mestres&t=bairro&page=table) | Escritório de Dados ([data.rio](https://www.data.rio/)) | Mapa de calor, BRT |

As consultas exatas que o robô roda ficam em `pipeline/src/painel/consultas/`, uma por fonte.

### A.2 IQT (PDFs da SMTR)

Página oficial: <https://transportes.prefeitura.rio/indicequalidadesppo/>. Os PDFs também ficam
em `dados/fontes/iqt/`, com link, data e código de conferência (SHA-256) em
`dados/fontes/iqt/origem.json`.

| Trimestre | Relatório |
|---|---|
| 4T/2024 | [Resultado 4T_2024](https://transportes.prefeitura.rio/wp-content/uploads/sites/31/2025/05/SMTR-_-Resultado-do-Indice-de-Qualidade-de-Transportes-do-SPPO-4T_2024-1.pdf) |
| 1T/2025 | [Resultado 1T_2025](https://transportes.prefeitura.rio/wp-content/uploads/sites/31/2025/06/SMTR-_-Resultado-do-Indice-de-Qualidade-de-Transportes-do-SPPO-1T_2025.pdf) |
| 2T/2025 | [Resultado 2T_2025 v1](https://transportes.prefeitura.rio/wp-content/uploads/sites/31/2025/09/SMTR-_-Resultado-do-Indice-de-Qualidade-de-Transportes-do-SPPO-2T_2025-v1.pdf) |
| 3T/2025 | [Resultado 3T_2025 v0](https://transportes.prefeitura.rio/wp-content/uploads/sites/31/2025/12/SMTR-_-Resultado-do-Indice-de-Qualidade-de-Transportes-do-SPPO-3T_2025-v0.pdf) |
| 4T/2025 | [Resultado 4T_2025 v0](https://transportes.prefeitura.rio/wp-content/uploads/sites/31/2026/03/SMTR-_-Resultado-do-Indice-de-Qualidade-de-Transportes-do-SPPO-4T_2025-v0-1.pdf) |
| 1T/2026 | [Resultados Agregados 1T_2026](https://transportes.prefeitura.rio/wp-content/uploads/sites/31/2026/05/SMTR-_-Resultados-Agregados-do-Indice-de-Qualidade-de-Transportes-do-SPPO-1T_2026.pdf) |
| 2T/2026 | [Resultados Agregados 2T_2026 (Apuração SMTR)](https://transportes.prefeitura.rio/wp-content/uploads/sites/31/2026/08/SMTR-_-Resultados-Agregados-do-Indice-de-Qualidade-de-Transportes-do-SPPO-2T_2026-Apuracao-SMTR.pdf) |
| 3T/2026 | [Resultados Agregados 3T2026](https://transportes.prefeitura.rio/wp-content/uploads/sites/31/2026/11/SMTR-Resultados-Agregados-do-Indice-de-Qualidade-de-Transportes-do-SPPO-3T2026.pdf) |
| Metodologia | [Nota Técnica 01/2025](https://transportes.prefeitura.rio/wp-content/uploads/sites/31/2025/09/Nota-Tecnica-01_2025-Calculo-e-Metodologia-do-Indice-de-Qualidade-de-Transportes-do-SPPO.pdf) e [tabela do índice](https://transportes.prefeitura.rio/wp-content/uploads/sites/31/2026/06/tabela_indice_qualidade_.pdf) |

### A.3 Referência oficial do subsídio

[Painel de Subsídios da Prefeitura (Power BI)](https://app.powerbi.com/view?r=eyJrIjoiMGU4MGFkZDctMjljOC00YmNmLTgyY2MtOTFmZjMxZTBmODk3IiwidCI6IjkwNzI2YWVlLWQwMmMtNDlmZS05ODlmLTQ1ZGVmM2QwNjlkYyJ9).

---

## Apêndice B. Dias que ficaram fora do site

Situação do histórico em 26/11/2026. As consultas acima já excluem estes dias.

- **Embarques do Jaé** (Demanda, Gratuidade, BRT, Mapa de calor):
  - **25/10/2026**, retido na conferência automática do robô.
  - Outubro de 2026 aparece no site sem esse dia.
- **Receita das passagens** (46 dias):
  - **Quase todo julho e agosto de 2025.** Julho: 10 a 15, 17 a 22, 26 a 29 e 31. Agosto: 1º a
    19, 21, 22 e 27.
  - **Outros dias:** 15/11/2024, 03/09/2025, 26/12/2025, 07/03/2026, 06/09/2026, 05/10/2026 e
    26/10/2026.
  - Por isso **julho e agosto de 2025 aparecem bem menores** no gráfico de receita.
- **Autuações** (71 dias):
  - **41 dias sem arquivo no histórico:** 22/12/2024, 25/12/2024, 21/09/2025, 11/10/2025,
    14/12/2025, 21/12/2025, 25/12/2025, 03/01/2026, 07/02/2026, 23/02/2026, 27/02/2026,
    07/03/2026, 08/03/2026, 14/03/2026, 15/03/2026, 28/03/2026, 29/03/2026, 03/04/2026,
    04/04/2026, 18/04/2026, 21/04/2026, 25/04/2026, 10/05/2026, 31/05/2026, 28/06/2026,
    12/07/2026, 17/07/2026, 26/07/2026, 02/08/2026, 15/08/2026, 22/08/2026, 30/08/2026,
    14/09/2026, 03/10/2026, 04/10/2026, 09/10/2026, 17/10/2026, 18/10/2026, 22/10/2026,
    02/11/2026 e 18/11/2026.
    - Podem ser dias sem nenhum auto na fonte ou dias retidos. A consulta abaixo mostra se a
      fonte tem autos nesses dias.
  - **30 dias gravados antes de existir a coluna "modo"**, que o site deixa de fora: 02/10/2024,
    02/08/2025, 06/09/2025, 29/10/2025, 22/11/2025, 30/11/2025, 02/01/2026, 17/01/2026,
    18/01/2026, 14/02/2026, 22/02/2026, 01/03/2026, 20/03/2026, 12/04/2026, 19/04/2026,
    23/04/2026, 27/04/2026, 02/05/2026, 03/05/2026, 16/05/2026, 23/05/2026, 24/05/2026,
    20/06/2026, 09/08/2026, 16/08/2026, 05/09/2026, 06/09/2026, 07/09/2026, 13/09/2026 e
    11/10/2026.
- **Subsídio (valor) e viagens:** 14, 15 e 16/11/2026, ainda não apurados quando o site foi
  montado.

Quantos autos a fonte tem em cada um dos 41 dias sem arquivo:

```sql
SELECT data, COUNT(DISTINCT id_auto_infracao) AS autos
FROM `rj-smtr.monitoramento.autuacao_disciplinar_historico`
WHERE data IN ('2024-12-22', '2024-12-25', '2025-09-21', '2025-10-11', '2025-12-14', '2025-12-21',
  '2025-12-25', '2026-01-03', '2026-02-07', '2026-02-23', '2026-02-27', '2026-03-07', '2026-03-08',
  '2026-03-14', '2026-03-15', '2026-03-28', '2026-03-29', '2026-04-03', '2026-04-04', '2026-04-18',
  '2026-04-21', '2026-04-25', '2026-05-10', '2026-05-31', '2026-06-28', '2026-07-12', '2026-07-17',
  '2026-07-26', '2026-08-02', '2026-08-15', '2026-08-22', '2026-08-30', '2026-09-14', '2026-10-03',
  '2026-10-04', '2026-10-09', '2026-10-17', '2026-10-18', '2026-10-22', '2026-11-02', '2026-11-18')
  AND UPPER(modo) IN ('ONIBUS', 'BRT', 'STPL', 'COMPLEMENTAR', 'ESPECIAL COMPLEMENTA')
GROUP BY data
ORDER BY data;
```

---

## Privacidade

- [ ] Nenhuma tabela do site mostra placa, CPF/CNPJ, cartão ou passageiro individual. A
  verificação automática do robô (`test_nenhuma_consulta_traz_dados_pessoais`) barra essas
  consultas.
- [ ] O mapa de calor não mostra hexágono com menos de 10 embarques no dia.
- [ ] A aba Frota só tem conteúdo no computador do gabinete (item 11).

---

## Pendências (decisão do gabinete)

**Números que precisam de decisão**
- [ ] **Autuações sem "modo":** 30 dias de autuações foram gravados antes de existir a coluna
  "modo" e ficam fora do site (Apêndice B). O robô pode reler esses dias pelo fluxo "Atualizar
  dados", com uma data de início.
- [x] **Lacres:** resolvido em 24/12/2026. O número principal passou a ser o de ônibus diferentes, com os
  registros ao lado (item 10.4).
- [ ] **Velocidade sem sábado:** o gráfico *Velocidade média por consórcio e tipo de dia* não
  mostra o sábado. Precisa de correção no site.
- [x] **"Abaixo de 60%":** resolvido em 24/12/2026. A conta mudou para "menor que 60", como na tabela de
  penalidades da SMTR, e o texto acompanhou.
- [ ] **Receita de julho e agosto de 2025:** 39 dias desses meses ficaram fora do site. Decidir se
  o robô relê esses dias ou se o gráfico avisa.
- [ ] **Autos sem linha:** 3.446 autos sem linha informada. São vans?

**Outras pendências**
- [ ] **Exceções do `CLAUDE.md`:** confirmar a camada interna da frota e o repositório privado.
- [ ] **Coletor do IQT:** reinstalar no computador do gabinete.
- [ ] **Textos:** revisar os textos do site; todos são rascunho.


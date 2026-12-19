# Estudo de lotação (Etapa 4, Rodada C, 19/12/2026): só uso interno

**Nada deste estudo aparece no site.** O componente de lotação está pronto e desligado (`PUBLIC_EXIBIR_LOTACAO=0`, padrão).
Ele só deve ser ligado depois que a equipe validar o método nas ruas e definir os limites. Qualquer número que for ao público
leva o rótulo **"estimativa experimental"**, o período e a fonte.

## Como reproduzir

```bash
cd pipeline
GCP_PROJECT=painel-transporte-rio .venv/Scripts/python.exe -m painel estudo-lotacao            # linhas padrão
GCP_PROJECT=painel-transporte-rio .venv/Scripts/python.exe -m painel estudo-lotacao --linhas 232 474
```

Saídas: `docs/estudo-lotacao/resultado.json` e `docs/estudo-lotacao/resultado.md` (tabela por linha e por hora). Código em
`pipeline/src/painel/lotacao.py` e `pipeline/src/painel/consultas_estudo/capacidade_viagens_hora.sql`; testes em
`pipeline/tests/test_lotacao.py`. Custo da rodada de 19/12/2026 no BigQuery: cerca de 0,05 GB lidos.

## Método

Para cada linha e cada hora dos **dias úteis** de uma janela de 28 dias (a última com viagens apuradas e embarques do Jaé):

1. **Embarques por hora:** total de validações do Jaé na hora (agregado por linha e hora; nenhum cartão, cliente ou transação
   individual é lido ou guardado), dividido pelo número de dias úteis.
2. **Viagens por hora:** viagens apuradas pela Prefeitura (`viagem_valida`) que partiram na hora, divididas pelos dias úteis.
3. **Capacidade:** lugares sentados + em pé do cadastro de licenciamento do veículo que fez cada viagem
   (`veiculo_licenciamento_dia`), em média por hora. A placa só é usada na junção dentro do BigQuery e não sai da consulta.
4. **Índice** = embarques por viagem ÷ capacidade média. Níveis **provisórios**: Baixa abaixo de 0,5; Média de 0,5 a 1,0; Alta
   acima de 1,0. Horas com menos de 20 viagens no período ou com menos de 80% das viagens com capacidade conhecida ficam sem índice.

## Resultado da calibração (dias úteis de 17/11/2026 a 14/12/2026, 19 dias)

| Linha | Capacidade média | Hora mais cheia | Índice máximo | Nível máximo | Horas Baixa/Média/Alta |
|---|---|---|---|---|---|
| 232 | 79,0 | 17h | 0,991 | Média | 2/17/0 |
| 474 | 80,5 | 7h | 0,859 | Média | 7/12/0 |
| 371 | 82,6 | 17h | 1,467 | Alta | 6/12/5 |
| 457 | 84,1 | 18h | 1,629 | Alta | 0/11/8 |
| 483 | 78,3 | 16h | 0,958 | Média | 3/16/0 |
| 397 | 79,2 | 18h | 1,296 | Alta | 0/18/3 |
| 309 | — | — | — | sem índice | — |
| 100 | 82,1 | 17h | 0,962 | Média | 2/16/0 |
| 355 | 77,3 | 18h | 1,602 | Alta | 2/10/7 |
| SP805 | 77,8 | 17h | 1,507 | Alta | 2/10/4 |

Tabela completa por hora em `docs/estudo-lotacao/resultado.md` (gerado pelo comando, não editar à mão).

- **309:** não existe hoje linha com esse código no índice oficial de linhas nem viagens apuradas com ele. Confirmar com a equipe
  qual linha era a pretendida (pode ter sido renumerada).
- O pico da tarde (16h–18h) aparece como a hora mais cheia em 8 das 9 linhas com índice; a 474 tem o pico às 7h.

## Pagamento em dinheiro

O Jaé registra o meio de cada embarque. Nas 9 linhas, no período: Cartão de 50% a 69% dos embarques, QR Code de 22% a 30%,
RioCard de 5% a 28% e NFC abaixo de 0,1%. O meio "Botoeira" (provavelmente o registro manual do motorista, que costuma indicar
pagamento em dinheiro; **indício, não confirmado**) só aparece na 232 (1 embarque) e na 483 (375 embarques, 0,10%). Ou seja,
pagamento em dinheiro praticamente **não aparece** no Jaé: se ele existe na rua, fica fora da conta e o índice subestima a lotação.

## Limites conhecidos

- O Jaé conta **entradas**, não quantas pessoas estão dentro do ônibus. Linhas com muita troca de passageiros no trajeto têm
  índice maior sem estar necessariamente mais cheias num ponto; linhas longas com pouca troca podem estar lotadas com índice médio.
- A hora do embarque não é a hora de partida da viagem (o embarque pode acontecer até uma ou duas horas depois da partida).
- Integrações, gratuidades sem validação e evasão (pular a roleta) não aparecem.
- Os limites 0,5 e 1,0 são chutes iniciais para comparar linhas, não uma medida de conforto.

## Próximos passos (antes de ligar a flag)

1. Equipe de Mobilização conferir no ponto, em 5 a 10 linhas e horários, se "Alta" corresponde a ônibus de fato lotado.
2. Ajustar os limites e decidir se o índice usa só os embarques da primeira metade do trajeto.
3. Fazer o robô publicar `/dados/mapa/lotacao.json` (formato `{ "linhas": { "232": { "horas": { "7": 0.87 } } } }`), só com o
   índice agregado por linha e hora.
4. Ligar `PUBLIC_EXIBIR_LOTACAO=1` nas variáveis do repositório. O cartão da linha passa a mostrar a lotação típica da hora e a
   soma dos relatos "Lotado" da última hora, com o rótulo "estimativa experimental" (`lib/mapa-lotacao.js`,
   `components/ilhas/LotacaoLinha.jsx`). Com a flag desligada, o componente nem é baixado.

# Worker de teste do mapa ao vivo (fase 0)

Teste curto, feito **uma vez**, por quem administra a conta da Cloudflare. Ele **não faz parte do
site** e pode ser apagado ao final. Contexto: `docs/PLANO-MAPA-AO-VIVO.md`, seções 4.2 e 7 (fase 0).

## O que o teste responde

| Pergunta | Por que importa |
|---|---|
| A Prefeitura responde quando a chamada sai da Cloudflare? | O site da SMTR já bloqueia servidores (por isso o coletor do IQT roda num computador do gabinete). Se bloquear a Cloudflare, o plano muda |
| A decodificação do feed cabe nos **10 ms de CPU** do plano gratuito? | Decide se o mapa roda de graça ou se precisa do Workers Paid (US$ 5/mês) |
| Qual o tamanho do retrato da cidade e a idade dos sinais? | Confirma as metas de peso e de atraso do plano |

O Worker devolve **só números agregados**. Nenhuma posição, placa ou número de ordem sai dele (a placa
nem é lida do feed).

## Como rodar (sem instalar nada)

1. Entre em <https://dash.cloudflare.com> → **Workers & Pages** → **Create** → **Create Worker**.
2. Nome: `teste-gtfs-rt` → **Deploy** (pode ser o "Hello World" padrão).
3. Clique em **Edit code**, apague tudo, cole o conteúdo de `index.js` (desta pasta) e clique em **Deploy**.
   **Confira que a conta está no plano gratuito**: é nele que o teste faz sentido.
4. Abra o endereço do Worker (`https://teste-gtfs-rt.<sua-conta>.workers.dev/`).

## Como ler o resultado

**Se abrir um JSON**, a decodificação **coube nos 10 ms**. Confira também:

- `resultados[0].status` = `200`: a Prefeitura aceitou a Cloudflare.
- `veiculos` na casa de 2.500 a 3.500, `rotas_distintas` perto de 350.
- `idade_dos_sinais_s.mediana` perto de 55 (a medição de 08/12 foi 54 s); `maxima` abaixo de 5 min.
- `retrato_compacto_bytes` e, com `?gzip=1`, `retrato_compacto_gzip_bytes` (na amostra local: 43 KB e 30 KB).

**Se aparecer "Error 1102" (Worker exceeded resource limits)**, não coube. É um resultado válido
do teste: significa que o coletor precisa do Workers Paid ou de outra rota (ver o plano, seção 4.2).

**Se aparecer outro erro ou `status` diferente de 200**, copie a resposta inteira e envie ao gabinete.
Um `403` ou `1020` indica que a Prefeitura bloqueou o endereço da Cloudflare.

### Variações úteis (acrescente ao endereço)

| Endereço | Para quê |
|---|---|
| `/?repetir=10` | Decodifica 10 vezes na mesma chamada. Mostra a **margem**: se ainda abre, há folga. Máximo 50 |
| `/?fonte=onibus,brt` | Testa também o feed do BRT |
| `/?gzip=1` | Mede o retrato comprimido (gasta um pouco mais de CPU) |
| `/?centralizada=1` | Testa a API `its.mobilidade.rio` a partir da Cloudflare |

Faça o teste **três ou quatro vezes, em horários diferentes** (inclusive no pico, 17h–19h). Uma execução
isolada pode ter sorte: o limite é por execução.

### Para ver a CPU de fato

**Workers & Pages** → `teste-gtfs-rt` → **Metrics** → **CPU time** (p50 e p99). Esse é o número que
vale para o limite de 10 ms. O Worker não consegue medi-lo por dentro, porque o relógio do Worker não
anda enquanto ele processa.

> **Pista local (não é a Cloudflare):** no computador de desenvolvimento, a primeira decodificação do
> feed de ônibus levou ~26 ms e as seguintes 1 a 4 ms (o Node ainda estava "aquecendo"). Em uma
> execução nova na Cloudflare pode acontecer algo parecido, e a primeira chamada, a frio, pode passar
> de 10 ms. Por isso o teste mede o resultado real, e não a conta de cabeça. Se estourar só a frio, há
> otimizações possíveis (ver o plano) antes de decidir pelo plano pago.

## Teste opcional: agendamento a cada 30 s no plano gratuito

O plano (seção 4.2) quer buscar o feed a cada 30 s. A documentação da Cloudflare não diz se o plano
gratuito permite esperar 30 s dentro de uma execução agendada.

1. No Worker → **Settings** → **Triggers** → **Cron Triggers** → **Add** → `* * * * *` (1 minuto).
2. Em **Logs** (ou `Observability`), aguarde 2 a 3 minutos.
3. Cada minuto deve aparecer uma linha `{"agendado":true,"primeira":[...],"segunda":[...]}` com as
   duas buscas, 30 s afastadas. Se aparecer erro de tempo, anote a mensagem.
4. **Remova o Cron Trigger** ao terminar.

## Depois do teste

- **Apague o Worker** (Settings → Delete). O endereço é público enquanto existir e cada abertura faz
  uma chamada à Prefeitura.
- Envie ao gabinete: o JSON de uma execução normal, o de `?repetir=10`, o valor de **CPU time** (p50 e
  p99) e, se fez, o resultado do agendamento. Isso fecha a decisão D1 do plano.

## Com o wrangler (alternativa para quem usa linha de comando)

Dentro desta pasta, com a conta já autenticada (`wrangler login`):

```
npx wrangler@4 deploy
```

Para apagar: `npx wrangler@4 delete`. O `wrangler.toml` desta pasta não interfere na publicação do
site, que roda `wrangler pages deploy` a partir da raiz do repositório.

## Teste sem Cloudflare (já feito)

`node infra/worker-teste-gtfs-rt/testar-local.mjs caminho/do/feed.bin` confere o decodificador com um
arquivo salvo. Em 08/12/2026, com uma cópia real do feed, o resultado bateu com a leitura de
referência: 2.889 veículos, 356 rotas e 1.434/1.455 por sentido (de 363.874 bytes). Nenhum arquivo do
feed fica no repositório.

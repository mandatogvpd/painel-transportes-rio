# Arquitetura e decisões

## Princípios

1. **Direto na fonte.** Todo número sai do data lake da Prefeitura (BigQuery, projetos `rj-smtr`
   e `datario`) ou dos PDFs oficiais do IQT. Nenhum dado é copiado de outros painéis.
2. **Nada se perde.** O histórico é guardado em arquivos por dia; correções da Prefeitura geram
   versões novas e as antigas continuam no Git. Há ainda uma cópia mensal fora do Git (*release*).
3. **Nada errado vai ao ar sem aviso.** Antes de gravar, o robô confere colunas, valores vazios,
   chaves repetidas e volume. Um dia fora do normal é retido e vira aviso.
4. **Rastreável.** Cada fonte tem sua consulta SQL versionada em `pipeline/src/painel/consultas/`.
5. **Sem senha guardada.** O GitHub Actions entra no Google Cloud por federação de identidade.
6. **Privacidade.** Só números agregados. Nenhuma consulta lê placa, documento, cartão ou
   transação individual (há um teste automático para isso). No mapa, hexágonos com menos de
   10 embarques no dia ficam de fora.

## Fluxo dos dados

```
BigQuery (rj-smtr, datario)
   │  consultas parametrizadas por período (@inicio, @fim), simuladas antes de rodar
   ▼
pipeline/src/painel/atualizar.py
   │  normaliza tipos → confere → divide por dia → checa volume
   ▼
dados/historico/<fonte>/<AAAA>/<AAAA-MM-DD>.parquet     (fontes diárias)
dados/historico/<fonte>/<AAAA-MM-DD>.parquet             (retratos de cadastros)
dados/historico/iqt/<AAAA>T<n>.parquet                   (IQT por trimestre)
dados/execucoes/<AAAA>/<data-hora>.json                  (registro de cada execução)
   │
   ▼  scripts/construir-site.sh → python -m painel preparar-site
site/public/dados/  (gerado no build, fora do Git)
   │
   ▼  astro build
site/dist  → Cloudflare Pages
```

## Decisões

| Tema | Escolha | Por quê |
|---|---|---|
| Armazenamento | Parquet no próprio repositório, um arquivo por dia | Versionado, gratuito, público e auditável; arquivos por dia só crescem (não regravam meses inteiros) |
| Arquivos determinísticos | linhas ordenadas, zstd, sem metadados variáveis | Reprocessar um dia igual gera os mesmos bytes: o Git não registra mudança falsa |
| Correções da Prefeitura | releitura de uma janela por fonte (10 a 90 dias) | Transações atrasadas e revisões de subsídio e multas |
| Dia que some da fonte | o arquivo anterior é mantido | Uma falha momentânea da fonte não apaga histórico |
| Checagem de volume | mediana do mesmo dia da semana (8 semanas); fora de 0,2× a 5× é retido | Pega falhas graves sem confundir fim de semana ou feriado com erro |
| Custo | dry run antes de cada consulta; teto de 25 GB por consulta e 200 GB por execução | Mantém tudo dentro do 1 TB gratuito mensal do BigQuery |
| Site | Astro, estático, sem servidor | Rápido, barato, fácil de manter; filtros pesados rodam no navegador |
| Mapa (próxima fase) | MapLibre + hexágonos da própria SMTR + mapa base OpenFreeMap | Sem chave de API e sem custo |
| Fonte e cores | Poppins (servida pelo próprio site) e a paleta do gabinete | Identidade do mandato sem depender de serviços externos |
| Publicação | `publicar.json` + fluxo do modelo do Mandato GVPD | Padrão da equipe; tokens da Cloudflare ficam na organização |

## Fontes diárias e janelas de releitura

Ver [FONTES.md](FONTES.md).

## O que vem nas próximas fases

- **Fase 1:** abas Nota das linhas (IQT com consórcio e empresa), Mapa de calor com filtros de
  data e território, tabelas com busca, filtros, ordenação e CSV, datas de cobertura em cada aba.
- **Fase 2:** Demanda e pico, Gratuidade e integração, Rankings, BRT, Subsídio, Fiscalização,
  série histórica, fichas por linha e por bairro.
- **Fase 3:** Sistema Rio (IDT, quando publicado), avaliação de GPS em tempo quase real,
  domínio próprio.

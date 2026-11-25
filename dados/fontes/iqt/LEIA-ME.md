# PDFs do IQT

Os relatórios trimestrais do IQT (Índice de Qualidade de Transportes do SPPO) só são publicados
pela SMTR em PDF. Esta pasta guarda os originais, sem alteração.

- O **coletor do gabinete** (`infra/coletor-iqt/`) baixa os PDFs novos do site da SMTR toda semana e os
  envia para esta pasta, com `origem.json` (de onde veio cada PDF, quando e o hash SHA-256).
  O site da SMTR recusa downloads feitos pelos servidores do GitHub.
- Sem o coletor automático, qualquer pessoa do gabinete pode rodar no computador do gabinete
  `python scripts/coletar-iqt.py --enviar` (`infra/coletor-iqt/LEIA-ME-PYTHON.md`).
- **Todo PDF da página do IQT é guardado.** Os relatórios de resultado ficam aqui; a nota técnica e
  as demais tabelas ficam em `complementares/` (o painel não as lê, mas elas ficam preservadas).
  A página de onde tudo vem: <https://transportes.prefeitura.rio/indicequalidadesppo/>.
- Os valores são publicados **exatamente como a SMTR divulgou**, mesmo fora de 0 a 1 (ex.: IR = 1,01
  no 3T/2025). O robô só avisa no resumo, nunca corrige.
- A partir de 2026 os relatórios trazem também o IQT **por consórcio** e **por sociedade
  consorciada**. Eles são gravados em `dados/historico/iqt_consorcio/` e `iqt_sociedade/`, e o IQT
  por consórcio é conferido contra a média dos serviços ponderada pelo km.
- O robô (fluxo **IQT** no GitHub Actions) lê os PDFs desta pasta a cada envio e toda segunda.
- Se um relatório novo não aparecer, baixe o PDF no site da SMTR e envie para esta pasta pelo
  GitHub: **Add file → Upload files**. O robô lê o arquivo em seguida e atualiza o painel.
- Quando há mais de uma versão do mesmo trimestre (v0, v1…), o painel usa a mais nova.
- Se não houver nenhum PDF aqui, o fluxo **IQT** falha e abre um aviso no GitHub (rótulo `robo`).

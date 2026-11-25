# PDFs do IQT

Os relatórios trimestrais do IQT (Índice de Qualidade de Transportes do SPPO) só são publicados
pela SMTR em PDF. Esta pasta guarda os originais, sem alteração.

- O **coletor do gabinete** (`infra/coletor-iqt/`) baixa os PDFs novos do site da SMTR todo dia e os
  envia para esta pasta, com `origem.json` (de onde veio cada PDF, quando e o hash SHA-256).
  O site da SMTR recusa downloads feitos pelos servidores do GitHub.
- Sem o coletor automático, qualquer pessoa do gabinete pode rodar no computador do gabinete
  `python scripts/coletar-iqt.py --enviar` (`infra/coletor-iqt/LEIA-ME-PYTHON.md`).
- O robô (fluxo **IQT** no GitHub Actions) lê os PDFs desta pasta a cada envio e toda segunda.
- Se um relatório novo não aparecer, baixe o PDF no site da SMTR e envie para esta pasta pelo
  GitHub: **Add file → Upload files**. O robô lê o arquivo em seguida e atualiza o painel.
- Quando há mais de uma versão do mesmo trimestre (v0, v1…), o painel usa a mais nova.
- Se não houver nenhum PDF aqui, o fluxo **IQT** falha e abre um aviso no GitHub (rótulo `robo`).

# PDFs do IQT

Os relatórios trimestrais do IQT (Índice de Qualidade de Transportes do SPPO) só são publicados
pela SMTR em PDF. Esta pasta guarda os originais, sem alteração.

- O robô (fluxo **IQT** no GitHub Actions) tenta baixar sozinho os endereços de `urls.txt` e
  procura relatórios novos no site da SMTR toda semana.
- Se um relatório novo não aparecer, baixe o PDF no site da SMTR e envie para esta pasta pelo
  GitHub: **Add file → Upload files**. O robô lê o arquivo em seguida e atualiza o painel.
- Quando há mais de uma versão do mesmo trimestre (v0, v1…), o painel usa a mais nova.
- Se o download automático falhar (o site da SMTR pode bloquear robôs), o fluxo **IQT** termina
  com erro e abre um aviso no GitHub (rótulo `robo`) pedindo o envio manual dos PDFs.

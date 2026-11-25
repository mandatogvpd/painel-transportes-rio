# Dados

Tudo aqui é gerado pelo robô a partir das fontes oficiais. Não edite à mão.

| Pasta | O que guarda |
|---|---|
| `historico/<fonte>/<AAAA>/<AAAA-MM-DD>.parquet` | Um arquivo por dia para as fontes diárias |
| `historico/<fonte>/<AAAA-MM-DD>.parquet` | Retratos de cadastros, gravados só quando mudam |
| `historico/iqt/<AAAA>T<n>.parquet` | Notas do IQT por linha, um arquivo por trimestre |
| `fontes/iqt/` | PDFs originais do IQT |
| `execucoes/<AAAA>/` | Registro de cada execução do robô (o que leu, o que mudou, quanto custou) |

Nada é apagado: quando a Prefeitura corrige um dado, o arquivo do dia é regravado e a versão
anterior continua no histórico do Git. Todo mês, uma cópia completa é guardada como
*release* do repositório.

# Robô de dados

Pacote Python que busca os dados nas fontes oficiais, confere e guarda o histórico em `dados/`.

```bash
uv sync --project pipeline                         # instala
uv run --project pipeline python -m painel --help  # comandos
uv run --project pipeline pytest pipeline/tests     # testes
```

Comandos principais:

| Comando | O que faz |
|---|---|
| `testar-acesso` | Confere se cada tabela do data lake abre e quanto custa ler um dia dela |
| `atualizar` | Busca o que há de novo em cada fonte e grava no histórico |
| `iqt` | Baixa os PDFs do IQT que faltarem, lê e grava as notas por linha |
| `preparar-site` | Gera os arquivos que o site lê, em `site/public/dados/` |

Detalhes em [`docs/ARQUITETURA.md`](../docs/ARQUITETURA.md).

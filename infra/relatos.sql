-- Banco D1 dos relatos rápidos sobre as linhas ("Tudo certo", "Lotado", "Não passou"...).
-- Como ligar (uma vez): npx wrangler d1 create painel-relatos ; npx wrangler d1 execute painel-relatos --remote --file infra/relatos.sql
-- e, no painel do Cloudflare Pages, Settings > Functions > D1 database bindings: variável RELATOS = painel-relatos.
-- Sem dado pessoal: guarda linha, tipo, hora e um código embaralhado do IP (16 caracteres, sal diário) só para limitar abuso.
-- Os relatos valem 1 hora: a própria API apaga o que passou disso a cada leitura e gravação.
CREATE TABLE IF NOT EXISTS relatos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  linha TEXT NOT NULL,
  tipo TEXT NOT NULL,
  criado_em INTEGER NOT NULL, -- milissegundos desde 1970
  ip_hash TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS relatos_linha ON relatos (linha, criado_em);
CREATE INDEX IF NOT EXISTS relatos_hash ON relatos (ip_hash, criado_em);

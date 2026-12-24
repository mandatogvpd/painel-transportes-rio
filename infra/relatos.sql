-- Banco D1 dos relatos rápidos sobre as linhas ("Tudo certo", "Lotado", "Não passou"...).
-- Como ligar (uma vez): npx wrangler d1 create painel-relatos ; npx wrangler d1 execute painel-relatos --remote --file infra/relatos.sql
-- e, no painel do Cloudflare Pages, Settings > Functions > D1 database bindings: variável RELATOS = painel-relatos.
-- Sem dado pessoal: guarda linha, tipo, hora e um código embaralhado do IP (16 caracteres, HMAC com o segredo
-- IP_HASH_SECRET do Pages, muda todo dia) só para limitar abuso. Sem esse segredo, a API recusa os relatos (503).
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
-- Tentativas de enviar e de desfazer (24/12/2026): o limite de 10 por hora conta aqui, e apagar um relato não devolve a vez.
-- Sem linha nem tipo do relato. Também vale 1 hora. Se o banco já existia, rode este arquivo de novo antes de publicar.
CREATE TABLE IF NOT EXISTS relatos_tentativas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip_hash TEXT NOT NULL,
  acao TEXT NOT NULL CHECK (acao IN ('enviar', 'desfazer')),
  criado_em INTEGER NOT NULL -- milissegundos desde 1970
);
CREATE INDEX IF NOT EXISTS relatos_tentativas_hash ON relatos_tentativas (ip_hash, acao, criado_em);
CREATE INDEX IF NOT EXISTS relatos_tentativas_hora ON relatos_tentativas (criado_em);

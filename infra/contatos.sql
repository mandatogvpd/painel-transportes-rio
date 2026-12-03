-- Tabela dos contatos de quem quer acompanhar as atualizações do painel, os novos painéis e os outros
-- levantamentos de dados do mandato (Fase 3). Não guarda a linha que a pessoa estava vendo. Banco D1 da Cloudflare, ligado ao
-- projeto do Pages com o nome CONTATOS. Estes dados NUNCA vão para o Git (ver CLAUDE.md e
-- docs/OPERACAO.md, "Captação de contatos"). Aplicar uma vez:
--   npx wrangler d1 execute painel-contatos --remote --file infra/contatos.sql
CREATE TABLE IF NOT EXISTS contatos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  criado_em TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('whatsapp', 'email')),
  contato TEXT NOT NULL,
  origem TEXT NOT NULL CHECK (origem IN ('linha', 'cidade', 'pagina')),
  consentimento_versao TEXT NOT NULL,
  UNIQUE (contato)
);

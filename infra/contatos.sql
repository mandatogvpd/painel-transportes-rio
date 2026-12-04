-- Tabela dos cadastros de quem quer acompanhar as atualizações do painel, os novos painéis e os outros
-- levantamentos de dados do mandato (Fase 3). Banco D1 da Cloudflare, ligado ao projeto do Pages com o nome
-- CONTATOS. Estes dados NUNCA vão para o Git (ver CLAUDE.md e docs/OPERACAO.md, "Captação de contatos").
-- Aplicar uma vez (também serve para quem já tinha a tabela antiga "contatos": ela não é apagada):
--   npx wrangler d1 execute painel-contatos --remote --file infra/contatos.sql
-- Campos: nome e telefone (WhatsApp, só dígitos com o 55) são obrigatórios no site; e-mail é opcional;
-- origem é card_acompanhe (bloco "Acompanhe os próximos painéis") ou pos_compartilhamento (janela de
-- compartilhar); linha é o código da linha que a pessoa via, quando havia (vazio na página inicial).
-- Nome e telefone ficam NULL só nas linhas antigas copiadas da tabela "contatos" (que guardava um único contato).
CREATE TABLE IF NOT EXISTS leads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  criado_em TEXT NOT NULL,
  nome TEXT,
  telefone TEXT,
  email TEXT,
  origem TEXT NOT NULL CHECK (origem IN ('card_acompanhe', 'pos_compartilhamento', 'pagina', 'linha', 'cidade')),
  linha TEXT,
  consentimento_versao TEXT NOT NULL,
  UNIQUE (telefone)
);

-- Copia o que já existia na tabela antiga (se ela existir neste banco); rode só uma vez.
-- INSERT OR IGNORE INTO leads (criado_em, telefone, email, origem, consentimento_versao)
--   SELECT criado_em,
--          CASE WHEN tipo = 'whatsapp' THEN contato END,
--          CASE WHEN tipo = 'email' THEN contato END,
--          origem, consentimento_versao
--   FROM contatos;

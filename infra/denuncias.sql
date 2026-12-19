-- Banco D1 do Feed de Denúncias (polimento da Rodada C, 19/12/2026). DESLIGADO até a decisão de segunda-feira (21/12/2026).
-- Como ligar (uma vez):
--   npx wrangler d1 create painel-denuncias
--   npx wrangler d1 execute painel-denuncias --remote --file infra/denuncias.sql
-- e, no Cloudflare Pages (Settings > Functions > Bindings): D1 "DENUNCIAS" = painel-denuncias, R2 "MIDIAS_DENUNCIAS" (fotos e vídeos)
-- e a variável EXIBIR_FEED_DENUNCIAS = 1 (servidor). No site, PUBLIC_EXIBIR_FEED_DENUNCIAS = 1 (variável do GitHub). Contrato em
-- docs/OPERACAO.md ("Feed de Denúncias").
-- Regras: nada aparece sem aprovação da equipe (status começa em 'pendente'); o nome original e o contato NUNCA saem do banco (o
-- feed mostra só nome_exibicao, "M* C*"); consentimento de publicação obrigatório e autorização de contato/imprensa em caixa
-- separada. Sem IP, sem cartão, sem localização da pessoa. Denúncia rejeitada é apagada (com a mídia do R2) em até 30 dias.
CREATE TABLE IF NOT EXISTS denuncias (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  linha TEXT NOT NULL,
  ponto TEXT NOT NULL DEFAULT '',
  nome_original TEXT NOT NULL DEFAULT '',      -- privado: só a equipe vê, no painel de moderação
  nome_exibicao TEXT NOT NULL DEFAULT 'Anônimo', -- público: "Maria Clara" -> "M* C*" (lib/denuncias-feed.js)
  texto TEXT NOT NULL,
  midia_chave TEXT,                             -- chave no R2 (denuncias/<id>.jpg); a mídia só é servida depois de aprovada
  midia_tipo TEXT,
  consente_publicar INTEGER NOT NULL CHECK (consente_publicar = 1),
  autoriza_contato INTEGER NOT NULL DEFAULT 0 CHECK (autoriza_contato IN (0, 1)),
  contato TEXT NOT NULL DEFAULT '',             -- privado: só com autoriza_contato = 1
  status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'aprovada', 'rejeitada')),
  motivo_moderacao TEXT NOT NULL DEFAULT '',
  criado_em INTEGER NOT NULL,                   -- milissegundos desde 1970
  moderado_em INTEGER
);
CREATE INDEX IF NOT EXISTS denuncias_feed ON denuncias (status, linha, criado_em);
CREATE INDEX IF NOT EXISTS denuncias_fila ON denuncias (status, criado_em);

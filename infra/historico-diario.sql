-- Histórico diário agregado do mapa ao vivo (Etapa 6, Rodada C, 19/12/2026). Banco D1 próprio, variável HISTORICO do Pages.
-- Como ligar (segunda-feira, 21/12/2026; comandos completos em docs/OPERACAO.md, "C3"):
--   npx wrangler d1 create painel-historico
--   npx wrangler d1 execute painel-historico --remote --file infra/historico-diario.sql
--   e, no painel do Cloudflare Pages, Settings > Functions > D1 database bindings: variável HISTORICO = painel-historico.
-- SEM DADO PESSOAL: nada de IP, hash de IP, posição de pessoa, placa, cartão ou texto livre. Só contagens por dia (fuso do
-- Rio), linha e hora. Sem o banco ligado, as Functions seguem normalmente e simplesmente não gravam (fallback silencioso).
-- Pode rodar de novo sem problema (IF NOT EXISTS).

-- Retrato agregado do ao vivo (a base do Radar): por dia, hora e linha, o maior número de ônibus com sinal recente e com
-- sinal velho visto nos retratos da hora (amostra no máximo a cada 5 minutos por servidor).
CREATE TABLE IF NOT EXISTS radar_diario (
  dia TEXT NOT NULL,          -- AAAA-MM-DD no fuso do Rio
  hora INTEGER NOT NULL,      -- 0 a 23
  linha TEXT NOT NULL,
  com_sinal INTEGER NOT NULL, -- máximo da hora: ônibus com GPS de até 3 minutos
  sinal_velho INTEGER NOT NULL, -- máximo da hora: ônibus com GPS mais velho que 3 minutos
  amostras INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (dia, hora, linha)
);

-- Avisos de trânsito (interdições do COR-Rio) que o mapa mostrou no dia: título e link públicos do boletim oficial.
CREATE TABLE IF NOT EXISTS alertas_diario (
  dia TEXT NOT NULL,
  link TEXT NOT NULL,
  titulo TEXT NOT NULL,
  publicado_em TEXT,
  PRIMARY KEY (dia, link)
);

-- Relatos rápidos ("Lotado", "Não passou"...) somados por dia, linha e tipo. Os relatos em si continuam valendo 1 hora no
-- banco RELATOS (infra/relatos.sql); aqui fica só a contagem, sem quem avisou.
CREATE TABLE IF NOT EXISTS relatos_diario (
  dia TEXT NOT NULL,
  linha TEXT NOT NULL,
  tipo TEXT NOT NULL,
  total INTEGER NOT NULL,
  PRIMARY KEY (dia, linha, tipo)
);

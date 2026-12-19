// Histórico diário agregado (Etapa 6, Rodada C, 19/12/2026): ganchos que guardam no D1 (variável HISTORICO, tabelas em
// infra/historico-diario.sql) contagens por dia do Radar (retrato ao vivo), dos avisos de trânsito e dos relatos.
// Regras: nada de dado pessoal (só linha, tipo, hora e totais); sem o banco ligado, ou se ele falhar, nada acontece e a resposta
// ao leitor não muda (fallback silencioso). Todas as funções são puras quanto ao relógio (recebem agoraMs) e nunca lançam erro.

export const IDADE_SINAL_RECENTE_S = 180; // mesmo corte do comboio e do Radar
export const RADAR_A_CADA_MS = 5 * 60_000; // no máximo uma amostra do retrato a cada 5 minutos por servidor (isolate)

const FORMATO_DIA = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });

/** { dia: "AAAA-MM-DD", hora: 0..23 } no fuso do Rio. */
export function diaEHoraNoRio(agoraMs) {
  const p = Object.fromEntries(FORMATO_DIA.formatToParts(new Date(agoraMs)).map((x) => [x.type, x.value]));
  return { dia: `${p.year}-${p.month}-${p.day}`, hora: Number(p.hour) };
}

/** Contagem por linha a partir do retrato do /api/vivo ({ linhas, colunas, v }). -> [{ linha, comSinal, sinalVelho }] */
export function resumirRetrato(retrato) {
  const linhas = retrato?.linhas;
  const v = retrato?.v;
  if (!Array.isArray(linhas) || !Array.isArray(v)) return [];
  const iLinha = retrato.colunas?.indexOf("linha") ?? 0;
  const iIdade = retrato.colunas?.indexOf("idade") ?? 5;
  const contagem = new Map();
  for (const x of v) {
    const linha = linhas[x[iLinha]];
    if (typeof linha !== "string") continue;
    const c = contagem.get(linha) ?? { linha, comSinal: 0, sinalVelho: 0 };
    if (x[iIdade] <= IDADE_SINAL_RECENTE_S) c.comSinal += 1;
    else c.sinalVelho += 1;
    contagem.set(linha, c);
  }
  return [...contagem.values()];
}

async function seguro(tarefa) {
  try {
    await tarefa();
    return true;
  } catch {
    return false;
  }
}

/** Soma 1 relato do dia (chamado depois que o relato foi gravado no banco RELATOS). */
export function registrarRelatoDiario(banco, { linha, tipo, agoraMs }) {
  if (!banco) return Promise.resolve(false);
  const { dia } = diaEHoraNoRio(agoraMs);
  return seguro(() =>
    banco
      .prepare("INSERT INTO relatos_diario (dia, linha, tipo, total) VALUES (?1, ?2, ?3, 1) ON CONFLICT (dia, linha, tipo) DO UPDATE SET total = total + 1")
      .bind(dia, linha, tipo)
      .run(),
  );
}

/**
 * Tira 1 relato do dia em que ele foi feito (a pessoa desmarcou o chip; ajuste de 19/12/2026). Nunca deixa o total negativo.
 * `emMs` é a hora do relato desfeito, para cair no mesmo dia mesmo perto da meia-noite.
 */
export function desfazerRelatoDiario(banco, { linha, tipo, emMs }) {
  if (!banco) return Promise.resolve(false);
  const { dia } = diaEHoraNoRio(emMs);
  return seguro(() =>
    banco.prepare("UPDATE relatos_diario SET total = total - 1 WHERE dia = ?1 AND linha = ?2 AND tipo = ?3 AND total > 0").bind(dia, linha, tipo).run(),
  );
}

/** Guarda os avisos de trânsito mostrados no dia (título e link públicos do COR; repetidos são ignorados). */
export function registrarAlertasDiario(banco, { avisos, agoraMs }) {
  if (!banco || !Array.isArray(avisos) || !avisos.length) return Promise.resolve(false);
  const { dia } = diaEHoraNoRio(agoraMs);
  return seguro(() =>
    banco.batch(
      avisos
        .filter((a) => a?.link && a?.titulo)
        .map((a) => banco.prepare("INSERT OR IGNORE INTO alertas_diario (dia, link, titulo, publicado_em) VALUES (?1, ?2, ?3, ?4)").bind(dia, a.link, a.titulo, a.em ?? null)),
    ),
  );
}

/** Guarda o retrato agregado do ao vivo na hora (máximo da hora por linha). */
export function registrarRadarDiario(banco, { retrato, agoraMs }) {
  const resumo = resumirRetrato(retrato);
  if (!banco || !resumo.length) return Promise.resolve(false);
  const { dia, hora } = diaEHoraNoRio(agoraMs);
  return seguro(() =>
    banco.batch(
      resumo.map((c) =>
        banco
          .prepare(
            "INSERT INTO radar_diario (dia, hora, linha, com_sinal, sinal_velho, amostras) VALUES (?1, ?2, ?3, ?4, ?5, 1) " +
              "ON CONFLICT (dia, hora, linha) DO UPDATE SET com_sinal = MAX(com_sinal, excluded.com_sinal), " +
              "sinal_velho = MAX(sinal_velho, excluded.sinal_velho), amostras = amostras + 1",
          )
          .bind(dia, hora, c.linha, c.comSinal, c.sinalVelho),
      ),
    ),
  );
}

/**
 * Amostra do Radar a partir da resposta do /api/vivo, no máximo a cada RADAR_A_CADA_MS por isolate (`memoria` guarda a última).
 * Lê uma cópia da resposta (o leitor recebe a original sem esperar). -> Promise<boolean>.
 */
export async function amostrarRadar({ banco, resposta, memoria, agoraMs }) {
  if (!banco || !resposta?.ok || agoraMs - (memoria.ultimaMs ?? 0) < RADAR_A_CADA_MS) return false;
  memoria.ultimaMs = agoraMs;
  try {
    const retrato = await resposta.clone().json();
    return await registrarRadarDiario(banco, { retrato, agoraMs });
  } catch {
    return false;
  }
}

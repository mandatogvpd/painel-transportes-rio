// Aviso de proximidade (sino): decide quando um ônibus da linha monitorada entra no raio do ponto (ou da localização) e monta
// o som de chegada com a Web Audio API (sem arquivo de áudio). Peças puras e testadas (tests/mapa-sino.test.mjs); o navegador
// (AudioContext, Notification, localStorage) só entra nas funções marcadas "navegador".
import { distanciaReta } from "./mapa-pontos.js";

export const RAIO_AVISO_M = 500;
/** Depois de avisar sobre um ônibus, não repete o aviso dele por este tempo. */
export const SILENCIO_MS = 10 * 60 * 1000;
export const CHAVE_ALERTAS = "mapa-sino:alertas";
export const CHAVE_SOM = "mapa-sino:som";

/** Chave de um alerta: a linha e o lugar monitorado (ponto de ônibus ou localização). */
export const chaveDoAlerta = (a) => `${a.linha}@${a.alvoId ?? `${a.lat.toFixed(4)},${a.lon.toFixed(4)}`}`;

/** Marca do alerta que vale para TODAS as linhas de um ponto (Rodada B, 18/12/2026): conta como um alerta só. */
export const TODAS_AS_LINHAS = "*";
export const ehAlertaDoPonto = (a) => a?.linha === TODAS_AS_LINHAS;

/**
 * Alerta único para todas as linhas que passam num ponto. `usos`: [{ codigo, sentido }] do ponto (cada linha só no sentido que
 * para ali). Um ônibus de qualquer uma delas chegando perto avisa; cada ônibus avisa uma vez a cada 10 min (SILENCIO_MS).
 */
export function alertaDoPonto(ponto, usos) {
  const linhas = [];
  const vistas = new Set();
  for (const u of usos ?? []) {
    const k = `${u.codigo}|${u.sentido ?? ""}`;
    if (!u?.codigo || vistas.has(k)) continue;
    vistas.add(k);
    linhas.push([u.codigo, Number.isInteger(u.sentido) ? u.sentido : null]);
  }
  return { linha: TODAS_AS_LINHAS, linhas, sentido: null, alvoId: ponto.id, alvoNome: ponto.nome, lat: ponto.lat, lon: ponto.lon };
}

/** Lista de alertas sem repetição e no máximo 8. */
export function alternarAlerta(alertas, novo) {
  const k = chaveDoAlerta(novo);
  if (alertas.some((a) => chaveDoAlerta(a) === k)) return alertas.filter((a) => chaveDoAlerta(a) !== k);
  return [...alertas, novo].slice(-8);
}

export const temAlerta = (alertas, linha, alvoId) => alertas.some((a) => a.linha === linha && (alvoId == null || a.alvoId === alvoId));

/**
 * Confere um retrato de /api/vivo contra os alertas. `memoria`: Map "chaveDoAlerta|ordem" -> { dist, avisadoEm } (mutável, vive
 * entre retratos). Avisa quando o ônibus está dentro do raio E (é a primeira vez que aparece perto OU está se aproximando).
 * Devolve [{ alerta, ordem, metros }].
 */
export function conferirProximidade(vivo, alertas, memoria, { agoraMs = Date.now(), raioM = RAIO_AVISO_M } = {}) {
  const avisos = [];
  if (!vivo?.v || !alertas.length) return avisos;
  for (const a of alertas) {
    // Índice da linha no retrato -> sentido exigido (null = qualquer). Alerta de ponto: todas as linhas dele.
    const vigiadas = new Map();
    for (const [codigo, sentido] of ehAlertaDoPonto(a) ? (a.linhas ?? []) : [[a.linha, a.sentido]]) {
      const i = vivo.linhas.indexOf(codigo);
      if (i >= 0) vigiadas.set(i, vigiadas.has(i) && vigiadas.get(i) !== sentido ? null : (sentido ?? null));
    }
    if (!vigiadas.size) continue;
    const k = chaveDoAlerta(a);
    for (const v of vivo.v) {
      if (!vigiadas.has(v[0])) continue;
      const sentidoExigido = vigiadas.get(v[0]);
      if (sentidoExigido != null && v[1] !== sentidoExigido) continue;
      const metros = distanciaReta(a.lat, a.lon, v[2], v[3]);
      const id = `${k}|${v[6] || `${v[2].toFixed(3)},${v[3].toFixed(3)}`}`;
      const antes = memoria.get(id);
      const aproximando = !antes || metros < antes.dist - 5;
      const calado = antes?.avisadoEm != null && agoraMs - antes.avisadoEm < SILENCIO_MS;
      const registro = { dist: metros, avisadoEm: antes?.avisadoEm ?? null };
      if (metros <= raioM && aproximando && !calado) {
        registro.avisadoEm = agoraMs;
        avisos.push({ alerta: a, linha: vivo.linhas[v[0]], ordem: v[6] || "", metros });
      }
      memoria.set(id, registro);
    }
  }
  return avisos;
}

/** Texto do aviso: "Linha 474 chegando perto: a 380 m do ponto". `linha`: a linha do ônibus (no alerta de ponto, não é a do alerta). */
export function textoDoAviso(a, metros, linha = a.linha) {
  const m = metros < 1000 ? `${Math.max(10, Math.round(metros / 10) * 10)} m` : `${(metros / 1000).toFixed(1).replace(".", ",")} km`;
  return `Linha ${linha} chegando perto - a ${m} ${a.alvoId ? (ehAlertaDoPonto(a) && a.alvoNome ? `de ${a.alvoNome}` : "do ponto") : "de você"}`;
}

/** Nome do alerta nas listas: "Linha 474" ou "Todas as linhas (5)". */
export const nomeDoAlerta = (a) => (ehAlertaDoPonto(a) ? `Todas as linhas (${linhasDoAlerta(a)})` : `Linha ${a.linha}`);
/** Quantas linhas diferentes o alerta vigia (a mesma linha nos dois sentidos conta uma vez). */
export const linhasDoAlerta = (a) => new Set((a.linhas ?? []).map(([c]) => c)).size;

/** Notas do toque de chegada: acorde suave de dois tempos (Mi5+Sol#5, depois Lá5+Dó#6). [freqüência, início s, duração s] */
export const NOTAS_DE_CHEGADA = [
  [659.25, 0, 0.32],
  [830.61, 0, 0.32],
  [880.0, 0.22, 0.5],
  [1108.73, 0.22, 0.5],
];

// --- navegador ---------------------------------------------------------------------------------------------------

let contexto = null;
/** Cria/retoma o AudioContext. Chamar DENTRO do gesto do usuário (clique no sino), senão o navegador bloqueia o som depois. */
export function liberarAudio() {
  try {
    const Classe = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!Classe) return null;
    contexto ??= new Classe();
    if (contexto.state === "suspended") contexto.resume?.();
    return contexto;
  } catch {
    return null;
  }
}

/** Toca o aviso de chegada. Devolve false se não há áudio disponível. */
export function tocarAviso(volume = 0.16) {
  const ctx = contexto ?? liberarAudio();
  if (!ctx) return false;
  const t0 = ctx.currentTime + 0.02;
  for (const [freq, inicio, dur] of NOTAS_DE_CHEGADA) {
    const osc = ctx.createOscillator();
    const ganho = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    ganho.gain.setValueAtTime(0.0001, t0 + inicio);
    ganho.gain.exponentialRampToValueAtTime(volume / 2, t0 + inicio + 0.03);
    ganho.gain.exponentialRampToValueAtTime(0.0001, t0 + inicio + dur);
    osc.connect(ganho).connect(ctx.destination);
    osc.start(t0 + inicio);
    osc.stop(t0 + inicio + dur + 0.05);
  }
  return true;
}

export function lerAlertas() {
  try {
    const l = JSON.parse(localStorage.getItem(CHAVE_ALERTAS) ?? "[]");
    return Array.isArray(l) ? l.filter((a) => a && typeof a.linha === "string" && Number.isFinite(a.lat) && Number.isFinite(a.lon)).slice(0, 8) : [];
  } catch {
    return [];
  }
}
export function guardarAlertas(lista) {
  try {
    localStorage.setItem(CHAVE_ALERTAS, JSON.stringify(lista));
  } catch {
    /* sem armazenamento: o alerta vale só nesta visita */
  }
}
export const lerSom = () => {
  try {
    return localStorage.getItem(CHAVE_SOM) !== "mudo";
  } catch {
    return true;
  }
};
export const guardarSom = (ligado) => {
  try {
    localStorage.setItem(CHAVE_SOM, ligado ? "ligado" : "mudo");
  } catch {
    /* ignora */
  }
};

/** Pede permissão de notificação sem travar: devolve 'granted' | 'denied' | 'default' | 'indisponivel'. */
export async function pedirNotificacao() {
  try {
    if (typeof Notification === "undefined") return "indisponivel";
    if (Notification.permission !== "default") return Notification.permission;
    return await Notification.requestPermission();
  } catch {
    return "indisponivel";
  }
}

export function notificar(titulo, corpo, tag) {
  try {
    if (typeof Notification !== "undefined" && Notification.permission === "granted") new Notification(titulo, { body: corpo, tag, icon: "/icone-192.png" });
  } catch {
    /* alguns navegadores móveis só aceitam via service worker: o aviso na tela segue valendo */
  }
}

// Traçados já preparados (em metros) das linhas que o mapa conhece, compartilhados entre o hook do
// movimento suave e a estabilização do retrato. Fica fora do React: é só um cache por código de linha.
import { decodificarPolilinha } from "./mapa-vivo.js";
import { prepararTracado } from "./mapa-pontos.js";

const cache = new Map(); // linha -> { 0: preparado, 1: preparado } | null (sem traçado)

export const temTracado = (linha) => cache.has(linha);

/** Traçado preparado de uma linha e sentido, ou null (ainda não baixado ou sem traçado). */
export const tracadoPreparado = (linha, sentido) => cache.get(linha)?.[sentido] ?? null;

/** Guarda o arquivo da linha (dados/vivo/linhas/<código>.json); `null` marca "sem traçado". */
export function guardarTracados(linha, dados) {
  if (!dados) {
    cache.set(linha, null);
    return;
  }
  const porSentido = {};
  for (const s of dados.sentidos ?? []) {
    const coords = decodificarPolilinha(s.tracado);
    if (coords.length > 1) porSentido[s.id] = prepararTracado(coords);
  }
  cache.set(linha, porSentido);
}

/** Marca a linha como "pedida" (evita pedir de novo enquanto baixa). */
export const marcarPedida = (linha) => {
  if (!cache.has(linha)) cache.set(linha, null);
};

// Distância real a pé (pelas ruas) até os pontos de ônibus, via /api/caminho-pe (OSRM a pé, com cache na borda).
// Se o serviço externo falhar, quem chama cai para a distância em linha reta, dizendo que é em linha reta.
import { decodificarPolilinha } from './mapa-vivo.js';
import { textoDistancia } from './mapa-pontos.js';

const guardadas = new Map(); // "de|para" -> { metros, segundos, tracado? } | null (sessão)
const arred = (n) => (Math.round(n * 1e4) / 1e4).toFixed(4);
const chavePar = (de, p) => `${arred(de.lat)},${arred(de.lon)}|${arred(p.lat)},${arred(p.lon)}`;

/** "4 min a pé" (mínimo 1). */
export const textoMinutos = (segundos) => `${Math.max(1, Math.round(segundos / 60))} min a pé`;

/** "340 m · 4 min a pé"; sem rota real, "340 m em linha reta" a partir da distância reta. */
export function textoCaminho(rota, metrosRetos) {
  if (rota) return `${textoDistancia(rota.metros)} · ${textoMinutos(rota.segundos)}`;
  return metrosRetos == null ? '' : `${textoDistancia(metrosRetos)} em linha reta`;
}

/** Rotas a pé de `de` até cada ponto ({ lat, lon }), em lote (até 6). Devolve um array na mesma ordem (null = sem rota). */
export async function buscarCaminhos(de, pontos, { tracado = false, sinal } = {}) {
  const lista = pontos.slice(0, 6);
  const faltam = lista.filter((p) => {
    const g = guardadas.get(chavePar(de, p));
    return g === undefined || (tracado && g && !g.tracado);
  });
  if (faltam.length) {
    try {
      const q = new URLSearchParams({ de: `${arred(de.lat)},${arred(de.lon)}`, para: faltam.map((p) => `${arred(p.lat)},${arred(p.lon)}`).join(';') });
      if (tracado) q.set('tracado', '1');
      const r = await fetch(`/api/caminho-pe?${q}`, { signal: sinal, headers: { Accept: 'application/json' } });
      const j = r.ok ? await r.json() : null;
      if (j?.situacao === 'ok') faltam.forEach((p, i) => guardadas.set(chavePar(de, p), j.rotas[i] ?? null));
    } catch {
      /* sem rota a pé agora: cai para linha reta */
    }
  }
  return lista.map((p) => guardadas.get(chavePar(de, p)) ?? null);
}

/** Linha (GeoJSON) do caminho a pé, ou null. */
export function linhaDoCaminho(rota) {
  if (!rota?.tracado) return null;
  const coordenadas = decodificarPolilinha(rota.tracado);
  if (coordenadas.length < 2) return null;
  return { type: 'Feature', geometry: { type: 'LineString', coordinates: coordenadas }, properties: { tipo: 'caminho' } };
}

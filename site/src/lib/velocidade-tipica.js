// Velocidade típica da cidade para o "a X min daqui (estimativa)" (scripts/gerar-velocidade-tipica.mjs): a mediana das
// velocidades programadas de todas as linhas, uma amostra por linha, sentido e faixa horária do GTFS. Só faixas plausíveis
// (8–45 km/h, os mesmos limites de mapa-estimativa.js). Roda no build (Node) e nos testes.
import { prepararTracado } from "./mapa-pontos.js";
import { decodificarPolilinha } from "./mapa-vivo.js";

const MIN_KMH = 8;
const MAX_KMH = 45;

/** Velocidades programadas (km/h) de uma linha: uma por sentido e faixa do GTFS, de todos os tipos de dia. */
export function velocidadesProgramadas(dadosLinha) {
  if (!dadosLinha?.previsto || !Array.isArray(dadosLinha.sentidos)) return [];
  // o mesmo comprimento que o mapa usa (prepararTracado), para a conta bater com mapa-estimativa.js
  const metros = new Map(dadosLinha.sentidos.map((s) => {
    const c = decodificarPolilinha(s.tracado);
    return [s.id, c.length >= 2 ? prepararTracado(c).total : 0];
  }));
  const saida = [];
  for (const faixas of Object.values(dadosLinha.previsto)) {
    for (const [s, , , , dur] of faixas ?? []) {
      const m = metros.get(s);
      if (!(m > 0) || !(dur > 0)) continue;
      const kmh = (m / (dur * 60)) * 3.6;
      if (kmh >= MIN_KMH && kmh <= MAX_KMH) saida.push(kmh);
    }
  }
  return saida;
}

/** Mediana (km/h) ou null sem amostra. */
export function medianaVelocidade(amostras) {
  if (!amostras.length) return null;
  const o = [...amostras].sort((a, b) => a - b);
  const meio = Math.floor(o.length / 2);
  return o.length % 2 ? o[meio] : (o[meio - 1] + o[meio]) / 2;
}

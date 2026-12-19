// Esboço leve do traçado de uma linha (Rodada B, 18/12/2026): SVG estático gerado no build a partir do traçado oficial (GTFS) do
// arquivo da linha. Nenhum mapa, WebGL ou MapLibre na página da linha: só um <svg> com um caminho por sentido, a origem e o
// destino. Peça pura, testada em tests/linhas-parecidas.test.mjs.
import { decodificarPolilinha } from "./mapa-vivo.js";

/** Reduz a lista a no máximo `maximo` pontos, sempre com o primeiro e o último. */
export function rarear(coords, maximo) {
  if (coords.length <= maximo) return coords;
  const passo = (coords.length - 1) / (maximo - 1);
  return Array.from({ length: maximo }, (_, i) => coords[Math.round(i * passo)]);
}

/**
 * { largura, altura, caminhos: [{ sentido, d }], origem: { x, y, nome }, destino: { x, y, nome } } ou null (sem traçado).
 * Projeção equirretangular com o cosseno da latitude, o desenho centralizado e com margem; y cresce para baixo.
 */
export function esbocoDoTracado(dadosLinha, { largura = 640, altura = 280, margem = 22, maxPontos = 180 } = {}) {
  const sentidos = (dadosLinha?.sentidos ?? [])
    .map((s) => ({ id: s.id, coords: rarear(decodificarPolilinha(s.tracado ?? ""), maxPontos), pontos: s.pontos ?? [] }))
    .filter((s) => s.coords.length >= 2);
  if (!sentidos.length) return null;
  const todos = sentidos.flatMap((s) => s.coords);
  const lat0 = todos.reduce((t, [, lat]) => t + lat, 0) / todos.length;
  const kx = Math.cos((lat0 * Math.PI) / 180);
  const xs = todos.map(([lon]) => lon * kx);
  const ys = todos.map(([, lat]) => lat);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const escala = Math.min((largura - 2 * margem) / Math.max(x1 - x0, 1e-6), (altura - 2 * margem) / Math.max(y1 - y0, 1e-6));
  const dx = (largura - (x1 - x0) * escala) / 2;
  const dy = (altura - (y1 - y0) * escala) / 2;
  const projetar = ([lon, lat]) => [Math.round((dx + (lon * kx - x0) * escala) * 10) / 10, Math.round((dy + (y1 - lat) * escala) * 10) / 10];
  const caminhos = sentidos.map((s) => ({ sentido: s.id, d: `M${s.coords.map((c) => projetar(c).join(",")).join("L")}` }));
  const fichas = new Map((dadosLinha.pontos ?? []).map((p) => [p.id, p]));
  const ida = sentidos.find((s) => s.id === 0) ?? sentidos[0];
  const nomeDe = (id) => fichas.get(id)?.nome ?? null;
  const [ox, oy] = projetar(ida.coords[0]);
  const [fx, fy] = projetar(ida.coords[ida.coords.length - 1]);
  return {
    largura,
    altura,
    caminhos,
    origem: { x: ox, y: oy, nome: nomeDe(ida.pontos[0]) },
    destino: { x: fx, y: fy, nome: nomeDe(ida.pontos[ida.pontos.length - 1]) },
  };
}

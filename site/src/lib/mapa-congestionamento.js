// "Trajetos congestionados" do Radar: desenha só os trechos de trajeto com retenção ou atraso MEDIDO agora, em três níveis
// (vermelho, laranja, amarelo). Só fatos medidos nos dados oficiais; regras e limites em docs/METODOLOGIA-MAPA.md.
// Sem DOM nem MapLibre (testável em Node). Dois tipos de trecho:
//  - vão: o maior espaço sem ônibus entre dois ônibus seguidos do mesmo sentido (atraso de quem espera). É o pedaço do
//    traçado entre esses dois ônibus. Vermelho com 60% ou mais do traçado, laranja de 40% a 59%.
//  - frota abaixo do normal (menos de 50% da mediana habitual das últimas 8 semanas): o traçado todo, em vermelho.
//  - retenção medida (vários ônibus quase parados no GPS, ver mapa-radar.js): o pedaço do traçado em volta deles.
//    Vermelho com 8 ou mais ônibus retidos, laranja com 6 ou 7, amarelo com 4 ou 5.
import { alertaFrota } from "./mapa-alertas.js";
import { posicoesPossiveis } from "./mapa-pontos.js";

export const NIVEIS = {
  vermelho: { id: "vermelho", ordem: 3, rotulo: "Severo", cor: "#e5322d" },
  laranja: { id: "laranja", ordem: 2, rotulo: "Moderado", cor: "#f28c00" },
  amarelo: { id: "amarelo", ordem: 1, rotulo: "Atenção", cor: "#ffd60a" },
};
export const VAO_VERMELHO = 0.6;
export const VAO_LARANJA = 0.4;
export const RETIDOS_VERMELHO = 8;
export const RETIDOS_LARANJA = 6;
/** Folga (m) do traçado desenhada antes e depois dos ônibus retidos. */
export const FOLGA_DA_RETENCAO_M = 300;

/** Pedaço do traçado preparado entre as posições `de` e `ate` (metros desde o início): [[lon, lat], ...]. */
export function trechoDoTracado(t, de, ate) {
  const d0 = Math.max(0, Math.min(de, ate));
  const d1 = Math.min(t.total, Math.max(de, ate));
  const saida = [];
  const ponto = (i, u) => [(t.pts[i][0] + u * (t.pts[i + 1][0] - t.pts[i][0])) / t.kx, (t.pts[i][1] + u * (t.pts[i + 1][1] - t.pts[i][1])) / t.ky];
  for (let i = 0; i < t.pts.length - 1; i++) {
    const a = t.acum[i];
    const b = t.acum[i + 1];
    if (b < d0 || a > d1) continue;
    const L = b - a;
    const u0 = L ? (Math.max(d0, a) - a) / L : 0;
    const u1 = L ? (Math.min(d1, b) - a) / L : 0;
    if (!saida.length) saida.push(ponto(i, u0));
    saida.push(ponto(i, u1));
  }
  return saida;
}

/** O maior espaço sem ônibus de um sentido, com onde ele fica: { de, ate, metros, fracao } ou null (menos de 2 ônibus no traçado). */
export function maiorVaoComTrecho(t, veiculos) {
  const pos = [];
  for (const v of veiculos) {
    const p = posicoesPossiveis(t, v.lat, v.lon);
    if (p.length) pos.push(Math.min(...p));
  }
  if (pos.length < 2) return null;
  pos.sort((a, b) => a - b);
  let melhor = null;
  for (let i = 1; i < pos.length; i++) {
    const m = pos[i] - pos[i - 1];
    if (!melhor || m > melhor.metros) melhor = { de: pos[i - 1], ate: pos[i], metros: m };
  }
  return { ...melhor, fracao: t.total > 0 ? melhor.metros / t.total : 0 };
}

export const nivelDoVao = (fracao) => (fracao >= VAO_VERMELHO ? "vermelho" : fracao >= VAO_LARANJA ? "laranja" : null);
export const nivelDaRetencao = (retidos) => (retidos >= RETIDOS_VERMELHO ? "vermelho" : retidos >= RETIDOS_LARANJA ? "laranja" : "amarelo");

/**
 * Trechos congestionados de UMA linha agora (ônibus e BRT): vão sem ônibus de 40% ou mais do traçado e frota abaixo de 50% da
 * habitual. `tracados` = { 0: preparado, 1: preparado }. Devolve [{ linha, modo, sentido, nivel, motivo, coordenadas }].
 */
export function trajetosDaLinha({ linha, vivo, dadosLinha, tracados, agoraMs, calendario, retratoIntegro = true }) {
  const i = vivo.linhas.indexOf(linha);
  const modo = vivo.modos?.[i] ?? "onibus";
  if (i < 0 || modo === "vlt" || !tracados) return [];
  const veiculos = vivo.v.filter((x) => x[0] === i).map((x) => ({ sentido: x[1], lat: x[2], lon: x[3], ordem: x[6] }));
  const saida = [];
  const frota = modo === "onibus" && retratoIntegro && dadosLinha?.habitual ? alertaFrota({ habitual: dadosLinha.habitual, agora: new Set(veiculos.map((v) => v.ordem ?? `${v.lat},${v.lon}`)).size, agoraMs, calendario }) : null;
  for (const sentido of [0, 1]) {
    const t = tracados[sentido];
    if (!t) continue;
    if (frota) saida.push({ linha, modo, sentido, nivel: "vermelho", motivo: `Frota abaixo do normal: ${frota.curto}`, coordenadas: trechoDoTracado(t, 0, t.total) });
    const vao = maiorVaoComTrecho(t, veiculos.filter((v) => v.sentido === sentido));
    const nivel = vao && nivelDoVao(vao.fracao);
    if (nivel) saida.push({ linha, modo, sentido, nivel, motivo: `Trecho sem ônibus: ${Math.round(vao.fracao * 100)}% do trajeto`, coordenadas: trechoDoTracado(t, vao.de, vao.ate) });
  }
  return saida;
}

/** Trechos em volta de cada retenção medida: o pedaço do traçado de cada linha retida, ±300 m dos ônibus parados. */
export function trajetosDasRetencoes(retencoes, tracadoDe) {
  const saida = [];
  for (const r of retencoes ?? []) {
    const nivel = nivelDaRetencao(r.veiculos);
    const grupos = new Map(); // "linha|sentido" -> posições dos retidos no traçado
    for (const v of r.retidos ?? []) {
      const t = tracadoDe?.(v.linha, v.sentido);
      if (!t) continue;
      const p = posicoesPossiveis(t, v.lat, v.lon);
      if (!p.length) continue;
      const k = `${v.linha}|${v.sentido}`;
      if (!grupos.has(k)) grupos.set(k, { linha: v.linha, sentido: v.sentido, t, posicoes: [] });
      grupos.get(k).posicoes.push(Math.min(...p));
    }
    for (const g of grupos.values()) {
      const de = Math.min(...g.posicoes) - FOLGA_DA_RETENCAO_M;
      const ate = Math.max(...g.posicoes) + FOLGA_DA_RETENCAO_M;
      saida.push({ linha: g.linha, modo: null, sentido: g.sentido, nivel, motivo: `${r.veiculos} ônibus quase parados`, coordenadas: trechoDoTracado(g.t, de, ate) });
    }
  }
  return saida;
}

/** GeoJSON dos trechos: o mais grave por último (fica por cima). `esm` não é usado: só trechos congestionados são desenhados. */
export function trajetosGeoJson(trajetos) {
  const ordenados = [...(trajetos ?? [])].filter((t) => t.coordenadas.length > 1).sort((a, b) => NIVEIS[a.nivel].ordem - NIVEIS[b.nivel].ordem);
  return {
    type: "FeatureCollection",
    features: ordenados.map((t) => ({
      type: "Feature",
      geometry: { type: "LineString", coordinates: t.coordenadas },
      properties: { linha: t.linha, sentido: t.sentido, nivel: t.nivel, cor: NIVEIS[t.nivel].cor, motivo: t.motivo },
    })),
  };
}

/** Quantas linhas diferentes há em cada nível (para a legenda). */
export function contarPorNivel(trajetos) {
  const por = { vermelho: new Set(), laranja: new Set(), amarelo: new Set() };
  for (const t of trajetos ?? []) por[t.nivel]?.add(t.linha);
  return { vermelho: por.vermelho.size, laranja: por.laranja.size, amarelo: por.amarelo.size };
}

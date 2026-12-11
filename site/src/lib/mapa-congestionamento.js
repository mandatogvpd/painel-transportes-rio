// "Trajetos congestionados" do Radar: desenha só os trechos de trajeto com retenção medida ou desvio grave comprovado agora, em
// três níveis (vermelho, laranja, amarelo). Só fatos medidos nos dados oficiais; regras e limites em docs/METODOLOGIA-MAPA.md.
// Sem DOM nem MapLibre (testável em Node).
//
// CALIBRAÇÃO DE 11/12/2026. Por que o critério antigo pintava a cidade toda:
//  1. "vão": qualquer linha com 2+ ônibus num sentido e um espaço de 40% do traçado entre dois ônibus seguidos era pintada. Numa
//     linha comprida com poucos ônibus isso é o normal (e não é trânsito, é falta de ônibus); quase toda linha passava no teste.
//  2. "frota abaixo do normal" (< 50% da mediana, mesmo com mediana de 4 ônibus) pintava o TRAÇADO INTEIRO da linha de ponta a
//     ponta, por causa de um número, não de um lugar.
//  3. "retenção": bastava 1 leitura com até 25 m de deslocamento (~3 km/h em 30 s; um ônibus no ponto ou no semáforo) em 4
//     ônibus de 3 linhas, e cada linha retida era pintada ±300 m, sem nenhum limite de quantos trechos.
// Regra nova (só anomalias reais):
//  - RETENÇÃO: 3 ou mais ônibus de 2 ou mais linhas, na mesma região (~275 m), com velocidade abaixo de 5 km/h em 2 intervalos
//    SEGUIDOS do GPS, fora de 200 m das pontas do traçado (terminais, pontos reguladores); regras em mapa-radar.js.
//  - DESVIO GRAVE (só com base habitual da própria linha, que o Radar antes ignorava): vão extremo (70% ou mais do traçado e 4 km
//    ou mais, com a frota abaixo de 60% do habitual) ou frota severa (abaixo de 30% do habitual, mediana de 6 ônibus ou mais).
//    Pinta só o pedaço sem ônibus, nunca o traçado todo. Sem base habitual (sem calendário, sem matriz) não pinta nada.
//  - LIMITE: só as 15 anomalias mais graves da cidade (nível, depois severidade) ficam no mapa.
import { medianaHabitual } from "./mapa-alertas.js";
import { posicoesPossiveis } from "./mapa-pontos.js";

export const NIVEIS = {
  vermelho: { id: "vermelho", ordem: 3, rotulo: "Severo", cor: "#e5322d" },
  laranja: { id: "laranja", ordem: 2, rotulo: "Moderado", cor: "#f28c00" },
  amarelo: { id: "amarelo", ordem: 1, rotulo: "Atenção", cor: "#ffd60a" },
};
/** Vão extremo: fração do traçado e tamanho mínimo (m) sem ônibus; vermelho a partir de 85%. */
export const VAO_VERMELHO = 0.85;
export const VAO_LARANJA = 0.7;
export const VAO_MINIMO_M = 4000;
/** Só vale como desvio com a frota abaixo desta fração do habitual (o vão é explicado por falta de ônibus, não por estrutura). */
export const FROTA_COM_VAO = 0.6;
/** Frota severa: abaixo desta fração do habitual (vermelho abaixo de FROTA_SEVERA_VERMELHA) e com esta mediana mínima. */
export const FROTA_SEVERA = 0.3;
export const FROTA_SEVERA_VERMELHA = 0.15;
export const MEDIANA_MINIMA_DESVIO = 6;
export const RETIDOS_VERMELHO = 8;
export const RETIDOS_LARANJA = 6;
/** Quantas anomalias (grupos de trechos) o mapa mostra no máximo. */
export const MAX_ANOMALIAS = 15;
/** Folga (m) do traçado desenhada antes e depois dos ônibus retidos (era 300 m). */
export const FOLGA_DA_RETENCAO_M = 200;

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
 * Desvios graves de UMA linha agora (ônibus e BRT), só com base habitual: vão extremo e frota severa (ver o cabeçalho). Pinta só o
 * pedaço do traçado sem ônibus. `tracados` = { 0: preparado, 1: preparado }. Devolve [{ linha, modo, sentido, nivel, motivo,
 * coordenadas, grupo, severidade }].
 */
export function trajetosDaLinha({ linha, vivo, dadosLinha, tracados, agoraMs, calendario, retratoIntegro = true }) {
  const i = vivo.linhas.indexOf(linha);
  const modo = vivo.modos?.[i] ?? "onibus";
  if (i < 0 || modo !== "onibus" || !tracados || !retratoIntegro || !dadosLinha?.habitual) return [];
  const mediana = medianaHabitual({ habitual: dadosLinha.habitual, agoraMs, calendario });
  if (mediana == null || mediana < MEDIANA_MINIMA_DESVIO) return [];
  const veiculos = vivo.v.filter((x) => x[0] === i).map((x) => ({ sentido: x[1], lat: x[2], lon: x[3], ordem: x[6] }));
  const agora = new Set(veiculos.map((v) => v.ordem ?? `${v.lat},${v.lon}`)).size;
  const razao = agora / mediana;
  if (razao >= FROTA_COM_VAO) return []; // frota perto do normal: nenhum desvio grave a provar
  const saida = [];
  for (const sentido of [0, 1]) {
    const t = tracados[sentido];
    if (!t) continue;
    const vao = maiorVaoComTrecho(t, veiculos.filter((v) => v.sentido === sentido));
    if (!vao) continue; // sem dois ônibus no sentido não há pedaço para pintar (a linha aparece na lista de linhas críticas)
    const grupo = `${linha}|${sentido}`;
    const extremo = vao.fracao >= VAO_LARANJA && vao.metros >= VAO_MINIMO_M;
    const severa = razao < FROTA_SEVERA;
    if (!extremo && !severa) continue;
    let nivel = extremo ? nivelDoVao(vao.fracao) : "laranja";
    if (severa && razao < FROTA_SEVERA_VERMELHA) nivel = "vermelho";
    const motivo = severa ? `Frota em ${Math.round(razao * 100)}% do habitual · ${Math.round(vao.fracao * 100)}% do trajeto sem ônibus` : `Trecho sem ônibus: ${Math.round(vao.fracao * 100)}% do trajeto`;
    saida.push({ linha, modo, sentido, nivel, motivo, coordenadas: trechoDoTracado(t, vao.de, vao.ate), grupo, severidade: Math.round(vao.fracao * 100 + (1 - razao) * 100) });
  }
  return saida;
}

/** Trechos em volta de cada retenção medida: o pedaço do traçado de cada linha retida, ±300 m dos ônibus parados. */
export function trajetosDasRetencoes(retencoes, tracadoDe) {
  const saida = [];
  let n = 0;
  for (const r of retencoes ?? []) {
    const nivel = nivelDaRetencao(r.veiculos);
    n += 1;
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
      saida.push({ linha: g.linha, modo: null, sentido: g.sentido, nivel, motivo: `${r.veiculos} ônibus quase parados`, coordenadas: trechoDoTracado(g.t, de, ate), grupo: `ret${n}`, severidade: r.veiculos * 10 + r.linhas.length });
    }
  }
  return saida;
}

/**
 * Fica só com as `maximo` anomalias mais graves da cidade: agrupa os trechos de cada anomalia (uma retenção pode pintar várias linhas;
 * um desvio é uma linha e um sentido), ordena por nível e severidade e corta. Mantém todos os trechos dos grupos escolhidos.
 */
export function limitarTrajetos(trajetos, maximo = MAX_ANOMALIAS) {
  const grupos = new Map();
  for (const t of trajetos ?? []) {
    const k = t.grupo ?? `${t.linha}|${t.sentido}|${t.nivel}`;
    const g = grupos.get(k) ?? { itens: [], ordem: 0, severidade: 0 };
    g.itens.push(t);
    g.ordem = Math.max(g.ordem, NIVEIS[t.nivel].ordem);
    g.severidade = Math.max(g.severidade, t.severidade ?? 0);
    grupos.set(k, g);
  }
  return [...grupos.values()]
    .sort((a, b) => b.ordem - a.ordem || b.severidade - a.severidade)
    .slice(0, maximo)
    .flatMap((g) => g.itens);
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

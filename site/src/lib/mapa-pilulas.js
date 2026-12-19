// Fluidez do mapa ao vivo, Etapa 1 (plano de 17/12/2026): contas puras (sem DOM nem MapLibre, testáveis em Node).
//
// - Quais ônibus mostram a pílula (número da linha): decidido aqui, a cada ~400 ms, e não pela colisão de símbolos do MapLibre
//   a cada quadro. Projeta, ordena pela prioridade `ps` (menor ganha: favoritas, depois o 1º ônibus de cada código) e corta quem
//   se sobrepõe a uma pílula já aceita.
// - De quanto em quanto tempo redesenhar a fonte animada: o tempo que um ônibus a 12 m/s leva para andar 1 px na tela.
// - A caixa da tela com margem (15%), para a fonte animada levar só os veículos que podem aparecer.

export const MARGEM_DA_TELA = 0.15;
export const PILULAS_A_CADA_MS = 400;
export const VELOCIDADE_REFERENCIA_MS = 12; // m/s (~43 km/h): mais rápido que quase todo ônibus na cidade
export const INTERVALO_MIN_MS = 33;
export const INTERVALO_MAX_MS = 200;
export const INTERVALO_COM_MUITOS_MS = 80;
export const MUITOS_NA_TELA = 150;
export const DEMAIS_NA_TELA = 1500; // acima disso a animação desliga: os ônibus ficam nas posições lidas
const CIRCUNFERENCIA_M = 40_075_016.686;
const TILE_PX = 512; // o MapLibre usa tiles de 512 px

/** Metros por pixel CSS na latitude `lat` (graus) e no `zoom` do MapLibre. */
export function metrosPorPixel(lat, zoom) {
  return (CIRCUNFERENCIA_M * Math.cos((lat * Math.PI) / 180)) / (TILE_PX * 2 ** zoom);
}

/**
 * Intervalo entre dois desenhos da fonte animada (ms): metros por pixel ÷ 12 m/s, entre 33 e 200 ms; com mais de 150 veículos na
 * tela, no mínimo 80 ms. Devolve null com mais de 1.500 na tela (não anima).
 */
export function intervaloDoQuadro({ lat, zoom, visiveis = 0 }) {
  if (visiveis > DEMAIS_NA_TELA) return null;
  const ms = (metrosPorPixel(lat, zoom) / VELOCIDADE_REFERENCIA_MS) * 1000;
  let intervalo = Math.min(INTERVALO_MAX_MS, Math.max(INTERVALO_MIN_MS, ms));
  if (visiveis > MUITOS_NA_TELA) intervalo = Math.max(intervalo, INTERVALO_COM_MUITOS_MS);
  return Math.round(intervalo);
}

/** Caixa {oeste, leste, sul, norte} aumentada em `margem` (fração da largura e da altura) para cada lado. */
export function caixaComMargem({ oeste, leste, sul, norte }, margem = MARGEM_DA_TELA) {
  const dx = (leste - oeste) * margem;
  const dy = (norte - sul) * margem;
  return { oeste: oeste - dx, leste: leste + dx, sul: sul - dy, norte: norte + dy };
}

export const dentroDaCaixa = ([lon, lat], c) => lon > c.oeste && lon < c.leste && lat > c.sul && lat < c.norte;

/**
 * Escolhe quem mostra pílula. `itens`: [{ chave, x, y, largura, altura, ps }] em px da tela (centro da pílula).
 * Ordena por `ps` (menor primeiro; empate pela chave, para o resultado não piscar entre duas contas) e aceita cada pílula que
 * não encosta em nenhuma já aceita (`folga` px entre elas). Usa uma grade para não comparar todos com todos.
 * Devolve um Set com as chaves aceitas.
 */
export function escolherPilulas(itens, { folga = 0 } = {}) {
  const ordem = [...itens].sort((a, b) => a.ps - b.ps || (a.chave < b.chave ? -1 : a.chave > b.chave ? 1 : 0));
  const CELULA = 64;
  const grade = new Map();
  const aceitas = new Set();
  const celulas = (r) => {
    const lista = [];
    for (let i = Math.floor(r.x0 / CELULA); i <= Math.floor(r.x1 / CELULA); i++) for (let j = Math.floor(r.y0 / CELULA); j <= Math.floor(r.y1 / CELULA); j++) lista.push(`${i}:${j}`);
    return lista;
  };
  for (const it of ordem) {
    const r = { x0: it.x - it.largura / 2 - folga / 2, x1: it.x + it.largura / 2 + folga / 2, y0: it.y - it.altura / 2 - folga / 2, y1: it.y + it.altura / 2 + folga / 2 };
    const minhas = celulas(r);
    let bate = false;
    for (const c of minhas) {
      for (const o of grade.get(c) ?? []) {
        if (r.x0 < o.x1 && r.x1 > o.x0 && r.y0 < o.y1 && r.y1 > o.y0) {
          bate = true;
          break;
        }
      }
      if (bate) break;
    }
    if (bate) continue;
    aceitas.add(it.chave);
    for (const c of minhas) {
      if (!grade.has(c)) grade.set(c, []);
      grade.get(c).push(r);
    }
  }
  return aceitas;
}

/** Chave estável de uma feição de veículo (linha + ordem; sem ordem, a posição arredondada). */
export function chaveDaFeicao(f) {
  const p = f.properties ?? {};
  if (p.ordem) return `${p.linha}|${p.ordem}`;
  const [lon, lat] = f.geometry.coordinates;
  return `${p.linha}|${lon.toFixed(5)}|${lat.toFixed(5)}`;
}

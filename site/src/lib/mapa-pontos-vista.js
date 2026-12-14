// Todos os pontos de ônibus da área visível do mapa (zoom próximo). Os pontos já vêm agrupados por célula H3
// em /dados/vivo/pontos/<célula>.json (os mesmos arquivos do "perto de mim"); aqui só se baixam as células que
// cobrem a tela, sob demanda, e se guardam na memória. A biblioteca de hexágonos (h3-js) também é baixada
// só quando este módulo é usado pela primeira vez.
import { RESOLUCAO_H3 } from './mapa-pontos.js';

export const ZOOM_PONTOS_MIN = 15;
export const MAX_CELULAS = 120; // acima disso (tela enorme ou zoom errado), não carrega nada
const FOLGA_GRAUS = 0.0045; // maior que a célula (~0,46 km): pega as células que só encostam na tela

const cache = new Map(); // célula -> arquivo lido | null (sem arquivo: sem pontos ali)
let h3 = null;
let existentes = null; // Promise<Set<string> | null>: células que têm arquivo (pontos-celulas.json)

/** Células que têm arquivo de pontos, ou null se a lista não carregar (aí vale tentar todas). */
export function celulasExistentes(buscar = fetch) {
  existentes ??= buscar('/dados/vivo/pontos-celulas.json')
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => (Array.isArray(d?.celulas) ? new Set(d.celulas) : null))
    .catch(() => null);
  return existentes;
}

/** Células H3 que cobrem a caixa { oeste, sul, leste, norte } (com folga). */
export async function celulasDaCaixa({ oeste, sul, leste, norte }) {
  h3 ??= await import('h3-js');
  const laco = [
    [sul - FOLGA_GRAUS, oeste - FOLGA_GRAUS],
    [norte + FOLGA_GRAUS, oeste - FOLGA_GRAUS],
    [norte + FOLGA_GRAUS, leste + FOLGA_GRAUS],
    [sul - FOLGA_GRAUS, leste + FOLGA_GRAUS],
  ];
  return h3.polygonToCells(laco, RESOLUCAO_H3);
}

/** Pontos de uma célula como feições (propriedades: id, nome, cel e n = quantas linhas passam ali). */
export function feicoesDaCelula(dados) {
  if (!dados?.pontos) return [];
  return dados.pontos.map(([id, nome, lat, lon, usos]) => ({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [lon, lat] },
    properties: { id, nome, cel: dados.celula, n: new Set(usos.map(([i]) => i)).size },
  }));
}

export async function carregarCelula(cel, buscar = fetch) {
  if (cache.has(cel)) return cache.get(cel);
  let dados = null;
  const lista = await celulasExistentes(buscar);
  if (lista && !lista.has(cel)) {
    cache.set(cel, null); // célula sem pontos (mar, mata): nem pede, para não dar 404
    return null;
  }
  try {
    const r = await buscar(`/dados/vivo/pontos/${cel}.json`);
    if (r.ok) dados = await r.json();
  } catch {
    /* célula sem arquivo ou sem rede: não há pontos ali */
  }
  cache.set(cel, dados);
  return dados;
}

/** Chave estável de um conjunto de células (mesma tela → mesma chave): permite não refazer nada quando nenhuma célula nova entrou. */
export function chaveDeCelulas(celulas) {
  return [...celulas].sort().join(',');
}

/** FeatureCollection com os pontos das células dadas (baixa só as que ainda não estão na memória). */
export async function pontosDasCelulas(celulas, buscar = fetch) {
  const lidas = await Promise.all(celulas.map((c) => carregarCelula(c, buscar)));
  return { type: 'FeatureCollection', features: lidas.flatMap(feicoesDaCelula) };
}

/** FeatureCollection com todos os pontos da caixa, ou null se a caixa for grande demais. */
export async function pontosDaCaixa(caixa, buscar = fetch) {
  const celulas = await celulasDaCaixa(caixa);
  if (celulas.length > MAX_CELULAS) return null;
  return pontosDasCelulas(celulas, buscar);
}

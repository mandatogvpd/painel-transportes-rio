// Índice "bairro -> linhas, pontos principais e estações", calculado no build (scripts/gerar-indice-bairros.mjs) cruzando
// os traçados e pontos do GTFS (public/dados/vivo/linhas/*.json) com os contornos de bairros.json. O navegador só lê o
// resultado (public/dados/mapa/bairros-linhas.json): nenhuma conta pesada no aparelho. Peças puras, testadas em
// tests/mapa-bairros.test.mjs. Uma linha "passa" por um bairro se um ponto de ônibus dela ou um vértice do traçado cai dentro.
import { decodificarPolilinha } from "./mapa-vivo.js";

const MAX_PONTOS = 6;

function caixaDoAnel(anel) {
  let [oeste, sul, leste, norte] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of anel) {
    if (x < oeste) oeste = x;
    if (x > leste) leste = x;
    if (y < sul) sul = y;
    if (y > norte) norte = y;
  }
  return [oeste, sul, leste, norte];
}

/** Ponto dentro do anel (regra par-ímpar). Anel = lista de [lon, lat]. */
export function pontoNoAnel(x, y, anel) {
  let dentro = false;
  for (let i = 0, j = anel.length - 1; i < anel.length; j = i++) {
    const [xi, yi] = anel[i];
    const [xj, yj] = anel[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}

/** Localizador: (lon, lat) -> id do bairro (ou null). Usa a caixa de cada anel para descartar rápido. */
export function criarLocalizador(bairros) {
  const aneis = [];
  for (const b of bairros) {
    for (const anel of b.poligonos ?? []) aneis.push({ id: String(b.id), anel, caixa: caixaDoAnel(anel) });
  }
  return (x, y) => {
    for (const a of aneis) {
      const [o, s, l, n] = a.caixa;
      if (x < o || x > l || y < s || y > n) continue;
      if (pontoNoAnel(x, y, a.anel)) return a.id;
    }
    return null;
  };
}

/**
 * `bairros`: lista de bairros.json; `arquivosDeLinha`: conteúdo de cada linhas/<código>.json;
 * `estacoes`: [{ nome, modo, lon, lat }] (metrô, trem, VLT, barcas e BRT).
 * Devolve { bairros: { <id>: { l: [códigos], p: [[nome, nLinhas, lat, lon]], e: [[nome, modo]] } } }.
 */
export function indexarLinhasPorBairro({ bairros, arquivosDeLinha, estacoes = [] }) {
  const onde = criarLocalizador(bairros);
  const linhasDoBairro = new Map(); // id -> Set(códigos)
  const pontosDoBairro = new Map(); // id -> Map(pontoId -> { nome, lat, lon, linhas:Set })
  const marcar = (id, codigo) => {
    if (!linhasDoBairro.has(id)) linhasDoBairro.set(id, new Set());
    linhasDoBairro.get(id).add(codigo);
  };
  for (const arq of arquivosDeLinha) {
    const codigo = String(arq.codigo);
    for (const s of arq.sentidos ?? []) {
      for (const [x, y] of decodificarPolilinha(s.tracado)) {
        const id = onde(x, y);
        if (id) marcar(id, codigo);
      }
    }
    for (const p of arq.pontos ?? []) {
      const id = onde(p.lon, p.lat);
      if (!id) continue;
      marcar(id, codigo);
      if (!pontosDoBairro.has(id)) pontosDoBairro.set(id, new Map());
      const m = pontosDoBairro.get(id);
      if (!m.has(p.id)) m.set(p.id, { nome: p.nome, lat: p.lat, lon: p.lon, linhas: new Set() });
      m.get(p.id).linhas.add(codigo);
    }
  }
  const estacoesDoBairro = new Map();
  for (const e of estacoes) {
    const id = onde(e.lon, e.lat);
    if (!id) continue;
    if (!estacoesDoBairro.has(id)) estacoesDoBairro.set(id, []);
    estacoesDoBairro.get(id).push([e.nome, e.modo]);
  }
  const saida = {};
  for (const b of bairros) {
    const id = String(b.id);
    const pts = [...(pontosDoBairro.get(id)?.values() ?? [])]
      .sort((a, c) => c.linhas.size - a.linhas.size || a.nome.localeCompare(c.nome, "pt-BR"))
      .slice(0, MAX_PONTOS)
      .map((p) => [p.nome, p.linhas.size, p.lat, p.lon]);
    saida[id] = {
      l: [...(linhasDoBairro.get(id) ?? [])].sort((a, c) => a.localeCompare(c, "pt-BR", { numeric: true })),
      p: pts,
      e: estacoesDoBairro.get(id) ?? [],
    };
  }
  return { bairros: saida };
}

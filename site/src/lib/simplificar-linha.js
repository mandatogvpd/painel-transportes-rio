// Simplificação de traçados (Douglas-Peucker) feita aqui, trecho a trecho, e não pelo servidor da
// Prefeitura. O `maxAllowableOffset` do ArcGIS generaliza laços e idas-e-voltas (ex.: VLT) em retas
// de mais de 1 km que cortam a cidade (bug da Av. Presidente Vargas). Localmente cada trecho
// (parte de um MultiLineString) é simplificado sozinho: nunca se juntam trechos nem se reordenam
// vértices. Sem DOM, testável em Node.

const M_POR_GRAU_LAT = 110574;

/** Distância em metros de `p` ao segmento a-b (todos [lon, lat]); plano local, bom para a cidade. */
export function distanciaAoSegmento(p, a, b, latRef = -22.9) {
  const kx = Math.cos((latRef * Math.PI) / 180) * 111320;
  const ax = a[0] * kx;
  const ay = a[1] * M_POR_GRAU_LAT;
  const dx = b[0] * kx - ax;
  const dy = b[1] * M_POR_GRAU_LAT - ay;
  const px = p[0] * kx - ax;
  const py = p[1] * M_POR_GRAU_LAT - ay;
  const quad = dx * dx + dy * dy;
  const u = quad === 0 ? 0 : Math.max(0, Math.min(1, (px * dx + py * dy) / quad));
  return Math.hypot(px - u * dx, py - u * dy);
}

/** Douglas-Peucker em metros. Mantém sempre o primeiro e o último ponto (laços não colapsam). */
export function simplificarTrecho(coords, toleranciaM = 3) {
  if (coords.length <= 2) return coords.slice();
  const manter = new Uint8Array(coords.length);
  manter[0] = 1;
  manter[coords.length - 1] = 1;
  const pilha = [[0, coords.length - 1]];
  while (pilha.length) {
    const [ini, fim] = pilha.pop();
    let maior = 0;
    let onde = -1;
    for (let i = ini + 1; i < fim; i++) {
      const d = distanciaAoSegmento(coords[i], coords[ini], coords[fim]);
      if (d > maior) {
        maior = d;
        onde = i;
      }
    }
    if (onde >= 0 && maior > toleranciaM) {
      manter[onde] = 1;
      pilha.push([ini, onde], [onde, fim]);
    }
  }
  return coords.filter((_, i) => manter[i]);
}

/** Simplifica uma geometria LineString/MultiLineString, trecho por trecho. Outras passam direto. */
export function simplificarGeometria(g, toleranciaM = 3) {
  if (g.type === 'LineString') return { type: 'LineString', coordinates: simplificarTrecho(g.coordinates, toleranciaM) };
  if (g.type === 'MultiLineString') {
    return { type: 'MultiLineString', coordinates: g.coordinates.map((t) => simplificarTrecho(t, toleranciaM)) };
  }
  return g;
}

/** Maior distância (m) entre dois vértices vizinhos numa geometria de linha (para testes de sanidade). */
export function maiorSegmentoM(g) {
  const trechos = g.type === 'LineString' ? [g.coordinates] : g.coordinates;
  let maior = 0;
  for (const t of trechos) {
    for (let i = 1; i < t.length; i++) {
      const kx = Math.cos((-22.9 * Math.PI) / 180) * 111320;
      maior = Math.max(maior, Math.hypot((t[i][0] - t[i - 1][0]) * kx, (t[i][1] - t[i - 1][1]) * M_POR_GRAU_LAT));
    }
  }
  return maior;
}

// --- sobreposição: linhas do mesmo modal desenhadas por cima do mesmo trilho ---------------------
// A Prefeitura cadastra Metrô Linha 1 e Linha 2 (e os ramais de trem, e as linhas do VLT) como feições
// separadas que correm lado a lado no mesmo túnel, com 5 a 15 m de desvio. Desenhadas juntas formam
// cunhas e zigue-zagues. Aqui, para cada modal, o pedaço de uma linha que já está coberto por uma
// linha anterior (a menos de `toleranciaM`) é descartado; o resto continua. Só remove, nunca liga
// trechos diferentes nem muda a ordem dos vértices.

const kx0 = Math.cos((-22.9 * Math.PI) / 180) * 111320;
const paraM = ([lon, lat]) => [lon * kx0, lat * M_POR_GRAU_LAT];

function indiceDeSegmentos(tamanhoCelula) {
  const celulas = new Map();
  const chave = (i, j) => `${i},${j}`;
  return {
    adicionar(a, b) {
      const [ax, ay] = paraM(a);
      const [bx, by] = paraM(b);
      const i0 = Math.floor(Math.min(ax, bx) / tamanhoCelula) - 1;
      const i1 = Math.floor(Math.max(ax, bx) / tamanhoCelula) + 1;
      const j0 = Math.floor(Math.min(ay, by) / tamanhoCelula) - 1;
      const j1 = Math.floor(Math.max(ay, by) / tamanhoCelula) + 1;
      for (let i = i0; i <= i1; i++) {
        for (let j = j0; j <= j1; j++) {
          const k = chave(i, j);
          if (!celulas.has(k)) celulas.set(k, []);
          celulas.get(k).push([a, b]);
        }
      }
    },
    /** Menor distância (m) de `p` aos segmentos guardados perto dele (Infinity se não há nenhum). */
    distancia(p) {
      const [px, py] = paraM(p);
      const lista = celulas.get(chave(Math.floor(px / tamanhoCelula), Math.floor(py / tamanhoCelula)));
      let menor = Infinity;
      for (const [a, b] of lista ?? []) menor = Math.min(menor, distanciaAoSegmento(p, a, b));
      return menor;
    },
  };
}

/** Pontos de um trecho de 10 em 10 m (ou menos), mantendo todos os vértices originais. */
function adensar(coords, passoM = 10) {
  const saida = [coords[0]];
  for (let i = 1; i < coords.length; i++) {
    const a = coords[i - 1];
    const b = coords[i];
    const [ax, ay] = paraM(a);
    const [bx, by] = paraM(b);
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / passoM));
    for (let k = 1; k <= n; k++) saida.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return saida;
}

/**
 * `features`: LineString/MultiLineString de UM modal, na ordem de prioridade. Devolve novas feições
 * (mesmas propriedades) sem os pedaços que já estão cobertos por uma feição anterior. Feição que
 * fica sem nada é omitida.
 */
export function removerSobreposicao(features, toleranciaM = 25, minimoM = 30) {
  const indice = indiceDeSegmentos(Math.max(50, toleranciaM * 2));
  const saida = [];
  for (const f of features) {
    const trechos = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates;
    const mantidos = [];
    for (const trecho of trechos) {
      if (trecho.length < 2) continue;
      const amostras = adensar(trecho).map((p) => ({ p, coberto: indice.distancia(p) <= toleranciaM }));
      let atual = [];
      const fechar = () => {
        if (atual.length >= 2) {
          let comprimento = 0;
          for (let i = 1; i < atual.length; i++) comprimento += Math.hypot(...[0, 1].map((e) => (paraM(atual[i])[e] - paraM(atual[i - 1])[e])));
          if (comprimento >= minimoM) mantidos.push(simplificarTrecho(atual, 3));
        }
        atual = [];
      };
      amostras.forEach((s, i) => {
        if (!s.coberto) {
          if (!atual.length && i > 0) atual.push(amostras[i - 1].p); // costura com a linha anterior
          atual.push(s.p);
        } else {
          if (atual.length) atual.push(s.p);
          fechar();
        }
      });
      fechar();
    }
    // Guarda a feição INTEIRA original: outras feições que a repitam também perdem o excesso.
    for (const trecho of trechos) for (let i = 1; i < trecho.length; i++) indice.adicionar(trecho[i - 1], trecho[i]);
    if (!mantidos.length) continue;
    saida.push({ ...f, geometry: mantidos.length === 1 ? { type: 'LineString', coordinates: mantidos[0] } : { type: 'MultiLineString', coordinates: mantidos } });
  }
  return saida;
}

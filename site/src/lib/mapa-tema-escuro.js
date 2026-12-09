// Tema escuro do mapa em azul-marinho profundo. O estilo "dark" do OpenFreeMap é todo em cinza; aqui cada cor
// dele é trocada, pelo brilho, por uma rampa de azul-marinho (fundo ~#07101E, água e parques um pouco mais
// azuis, ruas e rótulos em azul-acinzentado). Sem DOM: o MapLibre chama `tingirEstilo` pela opção
// `transformStyle`, depois de baixar o estilo e antes de desenhá-lo.

// brilho (0 a 1, média ponderada do sRGB) -> [r, g, b]; entre dois pontos a mistura é linear.
const RAMPA = [
  [0, [4, 9, 18]],
  [0.039, [6, 14, 26]],
  [0.047, [7, 16, 30]],
  [0.094, [14, 28, 50]],
  [0.108, [13, 33, 62]],
  [0.125, [15, 37, 68]],
  [0.165, [27, 48, 80]],
  [0.235, [42, 68, 104]],
  [0.396, [125, 147, 179]],
  [0.6, [160, 178, 205]],
  [0.85, [214, 224, 238]],
  [1, [240, 245, 252]],
];

/** Lê "#rgb", "#rrggbb", "rgb()", "rgba()", "hsl()" ou "hsla()" -> [r, g, b, a] (0-255, a 0-1), ou null. */
export function lerCor(texto) {
  const t = String(texto).trim().toLowerCase();
  let m = /^#([0-9a-f]{3})$/.exec(t);
  if (m) return [...m[1]].map((c) => Number.parseInt(c + c, 16)).concat(1);
  m = /^#([0-9a-f]{6})$/.exec(t);
  if (m) return [0, 2, 4].map((i) => Number.parseInt(m[1].slice(i, i + 2), 16)).concat(1);
  m = /^(rgba?|hsla?)\(([^)]*)\)$/.exec(t);
  if (!m) return null;
  const n = m[2].split(/[\s,/]+/).filter(Boolean).map((v) => Number.parseFloat(v));
  if (n.length < 3 || n.slice(0, 3).some(Number.isNaN)) return null;
  const a = n.length > 3 && !Number.isNaN(n[3]) ? n[3] : 1;
  if (m[1].startsWith('rgb')) return [n[0], n[1], n[2], a];
  const [h, s, l] = [(((n[0] % 360) + 360) % 360) / 360, n[1] / 100, n[2] / 100];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const canal = (k) => {
    const x = (k + 1) % 1;
    const v = x < 1 / 6 ? p + (q - p) * 6 * x : x < 1 / 2 ? q : x < 2 / 3 ? p + (q - p) * (2 / 3 - x) * 6 : p;
    return Math.round(v * 255);
  };
  return [canal(h + 1 / 3), canal(h), canal(h - 1 / 3), a];
}

/** Cor da rampa marinho para um brilho (0 a 1). */
export function marinhoPorBrilho(brilho) {
  const b = Math.max(0, Math.min(1, brilho));
  for (let i = 1; i < RAMPA.length; i += 1) {
    const [b1, c1] = RAMPA[i];
    if (b <= b1) {
      const [b0, c0] = RAMPA[i - 1];
      const f = b1 === b0 ? 0 : (b - b0) / (b1 - b0);
      return c0.map((v, k) => Math.round(v + (c1[k] - v) * f));
    }
  }
  return RAMPA[RAMPA.length - 1][1];
}

/** Uma cor qualquer do estilo -> "rgba(...)" na rampa marinho (o alfa é mantido); texto que não é cor passa direto. */
export function tingirCor(texto) {
  const c = lerCor(texto);
  if (!c) return texto;
  const [r, g, b, a] = c;
  const [R, G, B] = marinhoPorBrilho((0.299 * r + 0.587 * g + 0.114 * b) / 255);
  return a < 1 ? `rgba(${R},${G},${B},${a})` : `rgb(${R},${G},${B})`;
}

const tingirValor = (v) => {
  if (typeof v === 'string') return tingirCor(v);
  if (Array.isArray(v)) return v.map(tingirValor);
  return v;
};

/** Estilo do MapLibre com todas as propriedades "*-color" em azul-marinho (não altera o original). */
export function tingirEstilo(estilo) {
  return {
    ...estilo,
    layers: (estilo.layers ?? []).map((camada) => {
      if (!camada.paint) return camada;
      const paint = { ...camada.paint };
      for (const chave of Object.keys(paint)) if (chave.endsWith('color')) paint[chave] = tingirValor(paint[chave]);
      return { ...camada, paint };
    }),
  };
}

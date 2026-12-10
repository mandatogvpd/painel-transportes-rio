// Letreiro de ônibus em matriz de pontos (LED âmbar sobre grade escura) do cartão de "Meus gastos". Fonte 5x7 própria, sem
// dependência externa: cada caractere é uma grade de 7 linhas; o texto vira a lista de pontos acesos. Sem DOM (testável em Node).
export const LINHAS_DA_MATRIZ = 7;
export const COLUNAS_MIN = 44; // a grade apagada preenche pelo menos isto de colunas (o visor tem sempre o mesmo ar)

const G = {
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11100", "10010", "10001", "10001", "10001", "10010", "11100"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  "%": ["11001", "11010", "00010", "00100", "01000", "01011", "10011"],
  "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
  "→": ["00000", "00100", "00010", "11111", "00010", "00100", "00000"],
  "←": ["00000", "00100", "01000", "11111", "01000", "00100", "00000"],
  "!": ["1", "1", "1", "1", "1", "0", "1"],
  ":": ["0", "1", "1", "0", "1", "1", "0"],
  "'": ["1", "1", "0", "0", "0", "0", "0"],
  $: ["00100", "01111", "10100", "01110", "00101", "11110", "00100"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  ",": ["00", "00", "00", "00", "11", "11", "10"],
  ".": ["00", "00", "00", "00", "00", "11", "11"],
  " ": ["000", "000", "000", "000", "000", "000", "000"],
};

/** Pontos acesos de um texto: { pontos: [[coluna, linha]], colunas } (uma coluna apagada separa os caracteres). */
export function pontosDoTexto(texto) {
  const pontos = [];
  let x = 0;
  // Letreiro sem acentos (como os de ônibus de verdade): "Gávea" vira "GAVEA". O NBSP continua sendo caractere desconhecido (espaço).
  const limpo = String(texto ?? "").replace(/[\u00c0-\u017f]/g, (c) => c.normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
  for (const ch of limpo.toUpperCase()) {
    const g = G[ch] ?? G[" "];
    g.forEach((linha, y) => {
      for (let i = 0; i < linha.length; i++) if (linha[i] === "1") pontos.push([x + i, y]);
    });
    x += g[0].length + 1;
  }
  return { pontos, colunas: Math.max(0, x - 1) };
}

/** Largura em colunas de um texto no letreiro (sem os pontos). */
export const larguraDoTexto = (texto) => pontosDoTexto(texto).colunas;

/** Corta o texto para caber em `colunas` do visor, com reticências (…) trocadas por "." quando cortar. */
export function caberNoVisor(texto, colunas) {
  const t = String(texto ?? "");
  if (larguraDoTexto(t) <= colunas) return t;
  let corte = t.length;
  while (corte > 0 && larguraDoTexto(`${t.slice(0, corte).trimEnd()}.`) > colunas) corte -= 1;
  return corte > 0 ? `${t.slice(0, corte).trimEnd()}.` : "";
}

/**
 * Plano do visor (sem DOM, testável): parte fixa à esquerda (número da linha), janela do meio onde o texto aparece
 * (rola em loop se for maior que a janela) e parte à direita (distância, valor). Tudo em colunas da matriz.
 * Devolve { total, janela: { x, largura }, direita: { x, colunas } | null, fixo: { colunas }, textos: [{ texto, colunas, rola, deslocamento, ciclo }] }.
 * `ciclo` é a duração (s) de uma volta completa: pausa no início, rolagem (~9 colunas por segundo), pausa no fim.
 */
export const COLUNAS_POR_SEGUNDO = 9;
export const FRACAO_ROLANDO = 0.76; // do ciclo: 12% parado no começo, 76% rolando, 12% parado no fim (ver mapa-rodada3.css)
export function planoDoLetreiro({ fixo = "", textos = [], direita = "", colunas = null, minimo = COLUNAS_MIN }) {
  const f = fixo ? larguraDoTexto(fixo) : 0;
  const d = direita ? larguraDoTexto(direita) : 0;
  const largura = textos.map((t) => larguraDoTexto(t));
  const natural = 1 + f + (f ? 3 : 0) + Math.max(0, ...largura) + (d ? d + 3 : 0) + 1;
  const total = colunas ?? Math.max(minimo, natural);
  const inicio = 1 + f + (f ? 3 : 0);
  const fim = total - 1 - (d ? d + 3 : 0);
  const janela = { x: inicio, largura: Math.max(0, fim - inicio) };
  return {
    total,
    fixo: { colunas: f },
    janela,
    direita: d ? { x: total - 1 - d, colunas: d } : null,
    textos: textos.map((texto, i) => {
      const c = largura[i];
      const rola = c > janela.largura;
      const deslocamento = rola ? c - janela.largura + 2 : 0;
      const ciclo = rola ? Math.round((deslocamento / COLUNAS_POR_SEGUNDO / FRACAO_ROLANDO) * 10) / 10 : 0;
      return { texto, colunas: c, rola, deslocamento, ciclo };
    }),
  };
}

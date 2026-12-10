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
  for (const ch of String(texto ?? "").toUpperCase()) {
    const g = G[ch] ?? G[" "];
    g.forEach((linha, y) => {
      for (let i = 0; i < linha.length; i++) if (linha[i] === "1") pontos.push([x + i, y]);
    });
    x += g[0].length + 1;
  }
  return { pontos, colunas: Math.max(0, x - 1) };
}

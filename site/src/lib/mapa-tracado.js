// Traçado da linha escolhida: cor viva, contorno nítido e brilho, para não se perder no mapa-base (18/12/2026).
// Sem React nem MapLibre, para testar em Node.
//
// Claro: núcleo azul vivo #005A91 com contorno branco espesso e brilho ciano #00BCE8.
// Escuro: núcleo ciano elétrico #00BCE8 com contorno marinho #0E2C4F e o mesmo brilho ciano.
// Uma cor escolhida pela pessoa para o traçado só vale se tiver contraste forte com o fundo do mapa e não for apagada (cinza);
// senão o traçado usa a cor viva do tema.

import { contraste } from "./mapa-pilula.js";

export const TRACADO_ESCOLHIDO = {
  claro: { nucleo: "#005a91", contorno: "#ffffff", brilho: "#00bce8" },
  escuro: { nucleo: "#00bce8", contorno: "#0e2c4f", brilho: "#00bce8" },
};

// Fundo do mapa-base em cada tema (Positron no claro; a rampa marinho do escuro em lib/mapa-tema-escuro.js).
export const FUNDO_DO_MAPA = { claro: "#f2f3f0", escuro: "#07101e" };
export const CONTRASTE_MINIMO_DO_TRACADO = 3; // WCAG 1.4.11 (elementos gráficos)
export const SATURACAO_MINIMA = 0.35;

const FORMATO = /^#[0-9a-f]{6}$/i;

/** Saturação HSL (0 a 1) de "#rrggbb". */
export function saturacao(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return 0;
  const d = max - min;
  return l > 0.5 ? d / (2 - max - min) : d / (max + min);
}

/**
 * Cor do núcleo do traçado escolhido: a cor pessoal, se ela for viva e tiver contraste >= 3:1 com o fundo do mapa no tema;
 * senão (sem cor pessoal, cinza, clara demais no claro ou escura demais no escuro) a cor viva do tema.
 */
export function corDoTracadoEscolhido(corPessoal, tema) {
  const t = tema === "escuro" ? "escuro" : "claro";
  const padrao = TRACADO_ESCOLHIDO[t].nucleo;
  if (!corPessoal || !FORMATO.test(corPessoal)) return padrao;
  const cor = corPessoal.toLowerCase();
  if (saturacao(cor) < SATURACAO_MINIMA) return padrao;
  if (contraste(cor, FUNDO_DO_MAPA[t]) < CONTRASTE_MINIMO_DO_TRACADO) return padrao;
  return cor;
}

// Traçado da linha escolhida: cor viva, contorno nítido e brilho, para não se perder no mapa-base (18/12/2026).
// Sem React nem MapLibre, para testar em Node.
//
// Claro: núcleo azul vivo #005A91 com contorno branco espesso e brilho ciano #00BCE8.
// Escuro: núcleo ciano elétrico #00BCE8 com contorno marinho #0E2C4F e o mesmo brilho ciano.
// Cor escolhida pela pessoa ("Cor no seu mapa"; pente-fino de 18/12/2026): a cor dela vale SEMPRE que for viva (não cinza).
// Antes, a regra de 3:1 com o fundo trocava laranja e amarelo pelo azul do tema no mapa claro (o amarelo #FFDA00 tem 1,2:1 com o
// fundo claro), e a pessoa escolhia a cor e não via. Agora, quando a cor não contrasta com o fundo, quem garante a leitura é o
// contorno: um contorno FORTE e mais grosso (marinho #0E2C4F no claro; branco no escuro), com 3:1 ou mais com a cor e com o fundo.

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

// Contorno reforçado de cada tema (usado quando a cor pessoal some no fundo do mapa).
export const CONTORNO_FORTE = { claro: "#0e2c4f", escuro: "#ffffff" };

/**
 * Estilo do traçado escolhido: `{ nucleo, contorno, reforcado }`. Sem cor pessoal, ou com cor inválida ou cinza, é o do tema.
 * Com cor viva: o contorno normal do tema, se a cor tiver 3:1 com ele e com o fundo; senão o contorno forte (`reforcado`), que
 * precisa ter 3:1 com a cor e com o fundo. Se nem assim der (não acontece com a paleta da "Cor no seu mapa"), volta ao do tema.
 */
export function estiloDoTracadoEscolhido(corPessoal, tema) {
  const t = tema === "escuro" ? "escuro" : "claro";
  const doTema = { nucleo: TRACADO_ESCOLHIDO[t].nucleo, contorno: TRACADO_ESCOLHIDO[t].contorno, reforcado: false };
  if (!corPessoal || !FORMATO.test(corPessoal)) return doTema;
  const cor = corPessoal.toLowerCase();
  if (saturacao(cor) < SATURACAO_MINIMA) return doTema;
  const fundo = FUNDO_DO_MAPA[t];
  const normal = TRACADO_ESCOLHIDO[t].contorno;
  const minimo = CONTRASTE_MINIMO_DO_TRACADO;
  if (contraste(cor, fundo) >= minimo && contraste(cor, normal) >= minimo) return { nucleo: cor, contorno: normal, reforcado: false };
  const forte = CONTORNO_FORTE[t];
  if (contraste(cor, forte) >= minimo && contraste(forte, fundo) >= minimo) return { nucleo: cor, contorno: forte, reforcado: true };
  return doTema;
}

/**
 * Cor do núcleo do traçado escolhido (atalho de estiloDoTracadoEscolhido): a cor pessoal, se for viva; senão a cor viva do tema.
 */
export function corDoTracadoEscolhido(corPessoal, tema) {
  return estiloDoTracadoEscolhido(corPessoal, tema).nucleo;
}

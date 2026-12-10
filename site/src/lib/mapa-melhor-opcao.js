// "Melhor opção agora" no ponto: entre as linhas que têm ônibus a caminho, a que combina mais perto, melhor nota IQT e maior taxa de
// ar-condicionado. Só fatos medidos, sem minutos inventados. Peça pura, testada em tests/mapa-melhor-opcao.test.mjs.
import { LIMITE_SELO_AR } from "./mapa-lista-linhas.js";

const rank = (valores, maiorMelhor) => {
  const ordenados = [...valores].filter((v) => v != null).sort((a, b) => (maiorMelhor ? b - a : a - b));
  return valores.map((v) => (v == null ? ordenados.length : ordenados.indexOf(v)));
};

/**
 * `candidatas`: [{ codigo, metros (do ônibus mais perto), nota (IQT, 0-1) | null, ar (0-1) | null }].
 * Precisa de 2+ linhas com ônibus a caminho. Devolve { codigo, motivos: [texto] } ou null. Soma as posições (distância, nota, ar);
 * em empate, vence a mais perto. Linha sem nota ou sem ar fica por último naquele critério (nunca ganha por falta de dado).
 */
export function melhorOpcao(candidatas) {
  const lista = (candidatas ?? []).filter((c) => Number.isFinite(c.metros));
  if (lista.length < 2) return null;
  const rd = rank(lista.map((c) => c.metros), false);
  const rn = rank(lista.map((c) => c.nota), true);
  const ra = rank(lista.map((c) => c.ar), true);
  const pontos = lista.map((c, i) => ({ c, soma: rd[i] + rn[i] + ra[i] }));
  pontos.sort((x, y) => x.soma - y.soma || x.c.metros - y.c.metros);
  const m = pontos[0].c;
  const motivos = [];
  if (m.metros === Math.min(...lista.map((c) => c.metros))) motivos.push("ônibus mais perto");
  if (m.nota != null && m.nota === Math.max(...lista.map((c) => c.nota ?? -1))) motivos.push("melhor nota (IQT)");
  if (m.ar != null && m.ar >= LIMITE_SELO_AR && m.ar === Math.max(...lista.map((c) => c.ar ?? -1))) motivos.push("mais viagens com ar");
  if (!motivos.length) return null; // sem nenhum critério em que se destaque, não há "melhor": não inventa
  return { codigo: m.codigo, motivos };
}

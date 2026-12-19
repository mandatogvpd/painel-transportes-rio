// Linhas parecidas (Rodada B, 18/12/2026): calculadas no build (scripts/gerar-linhas-parecidas.mjs) com o GTFS oficial dos arquivos
// de linha. Para a linha A, uma linha B é parecida quando divide pontos de ônibus com A, passa pelas mesmas ruas (células de
// ~170 m cobertas pelo traçado) e/ou tem um terminal a menos de 300 m de um terminal de A. Peças puras, testadas em
// tests/linhas-parecidas.test.mjs. Nada é estimado: são contagens sobre o cadastro oficial.
import { decodificarPolilinha } from "./mapa-vivo.js";
import { distanciaReta } from "./mapa-pontos.js";

export const PASSO_CELULA = 0.0015; // ~167 m de latitude
export const RAIO_TERMINAL_M = 300;
export const MAXIMO_PARECIDAS = 5;
const MIN_PONTOS = 3;
const MIN_FRACAO = 0.2;

/** Células da grade cobertas pelo traçado (segmentos longos são preenchidos). */
export function celulasDoTracado(coords, passo = PASSO_CELULA) {
  const celulas = new Set();
  const marcar = (lon, lat) => celulas.add(`${Math.floor(lon / passo)},${Math.floor(lat / passo)}`);
  for (let i = 0; i < coords.length; i++) {
    const [lon, lat] = coords[i];
    marcar(lon, lat);
    if (i === 0) continue;
    const [lon0, lat0] = coords[i - 1];
    const n = Math.ceil(Math.max(Math.abs(lon - lon0), Math.abs(lat - lat0)) / (passo / 2));
    for (let k = 1; k < n; k++) marcar(lon0 + ((lon - lon0) * k) / n, lat0 + ((lat - lat0) * k) / n);
  }
  return celulas;
}

/** Resumo de uma linha para a comparação: { codigo, nome, pontos: Set, celulas: Set, terminais: [{ lat, lon }] }. */
export function resumoDaLinha(dados) {
  const fichas = new Map((dados.pontos ?? []).map((p) => [p.id, p]));
  const pontos = new Set();
  const celulas = new Set();
  const terminais = [];
  for (const s of dados.sentidos ?? []) {
    for (const id of s.pontos ?? []) pontos.add(id);
    for (const c of celulasDoTracado(decodificarPolilinha(s.tracado ?? ""))) celulas.add(c);
    for (const id of [s.pontos?.[0], s.pontos?.[s.pontos.length - 1]]) {
      const p = fichas.get(id);
      if (p) terminais.push({ lat: p.lat, lon: p.lon });
    }
  }
  return { codigo: dados.codigo, nome: dados.nome ?? "", pontos, celulas, terminais };
}

const contarComuns = (a, b) => {
  let n = 0;
  for (const x of a) if (b.has(x)) n += 1;
  return n;
};
const terminalComum = (a, b) => a.terminais.some((t) => b.terminais.some((u) => distanciaReta(t.lat, t.lon, u.lat, u.lon) <= RAIO_TERMINAL_M));

/**
 * Para cada linha, até 5 parecidas, da mais parecida para a menos: [codigo, pontos em comum, % dos pontos da linha,
 * % do traçado da linha em comum, terminal em comum (0/1)]. Fica de fora quem não divide ao menos 3 pontos e 20% dos pontos
 * ou do traçado.
 */
export function calcularParecidas(resumos, maximo = MAXIMO_PARECIDAS) {
  const porPonto = new Map();
  for (const r of resumos) for (const p of r.pontos) (porPonto.get(p) ?? porPonto.set(p, []).get(p)).push(r);
  const saida = {};
  for (const a of resumos) {
    const candidatos = new Set();
    for (const p of a.pontos) for (const b of porPonto.get(p) ?? []) if (b.codigo !== a.codigo) candidatos.add(b);
    const lista = [];
    for (const b of candidatos) {
      const comuns = contarComuns(a.pontos, b.pontos);
      const fPontos = a.pontos.size ? comuns / a.pontos.size : 0;
      const fTracado = a.celulas.size ? contarComuns(a.celulas, b.celulas) / a.celulas.size : 0;
      if (comuns < MIN_PONTOS || Math.max(fPontos, fTracado) < MIN_FRACAO) continue;
      const terminal = terminalComum(a, b) ? 1 : 0;
      lista.push({ b, comuns, fPontos, fTracado, terminal, nota: fPontos + fTracado + 0.15 * terminal });
    }
    lista.sort((x, y) => y.nota - x.nota || y.comuns - x.comuns || x.b.codigo.localeCompare(y.b.codigo, "pt-BR", { numeric: true }));
    if (lista.length) saida[a.codigo] = lista.slice(0, maximo).map((x) => [x.b.codigo, x.comuns, Math.round(x.fPontos * 100), Math.round(x.fTracado * 100), x.terminal]);
  }
  return saida;
}

/** "Divide 23 pontos (41%) · 55% do trajeto em comum · mesmo terminal". */
export function motivoDaParecida([, comuns, pctPontos, pctTracado, terminal]) {
  const partes = [`Divide ${comuns} pontos (${pctPontos}%)`];
  if (pctTracado >= 20) partes.push(`${pctTracado}% do trajeto em comum`);
  if (terminal) partes.push("mesmo terminal");
  return partes.join(" · ");
}

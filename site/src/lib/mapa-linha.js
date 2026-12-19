// Peças puras do cartão da linha (sem DOM; testadas em tests/mapa-linha.test.mjs): linha do tempo do trajeto com os
// ônibus entre os pontos, horários (do GTFS ou do quadro oficial) e "como costuma ser" por tipo de dia.
// Aqui só fatos: distância real pelo traçado e números oficiais. A estimativa "a X min daqui" mora em mapa-estimativa.js, rotulada.
import { decodificarPolilinha } from "./mapa-vivo.js";
import { posicaoDoVeiculo, posicoesDosPontos, prepararTracado, textoDistancia } from "./mapa-pontos.js";
import { horaCurta } from "./mapa-menu-telas.js";

/** Prepara um sentido do arquivo da linha: traçado em metros e a posição de cada ponto no traçado. */
export function prepararSentido(dadosLinha, sentidoId) {
  const s = dadosLinha?.sentidos?.find((x) => x.id === sentidoId);
  if (!s) return null;
  const coords = decodificarPolilinha(s.tracado);
  if (coords.length < 2) return null;
  const fichas = new Map((dadosLinha.pontos ?? []).map((p) => [p.id, p]));
  const pontos = s.pontos.map((id) => fichas.get(id)).filter(Boolean);
  const tracado = prepararTracado(coords);
  return { id: s.id, destino: s.destino ?? "", tracado, pontos, along: posicoesDosPontos(tracado, pontos) };
}

/**
 * Linha do tempo de um sentido: [{ i, nome, ordem, onibus: [{ ordem, idade, metrosAoProximo }] }], onde `onibus` são os
 * veículos que estão ENTRE este ponto e o próximo (já passaram por este). Quem ainda não chegou ao primeiro ponto
 * vai em `antesDoPrimeiro`. `veiculos`: [{ lat, lon, idade, ordem }] do mesmo sentido.
 */
export function linhaDoTempo(sentido, veiculos) {
  if (!sentido) return { paradas: [], antesDoPrimeiro: [] };
  const paradas = sentido.pontos.map((p, i) => ({ i, id: p.id, nome: p.nome, lat: p.lat, lon: p.lon, onibus: [] }));
  const antesDoPrimeiro = [];
  for (const v of veiculos) {
    const a = posicaoDoVeiculo(sentido.tracado, v.lat, v.lon, Infinity);
    if (a == null) continue;
    let k = -1;
    for (let i = 0; i < sentido.along.length; i++) if (sentido.along[i] != null && sentido.along[i] <= a) k = i;
    const prox = k + 1 < sentido.along.length ? sentido.along[k + 1] : null;
    const registro = { ordem: v.ordem, idade: v.idade, metrosAoProximo: prox != null ? Math.max(0, prox - a) : null };
    if (k < 0) antesDoPrimeiro.push(registro);
    else paradas[k].onibus.push(registro);
  }
  for (const p of paradas) p.onibus.sort((x, y) => (x.metrosAoProximo ?? 0) - (y.metrosAoProximo ?? 0));
  return { paradas, antesDoPrimeiro };
}

/** "a 450 m do próximo ponto" (ou "no fim do trajeto" quando já passou do último ponto). */
export const textoAoProximo = (metros) => (metros == null ? "no fim do trajeto" : `a ${textoDistancia(metros)} do próximo ponto`);

/**
 * Versão recolhida da linha do tempo: primeiro e último ponto e, para cada ônibus, o ponto de trás e o da frente.
 * Devolve uma lista de { parada } ou { lacuna: n } (n pontos escondidos).
 */
export function recolherLinhaDoTempo(paradas) {
  const mostrar = new Set();
  if (paradas.length) {
    mostrar.add(0);
    mostrar.add(paradas.length - 1);
  }
  paradas.forEach((p, i) => {
    if (p.onibus.length) {
      mostrar.add(i);
      if (i + 1 < paradas.length) mostrar.add(i + 1);
    }
  });
  const saida = [];
  let anterior = -1;
  [...mostrar].sort((a, b) => a - b).forEach((i) => {
    if (i - anterior > 1) saida.push({ lacuna: i - anterior - 1 });
    saida.push({ parada: paradas[i] });
    anterior = i;
  });
  return saida;
}

// --- horários ------------------------------------------------------------------------------------------------------

const minutos = (hhmm) => {
  const [h, m] = String(hhmm).split(":").map(Number);
  return h * 60 + m;
};
const hhmmCurto = (hhmm) => horaCurta(minutos(hhmm));

/** Primeira e última faixa das saídas previstas de um tipo de dia (quadro oficial): "5h às 20h59" ou null. */
function faixaDoDia(planejado, dia) {
  const q = planejado?.[dia];
  if (!q) return null;
  const todas = Object.values(q).flat();
  if (!todas.length) return null;
  const ini = Math.min(...todas.map((f) => minutos(f[0])));
  const fim = Math.max(...todas.map((f) => minutos(f[1])));
  return `${horaCurta(ini)} às ${horaCurta(fim)}`;
}

/**
 * Horários de funcionamento por tipo de dia: [{ chave, rotulo, texto }]. Do GTFS (`horario` {u,s,d}, quando existe, só BRT) ou,
 * sem ele, das faixas de saídas previstas do quadro oficial (`cartao.planejado`). Dia sem quadro: texto "sem saídas no quadro".
 */
export function horariosDaLinha(cartao, horarioGtfs = null) {
  const dias = [
    ["dia_util", "Dia útil", "u"],
    ["sabado", "Sábado", "s"],
    ["domingo", "Domingo e feriado", "d"],
  ];
  const fonteGtfs = Boolean(horarioGtfs);
  const itens = dias.map(([chave, rotulo, g]) => {
    let texto = null;
    if (horarioGtfs?.[g]) texto = `${horaCurta(horarioGtfs[g][0])} às ${horaCurta(horarioGtfs[g][1])}`;
    else if (!fonteGtfs) texto = faixaDoDia(cartao?.planejado, chave);
    return { chave, rotulo, texto: texto ?? "sem saídas no quadro" };
  });
  const algum = itens.some((i) => i.texto !== "sem saídas no quadro");
  return { itens: algum ? itens : [], fonte: fonteGtfs ? "gtfs" : "quadro" };
}

/**
 * "Como costuma ser" por tipo de dia. Dia útil: espera na prática x prevista (manhã, quando o painel tem) e saídas
 * previstas por faixa. Sábado e domingo: só as saídas previstas por faixa (a medição de espera é só de dia útil).
 * Devolve { espera: [{ sentido, praticaMin, previstoMin }] | null, faixas: [{ sentido, inicio, fim, partidas }] }.
 */
export function comoCostumaSer(cartao, dia) {
  // Rodada C (19/12/2026): além do pico da manhã, o pós-pico das 9h às 11h59 (cartao.intervalo_pos_pico), calculado igual.
  const esperaDe = (bloco) => {
    const lista = [];
    if (dia !== "dia_util" || !bloco) return lista;
    for (const s of ["ida", "volta"]) {
      const i = bloco[s];
      if (i) lista.push({ sentido: s, praticaMin: Math.round(i.registrado_min), previstoMin: Math.round(i.planejado_min) });
    }
    return lista;
  };
  const espera = esperaDe(cartao?.intervalo);
  const esperaPosPico = esperaDe(cartao?.intervalo_pos_pico);
  const faixas = [];
  for (const [sentido, lista] of Object.entries(cartao?.planejado?.[dia] ?? {})) {
    for (const [inicio, fim, partidas] of lista) faixas.push({ sentido, inicio: hhmmCurto(inicio), fim: hhmmCurto(fim), partidas });
  }
  return { espera: espera.length ? espera : null, esperaPosPico: esperaPosPico.length ? esperaPosPico : null, faixas };
}

/** "Na prática a cada 10 min · previsto 6 min". */
export const textoEspera = (e) => `Na prática a cada ${e.praticaMin} min · previsto ${e.previstoMin} min`;

/**
 * Saídas previstas por hora (gráfico de barras do "Como costuma ser"). O quadro oficial traz saídas por FAIXA horária (1 h ou 3 h):
 * cada hora da faixa recebe a média (saídas ÷ horas da faixa). Nada é estimado além dessa divisão, e o texto do gráfico diz isso.
 * `chave` = 'ida' | 'volta' | 'circular' (sentido do cartão). Devolve { horas: [{ hora, valor, faixa: { inicio, fim, partidas } }], max } ou null sem quadro.
 */
export function saidasPorHora(planejado, dia, chave) {
  const lista = planejado?.[dia]?.[chave] ?? (chave === "ida" ? planejado?.[dia]?.circular : null);
  if (!lista?.length) return null;
  const horas = [];
  for (const [inicio, fim, partidas] of lista) {
    const h0 = Number.parseInt(String(inicio).slice(0, 2), 10);
    const h1 = Number.parseInt(String(fim).slice(0, 2), 10);
    if (!Number.isFinite(h0) || !Number.isFinite(h1) || h1 < h0) continue;
    const n = h1 - h0 + 1;
    for (let h = h0; h <= h1; h++) horas.push({ hora: h, valor: partidas / n, faixa: { inicio: hhmmCurto(inicio), fim: hhmmCurto(fim), partidas } });
  }
  horas.sort((a, b) => a.hora - b.hora);
  return horas.length ? { horas, max: Math.max(...horas.map((x) => x.valor)) } : null;
}

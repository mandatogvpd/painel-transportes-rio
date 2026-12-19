// Detector de comboio ao vivo (Etapa 4, Rodada C, 19/12/2026). Peça pura, sem DOM (tests/mapa-comboio.test.mjs).
// Critério (também em docs/METODOLOGIA-MAPA.md, "Comboio"):
// - ônibus da MESMA linha e do MESMO sentido, com sinal de GPS de até 3 minutos, posicionados no traçado oficial (GTFS);
// - fora dos primeiros e dos últimos 300 m do traçado (no terminal os ônibus esperam juntos, e isso não é comboio);
// - dois ônibus seguidos estão "colados" quando a distância entre eles, medida pelo traçado, é de até 400 m E até 1/4 do
//   espaçamento programado (a distância que um ônibus percorre num intervalo programado, pela velocidade programada:
//   comprimento do traçado × intervalo ÷ duração da viagem, do quadro oficial e do GTFS);
// - só vale quando o programado é de um ônibus a cada 5 minutos ou mais (com intervalos menores, 400 m é a distância normal).
// Uma corrente de ônibus colados vira um grupo; "possível comboio" = pelo menos um grupo de 2 ou mais. Não diz a causa.
import { posicaoDoVeiculo } from "./mapa-pontos.js";

export const COMBOIO_DISTANCIA_M = 400;
export const COMBOIO_FRACAO_DO_ESPACAMENTO = 0.25;
export const COMBOIO_PONTA_M = 300;
export const COMBOIO_IDADE_MAX_S = 180;
export const COMBOIO_INTERVALO_MIN = 5;

/**
 * `sentido`: o sentido preparado (prepararSentido: { tracado }). `veiculos`: [{ lat, lon, idade, ordem }] desse sentido.
 * `previsto`: { intervaloMin, duracaoMin } de agora (previstoAgora). -> null (sem comboio ou sem como avaliar) ou
 * { onibus, grupos: [{ ordens, maiorDistanciaM }], limiteM, intervaloMin }.
 */
export function detectarComboio({ sentido, veiculos, previsto }) {
  const t = sentido?.tracado;
  if (!t || !(t.total > 2 * COMBOIO_PONTA_M) || !Array.isArray(veiculos) || veiculos.length < 2) return null;
  const intervaloMin = previsto?.intervaloMin;
  const duracaoMin = previsto?.duracaoMin;
  if (!(intervaloMin >= COMBOIO_INTERVALO_MIN) || !(duracaoMin > 0)) return null;
  const espacamentoM = (t.total * intervaloMin) / duracaoMin;
  const limiteM = Math.min(COMBOIO_DISTANCIA_M, COMBOIO_FRACAO_DO_ESPACAMENTO * espacamentoM);
  const posicoes = [];
  for (const v of veiculos) {
    if (!(v?.idade <= COMBOIO_IDADE_MAX_S)) continue;
    const a = posicaoDoVeiculo(t, v.lat, v.lon, Infinity);
    if (a == null || a < COMBOIO_PONTA_M || a > t.total - COMBOIO_PONTA_M) continue;
    posicoes.push({ a, ordem: v.ordem });
  }
  posicoes.sort((x, y) => x.a - y.a);
  const grupos = [];
  let atual = null;
  for (let i = 1; i < posicoes.length; i++) {
    const d = posicoes[i].a - posicoes[i - 1].a;
    if (d <= limiteM) {
      if (!atual) {
        atual = { ordens: [posicoes[i - 1].ordem], maiorDistanciaM: 0 };
        grupos.push(atual);
      }
      atual.ordens.push(posicoes[i].ordem);
      atual.maiorDistanciaM = Math.max(atual.maiorDistanciaM, Math.round(d));
    } else atual = null;
  }
  if (!grupos.length) return null;
  return { onibus: grupos.reduce((n, g) => n + g.ordens.length, 0), grupos, limiteM: Math.round(limiteM), intervaloMin };
}

/** "Possível comboio: 3 ônibus juntos neste sentido" (com 2+ grupos: "em 2 grupos"). */
/**
 * Aviso de comboio no formato dos "Avisos da linha" (polimento da Rodada C): título curto, uma frase de passageiro e o método
 * em letra menor. `textoIntervalo` vem injetado para esta peça continuar sem dependências além de mapa-pontos.
 */
export function avisoDeComboio(c, textoIntervalo = (m) => `a cada ${m} min`) {
  if (!c) return null;
  const gr = c.grupos.length > 1 ? `, em ${c.grupos.length} grupos` : "";
  return {
    id: "comboio",
    tipo: "comboio",
    nivel: "atencao",
    titulo: "Possível comboio",
    linha: `${c.onibus} ônibus juntos neste sentido${gr}: depois deles, a espera costuma ser maior`,
    detalhe: `A menos de ${c.limiteM} m um do outro pelo traçado oficial · programado agora: um ônibus ${textoIntervalo(c.intervaloMin)} · não indica a causa`,
  };
}

export function textoComboio(c) {
  if (!c) return "";
  return `Possível comboio: ${c.onibus} ônibus juntos neste sentido${c.grupos.length > 1 ? `, em ${c.grupos.length} grupos` : ""}`;
}

/**
 * Comboio em qualquer sentido de uma linha, para o Radar: usa o arquivo da linha que o Radar já baixou (`dadosLinha`, traçados
 * preparados em `tracados`) e o retrato ao vivo. -> { sentido, ...detecção } do sentido com mais ônibus juntos, ou null.
 * `previstoDe(sentido)`: o previsto de agora daquele sentido (previstoAgora), injetado para não criar dependência circular.
 */
export function comboioDaLinha({ vivo, linha, tracados, previstoDe }) {
  const i = vivo?.linhas?.indexOf(linha) ?? -1;
  if (i < 0 || !tracados) return null;
  let melhor = null;
  for (const sentido of [0, 1]) {
    const tracado = tracados[sentido];
    if (!tracado) continue;
    const veiculos = vivo.v.filter((x) => x[0] === i && x[1] === sentido && x[5] <= COMBOIO_IDADE_MAX_S).map((x) => ({ lat: x[2], lon: x[3], idade: x[5], ordem: x[6] }));
    // Sai cedo: com menos de 2 ônibus com sinal não há comboio, e o previsto (custo maior) nem é calculado. O Radar chama isto
    // a cada segundo para todas as linhas críticas.
    if (veiculos.length < 2) continue;
    const c = detectarComboio({ sentido: { tracado }, veiculos, previsto: previstoDe(sentido) });
    if (c && (!melhor || c.onibus > melhor.onibus)) melhor = { sentido, ...c };
  }
  return melhor;
}

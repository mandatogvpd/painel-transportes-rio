// "A X min daqui" (Rodada B, 18/12/2026): ESTIMATIVA, sempre rotulada como tal (decisão 3 do plano: estimativas liberadas com
// rótulo claro). Sem React nem MapLibre, para testar em Node. Método e limites: docs/METODOLOGIA-MAPA.md, seção "A X min daqui".
//
// Conta: distância que falta ao ônibus até o ponto, PELO TRAÇADO OFICIAL (mapa-pontos.js, chegadasAoPonto) ÷ uma velocidade
// média. Desconta a idade do sinal (o ônibus andou desde a leitura). Arredonda para cima, em minutos inteiros.
//
// A velocidade vem da primeira fonte disponível e plausível, em cascata (pente-fino de 18/12/2026: no retrato real das 23h18,
// 30% das aproximações ficavam sem minuto porque a faixa do GTFS da linha já tinha acabado):
//   1. "gtfs-agora": programada da linha no sentido, agora (traçado ÷ duração da viagem-modelo do GTFS na faixa de agora);
//   2. "gtfs-dia": programada da MESMA linha e sentido na faixa do dia mais próxima de agora (fim da noite, madrugada);
//   3. "gps": medida pelo próprio GPS, entre a leitura anterior e a atual do mesmo ônibus, ao longo do traçado (só quando o
//      retrato traz `ant`, isto é, com o coletor-vivo ligado);
//   4. "tipica": velocidade mediana programada de todas as linhas da cidade (calculada no build a partir do mesmo GTFS,
//      dados/mapa/velocidade-tipica.json), para a linha que não tem GTFS próprio.
// Nenhuma velocidade é digitada: todas saem de dado oficial ou medido. O texto é sempre "(estimativa)".
// Não crava minuto sem o mínimo: sinal velho demais ou espera longa demais, devolve null e o mapa mostra só a distância e os
// pontos que faltam (fatos medidos). Método e números: docs/METODOLOGIA-MAPA.md, "A X min daqui".
import { prepararSentido } from "./mapa-linha.js";
import { chegadasAoPonto, posicaoDoVeiculo } from "./mapa-pontos.js";
import { tipoDeDiaRio } from "./landing-comum.js";
import { duracaoAgora, minutoExato } from "./mapa-previsto.js";

export const VELOCIDADE_MIN_KMH = 8; // fora de 8–45 km/h a velocidade daquela fonte não é plausível: passa para a próxima
export const VELOCIDADE_MAX_KMH = 45;
export const IDADE_MAXIMA_S = 300; // a janela do /api/vivo: sinal mais velho que isso nem entra no retrato
export const METROS_CHEGANDO = 150; // mais perto que isso: "chegando", sem número
export const MINUTOS_MAXIMOS = 60; // espera maior que isso: incerta demais, não mostra
export const INTERVALO_GPS_MIN_S = 20; // leituras com menos de 20 s entre si: o GPS treme mais do que o ônibus anda
export const ROTULO_MINUTOS = "estimativa";
export const FONTES_DA_VELOCIDADE = ["gtfs-agora", "gtfs-dia", "gps", "tipica"];

const DIA_DO_GTFS = { dia_util: "u", sabado: "s", domingo: "d" }; // as mesmas chaves de mapa-previsto.js
const plausivel = (v) => v > 0 && v * 3.6 >= VELOCIDADE_MIN_KMH && v * 3.6 <= VELOCIDADE_MAX_KMH;

// Velocidade típica da cidade (fonte 4). Carregada uma vez, quando o mapa precisa (cartão do ponto); sem ela, a fonte 4 não vale.
let tipica = null;
/** Define a velocidade típica (m/s) — vinda de dados/mapa/velocidade-tipica.json. */
export function definirVelocidadeTipica(ms) {
  tipica = Number.isFinite(ms) && plausivel(ms) ? ms : null;
}
let pedidoTipica = null;
/** Busca dados/mapa/velocidade-tipica.json uma vez (no navegador). Falha em silêncio: a fonte 4 só fica de fora. */
export function carregarVelocidadeTipica(buscar = globalThis.fetch) {
  if (pedidoTipica || typeof buscar !== "function") return pedidoTipica ?? Promise.resolve();
  pedidoTipica = buscar("/dados/mapa/velocidade-tipica.json")
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => definirVelocidadeTipica(j?.mediana_kmh / 3.6))
    .catch(() => {});
  return pedidoTipica;
}

/** Velocidade média programada (m/s) da linha no sentido, agora; null se não há duração do GTFS ou se ela não é plausível. */
export function velocidadeProgramada(previsto, sentido, comprimentoM, agoraMs) {
  const dur = duracaoAgora(previsto, sentido, agoraMs);
  if (!dur || !(comprimentoM > 0)) return null;
  const v = comprimentoM / (dur * 60);
  const kmh = v * 3.6;
  return kmh >= VELOCIDADE_MIN_KMH && kmh <= VELOCIDADE_MAX_KMH ? v : null;
}

/**
 * Velocidade programada (m/s) da linha no sentido na faixa do GTFS mais próxima de agora, no mesmo tipo de dia (fonte 2).
 * Para a noite depois da última faixa e a madrugada antes da primeira. null se a linha não tem faixa no tipo de dia de hoje.
 */
export function velocidadeDoDia(previsto, sentido, comprimentoM, agoraMs) {
  if (!previsto || !(comprimentoM > 0)) return null;
  const faixas = (previsto[DIA_DO_GTFS[tipoDeDiaRio(agoraMs)]] ?? []).filter(([s, , , , d]) => s === sentido && d > 0);
  if (!faixas.length) return null;
  const m = minutoExato(agoraMs);
  // distância (em minutos, no relógio de 24 h) de agora até a faixa; a faixa pode passar da meia-noite (fim > 1440)
  const longe = ([, ini, fim]) => {
    const dentro = (x) => (x >= ini && x < fim ? 0 : Math.min(Math.abs(x - ini), Math.abs(x - fim)));
    return Math.min(dentro(m), dentro(m + 1440), dentro(m - 1440));
  };
  const perto = faixas.reduce((a, b) => (longe(b) < longe(a) ? b : a));
  const v = comprimentoM / (perto[4] * 60);
  return plausivel(v) ? v : null;
}

/**
 * Velocidade medida pelo GPS (m/s) entre a leitura anterior e a atual do mesmo ônibus, AO LONGO do traçado (fonte 3).
 * `atual` e `anterior`: { lat, lon, idade } (idade em s; a anterior é mais velha). null se o intervalo é curto demais, se o ônibus
 * não andou para a frente no traçado ou se a velocidade não é plausível.
 */
export function velocidadeMedida(tracado, atual, anterior) {
  if (!tracado || !atual || !anterior) return null;
  const dt = anterior.idade - atual.idade;
  if (!(dt >= INTERVALO_GPS_MIN_S)) return null;
  const a1 = posicaoDoVeiculo(tracado, atual.lat, atual.lon, Infinity);
  const a0 = posicaoDoVeiculo(tracado, anterior.lat, anterior.lon, Infinity);
  if (a1 == null || a0 == null || !(a1 > a0)) return null;
  const v = (a1 - a0) / dt;
  return plausivel(v) ? v : null;
}

/** A primeira velocidade plausível da cascata, com a fonte: { v, fonte } ou null. */
export function escolherVelocidade({ previsto, sentido, comprimentoM, agoraMs, velocidadeMedidaMs = null }) {
  const agora = velocidadeProgramada(previsto, sentido, comprimentoM, agoraMs);
  if (agora) return { v: agora, fonte: "gtfs-agora" };
  const dia = velocidadeDoDia(previsto, sentido, comprimentoM, agoraMs);
  if (dia) return { v: dia, fonte: "gtfs-dia" };
  if (velocidadeMedidaMs != null && plausivel(velocidadeMedidaMs)) return { v: velocidadeMedidaMs, fonte: "gps" };
  if (tipica) return { v: tipica, fonte: "tipica" };
  return null;
}

/**
 * Minutos estimados até o ônibus chegar ao ponto: 0 = chegando; null = não dá para estimar com honestidade.
 * `metros`: distância pelo traçado; `idadeS`: idade do sinal; `velocidadeMs`: de velocidadeProgramada.
 */
export function minutosAteOPonto({ metros, idadeS = 0, velocidadeMs }) {
  if (!(velocidadeMs > 0) || !Number.isFinite(metros) || metros < 0) return null;
  if (!(idadeS <= IDADE_MAXIMA_S)) return null;
  const restante = metros - velocidadeMs * Math.max(0, idadeS);
  if (restante <= METROS_CHEGANDO) return 0;
  const min = Math.ceil(restante / velocidadeMs / 60);
  return min > MINUTOS_MAXIMOS ? null : min;
}

/** "a 7 min daqui (estimativa)" / "chegando (estimativa)" / "" (sem estimativa). */
export function textoMinutos(min) {
  if (min == null) return "";
  return min === 0 ? `chegando (${ROTULO_MINUTOS})` : `a ${min} min daqui (${ROTULO_MINUTOS})`;
}

/**
 * Estimativa completa de uma chegada de chegadasAoPonto: { min, fonte, motivo }. `min` null = sem estimativa, e `motivo` diz
 * por quê ("sem velocidade", "sinal velho", "espera longa"). `chegada.velocidadeMs`: medida pelo GPS (fonte 3), se houver.
 */
export function estimarChegada(chegada, { previsto, sentido, tracado, agoraMs = Date.now() }) {
  if (!chegada) return { min: null, fonte: null, motivo: "sem chegada" };
  const escolha = escolherVelocidade({ previsto, sentido, comprimentoM: tracado?.total, agoraMs, velocidadeMedidaMs: chegada.velocidadeMs ?? null });
  if (!escolha) return { min: null, fonte: null, motivo: "sem velocidade" };
  if (!(chegada.idade <= IDADE_MAXIMA_S)) return { min: null, fonte: escolha.fonte, motivo: "sinal velho" };
  const min = minutosAteOPonto({ metros: chegada.metros, idadeS: chegada.idade, velocidadeMs: escolha.v });
  return min == null ? { min: null, fonte: escolha.fonte, motivo: "espera longa" } : { min, fonte: escolha.fonte, motivo: null };
}

/** Atalho: só os minutos (ou null) de uma chegada, pela cascata de estimarChegada. */
export function minutosDaChegada(chegada, opcoes) {
  return estimarChegada(chegada, opcoes).min;
}

/**
 * Velocidade medida (m/s) de cada veículo do retrato com leitura anterior (`vivo.ant`, só com o coletor-vivo): Map índice → m/s,
 * ao longo do traçado do sentido. `indices`: os índices de `vivo.v` desta linha e sentido.
 */
export function velocidadesMedidas(vivo, indices, tracado) {
  const saida = new Map();
  if (!Array.isArray(vivo?.ant) || !vivo.ant.length || !tracado) return saida;
  const col = vivo.colunas_ant ?? ["v", "lat", "lon", "idade"];
  const [iv, ila, ilo, iid] = ["v", "lat", "lon", "idade"].map((c) => col.indexOf(c));
  const querem = new Set(indices);
  for (const a of vivo.ant) {
    const k = a[iv];
    if (!querem.has(k)) continue;
    const x = vivo.v[k];
    const v = velocidadeMedida(tracado, { lat: x[2], lon: x[3], idade: x[5] }, { lat: a[ila], lon: a[ilo], idade: a[iid] });
    if (v != null) saida.set(k, v);
  }
  return saida;
}

/**
 * "Digito a linha, depois o ponto dela" (Rodada B): os ônibus da linha, no sentido, que ainda vão passar no ponto escolhido,
 * do mais perto ao mais longe: [{ metros, pontosAteAqui, idade, ordem, min }]. `ordem` do ponto: 1 = primeira parada.
 * `vivo`: retrato colunar de /api/vivo; `deslocamentoS`: o quanto o relógio do retrato está atrás de agora.
 */
export function chegadasNoPontoDaLinha({ dadosLinha, sentidoId, ordemPonto, linha, vivo, deslocamentoS = 0, agoraMs = Date.now() }) {
  const s = prepararSentido(dadosLinha, sentidoId);
  const indiceAlvo = (ordemPonto ?? 0) - 1;
  if (!s || indiceAlvo < 0 || indiceAlvo >= s.pontos.length || !vivo?.v) return [];
  const i = vivo.linhas.indexOf(linha);
  if (i < 0) return [];
  const veiculos = veiculosDoSentido(vivo, i, sentidoId, s.tracado, deslocamentoS);
  return chegadasAoPonto({ tracado: s.tracado, alongPontos: s.along, indiceAlvo, veiculos }).map((c) => {
    const e = estimarChegada(c, { previsto: dadosLinha.previsto, sentido: sentidoId, tracado: s.tracado, agoraMs });
    return { ...c, min: e.min, fonteMin: e.fonte };
  });
}

/**
 * Os veículos de uma linha e sentido no retrato, no formato de chegadasAoPonto, já com a velocidade medida pelo GPS quando o
 * retrato traz a leitura anterior: [{ lat, lon, idade, ordem, velocidadeMs? }].
 */
export function veiculosDoSentido(vivo, iLinha, sentidoId, tracado, deslocamentoS = 0) {
  if (!vivo?.v || iLinha < 0) return [];
  const indices = [];
  vivo.v.forEach((x, k) => {
    if (x[0] === iLinha && x[1] === sentidoId) indices.push(k);
  });
  const medidas = velocidadesMedidas(vivo, indices, tracado);
  return indices.map((k) => {
    const x = vivo.v[k];
    const v = { lat: x[2], lon: x[3], idade: x[5] + deslocamentoS, ordem: x[6] };
    if (medidas.has(k)) v.velocidadeMs = medidas.get(k);
    return v;
  });
}

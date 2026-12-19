// Previsto × real e "ônibus previstos" no mapa (Rodada A, 18/12/2026). É ESTIMATIVA, sempre rotulada como tal (Decisão 3 do
// plano: estimativas liberadas com rótulo claro). Sem React nem MapLibre, para testar em Node. Método e limites:
// docs/METODOLOGIA-MAPA.md, seção "Previsto × real e ônibus previstos".
//
// De onde vem cada número:
//   - Intervalo entre saídas ("deveria passar a cada X minutos"): o quadro oficial de saídas da SMTR que o cartão já mostra
//     (`cartao.planejado`: partidas por faixa horária, sentido e tipo de dia). Intervalo = duração da faixa ÷ partidas.
//     Só se a linha não tiver quadro oficial no painel é que vale o intervalo do GTFS (`previsto`, de frequencies.txt).
//   - Duração da viagem: a viagem-modelo do GTFS da faixa de agora (`previsto`, de stop_times.txt). Sem ela não há como
//     espalhar ônibus pelo traçado, e o mapa não desenha nenhum.
//   - "Y previstos na faixa" = ônibus que estariam rodando ao mesmo tempo no sentido = duração ÷ intervalo (lei de Little).
// Nada é inventado: sem quadro para o horário de agora (madrugada, linha sem dado), o resultado é null e o cartão diz isso.
import { minutosRio, partidasPlanejadasAgora, tipoDeDiaRio } from "./landing-comum.js";

const DIA_DO_GTFS = { dia_util: "u", sabado: "s", domingo: "d" };
const DIA_MS = 86_400_000;
export const MAXIMO_DE_PREVISTOS = 60; // teto de desenho (intervalo muito curto numa viagem longa)
export const ROTULO_PREVISTO = "Posição prevista · estimativa pelo quadro oficial da Prefeitura";

const minutos = (hhmm) => {
  const [h, m] = String(hhmm).split(":").map(Number);
  return h * 60 + m;
};

/** Minutos desde a meia-noite no Rio, com a fração dos segundos (o fuso do Rio tem hora cheia: os segundos são os do UTC). */
export function minutoExato(ms) {
  return minutosRio(ms) + (((ms % 60_000) + 60_000) % 60_000) / 60_000;
}

/** Chave do quadro oficial para o sentido do GTFS (0 = ida, 1 = volta; linha circular só tem "circular"). */
function quadroDoSentido(porSentido, sentido) {
  if (!porSentido) return null;
  if (sentido === 1) return porSentido.volta ?? null;
  return porSentido.ida ?? porSentido.circular ?? null;
}

/** Faixas do GTFS (`previsto`) de um sentido que valem neste minuto: as de hoje e as de ontem que passam da meia-noite. */
export function faixasDoGtfsAgora(previsto, sentido, agoraMs) {
  if (!previsto) return [];
  const m = minutoExato(agoraMs);
  const hoje = previsto[DIA_DO_GTFS[tipoDeDiaRio(agoraMs)]] ?? [];
  const ontem = previsto[DIA_DO_GTFS[tipoDeDiaRio(agoraMs - DIA_MS)]] ?? [];
  return [
    ...hoje.filter(([s, ini, fim]) => s === sentido && m >= ini && m < fim),
    ...ontem.filter(([s, ini, fim]) => s === sentido && m + 1440 >= ini && m + 1440 < fim),
  ].map(([, ini, fim, intervaloS, duracaoMin]) => ({ ini, fim, intervaloS, duracaoMin }));
}

/**
 * Duração da viagem (min) no sentido, agora: média das faixas do GTFS que valem neste minuto, pesada pela frequência de cada
 * uma (variantes da mesma linha). Sem faixa do GTFS agora, null.
 */
export function duracaoAgora(previsto, sentido, agoraMs) {
  const faixas = faixasDoGtfsAgora(previsto, sentido, agoraMs);
  if (!faixas.length) return null;
  let peso = 0;
  let soma = 0;
  for (const f of faixas) {
    peso += 1 / f.intervaloS;
    soma += f.duracaoMin / f.intervaloS;
  }
  return soma / peso;
}

/**
 * O previsto de agora para um sentido da linha, ou null se não há quadro para este horário.
 * { intervaloMin, partidas?, faixa: { inicio, fim, minIni, minFim }, fonte: 'quadro' | 'gtfs', duracaoMin|null, previstos|null }
 */
export function previstoAgora(dadosLinha, sentido, agoraMs) {
  if (!dadosLinha || (sentido !== 0 && sentido !== 1)) return null;
  const duracaoMin = duracaoAgora(dadosLinha.previsto, sentido, agoraMs);
  const planejado = dadosLinha.cartao?.planejado;
  let base = null;
  if (planejado) {
    // Linha com quadro oficial: ele manda. Sem faixa dele agora = sem saída prevista agora (não cai no GTFS, que é mais antigo).
    const tipo = tipoDeDiaRio(agoraMs);
    const porSentido = partidasPlanejadasAgora({ [tipo]: { [sentido === 1 ? "volta" : "ida"]: quadroDoSentido(planejado[tipo], sentido) ?? [] } }, tipo, minutosRio(agoraMs));
    const faixa = porSentido?.[sentido === 1 ? "volta" : "ida"];
    if (!faixa || !(faixa.partidas > 0)) return null;
    let minIni = minutos(faixa.inicio);
    let minFim = minutos(faixa.fim) + 1; // "06:00" a "08:59" = 180 minutos
    if (minFim <= minIni) minFim += 1440;
    base = { intervaloMin: (minFim - minIni) / faixa.partidas, partidas: faixa.partidas, faixa: { inicio: faixa.inicio, fim: faixa.fim, minIni, minFim }, fonte: "quadro" };
  } else {
    const faixas = faixasDoGtfsAgora(dadosLinha.previsto, sentido, agoraMs);
    if (!faixas.length) return null;
    const porMinuto = faixas.reduce((t, f) => t + 60 / f.intervaloS, 0); // variantes somam saídas
    const f = faixas[0];
    const hhmm = (x) => `${String(Math.floor((x % 1440) / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`;
    base = { intervaloMin: 1 / porMinuto, faixa: { inicio: hhmm(f.ini), fim: hhmm(f.fim - 1), minIni: f.ini % 1440, minFim: (f.ini % 1440) + (f.fim - f.ini) }, fonte: "gtfs" };
  }
  const previstos = duracaoMin ? Math.max(1, Math.round(duracaoMin / base.intervaloMin)) : null;
  return { ...base, duracaoMin: duracaoMin ? Math.round(duracaoMin) : null, previstos };
}

/** "a cada 3 minutos", "a cada 1 minuto e meio"... (arredondado para o meio minuto; abaixo de 1, "menos de 1 minuto"). */
export function textoIntervalo(intervaloMin) {
  if (!(intervaloMin > 0)) return "";
  if (intervaloMin < 1) return "a cada menos de 1 minuto";
  const meio = Math.round(intervaloMin * 2) / 2;
  const inteiro = Math.floor(meio);
  const texto = meio % 1 ? `${inteiro} minuto${inteiro > 1 ? "s" : ""} e meio` : `${inteiro} minuto${inteiro > 1 ? "s" : ""}`;
  return `a cada ${texto}`;
}

/**
 * Onde estariam os ônibus previstos agora, como fração do trajeto (0 = início, 1 = fim), mais novos primeiro. As saídas são
 * espaçadas pelo intervalo de agora e ancoradas no início da faixa, como se esse intervalo valesse por toda a viagem (limite
 * documentado). Como depende só do relógio, a posição avança sozinha e sem saltos.
 */
export function fracoesPrevistas(info, agoraMs) {
  if (!info?.duracaoMin || !(info.intervaloMin > 0)) return [];
  let m = minutoExato(agoraMs);
  const ini = info.faixa.minIni;
  if (m < ini) m += 1440; // faixa que começou ontem e passa da meia-noite
  const h = info.intervaloMin;
  const dur = info.duracaoMin;
  // Saída mais recente: ini + k*h <= m.
  const kMax = Math.floor((m - ini) / h);
  const fracoes = [];
  for (let k = kMax; fracoes.length < MAXIMO_DE_PREVISTOS; k--) {
    const idade = m - (ini + k * h);
    if (idade >= dur) break;
    if (idade >= 0) fracoes.push(idade / dur);
  }
  return fracoes;
}

/** GeoJSON dos ônibus previstos sobre o traçado preparado (lib/mapa-pontos.js: prepararTracado) de um sentido. */
export function previstosGeoJson(info, tracado, agoraMs, pontoNoTracado) {
  if (!tracado?.total) return { type: "FeatureCollection", features: [] };
  return {
    type: "FeatureCollection",
    features: fracoesPrevistas(info, agoraMs).map((f, i) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: pontoNoTracado(tracado, f * tracado.total) },
      properties: { n: i, fracao: Math.round(f * 1000) / 1000 },
    })),
  };
}

// Visual do ônibus previsto: anel TRACEJADO e oco, com miolo translúcido, bem diferente da pílula cheia do GPS. O anel tem fio de
// halo por baixo para não sumir sobre o traçado; anel e rótulo passam do AA sobre o fundo do mapa e sobre o halo (teste).
export const COR_DO_PREVISTO = {
  claro: { anel: "#0e2c4f", halo: "#ffffff", miolo: "rgba(255,255,255,0.55)", texto: "#0e2c4f" },
  escuro: { anel: "#e8f1ff", halo: "#07101e", miolo: "rgba(7,16,30,0.55)", texto: "#e8f1ff" },
};

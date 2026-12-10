// "Radar de atrasos e lentidão" do mapa: só fatos MEDIDOS nos dados oficiais (GPS da Prefeitura e quadros da
// SMTR), nada estimado. Duas partes, sem DOM nem MapLibre (testáveis em Node):
//  1. Linhas em situação crítica agora: as mesmas regras dos alertas da linha (mapa-alertas.js): frota abaixo do
//     normal, grande vão sem ônibus (>= 50% do traçado) e sem sinal com partidas programadas.
//  2. Retenção medida no asfalto: onde vários ônibus em viagem andaram muito pouco entre duas leituras
//     consecutivas do GPS. Regra exata em docs/METODOLOGIA-MAPA.md ("Radar de atrasos e lentidão").
import { chaveDoVeiculo } from "./mapa-movimento.js";
import { distanciaReta, posicoesPossiveis } from "./mapa-pontos.js";
import { FRACAO_VAO_ATENCAO, alertasDaLinha, tracadosPreparados } from "./mapa-alertas.js";
import { minutosRio, partidasPlanejadasAgora, tipoDeDiaRio } from "./landing-comum.js";

// --- retenção medida ---------------------------------------------------------------------------------
/** Entre duas leituras consecutivas do GPS do mesmo ônibus (horas do próprio GPS) têm de passar de 20 s a 180 s. */
export const INTERVALO_MIN_S = 20;
export const INTERVALO_MAX_S = 180;
/** Andou até isto entre as duas leituras (~1,25 m/s no mínimo de 20 s): conta como "retido". */
export const DESLOCAMENTO_RETIDO_M = 25;
/** Lado da célula de agrupamento (graus de latitude; ~275 m). */
export const CELULA_GRAUS = 0.0025;
/** Um trecho só vira retenção com pelo menos isto de ônibus retidos, de pelo menos isto de linhas diferentes… */
export const MIN_VEICULOS_RETIDOS = 4;
export const MIN_LINHAS_RETIDAS = 3;
/** …e quando os retidos são pelo menos esta fração dos ônibus medidos ali (rua cheia de ônibus andando não é retenção). */
export const FRACAO_RETIDOS_NO_TRECHO = 0.6;
/** Leitura mais velha que isto (s) não conta como "agora". */
export const IDADE_MAX_S = 240;
/** Ônibus parado nos primeiros ou últimos 150 m do traçado da linha (terminal, ponto final, regulação) não conta como retenção. */
export const PONTA_DO_TRACADO_M = 150;

/**
 * O veículo está nas pontas do traçado da linha dele (terminal, ponto de regulação)? `tracadoDe(linha, sentido)` devolve o
 * traçado preparado (ou null). Sem traçado não dá para saber: devolve false (não descarta).
 */
export function naPontaDoTracado(m, tracadoDe) {
  const t = tracadoDe?.(m.linha, m.sentido);
  if (!t) return false;
  const posicoes = posicoesPossiveis(t, m.lat, m.lon);
  return posicoes.some((a) => a <= PONTA_DO_TRACADO_M || a >= t.total - PONTA_DO_TRACADO_M);
}

/** Memória das últimas leituras por veículo: chave -> { ts, lat, lon, par }. `par` = último par medido. */
export const novaMemoriaDeMovimento = () => new Map();

/**
 * Atualiza a memória com um retrato novo. Só conta par de leituras DIFERENTES do GPS (a hora do próprio
 * veículo mudou); retrato repetido não cria par. Sem código do veículo (`ordem`) ou sem sentido de viagem
 * (ônibus sem viagem atribuída: garagem, deslocamento vazio) o veículo não entra na conta.
 */
export function registrarMovimentos(memoria, vivo) {
  if (!vivo?.v) return;
  const geradoMs = Date.parse(vivo.gerado_em);
  const vistos = new Set();
  for (const [i, sentido, lat, lon, , idade, ordem] of vivo.v) {
    const linha = vivo.linhas[i];
    const chave = chaveDoVeiculo(linha, ordem);
    if (!chave) continue;
    vistos.add(chave);
    const ts = geradoMs - idade * 1000;
    const antes = memoria.get(chave);
    if (!antes) {
      memoria.set(chave, { ts, lat, lon, linha, sentido, par: null });
      continue;
    }
    if (ts <= antes.ts) continue; // retrato repetido ou fora de ordem: nada muda
    const dt = (ts - antes.ts) / 1000;
    const par = dt >= INTERVALO_MIN_S && dt <= INTERVALO_MAX_S ? { dt, deslocamentoM: distanciaReta(antes.lat, antes.lon, lat, lon) } : null;
    memoria.set(chave, { ts, lat, lon, linha, sentido, par });
  }
  for (const chave of memoria.keys()) if (!vistos.has(chave)) memoria.delete(chave);
}

/**
 * Trechos com retenção medida agora. Devolve [{ lat, lon, veiculos, linhas: [código], medidos, raioM }] do maior
 * para o menor. `agoraMs`: para descartar leitura velha.
 */
export function retencoesMedidas(memoria, agoraMs = Date.now(), { tracadoDe = null } = {}) {
  const celulas = new Map(); // "x:y" -> { retidos: [], medidos: n }
  const chaveDe = (lat, lon) => {
    const y = Math.floor(lat / CELULA_GRAUS);
    const x = Math.floor((lon * Math.cos((lat * Math.PI) / 180)) / CELULA_GRAUS);
    return [x, y];
  };
  for (const m of memoria.values()) {
    if (!m.par || (m.sentido !== 0 && m.sentido !== 1) || agoraMs - m.ts > IDADE_MAX_S * 1000) continue;
    // Parado no terminal ou na ponta do traçado é regulação, não retenção: fora da conta (nem entra nos "medidos").
    if (m.par.deslocamentoM <= DESLOCAMENTO_RETIDO_M && naPontaDoTracado(m, tracadoDe)) continue;
    const [x, y] = chaveDe(m.lat, m.lon);
    const k = `${x}:${y}`;
    const c = celulas.get(k) ?? { x, y, retidos: [], medidos: 0 };
    c.medidos += 1;
    if (m.par.deslocamentoM <= DESLOCAMENTO_RETIDO_M) c.retidos.push(m);
    celulas.set(k, c);
  }
  // Une células vizinhas (8 direções) que têm retidos: um engarrafamento passa de uma célula para a outra.
  const visitadas = new Set();
  const grupos = [];
  for (const [k, c] of celulas) {
    if (visitadas.has(k) || !c.retidos.length) continue;
    const fila = [c];
    visitadas.add(k);
    const grupo = { retidos: [], medidos: 0 };
    while (fila.length) {
      const atual = fila.pop();
      grupo.retidos.push(...atual.retidos);
      grupo.medidos += atual.medidos;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const vizinha = celulas.get(`${atual.x + dx}:${atual.y + dy}`);
          const kv = `${atual.x + dx}:${atual.y + dy}`;
          if (vizinha && !visitadas.has(kv) && vizinha.retidos.length) {
            visitadas.add(kv);
            fila.push(vizinha);
          }
        }
      }
    }
    grupos.push(grupo);
  }
  const saida = [];
  for (const g of grupos) {
    const linhas = [...new Set(g.retidos.map((m) => m.linha))];
    if (g.retidos.length < MIN_VEICULOS_RETIDOS || linhas.length < MIN_LINHAS_RETIDAS) continue;
    if (g.retidos.length / g.medidos < FRACAO_RETIDOS_NO_TRECHO) continue;
    const lat = g.retidos.reduce((t, m) => t + m.lat, 0) / g.retidos.length;
    const lon = g.retidos.reduce((t, m) => t + m.lon, 0) / g.retidos.length;
    const raioM = Math.max(120, ...g.retidos.map((m) => distanciaReta(lat, lon, m.lat, m.lon)));
    saida.push({ lat, lon, veiculos: g.retidos.length, linhas: linhas.sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true })), medidos: g.medidos, raioM: Math.round(raioM), retidos: g.retidos.map(({ linha, sentido, lat: la, lon: lo }) => ({ linha, sentido, lat: la, lon: lo })) });
  }
  return saida.sort((a, b) => b.veiculos - a.veiculos);
}

/** GeoJSON dos halos de retenção (um ponto por trecho). */
export function retencoesGeoJson(retencoes) {
  return {
    type: "FeatureCollection",
    features: retencoes.map((r, i) => ({ type: "Feature", geometry: { type: "Point", coordinates: [r.lon, r.lat] }, properties: { tipo: "retencao", n: r.veiculos, id: i } })),
  };
}

// --- linhas críticas ---------------------------------------------------------------------------------
/** Gravidade de 0 a 1 de um alerta (para ordenar "maior irregularidade agora"). */
function gravidade(a, extra) {
  if (a.tipo === "sem_sinal") return 1;
  if (a.tipo === "vao") return Math.min(1, extra?.fracaoVao ?? FRACAO_VAO_ATENCAO);
  if (a.tipo === "frota") return Math.min(1, extra?.perda ?? 0.5);
  return 0;
}

/**
 * Situação crítica de UMA linha agora, ou null. `dadosLinha` = arquivo da linha (traçado, quadro planejado, habitual).
 * Só entram os alertas de nível "atenção" (os mesmos que a pessoa vê na linha): frota < 50% da mediana de 8
 * semanas, vão >= 50% do traçado e sem sinal com partidas programadas.
 */
export function situacaoCriticaDaLinha({ linha, vivo, dadosLinha, tracados = null, agoraMs, calendario, retratoIntegro = true }) {
  const i = vivo.linhas.indexOf(linha);
  if (i < 0) return null;
  const veiculos = vivo.v.filter((x) => x[0] === i).map((x) => ({ sentido: x[1], lat: x[2], lon: x[3], ordem: x[6] }));
  const faixas = partidasPlanejadasAgora(dadosLinha?.cartao?.planejado, tipoDeDiaRio(agoraMs), minutosRio(agoraMs));
  const frota = vivo.modos?.[i] === "onibus" && retratoIntegro && dadosLinha?.habitual ? { habitual: dadosLinha.habitual, agoraMs, calendario } : null;
  const alertas = alertasDaLinha({ veiculos, tracados: tracados ?? tracadosPreparados(dadosLinha), faixas, frota }).filter((a) => a.nivel === "atencao");
  if (!alertas.length) return null;
  const principal = [...alertas].sort((a, b) => gravidade(b) - gravidade(a))[0];
  const fr = /\((\d+)%\)/.exec(principal.curto ?? "");
  return { linha, modo: vivo.modos?.[i] ?? "onibus", alertas, principal, gravidade: principal.tipo === "vao" && fr ? Number(fr[1]) / 100 : gravidade(principal), veiculos: veiculos.length };
}

/** Ordena as linhas críticas: mais grave primeiro (sem sinal > vão maior > frota); empate: mais ônibus, depois código. */
export function ordenarCriticas(criticas) {
  const peso = { sem_sinal: 3, vao: 2, frota: 1 };
  return [...criticas].sort((a, b) => peso[b.principal.tipo] - peso[a.principal.tipo] || b.gravidade - a.gravidade || b.veiculos - a.veiculos || a.linha.localeCompare(b.linha, "pt-BR", { numeric: true }));
}

/** Conjunto de códigos de linha em situação crítica (para esmaecer as outras no mapa). */
export const codigosCriticos = (criticas) => new Set(criticas.map((c) => c.linha));

// --- marcação no mapa --------------------------------------------------------------------------------
/**
 * Com o Radar ligado, marca os veículos: das linhas críticas `crit: 1`; dos demais `esm: 1` (esmaecidos).
 * `radar` = { ligado, codigos: Set de linhas críticas }.
 */
export function marcarRadar(features, radar) {
  if (!radar?.ligado) return features;
  return features.map((f) => {
    const critica = radar.codigos.has(f.properties.linha);
    return { ...f, properties: { ...f.properties, ...(critica ? { crit: 1 } : { esm: 1 }) } };
  });
}

/** Dados da camada `radar`: um aro por veículo de linha crítica e um halo por trecho com retenção. */
export function dadosDoRadar(features, radar) {
  if (!radar?.ligado) return { type: "FeatureCollection", features: [] };
  const criticos = features.filter((f) => f.properties.crit === 1).map((f) => ({ type: "Feature", geometry: f.geometry, properties: { tipo: "critico" } }));
  return { type: "FeatureCollection", features: [...criticos, ...retencoesGeoJson(radar.retencoes ?? []).features] };
}

// Suavização do movimento dos ônibus ENTRE DUAS LEITURAS REAIS, andando pelo traçado da linha (e
// não em linha reta por cima dos quarteirões). Nunca extrapola: a posição mostrada vai da leitura
// anterior até a nova e para nela; passado o tempo, o ônibus fica parado na posição lida até a
// próxima leitura. Sem React nem MapLibre, para testar em Node.
import { posicoesPossiveis } from "./mapa-pontos.js";

export const SALTO_MAXIMO_M = 1200; // mais que isso entre duas leituras não é andar: é salto de GPS
export const SALTO_MINIMO_M = 3; // abaixo disso o ônibus está parado
export const ZOOM_MINIMO = 13;

/** Ponto [lon, lat] a `along` metros do início do traçado preparado (`prepararTracado`). */
export function pontoNoTracado(t, along) {
  const d = Math.max(0, Math.min(t.total, along));
  let lo = 0;
  let hi = t.acum.length - 1;
  while (hi - lo > 1) {
    const meio = (lo + hi) >> 1;
    if (t.acum[meio] <= d) lo = meio;
    else hi = meio;
  }
  const trecho = t.acum[hi] - t.acum[lo];
  const u = trecho === 0 ? 0 : (d - t.acum[lo]) / trecho;
  const x = t.pts[lo][0] + u * (t.pts[hi][0] - t.pts[lo][0]);
  const y = t.pts[lo][1] + u * (t.pts[hi][1] - t.pts[lo][1]);
  return [x / t.kx, y / t.ky];
}

/**
 * Para um veículo visto em duas leituras, onde ele estava (`de`) e onde está (`ate`) no traçado.
 * Devolve null (sem animação: o ícone só pula) se ele sai do traçado, anda para trás, não anda ou
 * anda mais que SALTO_MAXIMO_M. Se o traçado tem trechos ambíguos, vale o menor avanço possível.
 */
export function trechoPercorrido(t, antes, depois) {
  const a = posicoesPossiveis(t, antes.lat, antes.lon);
  const b = posicoesPossiveis(t, depois.lat, depois.lon);
  let melhor = null;
  for (const de of a) {
    for (const ate of b) {
      const andou = ate - de;
      if (andou >= 0 && (!melhor || andou < melhor.ate - melhor.de)) melhor = { de, ate };
    }
  }
  if (!melhor) return null;
  const andou = melhor.ate - melhor.de;
  return andou >= SALTO_MINIMO_M && andou <= SALTO_MAXIMO_M ? melhor : null;
}

/** Posição [lon, lat] na fração `f` (0 a 1) do trecho; fora disso, nunca passa das duas leituras. */
export function posicaoNoTrecho(t, trecho, f) {
  const k = Math.max(0, Math.min(1, f));
  return pontoNoTracado(t, trecho.de + (trecho.ate - trecho.de) * k);
}

/** Chave estável de um veículo entre leituras: a linha e o código dele (vazio = não acompanha). */
export const chaveDoVeiculo = (linha, ordem) => (ordem ? `${linha}|${ordem}` : null);

/**
 * Plano de animação para a leitura nova. `antes`/`depois`: Map chave -> {lat, lon, sentido, linha}.
 * `tracado(linha, sentido)` devolve o traçado preparado ou null (ainda não baixado).
 * Devolve Map chave -> { t, trecho }.
 */
export function planejarMovimento(antes, depois, tracado) {
  const plano = new Map();
  for (const [chave, novo] of depois) {
    const velho = antes.get(chave);
    if (!velho || novo.sentido !== velho.sentido || (novo.sentido !== 0 && novo.sentido !== 1)) continue;
    const t = tracado(novo.linha, novo.sentido);
    if (!t) continue;
    const trecho = trechoPercorrido(t, velho, novo);
    if (trecho) plano.set(chave, { t, trecho });
  }
  return plano;
}

/**
 * Controle de fluidez: mede o intervalo entre quadros e o custo de atualizar o mapa; se não dá
 * para manter ~50 quadros por segundo no ritmo atual, espaça as atualizações (33, 66, 100, 200 ms)
 * e, passando disso, desliga a suavização (o ícone passa a pular, como antes).
 */
export function criarControleDeFluidez({ alvoFps = 50, janela = 30 } = {}) {
  const ritmos = [0, 33, 66, 100, 200];
  let nivel = 0;
  let custos = [];
  return {
    get intervaloMs() {
      return ritmos[nivel];
    },
    get desligado() {
      return nivel >= ritmos.length;
    },
    /** Registra quanto custou uma atualização (ms). Devolve true se o ritmo mudou. */
    registrar(custoMs) {
      if (nivel >= ritmos.length) return false;
      custos.push(custoMs);
      if (custos.length < janela) return false;
      const media = custos.reduce((a, b) => a + b, 0) / custos.length;
      custos = [];
      // Meta: gastar no máximo metade do orçamento de um quadro (1000/alvoFps ms) em cada ciclo.
      if (media > 1000 / alvoFps / 2) {
        nivel += 1;
        return true;
      }
      return false;
    },
  };
}

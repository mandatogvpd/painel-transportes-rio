// "A X min daqui" (Rodada B, 18/12/2026): ESTIMATIVA, sempre rotulada como tal (decisão 3 do plano: estimativas liberadas com
// rótulo claro). Sem React nem MapLibre, para testar em Node. Método e limites: docs/METODOLOGIA-MAPA.md, seção "A X min daqui".
//
// Conta: distância que falta ao ônibus até o ponto, PELO TRAÇADO OFICIAL (mapa-pontos.js, chegadasAoPonto) ÷ velocidade média
// programada da linha agora (comprimento do traçado do sentido ÷ duração da viagem-modelo do GTFS na faixa horária de agora,
// mapa-previsto.js). Desconta a idade do sinal (o ônibus andou desde a leitura). Arredonda para cima, em minutos inteiros.
// Não crava minuto sem o mínimo: sem duração do GTFS para agora, velocidade fora do plausível, sinal velho ou espera longa, a
// função devolve null e o mapa mostra só a distância e os pontos que faltam (fatos medidos).
import { prepararSentido } from "./mapa-linha.js";
import { chegadasAoPonto } from "./mapa-pontos.js";
import { duracaoAgora } from "./mapa-previsto.js";

export const VELOCIDADE_MIN_KMH = 8; // abaixo disso a duração do GTFS está errada para a linha: não estima
export const VELOCIDADE_MAX_KMH = 45; // acima disso, idem
export const IDADE_MAXIMA_S = 180; // sinal com mais de 3 min: a posição já não serve para estimar
export const METROS_CHEGANDO = 150; // mais perto que isso: "chegando", sem número
export const MINUTOS_MAXIMOS = 45; // espera maior que isso: incerta demais, não mostra
export const ROTULO_MINUTOS = "estimativa";

/** Velocidade média programada (m/s) da linha no sentido, agora; null se não há duração do GTFS ou se ela não é plausível. */
export function velocidadeProgramada(previsto, sentido, comprimentoM, agoraMs) {
  const dur = duracaoAgora(previsto, sentido, agoraMs);
  if (!dur || !(comprimentoM > 0)) return null;
  const v = comprimentoM / (dur * 60);
  const kmh = v * 3.6;
  return kmh >= VELOCIDADE_MIN_KMH && kmh <= VELOCIDADE_MAX_KMH ? v : null;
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

/** Atalho: minutos para uma chegada de chegadasAoPonto numa linha com `dados.previsto` e o traçado preparado do sentido. */
export function minutosDaChegada(chegada, { previsto, sentido, tracado, agoraMs = Date.now() }) {
  if (!chegada) return null;
  const v = velocidadeProgramada(previsto, sentido, tracado?.total, agoraMs);
  return minutosAteOPonto({ metros: chegada.metros, idadeS: chegada.idade, velocidadeMs: v });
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
  const veiculos = vivo.v.filter((x) => x[0] === i && x[1] === sentidoId).map((x) => ({ lat: x[2], lon: x[3], idade: x[5] + deslocamentoS, ordem: x[6] }));
  return chegadasAoPonto({ tracado: s.tracado, alongPontos: s.along, indiceAlvo, veiculos }).map((c) => ({
    ...c,
    min: minutosDaChegada(c, { previsto: dadosLinha.previsto, sentido: sentidoId, tracado: s.tracado, agoraMs }),
  }));
}

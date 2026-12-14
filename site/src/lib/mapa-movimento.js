// Suavização do movimento dos ônibus ENTRE DUAS LEITURAS REAIS, andando pelo traçado da linha (e
// não em linha reta por cima dos quarteirões). Nunca extrapola: a posição mostrada vai da leitura
// anterior até a nova e para nela; passado o tempo, o ônibus fica parado na posição lida até a
// próxima leitura. Sem React nem MapLibre, para testar em Node.
import { distanciaReta, posicoesPossiveis } from "./mapa-pontos.js";

export const SALTO_MAXIMO_M = 1200; // mais que isso entre duas leituras não é andar: é salto de GPS
export const SALTO_MINIMO_M = 3; // abaixo disso o ônibus está parado
export const ZOOM_MINIMO = 13;
export const RUIDO_GPS_M = 15; // andou menos que isso entre duas leituras: é ruído de GPS, o ícone fica quieto
export const RECUO_TOLERADO_M = 15; // recuo no traçado maior que isso é leitura fora de ordem, não é andar
export const INTERVALO_PADRAO_MS = 30_000;
export const INTERVALO_MIN_MS = 12_000;
export const INTERVALO_MAX_MS = 60_000;

/** Desaceleração suave ao chegar na posição lida (seno): começa ~1,6x a velocidade média, termina em 0. */
export const suavizar = (f) => Math.sin((Math.max(0, Math.min(1, f)) * Math.PI) / 2);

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

const limitarIntervalo = (ms) => Math.max(INTERVALO_MIN_MS, Math.min(INTERVALO_MAX_MS, ms));

/** Algum traçado possível diz que o veículo andou para trás (mais que RECUO_TOLERADO_M)? Só vale se TODAS dizem. */
function recuouNoTracado(t, antes, depois) {
  if (!t) return false;
  const a = posicoesPossiveis(t, antes.lat, antes.lon);
  const b = posicoesPossiveis(t, depois.lat, depois.lon);
  if (!a.length || !b.length) return false;
  for (const de of a) for (const ate of b) if (ate - de >= -RECUO_TOLERADO_M) return false;
  return true;
}

/**
 * Deixa o retrato "monotônico" por veículo: um carro nunca volta no tempo nem no traçado.
 * `memoria`: Map chave -> última leitura aceita (alterado aqui). Para cada veículo com código:
 *  - leitura com hora igual ou mais velha que a aceita (retrato repetido, pacote fora de ordem):
 *    fica a posição aceita antes;
 *  - andou menos que RUIDO_GPS_M: é ruído de GPS, fica a posição antiga (sem reanimar);
 *  - recuou no traçado do mesmo sentido (e não é salto): fica a posição antiga;
 *  - senão, aceita, e guarda o intervalo real entre as duas leituras (vira a duração da animação).
 * Devolve um retrato novo (o original não muda); a 8ª coluna de cada veículo é o intervalo em ms.
 */
export function estabilizarRetrato(memoria, vivo, tracado = () => null) {
  if (!vivo?.v) return vivo;
  const geradoMs = Date.parse(vivo.gerado_em);
  const vistos = new Set();
  const v = vivo.v.map((linhaV) => {
    const [i, sentido, lat, lon, rumo, idade, ordem] = linhaV;
    const chave = chaveDoVeiculo(vivo.linhas[i], ordem);
    if (!chave) return linhaV;
    vistos.add(chave);
    const ts = geradoMs - idade * 1000;
    const velho = memoria.get(chave);
    let aceito = { lat, lon, rumo, sentido, ts, intervaloMs: velho?.intervaloMs ?? INTERVALO_PADRAO_MS };
    if (velho) {
      const andou = distanciaReta(velho.lat, velho.lon, lat, lon);
      if (ts <= velho.ts) {
        aceito = velho; // repetido ou fora de ordem: nada muda
      } else if (andou < RUIDO_GPS_M && sentido === velho.sentido) {
        aceito = { ...velho, ts }; // ruído: mesma posição, hora mais nova
      } else if (sentido === velho.sentido && andou <= SALTO_MAXIMO_M && recuouNoTracado(tracado(vivo.linhas[i], sentido), velho, { lat, lon })) {
        aceito = velho;
      } else {
        aceito = { lat, lon, rumo, sentido, ts, intervaloMs: limitarIntervalo(ts - velho.ts) };
      }
    }
    memoria.set(chave, aceito);
    return [i, aceito.sentido, aceito.lat, aceito.lon, aceito.rumo, Math.max(0, (geradoMs - aceito.ts) / 1000), ordem, aceito.intervaloMs];
  });
  for (const chave of memoria.keys()) if (!vistos.has(chave)) memoria.delete(chave);
  return { ...vivo, v };
}

/**
 * Retrato "de antes" montado só com as posições REAIS que o /api/vivo manda em `ant` (a penúltima leitura de cada veículo que
 * andou de verdade): mesma forma do retrato, com a posição e a idade da leitura anterior. Serve de ponto de partida na abertura
 * do mapa e na volta de uma ausência longa, para o ônibus já deslizar entre duas posições oficiais sem esperar mais dois retratos.
 * Devolve null se o retrato não traz nenhum par.
 */
export function retratoAnterior(vivo) {
  if (!vivo?.v || !Array.isArray(vivo.ant) || !vivo.ant.length) return null;
  const v = [];
  for (const [indice, lat, lon, idade] of vivo.ant) {
    const linha = vivo.v[indice];
    if (!linha || !Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(idade)) continue;
    const [i, sentido, , , rumo, , ordem] = linha;
    v.push([i, sentido, lat, lon, rumo, idade, ordem]);
  }
  return v.length ? { ...vivo, v, ant: undefined } : null;
}

/**
 * Prepara a memória por veículo antes de aceitar um retrato: na primeira leitura ou depois de uma pausa longa
 * (`pausaLonga`), a memória velha é descartada e substituída pelas leituras anteriores reais do próprio retrato
 * (quando ele as traz). Assim o intervalo da animação é o intervalo real entre as duas leituras da Prefeitura.
 */
export function prepararMemoria(memoria, vivo, tracado, { pausaLonga = false } = {}) {
  if (memoria.size && !pausaLonga) return;
  memoria.clear();
  const antes = retratoAnterior(vivo);
  if (antes) estabilizarRetrato(memoria, antes, tracado);
}

/** Onde (metros no traçado) o veículo está agora no plano `p` ({trecho, inicio, duracaoMs}). */
export function alongAgora(p, agoraMs) {
  const f = (agoraMs - p.inicio) / p.duracaoMs;
  return p.trecho.de + (p.trecho.ate - p.trecho.de) * suavizar(f);
}

/**
 * Plano de animação para a leitura nova. `antes`/`depois`: Map chave -> {lat, lon, sentido, linha}.
 * `tracado(linha, sentido)` devolve o traçado preparado ou null (ainda não baixado).
 * Devolve Map chave -> { t, trecho }.
 */
export function planejarMovimento(antes, depois, tracado, { agora = Date.now(), atual = null } = {}) {
  const plano = new Map();
  for (const [chave, novo] of depois) {
    const velho = antes.get(chave);
    if (!velho || novo.sentido !== velho.sentido || (novo.sentido !== 0 && novo.sentido !== 1)) continue;
    // Mesma posição lida: nada a animar (e quem já está andando continua andando, ver `atual`).
    if (velho.lat === novo.lat && velho.lon === novo.lon) continue;
    const t = tracado(novo.linha, novo.sentido);
    if (!t) continue;
    const trecho = trechoPercorrido(t, velho, novo);
    if (!trecho) continue;
    // Continuidade: se o ícone ainda está a caminho da leitura anterior, a nova etapa sai de onde ele
    // está agora (e não pula para a leitura anterior). Nunca passa da posição nova.
    const andando = atual?.get(chave);
    if (andando && andando.t === t) {
      const aqui = alongAgora(andando, agora);
      if (aqui < trecho.ate) trecho.de = Math.max(0, aqui);
    }
    plano.set(chave, { t, trecho, inicio: agora, duracaoMs: limitarIntervalo(novo.intervaloMs ?? INTERVALO_PADRAO_MS) });
  }
  return plano;
}

/**
 * Controle de fluidez: mede o intervalo entre quadros e o custo de atualizar o mapa; se não dá
 * para manter ~50 quadros por segundo no ritmo atual, espaça as atualizações (33, 66, 100, 200 ms)
 * e, passando disso, desliga a suavização (o ícone passa a pular, como antes).
 */
/** Intervalo mínimo entre quadros conforme o que está na tela: poucos ônibus = 30 fps, muitos = 15 fps (ônibus andam devagar; o olho não nota). */
export function intervaloMinimoPorCarga(visiveis) {
  if (visiveis <= 150) return 33;
  if (visiveis <= 500) return 50;
  return 66;
}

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

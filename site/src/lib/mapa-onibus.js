// Peças puras do cartão do ônibus (sem DOM; testadas em tests/mapa-rodada3.test.mjs): "Pelo caminho" (próximos pontos pelo
// traçado oficial, com distância real, nunca minutos inventados), situação (em movimento / parado) a partir de leituras
// seguidas do GPS e a ficha técnica "O carro" (cadastro de licenciamento da SMTR, sem placa).
import { posicaoDoVeiculo, textoDistancia } from "./mapa-pontos.js";

/**
 * Onde o ônibus está no traçado e o que vem pela frente. `sentido` = prepararSentido(...). Devolve null se ele estiver longe do traçado.
 * { metrosAoProximo, proximos: [{ i, id, nome, lat, lon, metros }] (até `quantos`), restantes (pontos escondidos antes do final),
 *   final: ponto | null, total, indiceDoProximo, aposOUltimo, along }
 */
export function caminhoDoOnibus(sentido, { lat, lon }, quantos = 3) {
  if (!sentido?.pontos?.length) return null;
  const along = posicaoDoVeiculo(sentido.tracado, lat, lon, Infinity);
  if (along == null) return null;
  let k = -1;
  for (let i = 0; i < sentido.along.length; i++) if (sentido.along[i] != null && sentido.along[i] <= along) k = i;
  const n = sentido.pontos.length;
  const prox = k + 1;
  const dist = (i) => Math.max(0, (sentido.along[i] ?? along) - along);
  const ficha = (i) => ({ i, id: sentido.pontos[i].id, nome: sentido.pontos[i].nome, lat: sentido.pontos[i].lat, lon: sentido.pontos[i].lon, metros: dist(i) });
  if (prox >= n) return { along, total: n, aposOUltimo: true, indiceDoProximo: null, metrosAoProximo: null, proximos: [], restantes: 0, final: ficha(n - 1) };
  const ultimoIndice = n - 1;
  const proximos = [];
  for (let i = prox; i <= Math.min(prox + quantos - 1, ultimoIndice - 1); i++) proximos.push(ficha(i));
  // O próximo ponto pode ser o próprio final.
  const final = ficha(ultimoIndice);
  const restantes = Math.max(0, ultimoIndice - (prox + proximos.length));
  const soFinal = prox === ultimoIndice;
  return { along, total: n, aposOUltimo: false, indiceDoProximo: prox, metrosAoProximo: dist(prox), proximos: soFinal ? [] : proximos, restantes, final, proximoEhOFinal: soFinal };
}

/**
 * Traçado À FRENTE do ônibus (para iluminar no mapa) e os rótulos dos próximos pontos. `coords` = [[lon, lat]] do traçado (mesma ordem de
 * sentido.tracado). Devolve { linha: [[lon, lat]...], pontos: [{ nome, lat, lon, ordem }] } ou null.
 */
export function frenteDoOnibus(sentido, coords, caminho, limiteM = 6000) {
  if (!sentido || !caminho || !coords?.length) return null;
  const acum = sentido.tracado.acum;
  const de = caminho.along;
  const ate = de + limiteM;
  const linha = [];
  for (let i = 0; i < coords.length; i++) {
    if (acum[i] >= de && acum[i] <= ate) linha.push(coords[i]);
  }
  const pontos = [...caminho.proximos, ...(caminho.final ? [caminho.final] : [])].filter((p, i, l) => l.findIndex((q) => q.i === p.i) === i);
  return { linha, pontos: pontos.map((p, ordem) => ({ nome: p.nome, lat: p.lat, lon: p.lon, ordem })) };
}

// --- situação (movimento) -------------------------------------------------------------------------------------------

const metros = (a, b) => {
  const dx = (b.lon - a.lon) * Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180)) * 111_320;
  const dy = (b.lat - a.lat) * 110_540;
  return Math.hypot(dx, dy);
};
export const LIMITE_MOVIMENTO_M = 25; // deslocamento entre duas leituras para dizer "em movimento"
export const LIMITE_PARADO_M = 12; // abaixo disto, nas leituras seguidas, o ônibus está parado
export const MIN_INTERVALO_MS = 20_000; // leituras mais próximas que isto não contam

/**
 * O retrato do GPS não traz velocidade, então a situação sai de duas leituras seguidas da MESMA posição do carro
 * (histórico: [{ em (ms), lat, lon }], em ordem). Menos de duas leituras distantes no tempo: null (o cartão só diz "sinal há X").
 * { estado: 'movimento' | 'parado', desde (ms) | null }
 */
export function situacaoDoVeiculo(historico) {
  const h = (historico ?? []).filter((x) => Number.isFinite(x.lat) && Number.isFinite(x.lon));
  if (h.length < 2) return null;
  const ultima = h[h.length - 1];
  const anterior = [...h].reverse().find((x) => ultima.em - x.em >= MIN_INTERVALO_MS);
  if (!anterior) return null;
  const d = metros(anterior, ultima);
  if (d >= LIMITE_MOVIMENTO_M) return { estado: "movimento", desde: null };
  if (d > LIMITE_PARADO_M) return null;
  // Parado: desde quando as leituras estão todas no mesmo lugar.
  let desde = ultima.em;
  for (let i = h.length - 1; i >= 0 && metros(h[i], ultima) <= LIMITE_PARADO_M; i--) desde = h[i].em;
  return { estado: "parado", desde };
}

/** Acrescenta uma leitura ao histórico (guarda as últimas 8, ignora repetida no mesmo instante). */
export function somarLeitura(historico, leitura) {
  const h = historico ?? [];
  const u = h[h.length - 1];
  if (u && Math.abs(leitura.em - u.em) < 1000) return h;
  return [...h, leitura].slice(-8);
}

// --- ficha técnica "O carro" ----------------------------------------------------------------------------------------------

const MARCAS = { MBB: "Mercedes-Benz", VW: "Volkswagen" };
const TECNOLOGIAS = { BASICO: "Básico", PADRON: "Padron", ARTICULADO: "Articulado", MINI: "Mini", MIDI: "Midi" };
const titulo = (t) => String(t).toLowerCase().replace(/(^|[\s/(-])([a-zà-ú])/g, (_, a, b) => a + b.toUpperCase());

/** Ficha do carro a partir de veiculos.json; null se o cadastro não o tem. */
export function fichaDoVeiculo(tabela, id) {
  const r = tabela?.v?.[id];
  if (!r) return null;
  const [ano, ic, ich, it, icomb, ar, elev, vistoria] = r;
  const pega = (lista, i) => (i >= 0 ? lista?.[i] ?? null : null);
  const chassiBruto = pega(tabela.chassis, ich);
  const chassi = chassiBruto ? chassiBruto.replace(/^(MBB|VW)\b/, (m) => MARCAS[m]) : null;
  return {
    id,
    ano: ano > 1990 ? ano : null,
    carroceria: pega(tabela.carrocerias, ic) ? titulo(pega(tabela.carrocerias, ic).replace(/\s*-\s*/g, " ").replace(/\s+S\.?\/?A\.?$/i, "").replace(/\./g, "").trim()) : null,
    chassi,
    tecnologia: pega(tabela.tecnologias, it) ? TECNOLOGIAS[pega(tabela.tecnologias, it)] ?? titulo(pega(tabela.tecnologias, it)) : null,
    combustivel: pega(tabela.combustiveis, icomb) ? titulo(pega(tabela.combustiveis, icomb)) : null,
    ar: ar === 1 ? true : ar === 0 ? false : null,
    elevador: elev === 1 ? true : elev === 0 ? false : null,
    vistoria: vistoria || null,
    cadastroDe: tabela.data ?? null,
  };
}

export { textoDistancia };

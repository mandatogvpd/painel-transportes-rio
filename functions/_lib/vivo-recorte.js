// Etapa 5 da fluidez (18/12/2026): o /api/vivo manda só o que a tela precisa, em vez do retrato inteiro da cidade (~200 KB).
//
//   - Zoom de cidade (até ZOOM_CLUSTERS): GET /api/vivo/clusters?z=<zoom>[&linha=<código>] devolve os veículos já agrupados numa
//     grade no servidor, [lng, lat, ônibus, BRT, VLT] por célula (poucos KB). Com `linha`, os veículos dela vêm inteiros à parte.
//   - Zoom de rua: GET /api/vivo?bbox=oeste,sul,leste,norte[&linha=<código>] devolve só os veículos da caixa (o mapa já manda a
//     tela + 15% de margem, arredondada para 2 casas, para a borda reaproveitar a mesma resposta), no mesmo formato em colunas do
//     retrato inteiro. Os veículos da linha pedida vêm sempre, mesmo fora da caixa (cartão da linha, linha do tempo, "seguir").
//   - Sem parâmetro, o /api/vivo segue mandando o retrato inteiro (Radar, avisos do sino, "perto de mim", rankings e menu).
//
// Os totais da cidade (total, por modo e número de linhas) vão em toda resposta, para os contadores do mapa não mudarem com o
// recorte. Funções puras (sem Cloudflare) no começo; a resposta HTTP no fim. Testes: site/tests/funcoes/vivo-recorte.test.mjs.

import { CABECALHO_GERADO } from "./vivo.js";

export const ZOOM_CLUSTERS = 12; // até este zoom (inclusive) o mapa pede clusters; acima, a caixa
export const ZOOM_CLUSTER_MIN = 8;
export const CELULA_PX = 80; // lado da célula da grade, em pixels de tela no zoom pedido
export const MARGEM_BBOX = 0.15;
export const MAIOR_LADO_BBOX_GRAUS = 2; // caixa maior que isso não é "tela de rua": recusa (o mapa pede clusters)
export const CACHE_CLUSTERS_SEGUNDOS = 15;
export const CACHE_RECORTE_SEGUNDOS = 5;
export const COLUNAS_CLUSTERS = ["lng", "lat", "onibus", "brt", "vlt"];
const CAMPOS_FORA_DA_META = new Set(["v", "linhas", "modos", "ant", "colunas", "colunas_ant"]);
const MODOS = ["onibus", "brt", "vlt"];
const CODIGO_DE_LINHA = /^[\p{L}\p{N} ._-]{1,20}$/u;

const casas = (x, n) => Math.round(x * 10 ** n) / 10 ** n;

/** Caixa "oeste,sul,leste,norte" válida no Rio e arredondada PARA FORA em 2 casas; senão null. */
export function lerBbox(texto) {
  if (typeof texto !== "string") return null;
  const partes = texto.split(",").map(Number);
  if (partes.length !== 4 || !partes.every(Number.isFinite)) return null;
  const [o, s, l, n] = partes;
  if (o >= l || s >= n || o < -180 || l > 180 || s < -90 || n > 90) return null;
  if (l - o > MAIOR_LADO_BBOX_GRAUS || n - s > MAIOR_LADO_BBOX_GRAUS) return null;
  return [Math.floor(o * 100) / 100, Math.floor(s * 100) / 100, Math.ceil(l * 100) / 100, Math.ceil(n * 100) / 100].map((x) => casas(x, 2));
}

/** Zoom inteiro dos clusters (ZOOM_CLUSTER_MIN a ZOOM_CLUSTERS); fora disso, null. */
export function lerZoom(texto) {
  const z = Number(texto);
  if (!Number.isInteger(z) || z < ZOOM_CLUSTER_MIN || z > ZOOM_CLUSTERS) return null;
  return z;
}

/** Código de linha aceitável no parâmetro `linha` (ou null). */
export function lerLinha(texto) {
  return typeof texto === "string" && CODIGO_DE_LINHA.test(texto) ? texto : null;
}

/** Os campos do retrato que não são veículos (fonte, hora, janela, avisos de oscilação...) e os totais da cidade. */
function metaDoRetrato(retrato) {
  const meta = {};
  for (const [k, valor] of Object.entries(retrato)) if (!CAMPOS_FORA_DA_META.has(k)) meta[k] = valor;
  const totais = { onibus: 0, brt: 0, vlt: 0 };
  for (const x of retrato.v ?? []) {
    const modo = retrato.modos?.[x[0]] ?? "onibus";
    if (modo in totais) totais[modo] += 1;
  }
  meta.total = retrato.total ?? retrato.v?.length ?? 0;
  meta.totais = totais;
  meta.n_linhas = retrato.linhas?.length ?? 0;
  return meta;
}

/**
 * Veículos escolhidos (`quais(linhaV, k)` -> bool) no mesmo formato do retrato, com `linhas`/`modos` só das linhas que ficaram
 * e o `ant` (leitura anterior real de cada veículo) reindexado para os veículos que ficaram.
 */
function filtrarVeiculos(retrato, quais) {
  const novoIndiceDaLinha = new Map();
  const linhas = [];
  const modos = [];
  const v = [];
  const novoIndiceDoVeiculo = new Map();
  (retrato.v ?? []).forEach((x, k) => {
    if (!quais(x, k)) return;
    let i = novoIndiceDaLinha.get(x[0]);
    if (i === undefined) {
      i = linhas.length;
      novoIndiceDaLinha.set(x[0], i);
      linhas.push(retrato.linhas[x[0]]);
      modos.push(retrato.modos?.[x[0]] ?? "onibus");
    }
    novoIndiceDoVeiculo.set(k, v.length);
    v.push([i, ...x.slice(1)]);
  });
  const saida = { colunas: retrato.colunas, linhas, modos, v };
  if (Array.isArray(retrato.ant)) {
    const iv = (retrato.colunas_ant ?? ["v"]).indexOf("v");
    saida.colunas_ant = retrato.colunas_ant;
    saida.ant = retrato.ant.filter((a) => novoIndiceDoVeiculo.has(a[iv])).map((a) => a.map((x, j) => (j === iv ? novoIndiceDoVeiculo.get(x) : x)));
  }
  return saida;
}

/** Retrato só com os veículos da caixa e (se pedida) todos os da linha. */
export function recortarVivo(retrato, { bbox = null, linha = null } = {}) {
  const iLinha = linha ? (retrato.linhas ?? []).indexOf(linha) : -1;
  const [o, s, l, n] = bbox ?? [0, 0, 0, 0];
  const dentro = (x) => bbox && x[3] >= o && x[3] <= l && x[2] >= s && x[2] <= n;
  return { ...metaDoRetrato(retrato), recorte: { bbox, linha }, ...filtrarVeiculos(retrato, (x) => x[0] === iLinha || dentro(x)) };
}

/**
 * Clusters da cidade numa grade de CELULA_PX pixels no zoom `z`: [lng, lat, ônibus, BRT, VLT] por célula ocupada, no centro de
 * massa dos veículos dela (4 casas, ~11 m). Os veículos da `linha` pedida não entram nos clusters: vêm inteiros à parte.
 */
export function agruparVivo(retrato, { z, linha = null }) {
  const iLinha = linha ? (retrato.linhas ?? []).indexOf(linha) : -1;
  const ladoLon = (360 / 2 ** z) * (CELULA_PX / 256);
  const celulas = new Map();
  for (const x of retrato.v ?? []) {
    if (x[0] === iLinha) continue;
    const [, , lat, lon] = x;
    const ladoLat = ladoLon * Math.cos((lat * Math.PI) / 180); // célula quadrada na tela (Mercator)
    const chave = `${Math.floor(lon / ladoLon)}:${Math.floor(lat / ladoLat)}`;
    let c = celulas.get(chave);
    if (!c) {
      c = { lon: 0, lat: 0, n: 0, onibus: 0, brt: 0, vlt: 0 };
      celulas.set(chave, c);
    }
    c.lon += lon;
    c.lat += lat;
    c.n += 1;
    const modo = retrato.modos?.[x[0]] ?? "onibus";
    c[MODOS.includes(modo) ? modo : "onibus"] += 1;
  }
  const clusters = [...celulas.values()].map((c) => [casas(c.lon / c.n, 4), casas(c.lat / c.n, 4), c.onibus, c.brt, c.vlt]);
  clusters.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const saida = { ...metaDoRetrato(retrato), recorte: { z, linha }, colunas_clusters: COLUNAS_CLUSTERS, clusters };
  if (iLinha >= 0) Object.assign(saida, filtrarVeiculos(retrato, (x) => x[0] === iLinha));
  else Object.assign(saida, { colunas: retrato.colunas, linhas: [], modos: [], v: [] });
  return saida;
}

// --- resposta HTTP ---------------------------------------------------------------------------------------------------------

const JSON_UTF8 = "application/json; charset=utf-8";

function erro(status, mensagem) {
  return new Response(JSON.stringify({ situacao: "erro", mensagem }), {
    status,
    headers: { "Content-Type": JSON_UTF8, "Cache-Control": "no-store" },
  });
}

/**
 * Responde um recorte (`tipo` "bbox" ou "clusters") a partir do retrato inteiro. `obterCompleto()` devolve a Response do
 * /api/vivo de sempre (coletor ou fluxo antigo); se ela não for um retrato bom, vai adiante como veio (o mapa já trata erro e
 * oscilação). A borda guarda cada recorte (mesma caixa ou mesmo zoom) por CACHE_RECORTE_SEGUNDOS ou CACHE_CLUSTERS_SEGUNDOS.
 */
export async function responderRecorte({ request, tipo, obterCompleto, cache, esperar = () => {} }) {
  const url = new URL(request.url);
  const linha = url.searchParams.has("linha") ? lerLinha(url.searchParams.get("linha")) : null;
  if (url.searchParams.has("linha") && !linha) return erro(400, "linha inválida");
  let parametros;
  if (tipo === "clusters") {
    const z = lerZoom(url.searchParams.get("z"));
    if (z === null) return erro(400, `z deve ser um zoom inteiro de ${ZOOM_CLUSTER_MIN} a ${ZOOM_CLUSTERS}`);
    parametros = { z, linha };
  } else {
    const bbox = url.searchParams.has("bbox") ? lerBbox(url.searchParams.get("bbox")) : null;
    if (url.searchParams.has("bbox") && !bbox) return erro(400, "bbox inválido: oeste,sul,leste,norte (até 2 graus de lado)");
    parametros = { bbox, linha };
  }
  const segundos = tipo === "clusters" ? CACHE_CLUSTERS_SEGUNDOS : CACHE_RECORTE_SEGUNDOS;
  const paraCliente = tipo === "clusters" ? `public, max-age=${segundos}, s-maxage=${segundos}` : "public, max-age=4, stale-while-revalidate=10";
  const busca = new URLSearchParams();
  if (parametros.z !== undefined) busca.set("z", String(parametros.z));
  if (parametros.bbox) busca.set("bbox", parametros.bbox.join(","));
  if (linha) busca.set("linha", linha);
  const chave = new Request(`${url.origin}/api/vivo-recorte/${tipo}?${busca}`);
  try {
    const guardada = await cache.match(chave);
    if (guardada) {
      const cabecalhos = new Headers(guardada.headers);
      cabecalhos.set("Cache-Control", paraCliente);
      cabecalhos.set("X-Vivo-Recorte", "HIT");
      return new Response(guardada.body, { status: 200, headers: cabecalhos });
    }
  } catch {
    /* sem a cópia da borda, recorta de novo */
  }
  const completa = await obterCompleto();
  if (!completa.ok || !(completa.headers.get("Content-Type") ?? "").includes("json")) return completa;
  let retrato;
  try {
    retrato = await completa.json();
  } catch {
    return erro(502, "retrato ilegível");
  }
  if (retrato?.situacao && retrato.situacao !== "ok") return new Response(JSON.stringify(retrato), { status: completa.status, headers: completa.headers });
  const corpo = JSON.stringify(tipo === "clusters" ? agruparVivo(retrato, parametros) : recortarVivo(retrato, parametros));
  const cabecalhos = { "Content-Type": JSON_UTF8 };
  for (const h of [CABECALHO_GERADO, "X-Vivo-Cache", "X-Vivo-Idade", "X-Cache-Max-Age"]) {
    const valor = completa.headers.get(h);
    if (valor !== null) cabecalhos[h] = valor;
  }
  try {
    esperar(cache.put(chave, new Response(corpo, { headers: { ...cabecalhos, "Cache-Control": `public, max-age=${segundos}` } })));
  } catch {
    /* a cópia da borda é só um atalho */
  }
  return new Response(corpo, { status: 200, headers: { ...cabecalhos, "Cache-Control": paraCliente, "X-Vivo-Recorte": "MISS" } });
}

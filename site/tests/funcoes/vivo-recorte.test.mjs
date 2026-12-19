// Etapa 5 da fluidez (18/12/2026): clusters no servidor (/api/vivo/clusters) e recorte pela tela (/api/vivo?bbox=), servindo do
// coletor (Durable Object) ou do fluxo antigo. Rodar: npm --prefix site run testar
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { CACHE_CLUSTERS_SEGUNDOS, COLUNAS_CLUSTERS, ZOOM_CLUSTERS, ZOOM_CLUSTER_MIN, agruparVivo, lerBbox, lerLinha, lerZoom, recortarVivo, responderRecorte } from "../../../functions/_lib/vivo-recorte.js";
import * as carga from "../../src/lib/mapa-carga.js";

const ler = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const GERADO = 1_766_000_000_000;

// Retrato no formato do /api/vivo: 3 linhas, uma de BRT e uma de VLT; `ant` aponta para os veículos pelo índice.
function retrato() {
  const v = [];
  for (let k = 0; k < 300; k++) v.push([k % 3, k % 2, -22.9 + (k % 30) * 0.01, -43.5 + Math.floor(k / 30) * 0.03, 90, 10, `B${k}`]);
  return {
    situacao: "ok",
    fonte: "GPS da Prefeitura",
    gerado_em: new Date(GERADO).toISOString(),
    janela_segundos: 300,
    colunas: ["linha", "sentido", "lat", "lon", "rumo", "idade", "ordem"],
    linhas: ["232", "10", "VLT1"],
    modos: ["onibus", "brt", "vlt"],
    total: v.length,
    sem_correspondencia: 4,
    v,
    colunas_ant: ["v", "lat", "lon", "idade"],
    ant: v.map((x, k) => [k, x[2] - 0.001, x[3], 40]),
  };
}

test("parâmetros: bbox arredondada para fora em 2 casas, zoom inteiro e linha simples; o resto é recusado", () => {
  assert.deepEqual(lerBbox("-43.2345,-22.9311,-43.1702,-22.8899"), [-43.24, -22.94, -43.17, -22.88]);
  for (const ruim of ["", "1,2,3", "a,b,c,d", "-43,-22,-44,-21", "-46,-24,-43,-22", null]) assert.equal(lerBbox(ruim), null, String(ruim));
  assert.equal(lerZoom("11"), 11);
  for (const ruim of ["7", "13", "11.5", "x"]) assert.equal(lerZoom(ruim), null, ruim);
  assert.equal(lerLinha("SVB685"), "SVB685");
  assert.equal(lerLinha("<script>"), null);
});

test("clusters: grade com [lng, lat, ônibus, BRT, VLT], totais da cidade e nenhum veículo perdido", () => {
  const r = retrato();
  const c = agruparVivo(r, { z: 11 });
  assert.deepEqual(c.colunas_clusters, COLUNAS_CLUSTERS);
  assert.equal(c.clusters.reduce((t, x) => t + x[2] + x[3] + x[4], 0), 300, "todo veículo cai numa célula");
  assert.deepEqual(c.totais, { onibus: 100, brt: 100, vlt: 100 });
  assert.equal(c.total, 300);
  assert.equal(c.n_linhas, 3);
  assert.equal(c.sem_correspondencia, 4, "a meta do retrato vai junto");
  assert.deepEqual(c.v, []);
  assert.equal(c.ant, undefined);
  for (const [lng, lat] of c.clusters) assert.ok(lng >= -43.5 && lng <= -43.2 && lat >= -22.9 && lat <= -22.61);
  assert.ok(JSON.stringify(c).length < 5 * 1024, `clusters < 5 KB (${JSON.stringify(c).length} bytes)`);
  assert.ok(agruparVivo(r, { z: 8 }).clusters.length < c.clusters.length, "zoom menor, menos células");
});

test("clusters com linha: a linha vem inteira à parte (com o anterior reindexado) e fora dos clusters", () => {
  const r = retrato();
  const c = agruparVivo(r, { z: 11, linha: "10" });
  assert.deepEqual(c.linhas, ["10"]);
  assert.deepEqual(c.modos, ["brt"]);
  assert.equal(c.v.length, 100);
  assert.ok(c.v.every((x) => x[0] === 0));
  assert.equal(c.clusters.reduce((t, x) => t + x[3], 0), 0, "BRT da linha não entra nos clusters");
  assert.equal(c.ant.length, 100);
  for (const a of c.ant) assert.equal(c.v[a[0]][6], r.v[r.ant.find((x) => x[1] === a[1] && x[2] === a[2])[0]][6]);
});

test("bbox: só os veículos da caixa, mais os da linha pedida (mesmo fora), com linhas, modos e anterior reindexados", () => {
  const r = retrato();
  const bbox = [-43.5, -22.9, -43.44, -22.85];
  const s = recortarVivo(r, { bbox });
  const esperados = r.v.filter((x) => x[3] >= bbox[0] && x[3] <= bbox[2] && x[2] >= bbox[1] && x[2] <= bbox[3]);
  assert.equal(s.v.length, esperados.length);
  assert.deepEqual(s.v.map((x) => x[6]).sort(), esperados.map((x) => x[6]).sort());
  for (const x of s.v) assert.equal(s.linhas[x[0]], r.linhas[esperados.find((y) => y[6] === x[6])[0]]);
  assert.equal(s.ant.length, s.v.length);
  for (const a of s.ant) assert.equal(r.v.find((x) => x[6] === s.v[a[0]][6])[2] - 0.001, a[1]);
  assert.equal(s.total, 300, "total da cidade, não da caixa");
  const comLinha = recortarVivo(r, { bbox, linha: "232" });
  assert.equal(comLinha.v.filter((x) => comLinha.linhas[x[0]] === "232").length, 100, "todos os ônibus da linha, mesmo fora da tela");
  assert.equal(recortarVivo(r, { bbox: [-40, -20, -39.9, -19.9] }).v.length, 0);
});

// --- resposta HTTP, com o retrato vindo do coletor (DO) ou do fluxo antigo: o recorte é o mesmo ---
function cacheFalso() {
  const m = new Map();
  return { mapa: m, match: async (req) => m.get(req.url)?.clone(), put: async (req, resp) => void m.set(req.url, resp) };
}
const respostaCompleta = (corpo, cabecalhos = {}) => new Response(JSON.stringify(corpo), { status: corpo.situacao === "ok" ? 200 : 503, headers: { "Content-Type": "application/json; charset=utf-8", "X-Vivo-Gerado-Em": String(GERADO), ...cabecalhos } });

for (const origem of ["DO", "MISS"]) {
  test(`/api/vivo/clusters e ?bbox= recortam o retrato do ${origem === "DO" ? "coletor" : "fluxo antigo"}, com cache de 15 s nos clusters`, async () => {
    const cache = cacheFalso();
    let pedidos = 0;
    const obterCompleto = async () => (pedidos++, respostaCompleta(retrato(), { "X-Vivo-Cache": origem }));
    const esperas = [];
    const req = new Request("https://mapa.exemplo/api/vivo/clusters?z=11");
    const r1 = await responderRecorte({ request: req, tipo: "clusters", obterCompleto, cache, esperar: (p) => esperas.push(p) });
    await Promise.all(esperas);
    assert.equal(r1.status, 200);
    assert.equal(r1.headers.get("Cache-Control"), `public, max-age=${CACHE_CLUSTERS_SEGUNDOS}, s-maxage=${CACHE_CLUSTERS_SEGUNDOS}`);
    assert.equal(r1.headers.get("X-Vivo-Cache"), origem);
    assert.equal(r1.headers.get("X-Vivo-Gerado-Em"), String(GERADO));
    assert.equal(r1.headers.get("X-Vivo-Recorte"), "MISS");
    const corpo = await r1.json();
    assert.ok(corpo.clusters.length > 0);
    const r2 = await responderRecorte({ request: req, tipo: "clusters", obterCompleto, cache });
    assert.equal(r2.headers.get("X-Vivo-Recorte"), "HIT");
    assert.equal(pedidos, 1, "o segundo leitor no mesmo zoom não recorta de novo");
    const rb = await responderRecorte({ request: new Request("https://mapa.exemplo/api/vivo?bbox=-43.5,-22.9,-43.44,-22.85&linha=232"), tipo: "bbox", obterCompleto, cache });
    const b = await rb.json();
    assert.equal(b.recorte.linha, "232");
    assert.deepEqual(b.recorte.bbox, [-43.5, -22.9, -43.44, -22.85]);
    assert.equal(rb.headers.get("Cache-Control"), "public, max-age=4, stale-while-revalidate=10");
  });
}

test("recorte: pedido inválido é 400; retrato fora do ar passa adiante como veio", async () => {
  const cache = cacheFalso();
  const obterCompleto = async () => respostaCompleta({ situacao: "fonte_fora_do_ar", mensagem: "x" });
  assert.equal((await responderRecorte({ request: new Request("https://m/api/vivo/clusters?z=30"), tipo: "clusters", obterCompleto, cache })).status, 400);
  assert.equal((await responderRecorte({ request: new Request("https://m/api/vivo?bbox=1,2"), tipo: "bbox", obterCompleto, cache })).status, 400);
  const fora = await responderRecorte({ request: new Request("https://m/api/vivo/clusters?z=11"), tipo: "clusters", obterCompleto, cache });
  assert.equal(fora.status, 503);
  assert.equal((await fora.json()).situacao, "fonte_fora_do_ar");
  assert.equal(cache.mapa.size, 0, "erro não vai para o cache");
});

test("mapa e servidor falam a mesma língua: zooms, margem e pedidos da tela", () => {
  assert.equal(carga.ZOOM_CLUSTERS, ZOOM_CLUSTERS);
  assert.equal(carga.ZOOM_CLUSTER_MIN, ZOOM_CLUSTER_MIN);
  const cidade = carga.pedidoDaTela({ tela: { zoom: 10.8, limites: [[-43.8, -23.1], [-43.1, -22.7]] } });
  assert.deepEqual(cidade, { modo: "clusters", z: 11, url: "/api/vivo/clusters?z=11" });
  const rua = carga.pedidoDaTela({ tela: { zoom: 14, limites: [[-43.2, -22.92], [-43.17, -22.9]] }, linha: "232" });
  assert.equal(rua.modo, "bbox");
  assert.deepEqual(rua.caixa, [-43.21, -22.93, -43.16, -22.89], "tela + 15%, para fora, 2 casas");
  assert.equal(rua.url, "/api/vivo?bbox=-43.21,-22.93,-43.16,-22.89&linha=232");
  assert.equal(lerBbox(rua.caixa.join(",")).join(), rua.caixa.join(), "o servidor não mexe na caixa que o mapa manda");
  assert.equal(carga.pedidoDaTela({ tela: { zoom: 14, limites: [[-43.2, -22.92], [-43.17, -22.9]] }, tudo: true }).url, "/api/vivo");
  assert.equal(carga.pedidoDaTela({ tela: null }).modo, "completo");
  // A caixa pedida ainda cobre a tela depois de um arrasto curto: não pede de novo.
  assert.equal(carga.pedidoServe({ ...rua, linha: "232" }, { ...rua, linha: "232" }, { limites: [[-43.205, -22.925], [-43.175, -22.905]] }), true);
  assert.equal(carga.pedidoServe({ ...rua, linha: "232" }, { ...rua, linha: "232" }, { limites: [[-43.3, -22.925], [-43.175, -22.905]] }), false);
  assert.equal(carga.pedidoServe({ ...cidade, linha: null }, { ...cidade, z: 12, linha: null }, {}), false);
});

test("mapa: bolhas do servidor somam só os modos ligados; contadores usam os totais da cidade", () => {
  const c = agruparVivo(retrato(), { z: 11 });
  const tudo = carga.clustersGeoJson(c);
  assert.equal(tudo.features.reduce((t, f) => t + f.properties.n, 0), 300);
  assert.ok(tudo.features.every((f) => f.properties.srv === 1));
  const soOnibus = carga.clustersGeoJson(c, new Set(["onibus"]));
  assert.equal(soOnibus.features.reduce((t, f) => t + f.properties.n, 0), 100);
  assert.deepEqual(carga.totaisDoRetrato(c), { onibus: 100, brt: 100, vlt: 100 });
  assert.deepEqual(carga.totaisDoRetrato(retrato()), { onibus: 100, brt: 100, vlt: 100 });
});

test("rotas: /api/vivo recorta com bbox/linha; /api/vivo/clusters existe; o coletor lê as linhas do domínio final", () => {
  const vivo = ler("../../../functions/api/vivo.js");
  assert.match(vivo, /busca\.has\("bbox"\) \|\| busca\.has\("linha"\)/);
  assert.match(vivo, /export async function retratoCompleto/);
  const clusters = ler("../../../functions/api/vivo/clusters.js");
  assert.match(clusters, /tipo: "clusters"/);
  assert.match(ler("../../../coletor-vivo/wrangler.toml"), /^SITE_URL = "https:\/\/mapatransportes\.com"$/m);
  const estilo = ler("../../src/components/ilhas/mapa-estilo.js");
  assert.match(estilo, /clusterProperties: \{ n: \['\+', \['coalesce', \['get', 'n'\], 1\]\] \}/);
});

// Testes do mapa-base pré-cozido: preparo do estilo (site/src/lib/mapa-estilo-base.js) e rota /api/estilo
// (functions/_lib/estilo.js), com um estilo fictício no formato do OpenFreeMap. Rodar: npm --prefix site run testar
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  CAMADAS_FORA_DO_RIO,
  META_TEMA,
  META_VERSAO,
  VERSAO_ESTILO,
  ZOOM_MINIMO_DO_MAPA,
  embutirTileJson,
  estiloPreparado,
  podarEstilo,
  prepararEstilo,
  recursosIniciais,
} from "../../src/lib/mapa-estilo-base.js";
import { NOME_EM_PORTUGUES } from "../../src/lib/mapa-idioma.js";
import { CACHE_DO_NAVEGADOR, FRESCO_SEGUNDOS, VELHO_SEGUNDOS, chaveDoCache, criarEstadoEstilo, responderEstilo } from "../../../functions/_lib/estilo.js";

const ESTILO = {
  version: 8,
  glyphs: "https://tiles.exemplo/fonts/{fontstack}/{range}.pbf",
  sprite: "https://tiles.exemplo/sprites/ofm",
  sources: {
    ne2_shaded: { type: "raster", tiles: ["https://tiles.exemplo/ne2/{z}/{x}/{y}.png"], maxzoom: 6 },
    openmaptiles: { type: "vector", url: "https://tiles.exemplo/planet" },
  },
  layers: [
    { id: "background", type: "background", paint: { "background-color": "#f0f0f0" } },
    { id: "water", type: "fill", source: "openmaptiles", "source-layer": "water", paint: { "fill-color": "rgb(194, 200, 202)" } },
    { id: "landcover_glacier", type: "fill", source: "openmaptiles", "source-layer": "landcover", maxzoom: 8, paint: { "fill-color": "#fff" } },
    { id: "landuse_residential", type: "fill", source: "openmaptiles", "source-layer": "landuse", maxzoom: 9, paint: { "fill-color": "#eee" } },
    { id: "highway_major_subtle", type: "line", source: "openmaptiles", "source-layer": "transportation", maxzoom: 11, paint: { "line-color": "#ccc" } },
    { id: "road_shield_us", type: "symbol", source: "openmaptiles", "source-layer": "transportation_name", layout: { "text-field": "{ref}", "text-font": ["Noto Sans Regular"] } },
    { id: "highway-shield-us-interstate", type: "symbol", source: "openmaptiles", "source-layer": "transportation_name", layout: { "text-field": "{ref}", "text-font": ["Noto Sans Regular"] } },
    { id: "label_city", type: "symbol", source: "openmaptiles", "source-layer": "place", minzoom: 3, layout: { "text-field": ["coalesce", ["get", "name_en"], ["get", "name"]], "text-font": ["Noto Sans Regular"] }, paint: { "text-color": "#333" } },
    { id: "water_name", type: "symbol", source: "openmaptiles", "source-layer": "water_name", layout: { "text-field": "{name_en}", "text-font": ["Noto Sans Italic"] } },
    { id: "label_city_capital", type: "symbol", source: "openmaptiles", "source-layer": "place", layout: { "text-field": "{name}", "text-font": ["Noto Sans Bold"] } },
    { id: "label_country_1", type: "symbol", source: "openmaptiles", "source-layer": "place", maxzoom: 9, layout: { "text-field": "{name}", "text-font": ["Noto Sans Bold"] } },
  ],
};
const TILEJSON = { tilejson: "3.0.0", tiles: ["https://tiles.exemplo/planet/20261122_pt/{z}/{x}/{y}.pbf"], minzoom: 0, maxzoom: 14, bounds: [-180, -85.05113, 180, 85.05113] };

test("podarEstilo: tira o que nunca aparece no Rio (zoom mínimo 9,5, escudos dos EUA, capital do país) e fontes sem camada", () => {
  const podado = podarEstilo(ESTILO);
  const ids = podado.layers.map((c) => c.id);
  assert.deepEqual(ids, ["background", "water", "highway_major_subtle", "label_city", "water_name"]);
  for (const id of CAMADAS_FORA_DO_RIO) assert.ok(!ids.includes(id), id);
  // maxzoom 11 > 9,5: a camada aparece entre 9,5 e 11 e fica.
  assert.ok(ids.includes("highway_major_subtle"));
  assert.deepEqual(Object.keys(podado.sources), ["openmaptiles"]);
  assert.equal(ESTILO.layers.length, 11, "não altera o original");
  assert.equal(ZOOM_MINIMO_DO_MAPA, 9.5);
});

test("embutirTileJson: tiles, limites e zooms entram na fonte e a url sai (sem 2ª viagem no navegador)", () => {
  const s = embutirTileJson(ESTILO, TILEJSON);
  assert.deepEqual(s.sources.openmaptiles, { type: "vector", tiles: TILEJSON.tiles, bounds: TILEJSON.bounds, minzoom: 0, maxzoom: 14 });
  assert.equal(ESTILO.sources.openmaptiles.url, "https://tiles.exemplo/planet");
  // Sem TileJSON (ou TileJSON quebrado), o estilo fica como estava.
  assert.equal(embutirTileJson(ESTILO, null), ESTILO);
  assert.equal(embutirTileJson(ESTILO, { tiles: [] }), ESTILO);
});

test("prepararEstilo: português, crédito do mapa-base, marinho só no escuro e marca de versão", () => {
  const claro = prepararEstilo(ESTILO, TILEJSON, "claro");
  const escuro = prepararEstilo(ESTILO, TILEJSON, "escuro");
  const cidade = (s) => s.layers.find((c) => c.id === "label_city");
  assert.deepEqual(cidade(claro).layout["text-field"], NOME_EM_PORTUGUES);
  assert.match(claro.sources.openmaptiles.attribution, /OpenFreeMap/);
  assert.equal(claro.layers.find((c) => c.id === "water").paint["fill-color"], "rgb(194, 200, 202)");
  assert.notEqual(escuro.layers.find((c) => c.id === "water").paint["fill-color"], "rgb(194, 200, 202)");
  assert.match(escuro.layers.find((c) => c.id === "water").paint["fill-color"], /^rgb\(/);
  assert.equal(claro.metadata[META_VERSAO], VERSAO_ESTILO);
  assert.equal(escuro.metadata[META_TEMA], "escuro");
  assert.ok(estiloPreparado(claro, "claro"));
  assert.ok(!estiloPreparado(claro, "escuro"));
  assert.ok(!estiloPreparado(ESTILO));
});

test("recursosIniciais: letras 0-255 das fontes usadas (mais as dos ônibus) e a folha de ícones da densidade da tela", () => {
  const pronto = prepararEstilo(ESTILO, TILEJSON, "claro");
  const r = recursosIniciais(pronto, { fontesExtras: [["Noto Sans Bold"]], densidade: 2 });
  assert.deepEqual(r.letras.sort(), [
    "https://tiles.exemplo/fonts/Noto Sans Bold/0-255.pbf",
    "https://tiles.exemplo/fonts/Noto Sans Italic/0-255.pbf",
    "https://tiles.exemplo/fonts/Noto Sans Regular/0-255.pbf",
  ]);
  assert.deepEqual(r.icones, ["https://tiles.exemplo/sprites/ofm@2x.json", "https://tiles.exemplo/sprites/ofm@2x.png"]);
  assert.deepEqual(recursosIniciais(pronto).icones, ["https://tiles.exemplo/sprites/ofm.json", "https://tiles.exemplo/sprites/ofm.png"]);
});

// --- rota /api/estilo -------------------------------------------------------------------------------
function cacheFalso() {
  const guardado = new Map();
  return {
    guardado,
    match: async (url) => guardado.get(String(url))?.clone(),
    put: async (url, resp) => {
      guardado.set(String(url), resp);
    },
  };
}

function cenario({ falhar = false } = {}) {
  const pedidos = [];
  let fora = falhar;
  const buscar = async (url) => {
    pedidos.push(url);
    if (fora) return new Response("erro", { status: 503 });
    if (url === "https://tiles.openfreemap.org/styles/positron" || url === "https://tiles.openfreemap.org/styles/dark") return Response.json(ESTILO);
    if (url === "https://tiles.exemplo/planet") return Response.json(TILEJSON);
    return new Response("?", { status: 404 });
  };
  const tarefas = [];
  const cache = cacheFalso();
  const estado = criarEstadoEstilo();
  const pedir = (tema, agoraMs) =>
    responderEstilo({ request: new Request(`https://mapa.exemplo/api/estilo?tema=${tema}`), cache, buscar, esperar: (p) => tarefas.push(p), agoraMs, estado });
  return { pedidos, tarefas, cache, pedir, derrubar: () => (fora = true), religar: () => (fora = false) };
}

const T0 = Date.parse("2026-12-15T12:00:00Z");

test("/api/estilo: MISS busca estilo + TileJSON uma vez, guarda na borda por 30 h e devolve o estilo pronto", async () => {
  const c = cenario();
  const r = await c.pedir("claro", T0);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("X-Estilo-Cache"), "MISS");
  assert.equal(r.headers.get("Cache-Control"), CACHE_DO_NAVEGADOR);
  assert.equal(CACHE_DO_NAVEGADOR, "public, max-age=21600, stale-while-revalidate=86400");
  const estilo = await r.json();
  assert.equal(estilo.sources.openmaptiles.tiles[0], TILEJSON.tiles[0]);
  assert.ok(!estilo.layers.some((l) => CAMADAS_FORA_DO_RIO.has(l.id)));
  assert.deepEqual(c.pedidos, ["https://tiles.openfreemap.org/styles/positron", "https://tiles.exemplo/planet"]);
  const guardada = c.cache.guardado.get(chaveDoCache("https://mapa.exemplo", "claro"));
  assert.equal(guardada.headers.get("Cache-Control"), `public, max-age=${FRESCO_SEGUNDOS + VELHO_SEGUNDOS}`);
});

test("/api/estilo: HIT até 6 h sem ir ao OpenFreeMap; STALE de 6 h a 30 h, na hora, renovando em segundo plano", async () => {
  const c = cenario();
  await c.pedir("escuro", T0);
  c.pedidos.length = 0;
  const hit = await c.pedir("escuro", T0 + 5 * 3600_000);
  assert.equal(hit.headers.get("X-Estilo-Cache"), "HIT");
  assert.equal(c.pedidos.length, 0);
  assert.equal(c.tarefas.length, 0);

  const velho = await c.pedir("escuro", T0 + 7 * 3600_000);
  assert.equal(velho.headers.get("X-Estilo-Cache"), "STALE");
  assert.equal(Number(velho.headers.get("X-Estilo-Idade")), 7 * 3600);
  assert.equal(c.tarefas.length, 1, "renovação entregue ao waitUntil");
  // Dois leitores ao mesmo tempo: uma busca só.
  await c.pedir("escuro", T0 + 7 * 3600_000);
  await Promise.all(c.tarefas);
  assert.deepEqual(c.pedidos, ["https://tiles.openfreemap.org/styles/dark", "https://tiles.exemplo/planet"]);
  const depois = await c.pedir("escuro", T0 + 7 * 3600_000 + 1000);
  assert.equal(depois.headers.get("X-Estilo-Cache"), "HIT");
});

test("/api/estilo: OpenFreeMap fora na renovação mantém a cópia; fora sem cópia dá 502 (o navegador cai no caminho direto)", async () => {
  const c = cenario();
  await c.pedir("claro", T0);
  c.derrubar();
  const velho = await c.pedir("claro", T0 + 8 * 3600_000);
  assert.equal(velho.headers.get("X-Estilo-Cache"), "STALE");
  await Promise.all(c.tarefas);
  const ainda = await c.pedir("claro", T0 + 8 * 3600_000);
  assert.equal(ainda.headers.get("X-Estilo-Cache"), "STALE");
  assert.ok((await ainda.json()).sources.openmaptiles.tiles);

  const vazio = cenario({ falhar: true });
  const erro = await vazio.pedir("claro", T0);
  assert.equal(erro.status, 502);
  assert.equal(erro.headers.get("Cache-Control"), "no-store");
  assert.equal(vazio.cache.guardado.size, 0, "erro não vai para a borda");
});

test("/api/estilo: cópia com mais de 30 h não é servida (busca de novo) e tema inválido dá 400", async () => {
  const c = cenario();
  await c.pedir("claro", T0);
  c.pedidos.length = 0;
  const r = await c.pedir("claro", T0 + 31 * 3600_000);
  assert.equal(r.headers.get("X-Estilo-Cache"), "MISS");
  assert.equal(c.pedidos.length, 2);
  const ruim = await c.pedir("roxo", T0);
  assert.equal(ruim.status, 400);
});

test("/api/estilo: sem TileJSON o estilo ainda sai, com a url original (o MapLibre resolve)", async () => {
  const c = cenario();
  const buscar = async (url) => (url.includes("/styles/") ? Response.json(ESTILO) : new Response("x", { status: 500 }));
  const r = await responderEstilo({ request: new Request("https://mapa.exemplo/api/estilo?tema=claro"), cache: c.cache, buscar, esperar: () => {}, agoraMs: T0 });
  assert.equal(r.status, 200);
  const estilo = await r.json();
  assert.equal(estilo.sources.openmaptiles.url, "https://tiles.exemplo/planet");
  assert.ok(estiloPreparado(estilo, "claro"));
});

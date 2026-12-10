import test from "node:test";
import assert from "node:assert/strict";
import { lerPonto, responderCaminhoPe } from "../../../functions/_lib/caminho-pe.js";

const cacheDeMentira = () => {
  const m = new Map();
  return { match: async (r) => (m.has(r.url) ? new Response(m.get(r.url)) : undefined), put: async (r, resp) => void m.set(r.url, await resp.text()) };
};
const osrm = (distance, duration) => async () => new Response(JSON.stringify({ code: "Ok", routes: [{ distance, duration, geometry: "_p~iF~ps|U" }] }));
const pedido = (q) => new Request(`https://x.test/api/caminho-pe?${q}`);

test("lerPonto arredonda a 4 casas e recusa o que não é do Rio", () => {
  assert.deepEqual(lerPonto("-22.906847,-43.172897"), { lat: -22.9068, lon: -43.1729 });
  assert.equal(lerPonto("0,0"), null);
  assert.equal(lerPonto("abc"), null);
});

test("devolve metros e segundos reais, sem o traçado quando não pedido", async () => {
  const r = await responderCaminhoPe({ request: pedido("de=-22.9,-43.2&para=-22.901,-43.201"), cache: cacheDeMentira(), buscar: osrm(341.2, 252), esperar: () => {} });
  const j = await r.json();
  assert.equal(j.situacao, "ok");
  assert.deepEqual(j.rotas[0], { metros: 341, segundos: 252 });
});

test("com tracado=1 traz a polilinha e reaproveita o cache por par", async () => {
  const cache = cacheDeMentira();
  let chamadas = 0;
  const buscar = async (...a) => (chamadas++, osrm(100, 80)(...a));
  const base = { cache, buscar, esperar: () => {} };
  const a = await (await responderCaminhoPe({ ...base, request: pedido("de=-22.9,-43.2&para=-22.901,-43.201&tracado=1") })).json();
  assert.ok(a.rotas[0].tracado);
  await responderCaminhoPe({ ...base, request: pedido("de=-22.90003,-43.20004&para=-22.901,-43.201") }); // mesmo par depois de arredondar
  assert.equal(chamadas, 1);
});

test("serviço fora do ar: indisponivel (o mapa cai para linha reta)", async () => {
  const r = await responderCaminhoPe({ request: pedido("de=-22.9,-43.2&para=-22.901,-43.201"), cache: cacheDeMentira(), buscar: async () => new Response("x", { status: 503 }), esperar: () => {} });
  assert.equal((await r.json()).situacao, "indisponivel");
});

test("pedido inválido não consulta ninguém", async () => {
  let chamou = false;
  const r = await responderCaminhoPe({ request: pedido("de=1,1&para=-22.9,-43.2"), cache: cacheDeMentira(), buscar: async () => (chamou = true), esperar: () => {} });
  assert.equal((await r.json()).situacao, "invalido");
  assert.equal(chamou, false);
});

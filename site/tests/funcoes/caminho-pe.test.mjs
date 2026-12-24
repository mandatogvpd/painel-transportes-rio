import test from "node:test";
import assert from "node:assert/strict";
import { LIMITE_CAMINHO, lerPonto, responderCaminhoPe } from "../../../functions/_lib/caminho-pe.js";
import { contarTentativa } from "../../../functions/_lib/limite.js";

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
  assert.equal(r.status, 400);
  assert.equal((await r.json()).situacao, "invalido");
  assert.equal(chamou, false);
});

test("só aceita a cidade do Rio: Praça Araribóia entra; Nova Iguaçu, São Gonçalo e Petrópolis não", () => {
  for (const dentro of ["-22.9068,-43.1729", "-23.066,-43.5656", "-22.8936,-43.1245", "-22.7622,-43.1071", "-22.9729,-43.7425"]) assert.ok(lerPonto(dentro), dentro);
  for (const fora of ["-22.7256,-43.4636", "-22.8268,-43.0539", "-22.5112,-43.1779", "-23.0067,-44.3181"]) assert.equal(lerPonto(fora), null, fora);
});

test("limite por IP: o 21º pedido novo do minuto recebe 429 sem consultar o serviço; o que já está guardado não gasta", async () => {
  const cache = cacheDeMentira();
  let chamadas = 0;
  const buscar = async (...a) => (chamadas++, osrm(100, 80)(...a));
  const pedir = (i, ip = "1.1.1.1") =>
    responderCaminhoPe({ request: pedido(`de=-22.9,-43.2&para=${(-22.901 - i / 1000).toFixed(4)},-43.201`), cache, buscar, esperar: () => {}, ip, contar: (x) => contarTentativa(x, { ...LIMITE_CAMINHO, cache, agoraMs: 1_000_000 }) });
  for (let i = 0; i < LIMITE_CAMINHO.maximo; i++) assert.equal((await pedir(i)).status, 200);
  for (let i = 0; i < 5; i++) assert.equal((await pedir(0)).status, 200, "guardado: não conta");
  const barrado = await pedir(30);
  assert.equal(barrado.status, 429);
  assert.equal((await barrado.json()).situacao, "limitado");
  assert.ok(Number(barrado.headers.get("Retry-After")) > 0);
  assert.equal(barrado.headers.get("Cache-Control"), "no-store");
  assert.equal((await pedir(0)).status, 200, "mesmo barrado, o que está guardado continua saindo");
  assert.equal(chamadas, LIMITE_CAMINHO.maximo);
  assert.equal((await pedir(31, "2.2.2.2")).status, 200);
});

test("não multiplica consultas: destino repetido vira uma só, no máximo 6 por pedido, e a falha fica guardada", async () => {
  const cache = cacheDeMentira();
  let chamadas = 0;
  const falha = async () => (chamadas++, new Response("x", { status: 503 }));
  const repetido = `de=-22.9,-43.2&para=${Array(6).fill("-22.901,-43.201").join(";")}`;
  for (let i = 0; i < 3; i++) assert.equal((await (await responderCaminhoPe({ request: pedido(repetido), cache, buscar: falha, esperar: () => {} })).json()).rotas.length, 6);
  assert.equal(chamadas, 1);
  const muitos = `de=-22.9,-43.2&para=${Array.from({ length: 40 }, (_, i) => `-22.${910 + i},-43.201`).join(";")}`;
  await responderCaminhoPe({ request: pedido(muitos), cache, buscar: falha, esperar: () => {} });
  assert.equal(chamadas, 7);
});

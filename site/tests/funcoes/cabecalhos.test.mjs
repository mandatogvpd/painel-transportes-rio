import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { CABECALHOS_DA_API, protegerApi } from "../../../functions/_lib/cabecalhos.js";
import { onRequest } from "../../../functions/api/_middleware.js";

const rodar = (resposta, method = "GET", rota = protegerApi) => rota({ request: new Request("https://x.test/api/x", { method }), next: async () => resposta });

test("toda resposta da API sai com os cabeçalhos de segurança, sem perder corpo, status nem cabeçalhos próprios", async () => {
  for (const status of [200, 400, 404, 429, 503]) {
    const r = await rodar(new Response('{"ok":true}', { status, headers: { "Content-Type": "application/json", "Retry-After": "5" } }), "GET", onRequest);
    assert.equal(r.status, status);
    assert.equal(await r.text(), '{"ok":true}');
    assert.equal(r.headers.get("Retry-After"), "5");
    for (const [nome, valor] of Object.entries(CABECALHOS_DA_API)) assert.equal(r.headers.get(nome), valor);
  }
  assert.equal(CABECALHOS_DA_API["X-Content-Type-Options"], "nosniff");
});

test("Cache-Control: respeita o da rota na leitura; sem ele, ou em envio, no-store", async () => {
  const guardavel = () => new Response("{}", { headers: { "Cache-Control": "public, max-age=20" } });
  assert.equal((await rodar(guardavel())).headers.get("Cache-Control"), "public, max-age=20");
  assert.equal((await rodar(new Response("{}"))).headers.get("Cache-Control"), "no-store");
  assert.equal((await rodar(guardavel(), "POST")).headers.get("Cache-Control"), "no-store");
  assert.equal((await rodar(new Response(null, { status: 405, headers: { Allow: "POST" } }))).headers.get("Allow"), "POST");
});

test("erro inesperado vira 500 em JSON, protegido e sem detalhe interno", async (t) => {
  t.mock.method(console, "error", () => {});
  const r = await protegerApi({ request: new Request("https://x.test/api/x"), next: async () => { throw new Error("segredo interno"); } });
  assert.equal(r.status, 500);
  assert.equal(r.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(await r.text(), '{"erro":"interno"}');
});

test("os valores são os mesmos das páginas (_headers), e o middleware não passa pelas páginas estáticas", () => {
  const paginas = readFileSync(new URL("../../public/_headers", import.meta.url), "utf8");
  for (const [nome, valor] of Object.entries(CABECALHOS_DA_API)) assert.ok(paginas.includes(`${nome}: ${valor}`), nome);
  assert.equal(existsSync(new URL("../../../functions/_middleware.js", import.meta.url)), false);
});

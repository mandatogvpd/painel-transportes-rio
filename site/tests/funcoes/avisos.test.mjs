// Testes de functions/_lib/avisos.js (avisos de trânsito do COR) com respostas fictícias.
import assert from "node:assert/strict";
import { test } from "node:test";

import { consultarAvisos, montarAvisos, responderAvisos, textoPuro } from "../../../functions/_lib/avisos.js";

const AGORA = Date.parse("2026-12-09T20:00:00Z");
const post = (id, titulo, date_gmt, link = `https://cor.rio/aviso-${id}/`) => ({ id, title: { rendered: titulo }, date_gmt, link });

test("textoPuro troca as entidades do WordPress e tira etiquetas", () => {
  assert.equal(textoPuro("Av. Brasil &#8211; obras &amp; desvios <b>hoje</b>"), "Av. Brasil – obras & desvios hoje");
  assert.equal(textoPuro(undefined), "");
});

test("montarAvisos: só as últimas 36 horas, do mais novo ao mais antigo, só links do cor.rio", () => {
  const avisos = montarAvisos(
    [
      post(1, "Antigo", "2026-12-07T10:00:00"),
      post(2, "Ontem", "2026-12-08T22:00:00"),
      post(3, "Hoje", "2026-12-09T16:26:15"),
      post(4, "Link de fora", "2026-12-09T16:00:00", "https://exemplo.com/x"),
      post(5, "Data do futuro", "2026-12-12T16:00:00"),
      { id: 6, title: { rendered: "" }, date_gmt: "2026-12-09T16:00:00", link: "https://cor.rio/x/" },
    ],
    AGORA,
  );
  assert.deepEqual(avisos.map((a) => a.titulo), ["Hoje", "Ontem"]);
  assert.equal(avisos[0].em, "2026-12-09T16:26:15Z");
});

test("consultarAvisos devolve a fonte e a lista; pede só a categoria Interdições", async () => {
  let pedido;
  const buscar = async (url) => {
    pedido = new URL(url);
    return new Response(JSON.stringify([post(3, "Túneis interditados", "2026-12-09T16:26:15")]), { status: 200 });
  };
  const { status, corpo } = await consultarAvisos({ buscar, agoraMs: AGORA });
  assert.equal(status, 200);
  assert.equal(corpo.situacao, "ok");
  assert.equal(corpo.avisos.length, 1);
  assert.equal(pedido.hostname, "cor.rio");
  assert.equal(pedido.searchParams.get("categories"), "28");
});

test("se o COR oscilar, a resposta é 'indisponivel' e sem avisos (falha silenciosa)", async () => {
  for (const buscar of [async () => new Response("erro", { status: 503 }), async () => { throw new Error("rede"); }, async () => new Response("{}", { status: 200 })]) {
    const { status, corpo } = await consultarAvisos({ buscar, agoraMs: AGORA });
    assert.equal(status, 200);
    assert.equal(corpo.situacao, "indisponivel");
    assert.deepEqual(corpo.avisos, []);
  }
});

test("responderAvisos guarda na borda e reaproveita", async () => {
  const guardado = new Map();
  const cache = { match: async (k) => guardado.get(k.url)?.clone(), put: async (k, r) => void guardado.set(k.url, r) };
  let chamadas = 0;
  const buscar = async () => {
    chamadas += 1;
    return new Response(JSON.stringify([post(3, "Hoje", "2026-12-09T16:26:15")]), { status: 200 });
  };
  const base = { request: new Request("https://site.exemplo/api/avisos-transito"), cache, buscar, esperar: () => {}, agoraMs: AGORA };
  const a = await responderAvisos(base);
  assert.match(a.headers.get("Cache-Control"), /s-maxage=300/);
  await cache.put(new Request("https://site.exemplo/api/avisos-transito"), a.clone());
  const b = await responderAvisos(base);
  assert.equal((await b.json()).avisos.length, 1);
  assert.equal(chamadas, 1);
});

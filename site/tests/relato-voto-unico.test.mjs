// Polimento da Rodada C (19/12/2026): relato com 1 voto por tipo também no aparelho (sem banco), e "Outro" sempre por último.
import test from "node:test";
import assert from "node:assert/strict";

const guardado = new Map();
globalThis.localStorage = {
  getItem: (k) => (guardado.has(k) ? guardado.get(k) : null),
  setItem: (k, v) => guardado.set(k, String(v)),
  removeItem: (k) => guardado.delete(k),
};
const { CHIPS_DO_RELATO, JANELA_DEDUPE_MS, VALIDADE_MS, contarRelatos, enviarRelato, guardarRelatoLocal, lerRelatosLocais, meusVotos } = await import("../src/lib/mapa-relatos.js");

const semBanco = async () => new Response(JSON.stringify({ erro: "indisponivel" }), { status: 503 });
const comBanco = (chamadas) => async (url, op) => {
  chamadas.push(JSON.parse(op.body));
  return new Response(JSON.stringify({ ok: true }), { status: 200 });
};

test("\"Outro\" é sempre o último chip e não há chip repetido", () => {
  assert.equal(CHIPS_DO_RELATO.at(-1), "outro");
  assert.equal(new Set(CHIPS_DO_RELATO).size, CHIPS_DO_RELATO.length);
  assert.ok(CHIPS_DO_RELATO.indexOf("roubo_furto") < CHIPS_DO_RELATO.indexOf("outro"));
});

test("a janela do voto único é a mesma do relato (1 hora)", () => {
  assert.equal(JANELA_DEDUPE_MS, VALIDADE_MS);
});

test("sem banco: 5 toques em \"Lotado\" contam 1; outro tipo continua contando", async () => {
  guardado.clear();
  const t0 = 1_700_000_000_000;
  const r = [];
  for (let i = 0; i < 5; i++) r.push(await enviarRelato("474", "lotado", semBanco, t0 + i * 1000));
  assert.deepEqual(r.map((x) => Boolean(x.repetido)), [false, true, true, true, true]);
  await enviarRelato("474", "nao_passou", semBanco, t0 + 9000);
  assert.deepEqual(contarRelatos(lerRelatosLocais("474", t0 + 10_000), t0 + 10_000).porTipo, { lotado: 1, nao_passou: 1 });
  assert.deepEqual([...meusVotos("474", t0 + 10_000)].sort(), ["lotado", "nao_passou"]);
  // Outra linha é outra conta.
  assert.equal((await enviarRelato("232", "lotado", semBanco, t0 + 11_000)).repetido, undefined);
});

test("com banco: o segundo toque nem sai do aparelho; depois de 1 hora pode votar de novo", async () => {
  guardado.clear();
  const chamadas = [];
  const t0 = 1_700_000_000_000;
  await enviarRelato("474", "tudo_certo", comBanco(chamadas), t0);
  await enviarRelato("474", "tudo_certo", comBanco(chamadas), t0 + 60_000);
  assert.equal(chamadas.length, 1);
  await enviarRelato("474", "tudo_certo", comBanco(chamadas), t0 + VALIDADE_MS + 1);
  assert.equal(chamadas.length, 2);
});

test("guardarRelatoLocal não duplica o mesmo tipo na janela, mesmo chamado direto", () => {
  guardado.clear();
  guardarRelatoLocal("100", "transito", 1000);
  guardarRelatoLocal("100", "transito", 2000);
  assert.equal(lerRelatosLocais("100", 3000).length, 1);
});

test("meus votos tolera armazenamento corrompido", () => {
  guardado.set("mapa-relatos-meus:474", "{quebrado");
  assert.equal(meusVotos("474").size, 0);
});

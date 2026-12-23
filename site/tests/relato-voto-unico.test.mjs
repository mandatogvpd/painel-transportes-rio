// Polimento da Rodada C (19/12/2026): relato com 1 voto por tipo também no aparelho (sem banco), e "Outro" sempre por último.
import test from "node:test";
import assert from "node:assert/strict";

const guardado = new Map();
globalThis.localStorage = {
  getItem: (k) => (guardado.has(k) ? guardado.get(k) : null),
  setItem: (k, v) => guardado.set(k, String(v)),
  removeItem: (k) => guardado.delete(k),
};
const { CHIPS_DO_RELATO, JANELA_DEDUPE_MS, VALIDADE_MS, cancelarRelato, contarRelatos, enviarRelato, guardarRelatoLocal, lerRelatosLocais, meusVotos } = await import("../src/lib/mapa-relatos.js");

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

// ---- ajuste de 19/12/2026: o 2º toque no chip marcado desfaz o voto ----------------------------------------------------
test("sem banco: 1º toque marca e soma +1; 2º toque desmarca e volta ao valor anterior", async () => {
  guardado.clear();
  const t0 = 1_700_000_000_000;
  guardarRelatoLocal("474", "lotado", t0 - 5000); // um "Lotado" que já estava na conta
  const conta = (ms) => contarRelatos(lerRelatosLocais("474", ms), ms).porTipo.lotado ?? 0;
  assert.equal(conta(t0), 1);
  // O voto testado é "Tudo certo", que começa em 0; o "Lotado" de antes não pode mudar.
  assert.equal(contarRelatos(lerRelatosLocais("474", t0), t0).porTipo.tudo_certo ?? 0, 0);
  await enviarRelato("474", "tudo_certo", semBanco, t0);
  assert.equal(contarRelatos(lerRelatosLocais("474", t0 + 1), t0 + 1).porTipo.tudo_certo, 1);
  assert.ok(meusVotos("474", t0 + 1).has("tudo_certo"));
  const r = await cancelarRelato("474", "tudo_certo", semBanco, t0 + 2000);
  assert.deepEqual(r, { ok: true, origem: "aparelho", descontado: true });
  assert.equal(contarRelatos(lerRelatosLocais("474", t0 + 3000), t0 + 3000).porTipo.tudo_certo ?? 0, 0);
  assert.ok(!meusVotos("474", t0 + 3000).has("tudo_certo"));
  assert.equal(conta(t0 + 3000), 1, "o outro tipo não muda");
  // Sem voto, desfazer não faz nada; e dá para votar de novo.
  assert.deepEqual(await cancelarRelato("474", "tudo_certo", semBanco, t0 + 4000), { ok: false, nada: true });
  assert.equal((await enviarRelato("474", "tudo_certo", semBanco, t0 + 5000)).repetido, undefined);
});

test("com banco: desfazer manda DELETE; se a rede falhar, o voto continua marcado", async () => {
  guardado.clear();
  const t0 = 1_700_000_000_000;
  const chamadas = [];
  const banco = async (url, op) => {
    chamadas.push({ metodo: op.method, corpo: JSON.parse(op.body) });
    return new Response(JSON.stringify(op.method === "DELETE" ? { ok: true, removido: true } : { ok: true, repetido: false }), { status: 200 });
  };
  await enviarRelato("474", "nao_passou", banco, t0);
  assert.deepEqual(await cancelarRelato("474", "nao_passou", async () => { throw new Error("sem rede"); }, t0 + 1000), { ok: false, origem: "servidor" });
  assert.ok(meusVotos("474", t0 + 1000).has("nao_passou"), "falhou: não desmarca só na tela");
  assert.deepEqual(await cancelarRelato("474", "nao_passou", banco, t0 + 2000), { ok: true, origem: "servidor", descontado: true });
  assert.deepEqual(chamadas.map((c) => c.metodo), ["POST", "DELETE"]);
  assert.deepEqual(chamadas[1].corpo, { linha: "474", tipo: "nao_passou" });
  assert.ok(!meusVotos("474", t0 + 2000).has("nao_passou"));
});

test("com banco: voto que o servidor já tinha (repetido) desmarca sem tirar ninguém da conta", async () => {
  guardado.clear();
  const t0 = 1_700_000_000_000;
  const metodos = [];
  const banco = async (url, op) => {
    metodos.push(op.method);
    return new Response(JSON.stringify({ ok: true, repetido: true }), { status: 200 });
  };
  assert.equal((await enviarRelato("474", "lotado", banco, t0)).contado, false);
  assert.deepEqual(await cancelarRelato("474", "lotado", banco, t0 + 1000), { ok: true, origem: "aparelho", descontado: false });
  assert.deepEqual(metodos, ["POST"], "não apaga o voto de outra pessoa com o mesmo código de IP");
});

test("votos guardados no formato antigo (só a hora) continuam valendo", () => {
  guardado.clear();
  guardado.set("mapa-relatos-meus:474", JSON.stringify({ lotado: 1000 }));
  assert.ok(meusVotos("474", 2000).has("lotado"));
});

test("roubo/furto desfaz como os outros: aparelho e servidor perdem 1 da conta", async () => {
  guardado.clear();
  const t0 = 1_700_000_000_000;
  await enviarRelato("474", "roubo_furto", semBanco, t0);
  assert.deepEqual(await cancelarRelato("474", "roubo_furto", semBanco, t0 + 1000), { ok: true, origem: "aparelho", descontado: true });
  assert.equal(contarRelatos(lerRelatosLocais("474", t0 + 2000), t0 + 2000).total, 0);
  const metodos = [];
  const banco = async (url, op) => {
    metodos.push(`${op.method} ${JSON.parse(op.body).tipo}`);
    return new Response(JSON.stringify({ ok: true, removido: op.method === "DELETE" }), { status: 200 });
  };
  await enviarRelato("474", "roubo_furto", banco, t0 + 3000);
  assert.deepEqual(await cancelarRelato("474", "roubo_furto", banco, t0 + 4000), { ok: true, origem: "servidor", descontado: true });
  assert.deepEqual(metodos, ["POST roubo_furto", "DELETE roubo_furto"]);
  assert.ok(!meusVotos("474", t0 + 5000).has("roubo_furto"));
});

import test from "node:test";
import assert from "node:assert/strict";
import { MAXIMO_POR_HORA, desfazerRelato, gravarRelato, lerRelatos } from "../../../functions/_lib/relatos.js";
import { codigoDoIp } from "../../../functions/_lib/codigo-ip.js";
import { d1Local } from "./d1-local.mjs";

const bancoFalso = () => d1Local("relatos.sql");
const post = (corpo, ip = "1.1.1.1", origem = "https://x.test") =>
  new Request("https://x.test/api/relatos-linha", { method: "POST", headers: { Origin: origem, "CF-Connecting-IP": ip }, body: JSON.stringify(corpo) });

test("grava, conta por tipo e expira em 1 hora; só guarda o hash do IP", async () => {
  const RELATOS = bancoFalso();
  const t0 = 1_000_000_000_000;
  assert.equal((await gravarRelato({ request: post({ linha: "474", tipo: "lotado" }), env: { RELATOS }, agoraMs: t0 })).status, 200);
  assert.equal((await gravarRelato({ request: post({ linha: "474", tipo: "nao_passou" }, "2.2.2.2"), env: { RELATOS }, agoraMs: t0 + 1000 })).status, 200);
  const guardado = [...RELATOS.todos("SELECT * FROM relatos"), ...RELATOS.todos("SELECT * FROM relatos_tentativas")];
  assert.equal(guardado[0].ip_hash.length, 16);
  assert.ok(!JSON.stringify(guardado).includes("1.1.1.1"));
  const ler = async (ms) => (await lerRelatos({ request: new Request("https://x.test/api/relatos-linha?linha=474"), env: { RELATOS }, agoraMs: ms })).json();
  assert.deepEqual(await ler(t0 + 5000), { situacao: "ok", total: 2, porTipo: { lotado: 1, nao_passou: 1 } });
  assert.equal((await ler(t0 + 3_700_000)).total, 0, "passou de 1 hora");
});
test("recusa tipo inválido, origem de fora, corpo grande e excesso por pessoa; sem banco responde 503", async () => {
  const RELATOS = bancoFalso();
  assert.equal((await gravarRelato({ request: post({ linha: "474", tipo: "xx" }), env: { RELATOS } })).status, 400);
  assert.equal((await gravarRelato({ request: post({ linha: "474", tipo: "lotado" }, "1.1.1.1", "https://outro.test"), env: { RELATOS } })).status, 403);
  assert.equal((await gravarRelato({ request: new Request("https://x.test/api/relatos-linha", { method: "POST", headers: { Origin: "https://x.test" }, body: "x".repeat(600) }), env: { RELATOS } })).status, 413);
  assert.equal((await gravarRelato({ request: post({ linha: "474", tipo: "lotado" }), env: {} })).status, 503);
  const tipos = ["tudo_certo", "lotado", "transito", "nao_passou", "desvio", "acidente", "veiculo"];
  let ultimo = 200;
  for (let i = 0; i < MAXIMO_POR_HORA + 1; i++) ultimo = (await gravarRelato({ request: post({ linha: String(100 + i), tipo: tipos[i % 7] }), env: { RELATOS }, agoraMs: 5 })).status;
  assert.equal(ultimo, 429);
  assert.equal((await lerRelatos({ request: new Request("https://x.test/api/relatos-linha?linha=474"), env: {} })).status, 503);
  assert.equal((await lerRelatos({ request: new Request("https://x.test/api/relatos-linha?linha=%24%24"), env: { RELATOS } })).status, 400);
});
test("código do IP: HMAC que depende do dia, da rota e do segredo; sem segredo em produção não existe", async () => {
  const pedido = (url) => new Request(url, { headers: { "CF-Connecting-IP": "1.1.1.1" } });
  const codigo = (extra = {}) => codigoDoIp({ request: pedido("https://noponto.rio/api/x"), env: { IP_HASH_SECRET: "a" }, nome: "relato", agoraMs: 0, ...extra });
  const base = await codigo();
  assert.match(base, /^[0-9a-f]{16}$/);
  assert.equal(await codigo(), base, "mesmo IP, dia, rota e segredo: mesmo código");
  assert.notEqual(await codigo({ agoraMs: 86_400_000 }), base);
  assert.notEqual(await codigo({ nome: "denuncia" }), base);
  assert.notEqual(await codigo({ env: { IP_HASH_SECRET: "b" } }), base);
  for (const env of [undefined, {}, { IP_HASH_SECRET: "  " }]) assert.equal(await codigo({ env }), null);
  assert.equal(await codigo({ env: {}, request: pedido("https://previa.painel.pages.dev/api/x") }), null, "prévia conta como produção");
  for (const local of ["http://localhost:8788/", "http://127.0.0.1:8788/", "http://[::1]/", "https://x.test/"]) assert.match(await codigo({ env: {}, request: pedido(local) }), /^[0-9a-f]{16}$/);
});

test("sem IP_HASH_SECRET em produção, relatos respondem 503 e nada é gravado; com ele, gravam", async () => {
  const RELATOS = bancoFalso();
  const pedido = (method) => new Request("https://noponto.rio/api/relatos-linha", { method, headers: { Origin: "https://noponto.rio", "CF-Connecting-IP": "1.1.1.1" }, body: JSON.stringify({ linha: "474", tipo: "lotado" }) });
  assert.equal((await gravarRelato({ request: pedido("POST"), env: { RELATOS } })).status, 503);
  assert.equal((await desfazerRelato({ request: pedido("DELETE"), env: { RELATOS } })).status, 503);
  assert.equal(RELATOS.todos("SELECT * FROM relatos").length + RELATOS.todos("SELECT * FROM relatos_tentativas").length, 0);
  assert.equal((await gravarRelato({ request: pedido("POST"), env: { RELATOS, IP_HASH_SECRET: "s" } })).status, 200);
});

// ---- polimento da Rodada C (19/12/2026): um voto por pessoa e por tipo na janela do relato -------------------------------
test("a mesma pessoa tocando várias vezes no mesmo tipo soma 1 só durante a janela (1 hora)", async () => {
  const RELATOS = bancoFalso();
  const t0 = 1_000_000_000_000;
  const respostas = [];
  for (let i = 0; i < 5; i++) respostas.push(await (await gravarRelato({ request: post({ linha: "474", tipo: "lotado" }), env: { RELATOS }, agoraMs: t0 + i * 600_000 })).json());
  assert.deepEqual(respostas.map((r) => r.repetido), [false, true, true, true, true], "até 40 min depois ainda conta como repetido");
  // Outra pessoa e outro tipo continuam somando.
  await gravarRelato({ request: post({ linha: "474", tipo: "lotado" }, "9.9.9.9"), env: { RELATOS }, agoraMs: t0 + 1000 });
  await gravarRelato({ request: post({ linha: "474", tipo: "nao_passou" }), env: { RELATOS }, agoraMs: t0 + 2000 });
  const lido = await (await lerRelatos({ request: new Request("https://x.test/api/relatos-linha?linha=474"), env: { RELATOS }, agoraMs: t0 + 2_500_000 })).json();
  assert.deepEqual(lido.porTipo, { lotado: 2, nao_passou: 1 });
});

// ---- ajuste de 19/12/2026: DELETE desfaz o voto recente da mesma pessoa -----------------------------------------------
const apagar = (corpo, ip = "1.1.1.1", origem = "https://x.test") =>
  new Request("https://x.test/api/relatos-linha", { method: "DELETE", headers: { Origin: origem, "CF-Connecting-IP": ip }, body: JSON.stringify(corpo) });

test("desfazer: 1º toque soma +1, 2º toque tira o voto da mesma pessoa e a conta volta ao valor anterior", async () => {
  const RELATOS = bancoFalso();
  const historico = [];
  const HISTORICO = { prepare: (sql) => ({ bind: (...a) => ({ run: async () => historico.push({ sql, a }) }) }) };
  const t0 = 1_000_000_000_000;
  const ler = async (ms) => (await (await lerRelatos({ request: new Request("https://x.test/api/relatos-linha?linha=474"), env: { RELATOS }, agoraMs: ms })).json()).porTipo.lotado ?? 0;
  await gravarRelato({ request: post({ linha: "474", tipo: "lotado" }, "9.9.9.9"), env: { RELATOS }, agoraMs: t0 });
  assert.equal(await ler(t0 + 1), 1);
  await gravarRelato({ request: post({ linha: "474", tipo: "lotado" }), env: { RELATOS, HISTORICO }, agoraMs: t0 + 1000 });
  assert.equal(await ler(t0 + 1001), 2);
  const r = await (await desfazerRelato({ request: apagar({ linha: "474", tipo: "lotado" }), env: { RELATOS, HISTORICO }, agoraMs: t0 + 2000 })).json();
  assert.deepEqual(r, { ok: true, removido: true });
  assert.equal(await ler(t0 + 2001), 1, "o voto da outra pessoa fica");
  assert.match(historico.at(-1).sql, /total = total - 1 .* AND total > 0/);
  // Sem voto para desfazer: nada muda.
  assert.deepEqual(await (await desfazerRelato({ request: apagar({ linha: "474", tipo: "lotado" }), env: { RELATOS }, agoraMs: t0 + 3000 })).json(), { ok: true, removido: false });
  assert.equal(await ler(t0 + 3001), 1);
  // Mesmas recusas do POST.
  assert.equal((await desfazerRelato({ request: apagar({ linha: "474", tipo: "lotado" }, "1.1.1.1", "https://outro.test"), env: { RELATOS } })).status, 403);
  assert.equal((await desfazerRelato({ request: apagar({ linha: "474", tipo: "xx" }), env: { RELATOS } })).status, 400);
  assert.equal((await desfazerRelato({ request: apagar({ linha: "474", tipo: "lotado" }), env: {} })).status, 503);
});

// ---- 24/12/2026: apagar um relato não devolve a vez no limite por hora -------------------------------------------------
test("criar e apagar em sequência não fura o limite: 50 rodadas, só 10 envios aceitos", async () => {
  const RELATOS = bancoFalso();
  const historico = [];
  const HISTORICO = { prepare: () => ({ bind: (...a) => ({ run: async () => historico.push(a) }) }) };
  const t0 = 1_000_000_000_000;
  let aceitos = 0;
  let barrados = 0;
  for (let i = 0; i < 50; i++) {
    const r = await gravarRelato({ request: post({ linha: "474", tipo: "lotado" }), env: { RELATOS, HISTORICO }, agoraMs: t0 + i * 1000 });
    if (r.status === 200) aceitos++;
    if (r.status === 429) {
      barrados++;
      assert.ok(Number(r.headers.get("Retry-After")) > 0);
    }
    await desfazerRelato({ request: apagar({ linha: "474", tipo: "lotado" }), env: { RELATOS, HISTORICO }, agoraMs: t0 + i * 1000 + 500 });
  }
  assert.deepEqual({ aceitos, barrados }, { aceitos: MAXIMO_POR_HORA, barrados: 50 - MAXIMO_POR_HORA });
  assert.equal(historico.length, 2 * MAXIMO_POR_HORA, "a soma do dia também para de receber gravação");
  assert.equal(RELATOS.todos("SELECT * FROM relatos_tentativas").length, 2 * MAXIMO_POR_HORA, "tentativa barrada não enche o banco");
  // Outra pessoa não é afetada; passada a hora, a primeira volta a poder avisar.
  assert.equal((await gravarRelato({ request: post({ linha: "474", tipo: "lotado" }, "2.2.2.2"), env: { RELATOS }, agoraMs: t0 + 60_000 })).status, 200);
  assert.equal((await gravarRelato({ request: post({ linha: "474", tipo: "lotado" }), env: { RELATOS }, agoraMs: t0 + 3_700_000 })).status, 200);
});
test("pedidos ao mesmo tempo também respeitam o limite, e desfazer sem ter votado gasta a vez de desfazer", async () => {
  const RELATOS = bancoFalso();
  const t0 = 1_000_000_000_000;
  const r = await Promise.all(Array.from({ length: 30 }, (_, i) => gravarRelato({ request: post({ linha: String(100 + i), tipo: "lotado" }), env: { RELATOS }, agoraMs: t0 })));
  assert.equal(r.filter((x) => x.status === 200).length, MAXIMO_POR_HORA);
  const d = [];
  for (let i = 0; i < 12; i++) d.push((await desfazerRelato({ request: apagar({ linha: "999", tipo: "lotado" }), env: { RELATOS }, agoraMs: t0 })).status);
  assert.deepEqual(d, [...Array(MAXIMO_POR_HORA).fill(200), 429, 429]);
});

import test from "node:test";
import assert from "node:assert/strict";
import { MAXIMO_POR_HORA, desfazerRelato, gravarRelato, hashDoIp, lerRelatos } from "../../../functions/_lib/relatos.js";

// Banco D1 de mentira: guarda as linhas em memória e entende só as consultas usadas pela API.
function bancoFalso() {
  const linhas = [];
  let proximoId = 1;
  const prepara = (sql) => ({
    bind: (...a) => ({
      run: async () => {
        if (sql.startsWith("DELETE FROM relatos WHERE id")) {
          const i = linhas.findIndex((l) => l.id === a[0]);
          if (i >= 0) linhas.splice(i, 1);
        } else if (sql.startsWith("DELETE")) {
          for (let i = linhas.length - 1; i >= 0; i--) if (linhas[i].criado_em < a[0]) linhas.splice(i, 1);
        } else if (sql.startsWith("INSERT")) linhas.push({ id: proximoId++, linha: a[0], tipo: a[1], criado_em: a[2], ip_hash: a[3] });
      },
      all: async () => {
        const r = {};
        for (const l of linhas) if (l.linha === a[0] && l.criado_em >= a[1]) r[l.tipo] = (r[l.tipo] ?? 0) + 1;
        return { results: Object.entries(r).map(([tipo, n]) => ({ tipo, n })) };
      },
      first: async () => {
        if (sql.includes("COUNT")) return { n: linhas.filter((l) => l.ip_hash === a[0]).length };
        if (sql.includes("ORDER BY")) {
          const meus = linhas.filter((l) => l.ip_hash === a[0] && l.linha === a[1] && l.tipo === a[2] && l.criado_em >= a[3]).sort((x, y) => y.criado_em - x.criado_em);
          return meus[0] ? { id: meus[0].id, criado_em: meus[0].criado_em } : null;
        }
        return linhas.find((l) => l.ip_hash === a[0] && l.linha === a[1] && l.tipo === a[2] && l.criado_em >= a[3]) ? { x: 1 } : null;
      },
    }),
  });
  return { prepare: prepara, linhas };
}
const post = (corpo, ip = "1.1.1.1", origem = "https://x.test") =>
  new Request("https://x.test/api/relatos-linha", { method: "POST", headers: { Origin: origem, "CF-Connecting-IP": ip }, body: JSON.stringify(corpo) });

test("grava, conta por tipo e expira em 1 hora; só guarda o hash do IP", async () => {
  const RELATOS = bancoFalso();
  const t0 = 1_000_000_000_000;
  assert.equal((await gravarRelato({ request: post({ linha: "474", tipo: "lotado" }), env: { RELATOS }, agoraMs: t0 })).status, 200);
  assert.equal((await gravarRelato({ request: post({ linha: "474", tipo: "nao_passou" }, "2.2.2.2"), env: { RELATOS }, agoraMs: t0 + 1000 })).status, 200);
  assert.equal(RELATOS.linhas[0].ip_hash.length, 16);
  assert.ok(!JSON.stringify(RELATOS.linhas).includes("1.1.1.1"));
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
test("o hash muda por dia (sal diário)", async () => {
  assert.notEqual(await hashDoIp("1.1.1.1", 0), await hashDoIp("1.1.1.1", 86_400_000 * 2));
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

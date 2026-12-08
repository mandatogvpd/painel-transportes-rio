// Testes da gravação no Google Sheets por conta de serviço e do Turnstile. Tudo fictício: a chave é gerada
// na hora e o "Google" é um fetch falso. Rodar: npm --prefix site run testar
import assert from "node:assert/strict";
import { test } from "node:test";

import { receberContato } from "../../../functions/api/contato.js";
import { COLUNAS, criarJwt, esquecerToken, gravarNaPlanilha } from "../../../functions/_lib/google-sheets.js";
import { conferirTurnstile } from "../../../functions/_lib/turnstile.js";

async function chaveFalsa() {
  const par = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  );
  const der = Buffer.from(await crypto.subtle.exportKey("pkcs8", par.privateKey)).toString("base64");
  return { par, pem: `-----BEGIN PRIVATE KEY-----\n${der.match(/.{1,64}/g).join("\n")}\n-----END PRIVATE KEY-----\n` };
}

/** Google falso: guarda as chamadas; `telefones` é o que já está na coluna C da aba. */
function googleFalso(telefones = []) {
  const chamadas = [];
  const buscar = async (url, opcoes = {}) => {
    chamadas.push({ url: String(url), opcoes });
    const u = String(url);
    if (u.includes("oauth2.googleapis.com")) return Response.json({ access_token: "tok", expires_in: 3600 });
    if (u.includes(":append")) return Response.json({});
    return Response.json({ values: telefones.map((t) => [t]) });
  };
  return { buscar, chamadas };
}

const CADASTRO = {
  criado_em: "2026-12-08T15:00:00.000Z",
  nome: "Maria Teste",
  telefone: "5521999990000",
  email: null,
  origem: "card_acompanhe",
  linha: "369",
  consentimento_versao: "v-teste",
};

test("JWT da conta de serviço: RS256 com a chave e os dados certos", async () => {
  const { par, pem } = await chaveFalsa();
  const jwt = await criarJwt({ email: "robo@projeto.iam.gserviceaccount.com", chave: pem.replace(/\n/g, "\n") }, 1_000_000_000);
  const [c, d, a] = jwt.split(".");
  const dados = JSON.parse(Buffer.from(d, "base64url"));
  assert.equal(JSON.parse(Buffer.from(c, "base64url")).alg, "RS256");
  assert.equal(dados.iss, "robo@projeto.iam.gserviceaccount.com");
  assert.equal(dados.scope, "https://www.googleapis.com/auth/spreadsheets");
  assert.equal(dados.exp - dados.iat, 3600);
  assert.ok(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", par.publicKey, Buffer.from(a, "base64url"), new TextEncoder().encode(`${c}.${d}`)));
});

test("planilha: aba vazia recebe cabeçalho + linha, como texto (RAW)", async () => {
  esquecerToken();
  const { pem } = await chaveFalsa();
  const g = googleFalso([]);
  const env = { GOOGLE_SA_EMAIL: "robo@x.iam.gserviceaccount.com", GOOGLE_SA_CHAVE: pem, SHEETS_ID: "abc123" };
  const r = await gravarNaPlanilha(env, CADASTRO, g.buscar);
  assert.equal(r.repetido, false);
  const anexar = g.chamadas.find((x) => x.url.includes(":append"));
  assert.match(anexar.url, /valueInputOption=RAW/);
  assert.equal(anexar.opcoes.headers.Authorization, "Bearer tok");
  const { values } = JSON.parse(anexar.opcoes.body);
  assert.deepEqual(values[0], COLUNAS);
  assert.equal(values[1][1], "Maria Teste");
  assert.equal(values[1][2], "5521999990000");
  assert.match(values[1][0], /^08\/12\/2026 12:00:00$/); // 15h UTC = 12h em Brasília
});

test("planilha: telefone repetido não grava de novo; token é reaproveitado", async () => {
  const { pem } = await chaveFalsa();
  const env = { GOOGLE_SA_EMAIL: "robo@x.iam.gserviceaccount.com", GOOGLE_SA_CHAVE: pem, SHEETS_ID: "abc123" };
  const g = googleFalso(["Telefone", "5521999990000"]);
  esquecerToken();
  assert.equal((await gravarNaPlanilha(env, CADASTRO, g.buscar)).repetido, true);
  assert.equal((await gravarNaPlanilha(env, CADASTRO, g.buscar)).repetido, true);
  assert.equal(g.chamadas.filter((x) => x.url.includes(":append")).length, 0);
  assert.equal(g.chamadas.filter((x) => x.url.includes("oauth2")).length, 1);
});

test("planilha: erro do Google vira exceção", async () => {
  esquecerToken();
  const { pem } = await chaveFalsa();
  const env = { GOOGLE_SA_EMAIL: "robo@x.iam.gserviceaccount.com", GOOGLE_SA_CHAVE: pem, SHEETS_ID: "abc123" };
  const buscar = async (u) => (String(u).includes("oauth2") ? Response.json({ access_token: "t" }) : new Response("{}", { status: 403 }));
  await assert.rejects(gravarNaPlanilha(env, CADASTRO, buscar), /403/);
});

test("Turnstile: aceita só sucesso confirmado para o mesmo site", async () => {
  const ok = async () => Response.json({ success: true, hostname: "exemplo.test" });
  const dados = { segredo: "s", token: "t", host: "exemplo.test" };
  assert.equal(await conferirTurnstile(dados, ok), true);
  assert.equal(await conferirTurnstile({ ...dados, token: "" }, ok), false);
  assert.equal(await conferirTurnstile({ ...dados, host: "outro.test" }, ok), false);
  assert.equal(await conferirTurnstile(dados, async () => Response.json({ success: false })), false);
  assert.equal(await conferirTurnstile(dados, async () => { throw new Error("rede"); }), false);
});

test("/api/contato com Turnstile e planilha: sem token válido nada é gravado; com token grava", async () => {
  esquecerToken();
  const { pem } = await chaveFalsa();
  const env = { GOOGLE_SA_EMAIL: "robo@x.iam.gserviceaccount.com", GOOGLE_SA_CHAVE: pem, SHEETS_ID: "abc", TURNSTILE_SECRET: "s" };
  let valido = false;
  const g = googleFalso([]);
  const buscar = async (url, o) =>
    String(url).includes("turnstile") ? Response.json({ success: valido, hostname: "exemplo.test" }) : g.buscar(url, o);
  const pedido = (extra) =>
    new Request("https://exemplo.test/api/contato", {
      method: "POST",
      headers: { Origin: "https://exemplo.test", "Content-Type": "application/json" },
      body: JSON.stringify({ nome: "Maria Teste", telefone: "(21) 99999-0000", consentimento: true, tempoMs: 5000, ...extra }),
    });
  const negado = await receberContato({ request: pedido({ turnstile: "ruim" }), env, buscar });
  assert.equal(negado.status, 403);
  assert.equal(g.chamadas.length, 0);
  valido = true;
  const aceito = await receberContato({ request: pedido({ turnstile: "bom" }), env, buscar });
  assert.equal(aceito.status, 200);
  assert.ok(g.chamadas.some((x) => x.url.includes(":append")));
});

test("limite por IP: 8 tentativas por hora, depois 429; outro IP e a hora seguinte liberam", async () => {
  const { contarTentativa, MAXIMO_POR_JANELA, JANELA_SEGUNDOS } = await import("../../../functions/_lib/limite.js");
  const mapa = new Map();
  const cache = {
    match: async (r) => (mapa.has(r.url) ? new Response(mapa.get(r.url)) : undefined),
    put: async (r, resp) => void mapa.set(r.url, await resp.text()),
  };
  const t0 = Date.parse("2026-12-08T12:00:00Z");
  for (let i = 0; i < MAXIMO_POR_JANELA; i++) assert.equal((await contarTentativa("1.2.3.4", { cache, agoraMs: t0 + i * 1000 })).liberado, true);
  const bloqueado = await contarTentativa("1.2.3.4", { cache, agoraMs: t0 + 60_000 });
  assert.equal(bloqueado.liberado, false);
  assert.ok(bloqueado.esperar > 3000 && bloqueado.esperar <= JANELA_SEGUNDOS);
  assert.equal((await contarTentativa("5.6.7.8", { cache, agoraMs: t0 + 60_000 })).liberado, true);
  assert.equal((await contarTentativa("1.2.3.4", { cache, agoraMs: t0 + (JANELA_SEGUNDOS + 1) * 1000 })).liberado, true);
  assert.ok([...mapa.keys()].every((k) => !k.includes("1.2.3.4"))); // o IP não é guardado
  assert.equal((await contarTentativa(null, { cache })).liberado, true);
});

test("/api/contato devolve 429 com Retry-After quando o IP estourou o limite", async () => {
  const { MAXIMO_POR_JANELA } = await import("../../../functions/_lib/limite.js");
  const mapa = new Map();
  const cache = {
    match: async (r) => (mapa.has(r.url) ? new Response(mapa.get(r.url)) : undefined),
    put: async (r, resp) => void mapa.set(r.url, await resp.text()),
  };
  const pedido = () =>
    new Request("https://exemplo.test/api/contato", {
      method: "POST",
      headers: { Origin: "https://exemplo.test", "CF-Connecting-IP": "9.9.9.9" },
      body: "{}",
    });
  for (let i = 0; i < MAXIMO_POR_JANELA; i++) assert.equal((await receberContato({ request: pedido(), env: {}, cache })).status, 400);
  const r = await receberContato({ request: pedido(), env: {}, cache });
  assert.equal(r.status, 429);
  assert.ok(Number(r.headers.get("Retry-After")) > 0);
});

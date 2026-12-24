// Base do Feed de Denúncias (polimento da Rodada C, 19/12/2026): máscara do nome, validação e o que o feed pode mostrar.
import test from "node:test";
import assert from "node:assert/strict";
import { EXIBIR_FEED_DENUNCIAS, feedLigado, mascararNome, paraOFeed, validarDenuncia } from "../src/lib/denuncias-feed.js";
import { gravarDenuncia, lerFeed } from "../../functions/_lib/denuncias.js";
import { readFileSync } from "node:fs";

test("máscara do nome: só a inicial de cada palavra", () => {
  assert.equal(mascararNome("Maria Clara"), "M* C*");
  assert.equal(mascararNome("  joão   da silva "), "J* d* S*");
  assert.equal(mascararNome("Ângela"), "Â*");
  assert.equal(mascararNome(""), "Anônimo");
  assert.equal(mascararNome(null), "Anônimo");
  assert.equal(mascararNome("123 !!"), "Anônimo");
  assert.doesNotMatch(mascararNome("Maria Clara"), /ar|la/);
});

test("flag desligada por padrão; só \"1\" ou \"true\" ligam", () => {
  assert.equal(EXIBIR_FEED_DENUNCIAS, false);
  assert.equal(feedLigado("1"), true);
  assert.equal(feedLigado("true"), true);
  for (const v of [undefined, "", "0", "false", "sim"]) assert.equal(feedLigado(v), false);
});

const base = { linha: "474", texto: "O ônibus passou direto pelo ponto lotado às 7h.", consentePublicar: true };

test("validação: denúncia boa vira pendente com nome mascarado", () => {
  const r = validarDenuncia({ ...base, nome: "Maria Clara" });
  assert.equal(r.ok, true);
  assert.equal(r.valor.status, "pendente");
  assert.equal(r.valor.nome_exibicao, "M* C*");
  assert.equal(r.valor.nome_original, "Maria Clara");
  assert.equal(r.valor.autoriza_contato, 0);
  assert.equal(r.valor.contato, "");
});

test("validação: consentimento obrigatório, texto curto, contato dentro do texto e autorização sem contato", () => {
  assert.deepEqual(validarDenuncia({ ...base, consentePublicar: false }).erros, ["consentimento"]);
  assert.deepEqual(validarDenuncia({ ...base, texto: "ruim" }).erros, ["texto_curto"]);
  assert.ok(validarDenuncia({ ...base, texto: "me liga no 21 99999-0000 que eu conto" }).erros.includes("contato_no_texto"));
  assert.ok(validarDenuncia({ ...base, texto: "escreve pra fulano@example.com que eu conto" }).erros.includes("contato_no_texto"));
  assert.deepEqual(validarDenuncia({ ...base, autorizaContato: true }).erros, ["contato"]);
  const ok = validarDenuncia({ ...base, autorizaContato: true, contato: "fulano@example.com" });
  assert.equal(ok.valor.autoriza_contato, 1);
  assert.deepEqual(validarDenuncia({ ...base, linha: "$$" }, { linhaValida: (l) => /^\w+$/.test(l) }).erros, ["linha"]);
});

test("validação da mídia: só chave do R2 de tipo e tamanho aceitos", () => {
  assert.equal(validarDenuncia({ ...base, midia: { chave: "denuncias/abc12345.jpg", tipo: "image/jpeg", bytes: 1000 } }).ok, true);
  assert.deepEqual(validarDenuncia({ ...base, midia: { chave: "../x.exe", tipo: "image/jpeg", bytes: 1 } }).erros, ["midia_chave"]);
  assert.deepEqual(validarDenuncia({ ...base, midia: { chave: "denuncias/abc12345.jpg", tipo: "application/pdf", bytes: 1 } }).erros, ["midia_tipo"]);
  assert.deepEqual(validarDenuncia({ ...base, midia: { chave: "denuncias/abc12345.mp4", tipo: "video/mp4", bytes: 99e6 } }).erros, ["midia_tamanho"]);
});

test("o feed só mostra aprovadas, sem nome original nem contato", () => {
  const reg = { id: 1, linha: "474", ponto: "", nome_original: "Maria Clara", nome_exibicao: "M* C*", contato: "21999990000", texto: "x", status: "aprovada", criado_em: 5 };
  const f = paraOFeed(reg);
  assert.equal(f.nome, "M* C*");
  assert.ok(!JSON.stringify(f).includes("Maria") && !JSON.stringify(f).includes("2199999"));
  assert.equal(paraOFeed({ ...reg, status: "pendente" }), null);
  assert.equal(paraOFeed({ ...reg, status: "rejeitada" }), null);
});

test("API desligada responde 404 sem tocar no banco; ligada sem banco responde 503", async () => {
  const req = new Request("https://x.test/api/denuncias?linha=474");
  assert.equal((await lerFeed({ request: req, env: {} })).status, 404);
  const post = new Request("https://x.test/api/denuncias", { method: "POST", headers: { Origin: "https://x.test" }, body: JSON.stringify(base) });
  assert.equal((await gravarDenuncia({ request: post, env: { EXIBIR_FEED_DENUNCIAS: "0" } })).status, 404);
  assert.equal((await lerFeed({ request: req, env: { EXIBIR_FEED_DENUNCIAS: "1" } })).status, 503);
});

test("API ligada grava como pendente, nunca como aprovada", async () => {
  const gravados = [];
  const DENUNCIAS = { prepare: (sql) => ({ bind: (...a) => ({ run: async () => gravados.push({ sql, a }) }) }) };
  const post = new Request("https://x.test/api/denuncias", { method: "POST", headers: { Origin: "https://x.test", "CF-Connecting-IP": "1.1.1.1" }, body: JSON.stringify({ ...base, nome: "Maria Clara", status: "aprovada" }) });
  const r = await gravarDenuncia({ request: post, env: { EXIBIR_FEED_DENUNCIAS: "1", DENUNCIAS } });
  assert.deepEqual(await r.json(), { ok: true, status: "pendente" });
  assert.match(gravados[0].sql, /'pendente'/);
  assert.ok(gravados[0].a.includes("M* C*"));
  assert.ok(!gravados[0].a.includes("1.1.1.1"));
});

test("sem IP_HASH_SECRET em produção, a denúncia é recusada (503) e nada é gravado; com ele, grava", async () => {
  const gravados = [];
  const DENUNCIAS = { prepare: () => ({ bind: (...a) => ({ run: async () => gravados.push(a) }) }) };
  const post = () => new Request("https://noponto.rio/api/denuncias", { method: "POST", headers: { Origin: "https://noponto.rio", "CF-Connecting-IP": "1.1.1.1" }, body: JSON.stringify(base) });
  assert.equal((await gravarDenuncia({ request: post(), env: { EXIBIR_FEED_DENUNCIAS: "1", DENUNCIAS } })).status, 503);
  assert.equal(gravados.length, 0);
  assert.equal((await gravarDenuncia({ request: post(), env: { EXIBIR_FEED_DENUNCIAS: "1", DENUNCIAS, IP_HASH_SECRET: "s" } })).status, 200);
  assert.equal(gravados.length, 1);
});

test("migration: status com só pendente/aprovada/rejeitada, consentimento obrigatório e sem coluna de IP", () => {
  const sql = readFileSync(new URL("../../infra/denuncias.sql", import.meta.url), "utf8");
  assert.match(sql, /CHECK \(status IN \('pendente', 'aprovada', 'rejeitada'\)\)/);
  assert.match(sql, /DEFAULT 'pendente'/);
  assert.match(sql, /CHECK \(consente_publicar = 1\)/);
  assert.doesNotMatch(sql, /\bip_hash\b|\bcpf\b|\bcartao\b/i);
});

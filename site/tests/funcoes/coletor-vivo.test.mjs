// Etapa 3 da fluidez (18/12/2026): coletor contínuo do mapa ao vivo (Durable Object) e o /api/vivo lendo dele, com o fluxo
// antigo como reserva. Feeds e veículos fictícios. Rodar: npm --prefix site run testar
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { INTERVALO_MS, cicloDoColetor, prepararParaOMapa, retratoServivel } from "../../../functions/_lib/coletor-vivo.js";
import { responderDoColetor } from "../../../functions/_lib/vivo-do.js";
import { ColetorVivo } from "../../../coletor-vivo/src/index.js";

// --- feed GTFS-RT mínimo (o mesmo formato de tests/funcoes/vivo.test.mjs) ---------------------------
function varint(n) {
  const bytes = [];
  let r = n;
  while (r >= 128) {
    bytes.push((r % 128) | 0x80);
    r = Math.floor(r / 128);
  }
  bytes.push(r);
  return bytes;
}
const tag = (campo, tipo) => varint(campo * 8 + tipo);
const texto = (campo, s) => {
  const b = [...new TextEncoder().encode(s)];
  return [...tag(campo, 2), ...varint(b.length), ...b];
};
const mensagem = (campo, bytes) => [...tag(campo, 2), ...varint(bytes.length), ...bytes];
const numero = (campo, n) => [...tag(campo, 0), ...varint(n)];
const flutuante = (campo, x) => {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setFloat32(0, x, true);
  return [...tag(campo, 5), ...b];
};

const AGORA = Date.parse("2026-12-18T20:00:00Z");
const ROTAS = { O0636AAA0A: "636" };
const URL_ONIBUS = "https://dados.mobilidade.rio/gtfs/realtime/onibus/vehicle-positions";

function veiculo({ ordem, lat, lon, ts }) {
  const viagem = [...texto(1, "viagem-secreta"), ...texto(5, "O0636AAA0A"), ...numero(6, 0)];
  const posicao = [...flutuante(1, lat), ...flutuante(2, lon), ...flutuante(3, 90)];
  const descritor = [...texto(1, ordem), ...texto(3, "ABC1D23")];
  const vp = [...mensagem(1, viagem), ...mensagem(2, posicao), ...numero(5, ts), ...mensagem(8, descritor)];
  return mensagem(2, [...texto(1, "id"), ...mensagem(4, vp)]);
}
function feed(veiculos, agoraMs) {
  const cabecalho = [...texto(1, "2.0"), ...numero(2, 0), ...numero(3, Math.floor(agoraMs / 1000) - 5)];
  return new Uint8Array([...mensagem(1, cabecalho), ...veiculos.flat()]);
}
/** n ônibus fictícios em fila, deslocados `passo` graus para leste (0,001° ≈ 100 m). */
const frota = (n, agoraMs, passo = 0) =>
  feed(Array.from({ length: n }, (_, i) => veiculo({ ordem: `B${i}`, lat: -22.9 - i * 0.01, lon: -43.2 + passo, ts: Math.floor(agoraMs / 1000) - 10 })), agoraMs);

/** Busca falsa: só o feed de ônibus responde (BRT e VLT fora); `null` = Prefeitura fora do ar. */
const buscaDe = (bytes) => async (url) => {
  if (url === URL_ONIBUS && bytes) return new Response(bytes, { status: 200 });
  return new Response("erro", { status: 500 });
};

// --- ciclo puro ----------------------------------------------------------------------------------
test("ciclo: primeira leitura vira o retrato e o bom; a segunda já traz o 'ant' de quem andou", async () => {
  const r1 = await cicloDoColetor({ rotas: ROTAS, agoraMs: AGORA, buscar: buscaDe(frota(5, AGORA)) });
  assert.equal(r1.situacao, "ok");
  assert.equal(r1.servir.total, 5);
  assert.deepEqual(r1.servir.ant, []);
  const t2 = AGORA + INTERVALO_MS;
  const r2 = await cicloDoColetor({ rotas: ROTAS, agoraMs: t2, buscar: buscaDe(frota(5, t2, 0.002)), estado: r1.estado });
  assert.equal(r2.servir.ant.length, 5, "todo ônibus que andou ~200 m tem a posição anterior real");
  assert.deepEqual(r2.servir.colunas_ant, ["v", "lat", "lon", "idade"]);
  const json = JSON.stringify(r2.servir);
  assert.doesNotMatch(json, /ABC1D23|viagem-secreta/, "nem placa nem viagem");
});

test("ciclo: Prefeitura fora do ar serve o último bom; sem bom, nada (o /api/vivo cai no fluxo antigo)", async () => {
  const r1 = await cicloDoColetor({ rotas: ROTAS, agoraMs: AGORA, buscar: buscaDe(frota(5, AGORA)) });
  const r2 = await cicloDoColetor({ rotas: ROTAS, agoraMs: AGORA + 9000, buscar: buscaDe(null), estado: r1.estado });
  assert.equal(r2.situacao, "fonte_fora_do_ar");
  assert.equal(r2.servir.oscilou, true);
  assert.equal(r2.servir.retrato_de, r1.servir.gerado_em);
  const r3 = await cicloDoColetor({ rotas: ROTAS, agoraMs: AGORA, buscar: buscaDe(null) });
  assert.equal(r3.servir, null);
});

test("ciclo: queda abrupta do feed (menos de 40%) mantém o último bom", async () => {
  const r1 = await cicloDoColetor({ rotas: ROTAS, agoraMs: AGORA, buscar: buscaDe(frota(10, AGORA)) });
  const r2 = await cicloDoColetor({ rotas: ROTAS, agoraMs: AGORA + 9000, buscar: buscaDe(frota(2, AGORA + 9000)), estado: r1.estado });
  assert.equal(r2.situacao, "queda_anormal");
  assert.equal(r2.servir.total, 10);
  assert.equal(r2.servir.leitura_recusada, 2);
  assert.equal(r2.estado.bom.total, 10);
});

test("ciclo: sem a lista de rotas não consulta a Prefeitura", async () => {
  let consultou = false;
  const r = await cicloDoColetor({ rotas: null, agoraMs: AGORA, buscar: async () => { consultou = true; return new Response("", { status: 500 }); } });
  assert.equal(r.servir, null);
  assert.equal(consultou, false);
});

test("gancho da Etapa 4: hoje devolve o retrato sem mexer", () => {
  const corpo = { v: [[0, 0, -22.9, -43.2, 90, 10, "B0"]] };
  assert.equal(prepararParaOMapa(corpo), corpo);
});

test("retrato servível só até 60 s", () => {
  assert.equal(retratoServivel(AGORA - 59_000, AGORA), true);
  assert.equal(retratoServivel(AGORA - 61_000, AGORA), false);
  assert.equal(retratoServivel(Number.NaN, AGORA), false);
});

// --- Durable Object (estado e armazenamento falsos) ----------------------------------------------
function estadoFalso(inicial = {}) {
  const dados = new Map(Object.entries(inicial));
  let alarme = null;
  const gravacoes = [];
  return {
    gravacoes,
    get alarme() {
      return alarme;
    },
    pronto: null,
    blockConcurrencyWhile(fn) {
      this.pronto = fn();
      return this.pronto;
    },
    storage: {
      get: async (chaves) => new Map(chaves.filter((k) => dados.has(k)).map((k) => [k, dados.get(k)])),
      put: async (a, b) => {
        const obj = typeof a === "string" ? { [a]: b } : a;
        for (const [k, v] of Object.entries(obj)) dados.set(k, v);
        gravacoes.push(Object.keys(obj));
      },
      getAlarm: async () => alarme,
      setAlarm: async (t) => {
        alarme = t;
      },
    },
  };
}
const buscaComRotas = (bytes) => async (url) => {
  if (url.endsWith("/dados/vivo/rotas.json")) return new Response(JSON.stringify({ rotas: ROTAS }), { status: 200 });
  return buscaDe(bytes)(url);
};

test("Durable Object: antes do 1º ciclo responde 503; depois, o retrato pronto com a hora; marca o próximo alarme", async () => {
  let agora = AGORA;
  const st = estadoFalso();
  const objeto = new ColetorVivo(st, { SITE_URL: "https://exemplo.pages.dev" }, { agora: () => agora, buscar: buscaComRotas(frota(4, AGORA)) });
  await st.pronto;
  const antes = await objeto.fetch(new Request("https://coletor-vivo/retrato"));
  assert.equal(antes.status, 503);
  assert.ok(st.alarme, "o primeiro pedido marca o alarme");
  await objeto.alarm();
  assert.equal(st.alarme, AGORA + INTERVALO_MS);
  const r = await objeto.fetch(new Request("https://coletor-vivo/retrato"));
  assert.equal(r.status, 200);
  assert.equal(Number(r.headers.get("X-Vivo-Gerado-Em")), AGORA);
  assert.equal((await r.json()).total, 4);
  assert.ok(st.gravacoes.some((k) => k.includes("bom") && k.includes("memoria")), "estado guardado no armazenamento");
  agora = AGORA + 61_000; // ninguém renovou (alarmes parados): retrato velho não sai
  assert.equal((await objeto.fetch(new Request("https://coletor-vivo/retrato"))).status, 503);
});

test("Durable Object: alarme marca o próximo ciclo mesmo se a busca falhar", async () => {
  const st = estadoFalso();
  const objeto = new ColetorVivo(st, { SITE_URL: "https://exemplo.pages.dev" }, { agora: () => AGORA, buscar: async () => { throw new Error("rede"); } });
  await st.pronto;
  await objeto.alarm();
  assert.equal(st.alarme, AGORA + INTERVALO_MS);
});

test("Durable Object: reinício volta com o último bom e a memória guardados", async () => {
  const r1 = await cicloDoColetor({ rotas: ROTAS, agoraMs: AGORA, buscar: buscaDe(frota(3, AGORA)) });
  const st = estadoFalso({ bom: r1.estado.bom, memoria: r1.estado.memoria, rotas: ROTAS });
  const t = AGORA + 20_000;
  const objeto = new ColetorVivo(st, {}, { agora: () => t, buscar: buscaDe(frota(3, t, 0.002)) });
  await st.pronto;
  assert.equal((await objeto.fetch(new Request("https://coletor-vivo/retrato"))).status, 200, "serve o bom guardado na hora");
  await objeto.alarm();
  const corpo = await (await objeto.fetch(new Request("https://coletor-vivo/retrato"))).json();
  assert.equal(corpo.ant.length, 3, "o 'ant' sai preenchido logo no primeiro ciclo depois do reinício");
});

// --- /api/vivo lendo o coletor, com o fluxo antigo como reserva ----------------------------------
function cacheFalso() {
  const guardado = new Map();
  return { match: async (req) => guardado.get(req.url)?.clone(), put: async (req, resp) => void guardado.set(req.url, resp) };
}
function bindingFalso(resposta) {
  let chamadas = 0;
  return {
    get chamadas() {
      return chamadas;
    },
    idFromName: (nome) => `id:${nome}`,
    get: () => ({
      fetch: async () => {
        chamadas += 1;
        return typeof resposta === "function" ? resposta() : resposta.clone();
      },
    }),
  };
}
const pedido = new Request("https://mapa.exemplo/api/vivo");
const retratoDoObjeto = (geradoEm) => new Response(JSON.stringify({ total: 1, v: [], ant: [] }), { headers: { "X-Vivo-Gerado-Em": String(geradoEm) } });

test("/api/vivo sem binding: devolve null e segue o fluxo antigo", async () => {
  assert.equal(await responderDoColetor({ env: {}, request: pedido, cache: cacheFalso(), agoraMs: AGORA }), null);
  assert.equal(await responderDoColetor({ env: undefined, request: pedido, cache: cacheFalso(), agoraMs: AGORA }), null);
});

test("/api/vivo com binding: lê do objeto (DO) e a cópia da borda atende o pico (DO-HIT)", async () => {
  const cache = cacheFalso();
  const ns = bindingFalso(retratoDoObjeto(AGORA - 3000));
  const gravacoes = [];
  const r1 = await responderDoColetor({ env: { COLETOR_VIVO: ns }, request: pedido, cache, agoraMs: AGORA, esperar: (p) => gravacoes.push(p) });
  assert.equal(r1.status, 200);
  assert.equal(r1.headers.get("X-Vivo-Cache"), "DO");
  assert.equal(r1.headers.get("X-Vivo-Idade"), "3");
  assert.equal((await r1.json()).total, 1);
  await Promise.all(gravacoes);
  const r2 = await responderDoColetor({ env: { COLETOR_VIVO: ns }, request: pedido, cache, agoraMs: AGORA + 1000 });
  assert.equal(r2.headers.get("X-Vivo-Cache"), "DO-HIT");
  assert.equal(ns.chamadas, 1);
});

test("/api/vivo com binding: objeto sem retrato, com retrato velho, com erro ou lento cai no fluxo antigo", async () => {
  const caso = (resposta) => responderDoColetor({ env: { COLETOR_VIVO: bindingFalso(resposta) }, request: pedido, cache: cacheFalso(), agoraMs: AGORA });
  assert.equal(await caso(new Response("{}", { status: 503 })), null);
  assert.equal(await caso(retratoDoObjeto(AGORA - 120_000)), null);
  assert.equal(await caso(() => { throw new Error("objeto fora"); }), null);
  assert.equal(await caso(() => new Promise(() => {})), null, "mais de 1,5 s: desiste");
});

test("/api/vivo tenta o coletor antes do fluxo antigo", () => {
  const fonte = readFileSync(new URL("../../../functions/api/vivo.js", import.meta.url), "utf8");
  // Rodada C: as duas respostas passam pela amostra do histórico diário (amostrar), que devolve a própria resposta.
  assert.ok(fonte.indexOf("responderDoColetor(") < fonte.indexOf("await responderVivo("));
  assert.match(fonte, /if \(doColetor\) return amostrar\(context, doColetor\);/);
});

test("wrangler.toml do coletor: Durable Object em SQLite, sem endereço público e com o cron de segurança", () => {
  const toml = readFileSync(new URL("../../../coletor-vivo/wrangler.toml", import.meta.url), "utf8");
  assert.match(toml, /class_name = "ColetorVivo"/);
  assert.match(toml, /new_sqlite_classes = \["ColetorVivo"\]/);
  assert.match(toml, /workers_dev = false/);
  assert.match(toml, /crons = \["\* \* \* \* \*"\]/);
  assert.doesNotMatch(toml, /token|secret|senha/i);
});

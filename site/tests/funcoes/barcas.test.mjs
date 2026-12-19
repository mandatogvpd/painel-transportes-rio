// Testes de /api/barcas (functions/_lib/barcas.js) e da camada das Barcas no mapa (src/lib/mapa-barcas.js).
// Dados FICTÍCIOS (nomes e MMSI inventados). Rodar: npm --prefix site run testar
import assert from "node:assert/strict";
import { test } from "node:test";

import { AVISO_AIS, RESUMO_CHAVE, SINAL_VELHO_S, normalizarBarcas, responderBarcas } from "../../../functions/_lib/barcas.js";
import { barcasGeoJson, cartaoDaBarca, textoIdade } from "../../src/lib/mapa-barcas.js";

const AGORA = Date.parse("2026-12-18T15:00:00Z");
const ha = (s) => new Date(AGORA - s * 1000).toISOString();
const barca = (extra = {}) => ({ mmsi: 999000001, nome: "EMBARCACAO TESTE", lat: -22.9, lon: -43.15, rumo: 95, velocidade_nos: 11.24, visto_em: ha(30), ...extra });

test("sem as variáveis do Upstash: desligada, sem barca e sem consultar nada", async () => {
  let consultas = 0;
  const r = await responderBarcas({ env: {}, buscar: async () => (consultas++, new Response("{}")), agoraMs: AGORA });
  const corpo = await r.json();
  assert.equal(r.status, 200);
  assert.equal(corpo.ativo, false);
  assert.deepEqual(corpo.barcas, []);
  assert.equal(corpo.aviso, AVISO_AIS);
  assert.equal(consultas, 0);
  assert.equal(r.headers.get("X-Barcas"), "desligado");
});

test("com as variáveis: lê o resumo com o token SOMENTE LEITURA e normaliza", async () => {
  let pedido = null;
  const resumo = { gerado_em: ha(5), barcas: [barca({ rota: { de: "Praça XV", para: "Praça Arariboia", confiavel: true } })] };
  const buscar = async (url, opcoes) => {
    pedido = { url, auth: opcoes.headers.Authorization };
    return new Response(JSON.stringify({ result: JSON.stringify(resumo) }), { status: 200 });
  };
  const env = { UPSTASH_REDIS_REST_URL: "https://exemplo.upstash.io/", UPSTASH_REDIS_REST_READ_ONLY_TOKEN: "token-ficticio-leitura" };
  const r = await responderBarcas({ env, buscar, agoraMs: AGORA });
  const corpo = await r.json();
  assert.equal(pedido.url, `https://exemplo.upstash.io/get/${encodeURIComponent(RESUMO_CHAVE)}`);
  assert.equal(pedido.auth, "Bearer token-ficticio-leitura");
  assert.equal(corpo.ativo, true);
  assert.equal(corpo.fonte, "AIS");
  assert.equal(corpo.barcas.length, 1);
  assert.deepEqual(corpo.barcas[0].rota, { de: "Praça XV", para: "Praça Arariboia" });
  assert.equal(corpo.barcas[0].velocidade_nos, 11.2);
  assert.equal("mmsi" in corpo.barcas[0], false, "o mapa não precisa do MMSI");
  assert.match(r.headers.get("Cache-Control"), /s-maxage=15/);
});

test("Upstash fora do ar ou resumo quebrado: desligada (nunca posição inventada)", async () => {
  const env = { UPSTASH_REDIS_REST_URL: "https://exemplo.upstash.io", UPSTASH_REDIS_REST_READ_ONLY_TOKEN: "t" };
  for (const buscar of [async () => new Response("erro", { status: 503 }), async () => new Response(JSON.stringify({ result: "{quebrado" })), async () => { throw new Error("rede"); }]) {
    const corpo = await (await responderBarcas({ env, buscar, agoraMs: AGORA })).json();
    assert.equal(corpo.ativo, false);
    assert.deepEqual(corpo.barcas, []);
  }
  // chave ainda não gravada pelo coletor: result null -> ligada, mas sem barca
  const vazia = await (await responderBarcas({ env, buscar: async () => new Response(JSON.stringify({ result: null })), agoraMs: AGORA })).json();
  assert.equal(vazia.ativo, true);
  assert.deepEqual(vazia.barcas, []);
});

test("normalização: descarta sem posição, fora da baía, sem hora e sinal velho; marca silenciosa acima de 2 min", () => {
  const r = normalizarBarcas(
    {
      barcas: [
        barca({ nome: "OK" }),
        barca({ nome: "SEM POSICAO", lat: null }),
        barca({ nome: "FORA DA BAIA", lat: -23.5, lon: -45 }),
        barca({ nome: "SEM HORA", visto_em: "ontem" }),
        barca({ nome: "VELHA", visto_em: ha(SINAL_VELHO_S + 1) }),
        barca({ nome: "SILENCIOSA", visto_em: ha(300) }),
      ],
    },
    AGORA,
  );
  assert.deepEqual(r.barcas.map((b) => b.nome), ["OK", "SILENCIOSA"]);
  assert.equal(r.barcas[0].silenciosa, false);
  assert.equal(r.barcas[1].silenciosa, true);
  assert.equal(r.barcas[1].idade_s, 300);
});

test("normalização: rota só quando o coletor a marca como confiável; rumo fora de 0-359 vira null", () => {
  const r = normalizarBarcas({ barcas: [barca({ rota: { de: "Praça XV", para: "Charitas", confiavel: false }, rumo: 511 })] }, AGORA);
  assert.equal(r.barcas[0].rota, null);
  assert.equal(r.barcas[0].rumo, null);
  assert.equal(normalizarBarcas(null, AGORA).barcas.length, 0);
});

test("mapa: GeoJSON vazio quando desligada; feições com nome, rota e idade quando ligada", () => {
  assert.equal(barcasGeoJson(null).features.length, 0);
  assert.equal(barcasGeoJson({ ativo: false, barcas: [{ lat: 1, lon: 1 }] }).features.length, 0);
  const g = barcasGeoJson(normalizarBarcas({ barcas: [barca({ rota: { de: "Praça XV", para: "Cocotá", confiavel: true } })] }, AGORA));
  assert.equal(g.features.length, 1);
  assert.deepEqual(g.features[0].geometry.coordinates, [-43.15, -22.9]);
  assert.equal(g.features[0].properties.para, "Cocotá");
});

test("cartão: sempre com o aviso da fonte AIS e a idade do sinal; rota só se houver", () => {
  const c = cartaoDaBarca({ nome: "EMBARCACAO TESTE", de: "Praça XV", para: "Paquetá", idade_s: 40, silenciosa: 0 }, AVISO_AIS);
  assert.equal(c.titulo, "EMBARCACAO TESTE");
  assert.deepEqual(c.linhas, ["Praça XV → Paquetá", "Sinal recebido há 40 s"]);
  assert.equal(c.aviso, "Sinal aberto de rádio marítimo (AIS) · não fornecido pelo Estado");
  const s = cartaoDaBarca({ nome: "X", de: "", para: "", idade_s: 300, silenciosa: 1 }, AVISO_AIS);
  assert.deepEqual(s.linhas, ["Sinal recebido há 5 min (posição pode ter mudado)"]);
  assert.equal(textoIdade(5), "Sinal recebido agora há pouco");
  assert.equal(textoIdade(NaN), "Sinal sem hora de recebimento");
});

// Testes do script do <head> do mapa (src/scripts/mapa-cabecalho.js): tema, estilo do mapa-base com cópia no aparelho
// (localStorage, 12 h), pedidos em paralelo (retrato, cores), imagem de fundo e portão "depois do MapLibre". O arquivo roda de verdade, num ambiente falso.
// Rodar: npm --prefix site run testar
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { VERSAO_ESTILO } from "../src/lib/mapa-estilo-base.js";

const codigo = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/scripts/mapa-cabecalho.js"), "utf8");
const AGORA = Date.parse("2026-12-15T12:00:00Z");
const HORA = 3600_000;
const estiloFalso = (tema, versao = VERSAO_ESTILO) => ({ version: 8, layers: [], metadata: { "mapatransportes:versao": versao, "mapatransportes:tema": tema } });

// Links que o otimizar-html deixa no HTML com data-href (sem baixar) até o portão "depois do MapLibre" liberar.
function linkComPortao(href, soRedeRapida = false) {
  return {
    attrs: soRedeRapida ? { "data-href": href, "data-so-rede-rapida": "" } : { "data-href": href },
    href: undefined,
    getAttribute(k) {
      return this.attrs[k];
    },
  };
}

function ambiente({ guardado = {}, escuroNoAparelho = false, respostas = {}, agora = AGORA, comObservador = false, linksComPortao = [], busca = "" } = {}) {
  const armazem = new Map(Object.entries(guardado));
  const localStorage = {
    getItem: (k) => (armazem.has(k) ? armazem.get(k) : null),
    setItem: (k, v) => armazem.set(k, String(v)),
    removeItem: (k) => armazem.delete(k),
    key: (i) => [...armazem.keys()][i] ?? null,
    get length() {
      return armazem.size;
    },
  };
  const pedidos = [];
  const fetch = (url, opcoes = {}) => {
    pedidos.push({ url, cache: opcoes.cache });
    const r = respostas[url.split("?")[0]];
    if (r === "falha") return Promise.reject(new Error("rede"));
    const corpo = typeof r === "function" ? r(url) : r;
    if (!corpo) return Promise.resolve({ ok: false, status: 502, headers: { get: () => "application/json" }, json: async () => ({}) });
    return Promise.resolve({ ok: true, status: 200, headers: { get: () => "application/json; charset=utf-8" }, json: async () => corpo });
  };
  const links = [];
  const classes = new Set();
  const ouvintes = {};
  const temporizadores = [];
  const ouvintesDoDocumento = {};
  const observadores = [];
  class PerformanceObserver {
    constructor(fn) {
      this.fn = fn;
      this.desligado = false;
      observadores.push(this);
    }
    observe(opcoes) {
      this.opcoes = opcoes;
    }
    disconnect() {
      this.desligado = true;
    }
  }
  // Entrega uma entrada de "resource" a quem observa (como o navegador faz quando um arquivo termina de chegar).
  const chegou = (name, responseEnd = 1, extra = {}) => observadores.filter((o) => !o.desligado).forEach((o) => o.fn({ getEntries: () => [{ name, responseEnd, ...extra }] }));
  const janela = {
    localStorage,
    fetch,
    matchMedia: (q) => ({ matches: q.includes("dark") && escuroNoAparelho }),
    addEventListener: (ev, fn) => (ouvintes[ev] ??= []).push(fn),
    setTimeout: (fn, ms) => temporizadores.push({ fn, ms }),
    Date: { now: () => agora },
    document: {
      documentElement: { classList: { add: (c) => classes.add(c) }, dataset: {} },
      head: { appendChild: (l) => links.push(l) },
      addEventListener: (ev, fn) => (ouvintesDoDocumento[ev] ??= []).push(fn),
      querySelectorAll: (sel) => (sel.includes("data-depois-do-maplibre") ? linksComPortao.filter((l) => !l.href) : []),
      createElement: () => ({ setAttribute(k, v) {
        this[k] = v;
      } }),
    },
    Promise,
    JSON,
    URLSearchParams,
    location: { search: busca },
  };
  if (comObservador) janela.PerformanceObserver = PerformanceObserver;
  janela.window = janela;
  vm.runInNewContext(codigo, janela);
  return { janela, armazem, pedidos, links, classes, ouvintes, temporizadores, ouvintesDoDocumento, observadores, chegou };
}

test("cabeçalho: versão do estilo igual à do preparo (mapa-estilo-base.js)", () => {
  assert.match(codigo, new RegExp(`var VERSAO_ESTILO = ${VERSAO_ESTILO};`));
});

test("cabeçalho: tema salvo, senão o do aparelho; classe js; imagem de fundo do tema pré-carregada", () => {
  const claro = ambiente({ guardado: { "painel-tema": "light" }, escuroNoAparelho: true });
  assert.equal(claro.janela.document.documentElement.dataset.theme, "light");
  assert.ok(claro.classes.has("js"));
  assert.match(claro.janela.__fundoMapa, /^\/mapa-fundo\/claro\.webp\?v=\d+$/);
  assert.ok(claro.links.some((l) => l.rel === "preload" && l.as === "image" && l.href === claro.janela.__fundoMapa));

  const aparelho = ambiente({ escuroNoAparelho: true });
  assert.equal(aparelho.janela.document.documentElement.dataset.theme, "dark");
  assert.equal(aparelho.janela.__estiloInicial.tema, "escuro");
  assert.match(aparelho.janela.__fundoMapa, /escuro\.webp/);
});

test("cabeçalho: 1ª visita pede /api/estilo, os clusters do /api/vivo e cores.json já, e guarda o estilo no aparelho", async () => {
  const a = ambiente({ respostas: { "/api/estilo": estiloFalso("claro"), "/api/vivo/clusters": { situacao: "ok" }, "/dados/vivo/cores.json": { cores: { 1: "ff0000" } } } });
  assert.deepEqual(a.pedidos.map((p) => p.url), ["/api/estilo?tema=claro", "/api/vivo/clusters?z=11", "/dados/vivo/cores.json"]);
  assert.equal(a.janela.__vivoInicial.url, "/api/vivo/clusters?z=11");
  assert.equal(a.janela.__estiloInicial.origem, "rede");
  const estilo = await a.janela.__estiloInicial.estilo;
  assert.equal(estilo.metadata["mapatransportes:tema"], "claro");
  const guardado = JSON.parse(a.armazem.get(`mapa-estilo:v${VERSAO_ESTILO}:claro`));
  assert.equal(guardado.em, AGORA);
  assert.deepEqual(guardado.estilo, estilo);
  assert.deepEqual((await a.janela.__coresIniciais).cores, { 1: "ff0000" });
  assert.equal((await a.janela.__vivoInicial.retrato).situacao, "ok");
});

test("cabeçalho: 2ª visita (cópia com menos de 12 h) abre o estilo sem rede e só revalida depois do load", async () => {
  const chave = `mapa-estilo:v${VERSAO_ESTILO}:claro`;
  const copia = estiloFalso("claro");
  const a = ambiente({ guardado: { [chave]: JSON.stringify({ em: AGORA - 11 * HORA, estilo: copia }) }, respostas: { "/api/estilo": estiloFalso("claro") } });
  assert.equal(a.janela.__estiloInicial.origem, "local");
  assert.deepEqual(await a.janela.__estiloInicial.estilo, copia);
  assert.ok(!a.pedidos.some((p) => p.url.startsWith("/api/estilo")), "nenhum pedido de estilo na abertura");
  // Depois do load (+3 s): revalida com "no-cache" (confere com a borda) e renova a cópia.
  a.ouvintes.load.forEach((f) => f());
  const revalidacao = a.temporizadores.find((t) => t.ms === 3000);
  assert.ok(revalidacao, "revalida 3 s depois do load");
  revalidacao.fn();
  const revalida = a.pedidos.find((p) => p.url.startsWith("/api/estilo"));
  assert.equal(revalida.cache, "no-cache");
});

test("cabeçalho: cópia vencida (12 h), de outra versão ou quebrada é ignorada; versões antigas são apagadas", async () => {
  const chave = `mapa-estilo:v${VERSAO_ESTILO}:claro`;
  const vencida = ambiente({ guardado: { [chave]: JSON.stringify({ em: AGORA - 13 * HORA, estilo: estiloFalso("claro") }) }, respostas: { "/api/estilo": estiloFalso("claro") } });
  assert.equal(vencida.janela.__estiloInicial.origem, "rede");
  const outra = ambiente({ guardado: { [chave]: JSON.stringify({ em: AGORA, estilo: estiloFalso("claro", 999) }) }, respostas: { "/api/estilo": estiloFalso("claro") } });
  assert.equal(outra.janela.__estiloInicial.origem, "rede");
  const quebrada = ambiente({ guardado: { [chave]: "{não é json" }, respostas: { "/api/estilo": estiloFalso("claro") } });
  assert.equal(quebrada.janela.__estiloInicial.origem, "rede");
  const antigas = ambiente({ guardado: { "mapa-estilo:v0:claro": "x", "mapa-estilo:v0:escuro": "y", "painel-tema": "light" }, respostas: { "/api/estilo": estiloFalso("claro") } });
  assert.ok(!antigas.armazem.has("mapa-estilo:v0:claro"));
  assert.ok(!antigas.armazem.has("mapa-estilo:v0:escuro"));
  assert.equal(antigas.armazem.get("painel-tema"), "light", "não mexe em outras chaves");
});

test("cabeçalho: /api/estilo fora (ou com estilo de outra versão) -> null, e o mapa cai no caminho direto", async () => {
  const fora = ambiente({ respostas: { "/api/estilo": "falha" } });
  assert.equal(await fora.janela.__estiloInicial.estilo, null);
  const erro = ambiente({ respostas: { "/api/estilo": null } });
  assert.equal(await erro.janela.__estiloInicial.estilo, null);
  const velha = ambiente({ respostas: { "/api/estilo": estiloFalso("claro", 0) } });
  assert.equal(await velha.janela.__estiloInicial.estilo, null);
  assert.equal(velha.armazem.size, 0, "nada guardado");
  // A troca de tema usa as mesmas funções (lib/mapa-boot.js).
  assert.equal(typeof fora.janela.__mapaCabecalho.baixarEstilo, "function");
  assert.equal(fora.janela.__mapaCabecalho.lerGuardado("escuro"), null);
});

test("cabeçalho: portão 'depois do MapLibre' segura letras e sprite até o arquivo do MapLibre chegar", () => {
  const sprite = linkComPortao("/_astro/sprite-de-teste.json");
  const letra = linkComPortao("https://tiles.openfreemap.org/fonts/Noto%20Sans%20Bold/0-255.pbf");
  const a = ambiente({ comObservador: true, linksComPortao: [sprite, letra] });
  assert.equal(a.observadores.length, 1);
  assert.equal(a.observadores[0].opcoes.type, "resource");
  assert.equal(a.observadores[0].opcoes.buffered, true);
  const rodou = [];
  a.janela.__depoisDoMaplibre(() => rodou.push("sprite"));
  // Outros arquivos (inclusive o próprio worker) não abrem o portão.
  a.chegou("http://x/_astro/MapaVivo.abc.js");
  a.chegou("http://x/_astro/maplibre-gl-worker.abc.mjs");
  assert.equal(sprite.href, undefined, "ainda sem href");
  assert.equal(rodou.length, 0);
  // O MapLibre chegou: os links ganham href (começam a baixar) e a fila roda, uma vez só.
  a.chegou("http://x/_astro/maplibre-gl.Dj_Diqr3.js");
  assert.equal(sprite.href, "/_astro/sprite-de-teste.json");
  assert.equal(letra.href, "https://tiles.openfreemap.org/fonts/Noto%20Sans%20Bold/0-255.pbf");
  assert.deepEqual(rodou, ["sprite"]);
  assert.ok(a.observadores[0].desligado);
  a.janela.__depoisDoMaplibre(() => rodou.push("depois"));
  assert.deepEqual(rodou, ["sprite", "depois"], "depois de aberto, roda na hora");
  a.temporizadores.find((t) => t.ms === 8000).fn();
  assert.deepEqual(rodou, ["sprite", "depois"], "a rede de segurança não roda a fila de novo");
});

test("cabeçalho: portão abre sozinho em 8 s e, sem PerformanceObserver, libera quando o HTML termina", () => {
  const sprite = linkComPortao("/_astro/sprite-de-teste.json");
  const lento = ambiente({ comObservador: true, linksComPortao: [sprite] });
  const rodou = [];
  lento.janela.__depoisDoMaplibre(() => rodou.push(1));
  lento.temporizadores.find((t) => t.ms === 8000).fn();
  assert.deepEqual(rodou, [1]);
  assert.equal(sprite.href, "/_astro/sprite-de-teste.json");

  const letra = linkComPortao("https://tiles.openfreemap.org/fonts/Noto%20Sans%20Regular/0-255.pbf");
  const antigo = ambiente({ linksComPortao: [letra] });
  const rodou2 = [];
  antigo.janela.__depoisDoMaplibre(() => rodou2.push(1));
  assert.deepEqual(rodou2, [1], "sem observador, a fila roda na hora");
  antigo.ouvintesDoDocumento.DOMContentLoaded.forEach((f) => f());
  assert.equal(letra.href, "https://tiles.openfreemap.org/fonts/Noto%20Sans%20Regular/0-255.pbf");
});

test("cabeçalho: rede lenta (MapLibre a menos de 1,5 Mbit/s) libera só a letra negrito; rede rápida ou cache, todas", () => {
  const caso = (extra) => {
    const negrito = linkComPortao("https://tiles.openfreemap.org/fonts/Noto%20Sans%20Bold/0-255.pbf");
    const regular = linkComPortao("https://tiles.openfreemap.org/fonts/Noto%20Sans%20Regular/0-255.pbf", true);
    const a = ambiente({ comObservador: true, linksComPortao: [negrito, regular] });
    a.chegou("http://x/_astro/maplibre-gl.abc.js", extra.responseEnd, extra);
    return { lenta: a.janela.__redeLenta, negrito: Boolean(negrito.href), regular: Boolean(regular.href) };
  };
  // 300 KB em 3,6 s = 0,67 Mbit/s (Fast 3G).
  assert.deepEqual(caso({ transferSize: 300_000, requestStart: 700, responseEnd: 4300 }), { lenta: true, negrito: true, regular: false });
  // 300 KB em 0,9 s = 2,7 Mbit/s (4G).
  assert.deepEqual(caso({ transferSize: 300_000, requestStart: 150, responseEnd: 1050 }), { lenta: false, negrito: true, regular: true });
  // Do cache (transferSize 0): rápida.
  assert.deepEqual(caso({ transferSize: 0, requestStart: 100, responseEnd: 400 }), { lenta: false, negrito: true, regular: true });
});

test("cabeçalho: os clusters da abertura usam o mesmo zoom do mapa (Etapa 5) e levam a linha do endereço", async () => {
  const { ZOOM_INICIAL } = await import("../src/lib/mapa-estilo-base.js");
  const { zoomDosClusters } = await import("../src/lib/mapa-carga.js");
  assert.match(codigo, new RegExp(`var Z_CLUSTERS_ABERTURA = ${zoomDosClusters(ZOOM_INICIAL)};`));
  const a = ambiente({ busca: "?linha=232&sentido=1" });
  assert.equal(a.janela.__vivoInicial.url, "/api/vivo/clusters?z=11&linha=232");
});

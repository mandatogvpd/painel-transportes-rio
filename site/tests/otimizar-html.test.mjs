// Teste do pós-build scripts/otimizar-html.mjs: CSS no HTML, modulepreload, folhas da ilha do mapa e idempotência.
// Rodar: npm --prefix site run testar
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const script = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../scripts/otimizar-html.mjs");

function montar() {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), "otimizar-"));
  fs.mkdirSync(path.join(dist, "_astro"));
  const astro = (n, t) => fs.writeFileSync(path.join(dist, "_astro", n), t);
  astro("CabecaComum.aaa.css", "body{color:red}@font-face{font-family:X;src:url(/_astro/source-sans-3-latin-400-normal.abc.woff2)}");
  astro("MapaResumoSeo.bbb.css", ".mapa-topo{margin:0}");
  astro("MapaVivo.ccc.css", ".mv{height:100%}");
  astro("client.ddd.js", 'import"./rolldown-runtime.eee.js";');
  astro("MapaVivo.fff.js", 'import{a}from"./react.ggg.js";import("./Dinamico.hhh.js");');
  astro("react.ggg.js", "export const a=1;");
  astro("rolldown-runtime.eee.js", "export{};");
  astro("Dinamico.hhh.js", "export{};");
  astro("Ocioso.jjj.js", "export{};");
  astro("Visivel.kkk.js", "export{};");
  astro("Carga.lll.js", "export{};");
  astro("maplibre-gl.iii.js", 'import"./rolldown-runtime.eee.js";');
  const head = '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">';
  fs.writeFileSync(
    path.join(dist, "index.html"),
    `${head}<link rel="stylesheet" href="/_astro/CabecaComum.aaa.css"><link rel="stylesheet" href="/_astro/MapaResumoSeo.bbb.css"><link rel="stylesheet" href="/_astro/MapaVivo.ccc.css"></head><body><img class="logo x--claro" src="/a.svg" alt=""><astro-island component-url="/_astro/MapaVivo.fff.js" renderer-url="/_astro/client.ddd.js" client="only"></astro-island></body></html>`,
  );
  fs.mkdirSync(path.join(dist, "painel"));
  fs.writeFileSync(path.join(dist, "painel", "index.html"), `${head}<link rel="stylesheet" href="/_astro/CabecaComum.aaa.css"></head><body><astro-island component-url="/_astro/Carga.lll.js" renderer-url="/_astro/client.ddd.js" client="load"></astro-island><astro-island component-url="/_astro/Ocioso.jjj.js" renderer-url="/_astro/client.ddd.js" client="idle"></astro-island><astro-island component-url="/_astro/Visivel.kkk.js" renderer-url="/_astro/client.ddd.js" client="visible"></astro-island></body></html>`);
  return dist;
}

test("otimizar-html: CSS da moldura no HTML, folha da ilha do mapa depois da pintura, modulepreload e preconnect", () => {
  const dist = montar();
  execFileSync("node", [script, dist]);
  const mapa = fs.readFileSync(path.join(dist, "index.html"), "utf8");
  assert.match(mapa, /<style>body\{color:red\}/);
  assert.match(mapa, /<style>\.mapa-topo\{margin:0\}<\/style>/);
  assert.match(mapa, /<link rel="preload" as="style" href="\/_astro\/MapaVivo\.ccc\.css" onload=/);
  assert.doesNotMatch(mapa, /<link rel="stylesheet" href="\/_astro\/CabecaComum/);
  assert.match(mapa, /rel="modulepreload" href="\/_astro\/react\.ggg\.js"/);
  assert.match(mapa, /rel="modulepreload" href="\/_astro\/maplibre-gl\.iii\.js"/);
  assert.doesNotMatch(mapa, /Dinamico/); // import dinâmico não entra
  assert.match(mapa, /rel="preconnect" href="https:\/\/tiles\.openfreemap\.org"/);
  assert.match(mapa, /rel="preload" as="font" type="font\/woff2" href="\/_astro\/source-sans-3-latin-400-normal\.abc\.woff2"/);
  assert.match(mapa, /<img loading="lazy" class="logo x--claro"/);
  const painel = fs.readFileSync(path.join(dist, "painel", "index.html"), "utf8");
  assert.doesNotMatch(painel, /preconnect/);
  // Só as ilhas de carga imediata entram no modulepreload; as ociosas e as visíveis esperam a vez delas.
  assert.match(painel, /rel="modulepreload" href="\/_astro\/Carga\.lll\.js"/);
  assert.doesNotMatch(painel, /modulepreload" href="\/_astro\/(Ocioso|Visivel)/);
  assert.match(painel, /<style>body\{color:red\}/);
});

test("otimizar-html: rodar duas vezes não muda nada", () => {
  const dist = montar();
  execFileSync("node", [script, dist]);
  const um = fs.readFileSync(path.join(dist, "index.html"), "utf8");
  execFileSync("node", [script, dist]);
  assert.equal(fs.readFileSync(path.join(dist, "index.html"), "utf8"), um);
});

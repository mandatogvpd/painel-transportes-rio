// Trava de indexação da prévia do teste fechado (scripts/trava-indexacao.mjs; docs/OPERACAO.md).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const SCRIPT = path.resolve("scripts/trava-indexacao.mjs");

function buildDeMentira() {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), "trava-"));
  fs.mkdirSync(path.join(dist, "mapa"));
  fs.writeFileSync(path.join(dist, "index.html"), '<!DOCTYPE html><html lang="pt-BR"><head><title>a</title></head><body></body></html>');
  fs.writeFileSync(path.join(dist, "mapa", "index.html"), "<!DOCTYPE html><html><head><meta charset=utf-8></head></html>");
  fs.writeFileSync(path.join(dist, "robots.txt"), "User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: https://mapatransportes.com/sitemap.xml\n");
  fs.writeFileSync(path.join(dist, "sitemap.xml"), "<urlset></urlset>");
  fs.writeFileSync(path.join(dist, "_headers"), "/*\n  X-Content-Type-Options: nosniff\n");
  return dist;
}

const rodar = (dist, travar) =>
  spawnSync(process.execPath, [SCRIPT, dist], {
    env: { ...process.env, PUBLIC_BLOQUEAR_INDEXACAO: travar ? "1" : "" },
    encoding: "utf8",
  });

test("trava desligada (publicação): nada muda e o sitemap fica", () => {
  const dist = buildDeMentira();
  const antes = fs.readFileSync(path.join(dist, "index.html"), "utf8");
  const r = rodar(dist, false);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.readFileSync(path.join(dist, "index.html"), "utf8"), antes);
  assert.match(fs.readFileSync(path.join(dist, "robots.txt"), "utf8"), /Allow: \//);
  assert.ok(fs.existsSync(path.join(dist, "sitemap.xml")));
  assert.doesNotMatch(fs.readFileSync(path.join(dist, "_headers"), "utf8"), /X-Robots-Tag/);
});

test("trava ligada (prévia): noindex nas páginas, cabeçalho, robots fechado e sem sitemap", () => {
  const dist = buildDeMentira();
  const r = rodar(dist, true);
  assert.equal(r.status, 0, r.stderr);
  for (const p of ["index.html", "mapa/index.html"]) {
    const html = fs.readFileSync(path.join(dist, p), "utf8");
    assert.equal(html.split('<meta name="robots" content="noindex, nofollow">').length, 2, p);
  }
  const robots = fs.readFileSync(path.join(dist, "robots.txt"), "utf8");
  assert.match(robots, /^Disallow: \/$/m);
  assert.doesNotMatch(robots, /Sitemap:/);
  assert.ok(!fs.existsSync(path.join(dist, "sitemap.xml")));
  const cab = fs.readFileSync(path.join(dist, "_headers"), "utf8");
  assert.match(cab, /X-Content-Type-Options: nosniff/);
  assert.match(cab, /\/\*\n {2}X-Robots-Tag: noindex, nofollow/);
  // Rodar de novo não duplica nada.
  rodar(dist, true);
  assert.equal(fs.readFileSync(path.join(dist, "index.html"), "utf8").split("noindex").length, 2);
  assert.equal(fs.readFileSync(path.join(dist, "_headers"), "utf8").split("X-Robots-Tag").length, 2);
});

test("build sem a variável mas com noindex nas páginas falha", () => {
  const dist = buildDeMentira();
  rodar(dist, true);
  const r = rodar(dist, false);
  assert.notEqual(r.status, 0);
});

test("a publicação oficial não liga a trava e barra um build travado; a prévia vai para outro endereço", () => {
  const fluxo = fs.readFileSync(path.resolve("../.github/workflows/publicar.yml"), "utf8");
  assert.match(fluxo, /PUBLIC_BLOQUEAR_INDEXACAO: \$\{\{ inputs\.previa_teste_fechado && .1. \|\| .. \}\}/);
  assert.match(fluxo, /grep -qx "Disallow: \/"/);
  assert.match(fluxo, /Conferir que o site pode entrar nos buscadores\r?\n\s+if: .*!inputs\.previa_teste_fechado/);
  assert.match(fluxo, /--branch=\$\{\{ inputs\.previa_teste_fechado && 'teste-fechado' \|\| 'main' \}\}/);
  assert.match(execFileSync("node", ["-e", "console.log(require('./package.json').scripts.build)"], { encoding: "utf8" }), /trava-indexacao\.mjs/);
});

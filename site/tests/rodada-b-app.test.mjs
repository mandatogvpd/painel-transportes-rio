// Rodada B (18/12/2026), Commit B3: app instalável (manifesto, service worker e "Instalar no celular").
// Rodar: npm --prefix site run testar
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

import { NOME, NOME_CURTO } from "../src/lib/identidade.js";
import { PASSOS_IOS, modoDeInstalar } from "../src/lib/instalar-app.js";

const ler = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("manifesto: standalone, abre no mapa, cores, ícones 192/512 comuns e maskable, atalhos Mapa e Painel", () => {
  const fonte = ler("../src/pages/site.webmanifest.ts");
  // O objeto é JSON puro escrito em TS: tira o export e avalia.
  const objeto = fonte.slice(fonte.indexOf("{", fonte.indexOf("MANIFESTO =")), fonte.indexOf("};", fonte.indexOf("MANIFESTO =")) + 1);
  const m = JSON.parse(JSON.stringify(vm.runInNewContext(`(${objeto})`, { NOME, NOME_CURTO })));
  assert.equal(m.display, "standalone");
  assert.equal(m.start_url, "/mapa/", "uso recorrente: abre direto no mapa");
  assert.equal(m.scope, "/");
  assert.equal(m.name, NOME);
  assert.ok(m.short_name.length <= 15, "cabe embaixo do ícone");
  assert.match(m.theme_color, /^#[0-9A-F]{6}$/i);
  assert.match(m.background_color, /^#[0-9A-F]{6}$/i);
  const icones = (proposito) => m.icons.filter((i) => i.purpose === proposito).map((i) => i.sizes).sort();
  assert.deepEqual(icones("any"), ["192x192", "512x512"]);
  assert.deepEqual(icones("maskable"), ["192x192", "512x512"]);
  for (const i of m.icons) assert.ok(i.src.startsWith("/icone-") && i.src.endsWith(".png?v=noponto"));
  assert.deepEqual(m.shortcuts.map((s) => [s.short_name, s.url]), [["Mapa", "/mapa/"], ["Painel", "/painel/"]]);
  // Os arquivos dos ícones existem como rotas do build.
  for (const n of ["icone-192", "icone-512", "icone-mascaravel-192", "icone-mascaravel-512"]) ler(`../src/pages/${n}.png.ts`);
});

test("ícone maskable: quadrado cheio, sem canto, marca menor (zona segura)", async () => {
  const { iconeSvg } = await import("../src/lib/logo-no-ponto.js");
  const comum = iconeSvg(64);
  const mascaravel = iconeSvg(64, { formato: "mascaravel" });
  assert.ok(Number(comum.match(/rx="(\d+)"/)[1]) > 0, "ícone comum com canto arredondado");
  assert.match(mascaravel, /rx="0"/);
  const escala = (s) => Number(s.match(/scale\(([\d.]+)\)/)[1]);
  assert.ok(escala(mascaravel) / escala(comum) < 0.8, "a marca cabe no círculo de 80%");
  assert.match(iconeSvg(64, { formato: "cheio" }), /rx="0"/, "iPhone: sem canto transparente (ficaria preto)");
});

// Carrega o sw.js num contexto falso e devolve a função que decide a estratégia.
function carregarSw() {
  const ouvintes = {};
  const contexto = { self: { addEventListener: (n, f) => (ouvintes[n] = f), location: { origin: "https://mapatransportes.com" } }, URL, Response, caches: {}, fetch: () => {} };
  vm.runInNewContext(`${ler("../public/sw.js")}\nself.estrategia = estrategia;`, contexto);
  return { estrategia: contexto.self.estrategia, ouvintes };
}

test("service worker: nunca toca em /api; rede primeiro nas páginas; velho-enquanto-revalida só em /_astro", () => {
  const { estrategia, ouvintes } = carregarSw();
  const O = "https://mapatransportes.com";
  const e = (caminho, modo = "cors", metodo = "GET", origem = O) => estrategia(new URL(caminho, origem), metodo, modo, O);
  assert.equal(e("/api/vivo?bbox=1"), null);
  assert.equal(e("/api/enderecos?q=rua", "navigate"), null, "nem como navegação");
  assert.equal(e("/api"), null);
  assert.equal(e("/mapa/", "navigate"), "pagina");
  assert.equal(e("/linha/232/", "navigate"), "pagina");
  assert.equal(e("/_astro/MapaVivo.abc123.js"), "estatico");
  assert.equal(e("/dados/vivo/linhas/232.json"), null, "dados seguem o cache do navegador");
  assert.equal(e("/icone-192.png"), null);
  assert.equal(e("/mapa/", "navigate", "POST"), null);
  assert.equal(e("/style.json", "cors", "GET", "https://tiles.openfreemap.org"), null, "outro domínio: nada");
  assert.deepEqual(Object.keys(ouvintes).sort(), ["activate", "fetch", "install"]);
  const sw = ler("../public/sw.js");
  assert.match(sw, /caches\.delete/, "versão nova apaga os caches antigos");
  assert.doesNotMatch(sw, /cache\.put\([^)]*api/i);
});

test("registro do service worker: só no build de produção, em HTTPS e fora de localhost; /sw.js sem cache longo", () => {
  const cabeca = ler("../src/components/CabecaComum.astro");
  assert.match(cabeca, /import\.meta\.env\.PROD && \(/);
  assert.match(cabeca, /location\.protocol !== "https:"/);
  assert.match(cabeca, /localhost\|127/);
  assert.match(cabeca, /navigator\.serviceWorker\.register\("\/sw\.js", \{ scope: "\/" \}\)/);
  assert.match(ler("../public/_headers"), /\/sw\.js\r?\n {2}Cache-Control: no-cache/);
});

test("Instalar no celular: pedido do Android, caminho do Safari no iPhone, nada quando já instalado", () => {
  const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
  const chromeIphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1";
  const ipad = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15";
  const android = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
  assert.equal(modoDeInstalar({ temPedido: true, agente: android }), "pedido");
  assert.equal(modoDeInstalar({ agente: android }), null, "sem o pedido do navegador, sem botão");
  assert.equal(modoDeInstalar({ agente: iphone }), "ios");
  assert.equal(modoDeInstalar({ agente: chromeIphone }), null, "no iPhone, só o Safari instala");
  assert.equal(modoDeInstalar({ agente: ipad, tocavel: 5 }), "ios");
  assert.equal(modoDeInstalar({ agente: ipad, tocavel: 0 }), null, "Mac de verdade");
  assert.equal(modoDeInstalar({ agente: iphone, instalado: true }), null);
  assert.equal(modoDeInstalar({ temPedido: true, instalado: true }), null);
  assert.match(PASSOS_IOS, /Compartilhar.*Adicionar à Tela de Início/);
  const menu = ler("../src/components/ilhas/MenuRapido.jsx");
  assert.match(menu, /titulo="Instalar no celular"/);
  assert.match(menu, /pedido\.prompt\(\)/);
});

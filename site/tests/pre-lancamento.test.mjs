// Conferência do build (site/dist) antes de publicar: metadados de cada página, imagens de compartilhamento,
// ícones, sitemap, robots, cabeçalhos de segurança, links http:// e segredos. Pula se o build ainda não existe
// (rode `npm run build` antes). Checklist: docs/OPERACAO.md, "Pré-lançamento".
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const dist = path.resolve(import.meta.dirname, "..", "dist");
const existe = fs.existsSync(path.join(dist, "index.html"));
const opcoes = { skip: existe ? false : "site/dist não existe (rode npm run build)" };

function listar(pasta) {
  return fs.readdirSync(pasta, { withFileTypes: true }).flatMap((i) => {
    const c = path.join(pasta, i.name);
    return i.isDirectory() ? listar(c) : [c];
  });
}
const paginas = () => (existe ? listar(dist).filter((f) => f.endsWith(".html")) : []);
const rota = (f) => "/" + path.relative(dist, f).split(path.sep).join("/").replace(/index\.html$/, "");
const meta = (html, chave) =>
  html.match(new RegExp(`<meta[^>]+(?:name|property)=["']?${chave}["']?[^>]*content=(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"))?.slice(1).find(Boolean);

test("todas as páginas têm lang pt-BR, título, descrição e (menos a 404) endereço canônico", opcoes, () => {
  const titulos = new Map();
  for (const f of paginas()) {
    const html = fs.readFileSync(f, "utf-8");
    const r = rota(f);
    assert.match(html, /<html[^>]+lang=["']?pt-BR/, `${r}: sem lang pt-BR`);
    const titulo = html.match(/<title>([^<]+)<\/title>/)?.[1];
    assert.ok(titulo && titulo.length > 3, `${r}: sem <title>`);
    assert.ok((meta(html, "description") ?? "").length > 20, `${r}: sem meta description`);
    if (r !== "/404.html") {
      assert.match(html, /rel=["']?canonical/, `${r}: sem canonical`);
      assert.match(html, /rel=["']?canonical["']?[^>]*href=["']?https:\/\/mapatransportes\.com/, `${r}: canonical fora do domínio`);
    }
    titulos.set(titulo, [...(titulos.get(titulo) ?? []), r]);
  }
  // Os cartões de linha repetem o padrão "Linha NNN ..." mas com o número; só rotas fixas precisam ser únicas.
  const repetidos = [...titulos].filter(([, rs]) => rs.length > 1 && rs.some((x) => !x.startsWith("/linha/")));
  assert.deepEqual(repetidos, [], "títulos repetidos entre páginas diferentes");
});

test("páginas principais têm og:title/description/url/image, twitter:card e imagem 1200x630 que existe", opcoes, () => {
  const principais = ["/", "/painel/", "/mapa/", "/linha/369/", "/privacidade/", "/sobre-os-dados/", "/linhas/"];
  for (const r of principais) {
    const html = fs.readFileSync(path.join(dist, r, "index.html"), "utf-8");
    for (const chave of ["og:title", "og:description", "og:url", "og:image", "twitter:card", "twitter:image"]) {
      assert.ok(meta(html, chave), `${r}: falta ${chave}`);
    }
    assert.equal(meta(html, "twitter:card"), "summary_large_image");
    const img = new URL(meta(html, "og:image")).pathname;
    const arquivo = path.join(dist, img);
    assert.ok(fs.existsSync(arquivo), `${r}: imagem ${img} não existe`);
    const png = fs.readFileSync(arquivo);
    assert.equal(png.readUInt32BE(16), 1200, `${img}: largura`);
    assert.equal(png.readUInt32BE(20), 630, `${img}: altura`);
  }
});

test("ícones: favicon svg/ico, apple-touch-icon, manifesto e theme-color dos dois temas em todas as páginas", opcoes, () => {
  for (const a of ["favicon.svg", "favicon.ico", "apple-touch-icon.png", "icone-192.png", "icone-512.png", "site.webmanifest"]) {
    assert.ok(fs.existsSync(path.join(dist, a)), a);
  }
  const ico = fs.readFileSync(path.join(dist, "favicon.ico"));
  assert.equal(ico.readUInt16LE(2), 1, "favicon.ico: tipo");
  assert.equal(ico.readUInt32BE(ico.readUInt32LE(18)), 0x89504e47, "favicon.ico: PNG embutido");
  // Rodada B (PWA): 192 e 512 px, cada um em versão comum ("any") e recortável pelo Android ("maskable").
  const icones = JSON.parse(fs.readFileSync(path.join(dist, "site.webmanifest"), "utf-8")).icons;
  assert.equal(icones.length, 4);
  assert.deepEqual(icones.map((i) => `${i.sizes} ${i.purpose ?? "any"}`).sort(), ["192x192 any", "192x192 maskable", "512x512 any", "512x512 maskable"]);
  for (const f of paginas()) {
    const html = fs.readFileSync(f, "utf-8");
    assert.match(html, /rel=["']?apple-touch-icon/, rota(f));
    assert.match(html, /rel=["']?manifest/, rota(f));
    assert.equal((html.match(/name=["']?theme-color/g) ?? []).length, 2, `${rota(f)}: theme-color claro e escuro`);
  }
});

test("sitemap.xml e robots.txt: URLs de produção, /mapa/, /painel/, linhas, sem 404 nem /api/", opcoes, () => {
  const sitemap = fs.readFileSync(path.join(dist, "sitemap.xml"), "utf-8");
  for (const u of ["/", "/mapa/", "/painel/", "/privacidade/", "/linha/369/", "/linhas/"]) {
    assert.ok(sitemap.includes(`<loc>https://mapatransportes.com${u}</loc>`), `sitemap sem ${u}`);
  }
  assert.ok(!sitemap.includes("404.html") && !sitemap.includes("mapatransportes.com/404/"), "sitemap lista a 404");
  assert.ok(!sitemap.includes("/api/"), "sitemap lista /api/");
  const robots = fs.readFileSync(path.join(dist, "robots.txt"), "utf-8");
  assert.match(robots, /Sitemap: https:\/\/mapatransportes\.com\/sitemap\.xml/);
  assert.match(robots, /Disallow: \/api\//);
});

test("_headers: HTTPS forçado, CSP compatível com o mapa, nosniff, referrer e permissões", opcoes, () => {
  const h = fs.readFileSync(path.join(dist, "_headers"), "utf-8");
  for (const chave of ["Strict-Transport-Security", "X-Content-Type-Options: nosniff", "Referrer-Policy", "Permissions-Policy", "Content-Security-Policy", "upgrade-insecure-requests", "frame-ancestors"]) {
    assert.ok(h.includes(chave), `_headers sem ${chave}`);
  }
  for (const origem of ["https://tiles.openfreemap.org", "worker-src 'self' blob:", "geolocation=(self)"]) assert.ok(h.includes(origem), origem);
});

test("nenhuma página usa http:// inseguro nem expõe chave ou segredo", opcoes, () => {
  const proibidos = /SHEETS_SEGREDO|TURNSTILE_SECRET|GOOGLE_SA_CHAVE|GOOGLE_SA_EMAIL|BEGIN (RSA |EC )?PRIVATE KEY|private_key|AIza[0-9A-Za-z_-]{30,}|ghp_[A-Za-z0-9]{20,}/;
  for (const f of listar(dist)) {
    if (!/\.(html|js|css|json|txt|xml|webmanifest)$/.test(f) || f.includes(`${path.sep}dados${path.sep}`)) continue;
    const t = fs.readFileSync(f, "utf-8");
    assert.ok(!proibidos.test(t), `${rota(f)}: parece ter segredo`);
    if (/\.(html)$/.test(f)) {
      const inseguros = [...t.matchAll(/(?:href|src)=["']?(http:\/\/[^"'\s>]+)/g)].map((m) => m[1]);
      assert.deepEqual(inseguros, [], `${rota(f)}: links http://`);
    }
  }
});

test("imagens: todo <img> tem alt (vazio só nas decorativas) e nenhuma imagem de public/ passa de 400 KB", opcoes, () => {
  for (const f of paginas()) {
    const html = fs.readFileSync(f, "utf-8");
    for (const m of html.matchAll(/<img\b[^>]*>/g)) {
      assert.match(m[0], /\salt(=|\s|>|\/)/, `${rota(f)}: <img> sem alt: ${m[0].slice(0, 80)}`);
    }
  }
  for (const f of listar(dist)) {
    if (/\.(png|jpe?g|webp|gif)$/.test(f)) assert.ok(fs.statSync(f).size < 400 * 1024, `${rota(f)} pesa ${Math.round(fs.statSync(f).size / 1024)} KB`);
  }
});

test("rodapés e menu do mapa levam à página de Privacidade e Termos, sem link para a rota antiga; a 404 tem os três atalhos", opcoes, () => {
  for (const r of ["/", "/mapa/", "/linha/369/", "/painel/", "/sobre-os-dados/"]) {
    const html = fs.readFileSync(path.join(dist, r, "index.html"), "utf-8");
    assert.match(html, /href=["']?\/privacidade\//, `${r}: sem link para a privacidade`);
    assert.doesNotMatch(html, /href=["']?\/termos\//, `${r}: link para a rota antiga`);
  }
  const quatroZeroQuatro = fs.readFileSync(path.join(dist, "404.html"), "utf-8");
  for (const destino of [/href=["']?\/["'\s>]/, /href=["']?\/painel\/["'\s>]/, /href=["']?\/mapa\/["'\s>]/]) assert.match(quatroZeroQuatro, destino, `404 sem ${destino}`);
  assert.ok(!/rel=["']?canonical/.test(quatroZeroQuatro), "404 não deve ter canonical");
});

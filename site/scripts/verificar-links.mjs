// Verifica os links internos e os arquivos (href, src, srcset, og:image, ícones) de TODAS as páginas do build.
// Falha (código 1) se algum aponta para arquivo ou rota que não existe em dist/. Links externos (https://) não
// são abertos; só se confere que ninguém usa http:// inseguro. Âncoras (#id) são conferidas na própria página.
// Uso: node scripts/verificar-links.mjs [pasta-do-build]
import fs from "node:fs";
import path from "node:path";

const dist = path.resolve(process.argv[2] ?? "dist");
// Rotas servidas pelas Functions da Cloudflare (não existem como arquivo no build).
const FUNCOES = ["/api/"];
const SITE = "https://mapatransportes.com";

function listar(pasta) {
  return fs.readdirSync(pasta, { withFileTypes: true }).flatMap((i) => {
    const c = path.join(pasta, i.name);
    return i.isDirectory() ? listar(c) : [c];
  });
}

function existe(rota) {
  const limpa = decodeURIComponent(rota.split("#")[0].split("?")[0]);
  const alvo = path.join(dist, limpa);
  if (!alvo.startsWith(dist)) return false;
  if (fs.existsSync(alvo) && fs.statSync(alvo).isFile()) return true;
  return fs.existsSync(path.join(alvo, "index.html"));
}

const paginas = listar(dist).filter((f) => f.endsWith(".html"));
const quebrados = [];
const inseguros = [];
let total = 0;

for (const arquivo of paginas) {
  const html = fs.readFileSync(arquivo, "utf-8");
  const rotaDaPagina = "/" + path.relative(dist, arquivo).split(path.sep).join("/").replace(/index\.html$/, "");
  const ids = new Set([...html.matchAll(/\sid=(?:"([^"]+)"|'([^']+)'|([^\s">]+))/g)].map((m) => m[1] ?? m[2] ?? m[3]));
  const alvos = [];
  for (const m of html.matchAll(/\s(?:href|src|poster|data-src)=(?:"([^"]*)"|'([^']*)'|([^\s">]+))/g)) alvos.push(m[1] ?? m[2] ?? m[3]);
  for (const m of html.matchAll(/<meta[^>]+(?:og:image|twitter:image)(?:"| )[^>]*content=(?:"([^"]+)"|([^\s">]+))/g)) alvos.push(m[1] ?? m[2]);
  for (const m of html.matchAll(/\ssrcset="([^"]*)"/g)) for (const p of m[1].split(",")) alvos.push(p.trim().split(/\s+/)[0]);

  for (let alvo of alvos) {
    alvo = alvo.replace(/&amp;/g, "&");
    if (!alvo || /^(mailto:|tel:|javascript:|data:|blob:)/.test(alvo)) continue;
    if (alvo.startsWith("http://")) {
      inseguros.push(`${rotaDaPagina} -> ${alvo}`);
      continue;
    }
    if (/^https?:\/\//.test(alvo)) {
      if (!alvo.startsWith(SITE)) continue;
      alvo = alvo.slice(SITE.length) || "/";
    }
    if (alvo.startsWith("//")) continue;
    total++;
    if (alvo.startsWith("#")) {
      if (alvo.length > 1 && !ids.has(decodeURIComponent(alvo.slice(1)))) quebrados.push(`${rotaDaPagina} -> ${alvo} (âncora)`);
      continue;
    }
    if (FUNCOES.some((f) => alvo.startsWith(f))) continue;
    const absoluto = alvo.startsWith("/") ? alvo : path.posix.join(rotaDaPagina, alvo);
    if (!existe(absoluto)) quebrados.push(`${rotaDaPagina} -> ${alvo}`);
    else if (absoluto.includes("#")) {
      // âncora em outra página do site
      const [pg, id] = absoluto.split("#");
      const f = fs.existsSync(path.join(dist, pg, "index.html")) ? path.join(dist, pg, "index.html") : path.join(dist, pg);
      if (id && f.endsWith(".html") && !new RegExp(`\\sid=["']?${id}["'\\s>]`).test(fs.readFileSync(f, "utf-8"))) quebrados.push(`${rotaDaPagina} -> ${alvo} (âncora)`);
    }
  }
}

console.log(`${paginas.length} páginas, ${total} links internos conferidos.`);
if (inseguros.length) console.log(`Links http:// inseguros (${inseguros.length}):\n  ${[...new Set(inseguros)].join("\n  ")}`);
if (quebrados.length) {
  const unicos = [...new Set(quebrados)];
  console.log(`Links quebrados (${unicos.length}):\n  ${unicos.slice(0, 60).join("\n  ")}`);
}
process.exit(quebrados.length || inseguros.length ? 1 : 0);

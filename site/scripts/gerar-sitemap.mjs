// Gera dist/sitemap.xml a partir das páginas que o build realmente criou (uma por index.html), para o mapa do
// site nunca ficar desatualizado. Roda depois do "astro build" (npm run build). Fora do mapa: 404, /mapa/ (alias da raiz), páginas de
// uso interno (/frota/ só existe no computador do gabinete) e arquivos que não são páginas.
// Uso: node scripts/gerar-sitemap.mjs [pasta-do-build] [endereço-do-site]
import fs from "node:fs";
import path from "node:path";

const dist = path.resolve(process.argv[2] ?? "dist");
const site = (process.argv[3] ?? "https://mapatransportes.com").replace(/\/$/, "");
// /mapa/ serve o mesmo mapa da raiz (alias com canonical "/"): fica fora do sitemap para não duplicar.
const FORA = new Set(["/frota/", "/mapa/"]);

function paginas(pasta, rel = "") {
  const achadas = [];
  for (const item of fs.readdirSync(path.join(pasta, rel), { withFileTypes: true })) {
    const caminho = path.posix.join(rel, item.name);
    if (item.isDirectory()) {
      if (["_astro", "dados", "frames", "marca", "parceiros"].includes(item.name) && !rel) continue;
      achadas.push(...paginas(pasta, caminho));
    } else if (item.name === "index.html") {
      achadas.push(rel ? `/${rel}/` : "/");
    }
  }
  return achadas;
}

const urls = paginas(dist)
  .filter((u) => !FORA.has(u))
  .sort();
const corpo = urls.map((u) => `  <url><loc>${site}${u}</loc></url>`).join("\n");
fs.writeFileSync(
  path.join(dist, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${corpo}\n</urlset>\n`,
);
console.log(`sitemap.xml: ${urls.length} páginas`);

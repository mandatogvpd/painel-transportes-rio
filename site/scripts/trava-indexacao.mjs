// Trava de indexação para a prévia do teste fechado (docs/OPERACAO.md, "Prévia do teste fechado").
// Roda no fim do build (npm run build). Só age com PUBLIC_BLOQUEAR_INDEXACAO=1 no ambiente do build:
//   - põe <meta name="robots" content="noindex, nofollow"> em todas as páginas;
//   - acrescenta "X-Robots-Tag: noindex, nofollow" a todas as respostas (_headers da Cloudflare Pages);
//   - troca o robots.txt por "Disallow: /" e apaga o sitemap.xml.
// Sem a variável (o caso da publicação em mapatransportes.com), não mexe em nada e só confere que nenhuma
// página saiu com noindex. A publicação (.github/workflows/publicar.yml) também barra um build travado.
// Uso: node scripts/trava-indexacao.mjs [pasta-do-build]
import fs from "node:fs";
import path from "node:path";

const dist = path.resolve(process.argv[2] ?? "dist");
const travar = process.env.PUBLIC_BLOQUEAR_INDEXACAO === "1";
const META = '<meta name="robots" content="noindex, nofollow">';

function paginas(rel = "") {
  const achadas = [];
  for (const item of fs.readdirSync(path.join(dist, rel), { withFileTypes: true })) {
    const caminho = path.posix.join(rel, item.name);
    if (item.isDirectory()) {
      if (!rel && ["_astro", "dados", "frames"].includes(item.name)) continue;
      achadas.push(...paginas(caminho));
    } else if (item.name.endsWith(".html")) achadas.push(caminho);
  }
  return achadas;
}

/** Prévias internas que levam noindex de propósito (a vinheta de abertura em teste). A publicação (publicar.yml) continua barrando. */
const PREVIAS = new Set(["preview-intro/index.html"]);

const lista = paginas();
if (!travar) {
  const travadas = lista.filter((p) => !PREVIAS.has(p) && fs.readFileSync(path.join(dist, p), "utf8").includes('content="noindex'));
  if (travadas.length) {
    console.error(`trava-indexacao: ${travadas.length} página(s) com noindex sem PUBLIC_BLOQUEAR_INDEXACAO=1 (ex.: ${travadas[0]}).`);
    process.exit(1);
  }
  console.log("trava-indexacao: desligada (site indexável).");
} else {
  for (const p of lista) {
    const arquivo = path.join(dist, p);
    const html = fs.readFileSync(arquivo, "utf8");
    if (html.includes(META)) continue;
    fs.writeFileSync(arquivo, html.replace(/<head([^>]*)>/i, `<head$1>${META}`));
  }
  fs.writeFileSync(
    path.join(dist, "robots.txt"),
    "# Prévia do teste fechado: fora dos buscadores (PUBLIC_BLOQUEAR_INDEXACAO=1).\nUser-agent: *\nDisallow: /\n",
  );
  fs.rmSync(path.join(dist, "sitemap.xml"), { force: true });
  const cabecalhos = path.join(dist, "_headers");
  const atual = fs.existsSync(cabecalhos) ? fs.readFileSync(cabecalhos, "utf8") : "";
  if (!atual.includes("X-Robots-Tag")) {
    fs.writeFileSync(
      cabecalhos,
      `${atual.replace(/\s*$/, "\n")}# Prévia do teste fechado: nenhuma resposta entra nos buscadores.\n/*\n  X-Robots-Tag: noindex, nofollow\n`,
    );
  }
  console.log(`trava-indexacao: LIGADA. ${lista.length} páginas com noindex, robots.txt com Disallow: /, sem sitemap.`);
}

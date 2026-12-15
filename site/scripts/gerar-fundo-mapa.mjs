// Gera as imagens leves da vista inicial do mapa (site/public/mapa-fundo/claro.webp e escuro.webp), mostradas atrás da
// interface por algumas centenas de milissegundos, até o MapLibre desenhar a primeira tela (layouts/Mapa.astro).
//
// A imagem é o próprio mapa-base SEM os rótulos (os nomes chegam com o mapa de verdade, sem texto em dobro), sem ônibus,
// sem trilhos e sem nada ao vivo, desenhado pelo MapLibre com o estilo de
// /api/estilo (o mesmo que o site usa) no mesmo centro e zoom da abertura (lib/mapa-estilo-base.js). Cobre 2000 x 1300 px
// de tela (o que passar disso fica na cor de fundo do mapa). É desenhada em resolução cheia (linhas finas, como no mapa de
// verdade) e reduzida para 60% ao gravar, para pesar ~20 KB.
//
// Uso (precisa do site construído e do `wrangler pages dev site/dist --port 8788` rodando, e do Chrome instalado):
//   node scripts/gerar-fundo-mapa.mjs [http://127.0.0.1:8788]
// Depois de gerar de novo, suba VERSAO_FUNDO em src/scripts/mapa-cabecalho.js (o navegador guarda a imagem por um dia).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import sharp from "sharp";

import { CENTRO_RIO, LIMITES_RIO, ZOOM_INICIAL, ZOOM_MINIMO_DO_MAPA } from "../src/lib/mapa-estilo-base.js";

const BASE = process.argv[2] ?? "http://127.0.0.1:8788";
const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LARGURA = 2000;
const ALTURA = 1300;
const ESCALA = 0.6;
const QUALIDADE = 45;
const CHROME = process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";

const astro = fs.readdirSync(path.join(raiz, "dist/_astro"));
const maplibre = astro.find((n) => /^maplibre-gl\.[\w-]+\.js$/.test(n));
const worker = astro.find((n) => /^maplibre-gl-worker\.[\w-]+\.mjs$/.test(n));
if (!maplibre || !worker) throw new Error("Construa o site antes (npm run build): o MapLibre de dist/_astro é usado aqui.");

const pagina = (tema) => `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;height:100%;overflow:hidden}#m{position:absolute;inset:0}.maplibregl-canvas{position:absolute;left:0;top:0}
</style></head><body><div id="m"></div><script type="module">
const ml = await import("/_astro/${maplibre}");
ml.setWorkerUrl("/_astro/${worker}");
const estilo = await fetch("/api/estilo?tema=${tema}").then((r) => r.json());
estilo.layers = estilo.layers.filter((c) => c.type !== "symbol");
const map = new ml.Map({ container: "m", style: estilo, center: ${JSON.stringify(CENTRO_RIO)}, zoom: ${ZOOM_INICIAL}, minZoom: ${ZOOM_MINIMO_DO_MAPA},
  maxBounds: ${JSON.stringify(LIMITES_RIO)}, attributionControl: false, interactive: false, fadeDuration: 0 });
map.once("idle", () => { window.__pronto = true; });
</script></body></html>`;

const navegador = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const saida = path.join(raiz, "public/mapa-fundo");
fs.mkdirSync(saida, { recursive: true });
for (const tema of ["claro", "escuro"]) {
  const ctx = await navegador.newContext({ viewport: { width: LARGURA, height: ALTURA }, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  await p.route(`${BASE}/__gerar-fundo`, (rota) => rota.fulfill({ contentType: "text/html; charset=utf-8", body: pagina(tema) }));
  await p.goto(`${BASE}/__gerar-fundo`);
  await p.waitForFunction(() => window.__pronto, null, { timeout: 120_000 });
  await p.waitForTimeout(500);
  const png = await p.screenshot({ type: "png" });
  const arquivo = path.join(saida, `${tema}.webp`);
  await sharp(png).resize(Math.round(LARGURA * ESCALA), Math.round(ALTURA * ESCALA), { kernel: "lanczos3" }).webp({ quality: QUALIDADE, effort: 6 }).toFile(arquivo);
  const meta = await sharp(arquivo).metadata();
  console.log(`${tema}.webp: ${meta.width} x ${meta.height}, ${(fs.statSync(arquivo).size / 1024).toFixed(1)} KB`);
  await ctx.close();
}
await navegador.close();

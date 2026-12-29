// Pós-build (roda depois do "astro build", em `npm run build`): deixa o HTML gerado mais rápido em rede lenta
// (3G) e em celular fraco, sem mudar nada do que a pessoa vê. Cinco ajustes, todos medidos em
// docs/OPERACAO.md ("Desempenho em rede lenta"):
//   1. CSS no próprio HTML: o navegador não precisa de uma viagem extra à rede para pintar a primeira tela.
//      Nas páginas de conteúdo entram todas as folhas; na do mapa ("/mapa/") só as da moldura
//      (CabecaComum e Mapa), e as da ilha do mapa chegam logo depois, sem travar a pintura.
//   2. modulepreload: o navegador baixa em paralelo o JavaScript que as ilhas e os scripts da página vão pedir
//      em cadeia (cada nível da cadeia custa uma viagem à rede).
//   3. Mapa: o script do <head> do mapa sobe para antes de tudo; preconnect ao OpenFreeMap e preload das letras do mapa
//      (negrito dos números dos agrupamentos de ônibus e regular dos nomes), liberado pelo portão "depois do MapLibre"
//      (data-href), que só seriam pedidas depois de o estilo carregar. O estilo do mapa-base
//      vem pronto de /api/estilo, pedido no <head> (src/scripts/mapa-cabecalho.js). As folhas das telas que não aparecem
//      na abertura (Menu, Rankings...) baixam com prioridade baixa.
//   4. Fontes críticas (as letras da primeira tela) pré-carregadas, no máximo três por página.
//   5. Imagem da logo do tema que não está em uso não é baixada (loading="lazy" em elemento escondido).
// Sem dependências; idempotente (rodar duas vezes não muda nada). Uso: node scripts/otimizar-html.mjs [pasta-do-build]
import fs from "node:fs";
import path from "node:path";

const dist = path.resolve(process.argv[2] ?? "dist");
const ASTRO = path.join(dist, "_astro");
const PASTAS_FORA = new Set(["_astro", "dados", "frames", "marca", "parceiros"]);
/** Teto de CSS (bytes, sem compressão) que entra no HTML de uma página. Acima disso, fica como arquivo. */
const LIMITE_CSS_INLINE = 240 * 1024;
/**
 * Páginas do mapa: a ilha (client:only) traz o próprio CSS, que não precisa travar a primeira pintura. A folha da
 * moldura (barra do topo etc.) não tem nome fixo (o Astro nomeia pelo primeiro componente que a usa), então se
 * reconhece pelo conteúdo: a global (CabecaComum) ou a que traz a barra do topo do mapa (.mapa-topo).
 */
const ehMoldura = (nome, css) => /^CabecaComum\./.test(nome) || css.includes(".mapa-topo");
const PAGINAS_DO_MAPA = new Set(["mapa/index.html"]);
const MAX_PRELOADS = 70;
/** Letras 0-255 do mapa (OpenFreeMap) usadas na primeira tela. */
const LETRAS_DO_MAPA = ["Noto%20Sans%20Bold", "Noto%20Sans%20Regular"].map((f) => `https://tiles.openfreemap.org/fonts/${f}/0-255.pbf`);
/** Folhas da ilha do mapa que a primeira tela usa (as outras são de telas abertas depois, e baixam com prioridade baixa). */
const FOLHAS_DA_ABERTURA = /^(MapaVivo|BoasVindas)\./;

const lerTexto = (arq) => fs.readFileSync(arq, "utf8");
const cacheTexto = new Map();
const texto = (arq) => {
  if (!cacheTexto.has(arq)) cacheTexto.set(arq, lerTexto(arq));
  return cacheTexto.get(arq);
};

function paginas(rel = "") {
  const achadas = [];
  for (const item of fs.readdirSync(path.join(dist, rel), { withFileTypes: true })) {
    const caminho = path.posix.join(rel, item.name);
    if (item.isDirectory()) {
      if (!rel && PASTAS_FORA.has(item.name)) continue;
      achadas.push(...paginas(caminho));
    } else if (item.name === "index.html" || (!rel && item.name === "404.html")) achadas.push(caminho);
  }
  return achadas;
}

/** Arquivos .js que um arquivo importa de forma estática (`from"./x.js"` e `import"./x.js"`), não os dinâmicos. */
function importsEstaticos(nome) {
  const arq = path.join(ASTRO, nome);
  if (!fs.existsSync(arq)) return [];
  return [...texto(arq).matchAll(/(?:from|import)\s*["']\.\/([^"']+\.m?js)["']/g)].map((m) => m[1]);
}

/** Fecho dos imports estáticos de uma lista de arquivos (na ordem em que o navegador vai precisar deles). */
function fechamento(entradas) {
  const vistos = new Set();
  const fila = [...entradas];
  while (fila.length) {
    const n = fila.shift();
    if (vistos.has(n)) continue;
    vistos.add(n);
    fila.push(...importsEstaticos(n));
  }
  return [...vistos];
}

const nomeAstro = (url) => (url?.startsWith("/_astro/") ? decodeURI(url.slice("/_astro/".length).split(/[?#]/)[0]) : null);

function fontesCriticas(html, ehMapa) {
  // Procura no CSS que ficou no HTML (ou nas folhas) os arquivos woff2 do subconjunto latino.
  const css = [...html.matchAll(/<style>([^<]*)<\/style>/g)].map((m) => m[1]).join("\n");
  const achar = (re) => css.match(re)?.[0];
  const quero = [
    achar(/\/_astro\/source-sans-3-latin-400-normal\.[\w-]+\.woff2/),
    achar(/\/_astro\/source-sans-3-latin-600-normal\.[\w-]+\.woff2/),
    ehMapa ? null : achar(/\/_astro\/archivo-condensada-900\.[\w-]+\.woff2/),
  ].filter(Boolean);
  return quero.slice(0, 3);
}

let alteradas = 0;
let bytesInline = 0;
const resumo = [];

for (const rel of paginas()) {
  const arq = path.join(dist, rel);
  let html = lerTexto(arq);
  if (html.includes("data-otimizado")) continue; // já passou por aqui
  const antes = html.length;
  const ehMapa = PAGINAS_DO_MAPA.has(rel);

  // --- 1. CSS no HTML ---------------------------------------------------------------------------
  const folhas = [...html.matchAll(/<link rel="stylesheet" href="(\/_astro\/[^"]+\.css)">/g)].map((m) => ({ tag: m[0], href: m[1], nome: nomeAstro(m[1]) }));
  const atrasadas = [];
  if (folhas.length) {
    const incluir = ehMapa ? folhas.filter((f) => ehMoldura(f.nome, texto(path.join(ASTRO, f.nome)))) : folhas;
    const total = incluir.reduce((s, f) => s + texto(path.join(ASTRO, f.nome)).length, 0);
    if (total <= LIMITE_CSS_INLINE) {
      for (const f of incluir) {
        html = html.replace(f.tag, () => `<style>${texto(path.join(ASTRO, f.nome))}</style>`);
        bytesInline += texto(path.join(ASTRO, f.nome)).length;
      }
      if (ehMapa) {
        for (const f of folhas.filter((x) => !incluir.includes(x))) {
          atrasadas.push(f.href);
          // preload (prioridade alta) e vira folha ao chegar; sem JavaScript, a ilha do mapa nem existe.
          const baixa = FOLHAS_DA_ABERTURA.test(f.nome) ? "" : ' fetchpriority="low"';
          html = html.replace(f.tag, () => `<link rel="preload" as="style"${baixa} href="${f.href}" onload="this.onload=null;this.rel='stylesheet'">`);
        }
      }
    }
  }

  // --- 2. modulepreload -------------------------------------------------------------------------
  const scriptsDaPagina = [...html.matchAll(/<script type="module" src="(\/_astro\/[^"]+)"/g)].map((m) => nomeAstro(m[1]));
  const ilhas = [...html.matchAll(/<astro-island\b[^>]*>/g)].map((m) => m[0]);
  const entradas = [];
  for (const tag of ilhas) {
    const cliente = tag.match(/\bclient="([^"]+)"/)?.[1];
    if (cliente === "visible" || cliente === "media" || cliente === "idle") continue; // só quando aparecem (ou com o aparelho ocioso, depois do load): não disputam a largura de banda
    const comp = nomeAstro(tag.match(/component-url="([^"]+)"/)?.[1]);
    const rend = nomeAstro(tag.match(/renderer-url="([^"]+)"/)?.[1]);
    if (rend) entradas.push(rend);
    if (comp) entradas.push(comp);
  }
  entradas.push(...scriptsDaPagina);
  let preloads = fechamento(entradas).filter((n) => !scriptsDaPagina.includes(n));
  if (ehMapa) {
    // O MapLibre é importado dinamicamente pelo MapaVivo, mas é sempre usado: baixa junto, atrás do resto.
    const mapa = fs.readdirSync(ASTRO).find((n) => /^maplibre-gl\.[\w-]+\.js$/.test(n));
    if (mapa) preloads = [...new Set([...preloads, ...fechamento([mapa])])];
  }
  preloads = preloads.slice(0, MAX_PRELOADS);

  // --- 3. mapa-base e 4. fontes -----------------------------------------------------------------
  const cabeca = [];
  if (ehMapa) {
    cabeca.push('<link rel="preconnect" href="https://tiles.openfreemap.org" crossorigin>');
    // Letras: no HTML, mas com data-href (sem baixar ainda). O portão do <head> (src/scripts/mapa-cabecalho.js) põe o href
    // quando o arquivo do MapLibre termina de chegar; assim, em rede lenta, elas não disputam a banda com o próprio MapLibre.
    // O worker NÃO tem preload: o navegador não aproveita um preload ainda em andamento para um "new Worker" e baixava os
    // 512 KB duas vezes; o MapLibre já pede o worker (prewarm) logo que chega (src/lib/mapa-boot.js).
    // Em rede lenta, o portão só libera a negrito (números dos ônibus); as outras levam data-so-rede-rapida.
    const depois = (href, i) => `<link rel="preload" as="fetch" crossorigin data-depois-do-maplibre${i > 0 ? " data-so-rede-rapida" : ""} data-href="${href}">`;
    LETRAS_DO_MAPA.forEach((l, i) => cabeca.push(depois(l, i)));
  }
  for (const f of fontesCriticas(html, ehMapa)) cabeca.push(`<link rel="preload" as="font" type="font/woff2" href="${f}" crossorigin>`);
  for (const n of preloads) cabeca.push(`<link rel="modulepreload" href="/_astro/${n}">`);

  // O script do <head> do mapa (src/scripts/mapa-cabecalho.js: pede /api/vivo, /api/estilo, cores.json e a imagem de fundo)
  // sobe para antes de todos os preloads: esses pedidos pequenos saem primeiro, à frente dos ~30 módulos de JavaScript.
  const roteiro = ehMapa ? html.match(/<script data-mapa-cabecalho>[\s\S]*?<\/script>/) : null;
  if (roteiro) {
    html = html.replace(roteiro[0], "");
    cabeca.unshift(roteiro[0]);
  }

  // Vinheta de abertura (components/abertura/AberturaCabeca.astro, hoje só em /preview-intro/): decide e pede a foto antes dos módulos.
  const abertura = html.match(/<script data-abertura-cabeca[^>]*>[\s\S]*?<\/script>/);
  if (abertura) {
    html = html.replace(abertura[0], "");
    cabeca.unshift(abertura[0]);
  }

  if (cabeca.length) {
    const ancora = html.match(/<meta name="viewport"[^>]*>/);
    if (ancora) html = html.replace(ancora[0], () => `${ancora[0]}${cabeca.join("")}`);
  }

  // --- 5. logo do tema que não aparece ------------------------------------------------------------
  html = html.replace(/<img class="logo ([^"]*?--(?:claro|escuro))"/g, '<img loading="lazy" class="logo $1"');

  html = html.replace("<head>", "<head><!--data-otimizado-->");
  fs.writeFileSync(arq, html);
  alteradas++;
  resumo.push(`${rel}: ${((html.length - antes) / 1024).toFixed(0)} KB a mais no HTML, ${preloads.length} modulepreload${atrasadas.length ? `, ${atrasadas.length} folhas depois da pintura` : ""}`);
}

console.log(`otimizar-html: ${alteradas} páginas ajustadas (${(bytesInline / 1024 / 1024).toFixed(1)} MB de CSS no HTML).`);
for (const l of resumo.filter((r) => /^(index|mapa|inicio|painel)\//.test(r) || r.startsWith("index.html")).slice(0, 6)) console.log("  " + l);

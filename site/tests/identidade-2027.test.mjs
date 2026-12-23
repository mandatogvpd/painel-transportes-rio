// Identidade 2027 (pente-fino de 18/12/2026): logo com nome novo (sem cache da antiga), ícone do No Ponto Rio,
// imagens de compartilhar e cartão de Stories na paleta do guia, assinatura aprovada e nada do manual antigo.
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import sharp from "sharp";

const ler = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("logo: as páginas usam o nome com o ano (pd2027-*) e o nome antigo continua servindo a logo nova", () => {
  const logo = ler("../src/components/marca/Logo.astro");
  assert.match(logo, /\/marca\/pd2027-/);
  assert.doesNotMatch(logo, /\/marca\/pedroduarte-/);
  const menu = ler("../src/components/ilhas/MenuRapido.jsx");
  assert.match(menu, /pd2027-preta\.svg/);
  assert.match(menu, /pd2027-branca\.svg/);
  // barra do topo do painel (Base.astro): logo oficial, não o nome do gabinete digitado
  const base = ler("../src/layouts/Base.astro");
  assert.match(base, /<SloganBarra /);
  assert.doesNotMatch(base, /marca__gabinete/);
  const rota = ler("../src/pages/marca/[arquivo].svg.ts");
  assert.match(rota, /pedroduarte-\$\{variante\}/, "nome antigo ainda gerado (links e caches antigos recebem a logo nova)");
  assert.match(rota, /pd2027-/);
});

test("ícone do No Ponto Rio: o pino da logo em branco, miolo ciano e quadrado marinho, sem fonte digitada nem o PD antigo", async () => {
  const { iconeSvg, LETRAS_LOGO, PINO_LOGO } = await import("../src/lib/logo-no-ponto.js");
  assert.ok(LETRAS_LOGO.endsWith(PINO_LOGO), "o pino é o mesmo desenho do O de RIO");
  const svg = iconeSvg(64);
  assert.ok(svg.includes(PINO_LOGO));
  assert.match(svg, /<rect[^>]*fill="#0E2C4F"\/><g[\s\S]*<path fill="#FFFFFF"[\s\S]*<circle[^>]*fill="#00BCE8"/);
  assert.doesNotMatch(svg, /<text|font-family/i);
  assert.doesNotMatch(ler("../src/lib/marca.js"), /iconeSvg|AZUL_ICONE/, "o ícone PD saiu do código");
});

test("favicon.ico: 16, 32 e 48 px, com as cores do ícone novo", async () => {
  const { iconePng } = await import("../src/lib/compartilhar.js");
  const png = iconePng(48);
  assert.equal(await corEm(png, 24, 2), "#0e2c4f", "fundo marinho");
  assert.equal(await corEm(png, 24, 19), "#00bce8", "miolo ciano");
  assert.equal(await corEm(png, 24, 36), "#ffffff", "pino branco");
  assert.match(ler("../src/pages/favicon.ico.ts"), /TAMANHOS = \[16, 32, 48\]/);
});

const corEm = async (png, x, y) => {
  const { data, info } = await sharp(Buffer.from(png)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const i = (y * info.width + x) * info.channels;
  return "#" + [data[i], data[i + 1], data[i + 2]].map((v) => v.toString(16).padStart(2, "0")).join("");
};

test("imagens de compartilhar: capa azul #005A91, faixa azul escuro #003A5D e pé branco (sem degradê)", async () => {
  const { imagemGeral, imagemLinha } = await import("../src/lib/compartilhar.js");
  const faixa = [{ rotulo: "Dados até", valor: "16/12/2026" }, { rotulo: "Fonte", valor: "Prefeitura do Rio" }];
  for (const png of [imagemGeral({ titulo: "Teste", subtitulo: "Resumo de teste", faixa }), imagemLinha({ codigo: "000", nome: "Linha de teste", faixa })]) {
    const { width, height } = await sharp(Buffer.from(png)).metadata();
    assert.deepEqual([width, height], [1200, 630]);
    assert.equal(await corEm(png, 5, 5), "#005a91", "capa");
    assert.equal(await corEm(png, 1195, 5), "#005a91", "capa sem degradê");
    assert.equal(await corEm(png, 600, 520), "#ffffff", "pé branco");
  }
  const fonte = ler("../src/lib/compartilhar.js");
  assert.match(fonte, /#003A5D/i);
  assert.doesNotMatch(fonte, /linearGradient/);
});

test("Stories: assinatura do site, áreas seguras de 250 px e paleta 2027", async () => {
  const stories = await import("../src/lib/cartao-stories.js");
  assert.equal(stories.LARGURA, 1080);
  assert.equal(stories.ALTURA, 1920);
  assert.equal(stories.TOPO_SEGURO, 250);
  assert.equal(stories.BASE_SEGURA, 1920 - 250);
  const fonte = ler("../src/lib/cartao-stories.js");
  assert.match(fonte, /quebrar\(ctx, ASSINATURA/);
  assert.match(fonte, /#003a5d/i);
  const acoes = ler("../src/lib/acoes.ts");
  assert.match(acoes, /LOGO = "\/marca\/no-ponto-rio-fundo-escuro\.svg"/, "logo do projeto na capa");
  assert.match(acoes, /LOGO_PEDRO = "\/marca\/pd2027-branca\.svg"/, "logo do Pedro na assinatura");
});

test("relatório executivo: rodapé com logo preta, assinatura e número da página em azul", () => {
  const rel = ler("../src/lib/relatorio-paginas.ts");
  assert.match(rel, /texto\.append\(ASSINATURA,/);
  assert.match(rel, /\/marca\/pd2027-preta\.svg/);
  assert.match(rel, /\$\{GABINETE\} · Câmara Municipal do Rio de Janeiro/);
  const css = ler("../src/styles/relatorio.css");
  assert.match(css, /\.nt-rodape__num[^}]*font-weight:\s*700[^}]*var\(--nt-azul\)|\.nt-rodape__num[^}]*var\(--nt-azul\)[^}]*font-weight:\s*700/s);
});

test("nada do manual antigo no código do site (Comfortaa, VEREADOR DO RIO, paleta #0D3567/#02B2EA/#08E0E9)", () => {
  const raiz = new URL("../src/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
  const achados = [];
  const andar = (dir) => {
    for (const n of readdirSync(dir)) {
      const p = join(dir, n);
      if (statSync(p).isDirectory()) andar(p);
      else if (/\.(astro|jsx?|tsx?|css|mjs)$/.test(n)) {
        // tira comentários de linha e de bloco: a explicação do que NÃO usar pode citar o antigo
        const sem = readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
        if (/comfortaa|VEREADOR DO RIO|#0d3567|#02b2ea|#08e0e9|rgb\(8 224 233/i.test(sem)) achados.push(p);
      }
    }
  };
  andar(raiz);
  assert.deepEqual(achados, []);
});

test("favicon: as páginas pedem o ícone com ?v= e o cache dos ícones é curto (quem já visitou recebe o novo)", () => {
  const cabeca = ler("../src/components/CabecaComum.astro");
  assert.match(cabeca, /href="\/favicon\.svg\?v=noponto"/);
  assert.match(cabeca, /href="\/favicon\.ico\?v=noponto"/);
  assert.match(cabeca, /href="\/apple-touch-icon\.png\?v=noponto"/);
  const headers = ler("../public/_headers");
  for (const rota of ["/favicon.*", "/icone-*.png", "/apple-touch-icon.png"]) {
    const bloco = headers.split(/\r?\n/).slice(headers.split(/\r?\n/).indexOf(rota) + 1)[0];
    const m = /max-age=(\d+)/.exec(bloco ?? "");
    assert.ok(m && Number(m[1]) <= 3600, `${rota}: cache de no máximo 1 hora (achei: ${bloco?.trim()})`);
  }
});

test("landing no celular: até 599 px os links ficam curtos e se juntam, para não encostar nos botões", () => {
  const css = ler("../src/styles/landing.css");
  assert.match(css, /@media \(max-width: 599px\)[\s\S]*?\.lp-topo__painel-mais/, "'ao vivo' e 'de dados' escondidos até 599 px");
  for (const largura of [399, 359]) assert.match(css, new RegExp(`@media \\(max-width: ${largura}px\\) \\{[\\s\\S]*?\\.lp-topo__nav a`), `faixa de ${largura} px`);
});

test("ponto guardado: o símbolo é um pino de traço (não o ônibus nem a estrela), sem herdar o amarelo da estrela", () => {
  const mapa = ler("../src/components/ilhas/MapaVivo.jsx");
  assert.match(mapa, /mv-favorita__icone[^>]*><Icone icone=\{Location01Icon\}/);
  const css = ler("../src/styles/mapa.css");
  assert.match(css, /\.mv-favoritas--pontos \.mv-favorita__icone svg path \{\s*fill: none;/);
});

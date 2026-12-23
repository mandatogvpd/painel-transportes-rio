// Ajustes de 22/12/2026: nome do projeto num arquivo só, logo do Pedro sempre com link para o Instagram, sem a logo da Comissão de
// Assuntos Urbanos e sem nenhuma referência ao 1746 nas telas. Rodar: npm --prefix site run testar
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { ASSINATURA, INSTAGRAM_PEDRO, NOME, NOME_CURTO, SLOGAN } from "../src/lib/identidade.js";
import { logoNoPontoSvg } from "../src/lib/logo-no-ponto.js";

const raiz = fileURLToPath(new URL("../src/", import.meta.url));
const arquivos = [];
const andar = (dir) => {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) andar(p);
    else if (/\.(astro|jsx?|tsx?)$/.test(n)) arquivos.push(p);
  }
};
andar(raiz);
// Sem comentários: a explicação do que saiu pode citar o que era antes.
const semComentario = (p) =>
  readFileSync(p, "utf8").replace(/<!--[\s\S]*?-->/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const comTexto = (re) => arquivos.filter((p) => re.test(semComentario(p))).map((p) => p.slice(raiz.length).replaceAll("\\", "/"));

test("o nome do projeto só está escrito em identidade.js (e no sw.js, igual)", () => {
  assert.deepEqual(comTexto(new RegExp(NOME)), ["lib/identidade.js"]);
  assert.ok(readFileSync(new URL("../public/sw.js", import.meta.url), "utf8").includes(NOME), "public/sw.js com o nome de hoje");
  assert.ok(NOME_CURTO.length <= 15);
});

test("nome oficial 'No Ponto Rio', com espaços, e nada do nome antigo no site", () => {
  assert.equal(NOME, "No Ponto Rio");
  assert.deepEqual(comTexto(/(Mapa|Painel) de Transportes do Rio|NoPonto Rio|No PontoRio/i), []);
  assert.doesNotMatch(readFileSync(new URL("../public/sw.js", import.meta.url), "utf8"), /Transportes do Rio/);
});

test("logo provisória: letras marinho no claro e brancas no escuro, ponto ciano nas duas", () => {
  assert.match(logoNoPontoSvg("fundo-claro"), /fill="#081b45"[\s\S]*fill="#00bce8"/);
  assert.match(logoNoPontoSvg("fundo-escuro"), /fill="#ffffff"[\s\S]*fill="#00bce8"/);
});

test("a assinatura só está escrita em identidade.js, e a Comissão de Assuntos Urbanos só aparece nela, em texto (sem logo)", () => {
  assert.deepEqual(comTexto(new RegExp(ASSINATURA)), ["lib/identidade.js"]);
  assert.equal(ASSINATURA, "Idealizado pelo mandato do vereador Pedro Duarte, presidente da Comissão de Assuntos Urbanos");
  assert.deepEqual(comTexto(/Comissão de Assuntos Urbanos/), ["lib/identidade.js"]);
  assert.deepEqual(comTexto(/comissao-(marinho|branca)|LogoComissao/), []);
});

test("slogan escrito só em identidade.js e usado só pela barra do topo", () => {
  assert.equal(SLOGAN, "De olho no transporte");
  assert.deepEqual(comTexto(new RegExp(SLOGAN)), ["lib/identidade.js"]);
  assert.deepEqual(comTexto(/\bSLOGAN\b/).filter((p) => !p.endsWith(".d.ts")), ["components/marca/SloganBarra.astro", "lib/identidade.js"]);
});

test("nenhuma tela fala do 1746", () => {
  assert.deepEqual(comTexto(/(^|\D)1746(\D|$)/m), []);
});

test("a logo do Pedro (acima da pergunta e no rodapé) leva ao Instagram, e nenhuma barra tem mais 'Nossa Plataforma'", () => {
  assert.equal(INSTAGRAM_PEDRO, "https://www.instagram.com/pedroduarterio/");
  const logo = readFileSync(join(raiz, "components/marca/LogoPedro.astro"), "utf8");
  assert.match(logo, /href=\{INSTAGRAM_PEDRO\} target="_blank" rel="noopener noreferrer"/);
  assert.deepEqual(comTexto(/Nossa Plataforma/), []);
  for (const l of ["Landing", "Mapa", "Base"]) {
    const t = readFileSync(join(raiz, `layouts/${l}.astro`), "utf8");
    assert.match(t, /<SloganBarra \/>/, `${l}: slogan na barra`);
    assert.match(t, /class="(lp-topo__inicio|mapa-topo__inicio|marca) logo-link" href="\/"/, `${l}: a logo do projeto leva ao início`);
    assert.match(t, /<LogoNoPonto \/>/, `${l}: logo do projeto na barra`);
  }
});

test("rodapé da landing: logo da Câmara do Rio ao lado da do Pedro, só na versão branca e sobre fundo escuro", () => {
  const rodape = readFileSync(join(raiz, "components/landing/Rodape.astro"), "utf8");
  assert.match(rodape, /<LogoPedro soBranca[^>]*\/>\s*<span class="lp-rodape__fio" aria-hidden="true"><\/span>\s*<LogoCamara /);
  assert.deepEqual(comTexto(/<LogoCamara /), ["components/landing/Rodape.astro"]);
});

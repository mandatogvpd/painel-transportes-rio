// Logo do Gabinete, conforme o brandbook (skill pedro-duarte-brandbook):
// - "pedro" em Comfortaa Regular e "duarte" em Comfortaa Bold, juntos, sempre na mesma linha;
// - embaixo, "VEREADOR DO RIO" em Comfortaa Regular, com 42% do tamanho e 0,18 em entre as letras;
// - sobre fundo claro: azul-escuro #0D3567 e "VEREADOR DO RIO" em #02B2EA;
//   sobre fundo azul: branco e "VEREADOR DO RIO" em ciano #08E0E9;
// - nunca separar "pedro" e "duarte" em duas linhas nem colorir "duarte" de ciano.
//
// O texto vira curvas (caminhos SVG) no build, a partir dos arquivos da fonte Comfortaa (licença
// OFL, pacote @fontsource/comfortaa). A página não baixa a fonte e a logo fica igual em qualquer
// aparelho. Roda só no build (Node).
import fs from "node:fs";
import path from "node:path";
import opentype from "opentype.js";

const TAMANHO = 100; // unidades do desenho: corpo da linha "pedroduarte"
const SUB = Math.round(TAMANHO * 0.42);
const ESPACO = 0.18; // em, entre as letras de "VEREADOR DO RIO"
const ALTURA_LINHA = 1.2;

export const CORES_MARCA = {
  azul: { nome: "#0D3567", sub: "#02B2EA" }, // sobre fundo claro
  branca: { nome: "#FFFFFF", sub: "#08E0E9" }, // sobre fundo azul
};

const fontes = new Map();

/**
 * Lê um arquivo de fonte (WOFF, TTF ou OTF; a biblioteca não lê WOFF2) uma vez por build. O caminho é
 * relativo à pasta do site (onde o build roda).
 */
export function lerArquivoDeFonte(relativo) {
  if (!fontes.has(relativo)) {
    const b = fs.readFileSync(path.resolve(process.cwd(), relativo));
    fontes.set(relativo, opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)));
  }
  return fontes.get(relativo);
}

/** Lê uma fonte WOFF de um pacote @fontsource instalado (uma vez por build). */
export function lerFonte(pacote, arquivo) {
  return lerArquivoDeFonte(path.join("node_modules", "@fontsource", pacote, "files", arquivo));
}

const comfortaa = (peso) => lerFonte("comfortaa", `comfortaa-latin-${peso}-normal.woff`);

/**
 * Escreve um texto em curvas, glifo a glifo (com o kerning da fonte e um espaço extra entre as
 * letras, como o `letter-spacing` do navegador). Devolve o caminho e onde o texto termina.
 */
export function escrever(fonte, texto, x, y, tamanho, espacamento = 0) {
  const escala = tamanho / fonte.unitsPerEm;
  const glifos = fonte.stringToGlyphs(texto);
  const caminho = new opentype.Path();
  let cx = x;
  glifos.forEach((g, i) => {
    caminho.extend(g.getPath(cx, y, tamanho));
    cx += g.advanceWidth * escala;
    if (i < glifos.length - 1) cx += fonte.getKerningValue(g, glifos[i + 1]) * escala + espacamento;
  });
  return { caminho, fim: cx };
}

/** Posição da linha de base dentro de uma linha de texto de altura ALTURA_LINHA (como no CSS). */
function linhaDeBase(fonte, tamanho) {
  const asc = (fonte.ascender / fonte.unitsPerEm) * tamanho;
  const desc = (-fonte.descender / fonte.unitsPerEm) * tamanho;
  return (ALTURA_LINHA * tamanho - (asc + desc)) / 2 + asc;
}

// Logo 2027 ("PEDRO DUARTE / O VEREADOR DA CIDADE"), arquivo oficial do gabinete em src/assets/marca/PD_PRETO.svg
// (recebido em 17/12/2026). O guia de 2027 só permite a logo preta (fundo claro) ou branca (fundo escuro, azul ou foto):
// nada de colorir, distorcer, girar ou trocar a fonte. Os caminhos são lidos do arquivo oficial, sem mexer no desenho.
// A variante "azul" mantém o nome antigo, mas agora sai PRETA (é a de fundo claro).
const ARQUIVO_PD = "src/assets/marca/PD_PRETO.svg";
const CORES_2027 = { azul: "#000000", branca: "#FFFFFF" };
let desenhoPd = null;

/** Lê o SVG oficial: caixa (viewBox) e os caminhos de "PEDRO DUARTE" e "O VEREADOR DA CIDADE". */
function lerLogoOficial() {
  if (desenhoPd) return desenhoPd;
  const svg = fs.readFileSync(path.resolve(process.cwd(), ARQUIVO_PD), "utf8");
  const [x, y, largura, altura] = svg.match(/viewBox="([^"]+)"/)[1].trim().split(/\s+/).map(Number);
  const caminhos = [...svg.matchAll(/<path[^>]*\sd="([^"]+)"/g)].map((m) => m[1]);
  desenhoPd = { caixa: { x, y, largura, altura }, caminhos };
  return desenhoPd;
}

/** Caixa e caminhos da logo. A logo 2027 é um bloco só; `alinhar` ficou por compatibilidade (as duas são iguais). */
export function desenhoMarca(_alinhar = "esquerda") {
  return lerLogoOficial();
}

/** Os caminhos da logo, já coloridos (para colocar dentro de outro SVG). */
export function caminhosMarca(variante = "azul", _alinhar = "esquerda") {
  const cor = CORES_2027[variante] ?? CORES_2027.azul;
  return `<g fill="${cor}">${lerLogoOficial().caminhos.map((d) => `<path d="${d}"/>`).join("")}</g>`;
}

/** SVG da logo. A altura vem do CSS; a largura acompanha a proporção. */
export function logoSvg({ variante = "azul", alinhar = "esquerda", classe = "" } = {}) {
  const { caixa } = desenhoMarca(alinhar);
  const vb = `${caixa.x} ${caixa.y} ${caixa.largura} ${caixa.altura}`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" class="${classe}" role="img" ` +
    `aria-label="Pedro Duarte, o vereador da cidade">${caminhosMarca(variante, alinhar)}</svg>`
  );
}

/**
 * Ícone do site (favicon): "p" regular e "d" bold, como na logo, em branco sobre o azul-escuro do
 * brandbook. O brandbook não traz um símbolo; esta é a forma reduzida proposta para a aba do
 * navegador (a logo inteira não se lê em 16 px).
 */
/**
 * Ícone "pd" em SVG. `mascaravel` (PWA, Rodada B): quadrado cheio, sem canto arredondado, com a marca dentro da zona segura
 * (círculo de 80% do lado), porque o Android recorta o ícone no formato do aparelho.
 */
export function iconeSvg(lado = 64, { mascaravel = false } = {}) {
  const regular = comfortaa(400);
  const negrito = comfortaa(700);
  const p = escrever(regular, "p", 0, 0, TAMANHO);
  const d = escrever(negrito, "d", p.fim, 0, TAMANHO);
  const caixas = [p, d].map((t) => t.caminho.getBoundingBox());
  const x0 = Math.min(...caixas.map((c) => c.x1));
  const y0 = Math.min(...caixas.map((c) => c.y1));
  const larg = Math.max(...caixas.map((c) => c.x2)) - x0;
  const alt = Math.max(...caixas.map((c) => c.y2)) - y0;
  const escala = (lado * (mascaravel ? 0.46 : 0.62)) / Math.max(larg, alt);
  const tx = (lado - larg * escala) / 2 - x0 * escala;
  const ty = (lado - alt * escala) / 2 - y0 * escala;
  const r = mascaravel ? 0 : Math.round(lado * 0.1875);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${lado} ${lado}">` +
    `<rect width="${lado}" height="${lado}" rx="${r}" fill="${CORES_MARCA.azul.nome}"/>` +
    `<g fill="#FFFFFF" transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${escala.toFixed(4)})">` +
    `<path d="${p.caminho.toPathData(1)}"/><path d="${d.caminho.toPathData(1)}"/></g></svg>`
  );
}

// Logo da Comissão de Assuntos Urbanos (arquivo oficial, só a versão branca: src/assets/marca/CAU_CMRJ_BRANCO.svg).
// Servida em /marca/comissao-marinho.svg (fundo claro) e /marca/comissao-branca.svg (fundo escuro): mesmo desenho,
// só a cor muda, como nas páginas (LogoComissao.astro usa a cor do texto).
const ARQUIVO_CAU = "src/assets/marca/CAU_CMRJ_BRANCO.svg";
export const CORES_COMISSAO = { marinho: "#0E2C4F", branca: "#FFFFFF" };
let desenhoCau = null;

/** Caixa e caminhos da logo da Comissão, lidos do arquivo oficial. */
export function desenhoComissao() {
  if (desenhoCau) return desenhoCau;
  const svg = fs.readFileSync(path.resolve(process.cwd(), ARQUIVO_CAU), "utf8");
  const [, , largura, altura] = svg.match(/viewBox="([^"]+)"/)[1].trim().split(/\s+/).map(Number);
  const caminhos = [...svg.matchAll(/<path[^>]*\sd="([^"]+)"/g)].map((m) => m[1]);
  desenhoCau = { caixa: { largura, altura }, caminhos };
  return desenhoCau;
}

/** SVG da logo da Comissão numa cor (marinho ou branca). */
export function comissaoSvg(variante = "marinho") {
  const { caixa, caminhos } = desenhoComissao();
  const cor = CORES_COMISSAO[variante] ?? CORES_COMISSAO.marinho;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${caixa.largura} ${caixa.altura}" role="img" ` +
    `aria-label="Comissão de Assuntos Urbanos da Câmara Municipal do Rio de Janeiro"><g fill="${cor}">` +
    caminhos.map((d) => `<path d="${d}"/>`).join("") +
    `</g></svg>`
  );
}

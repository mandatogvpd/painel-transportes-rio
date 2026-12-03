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

const desenhos = new Map();

/** Caminhos da logo, alinhada à esquerda (como a LogoAzul do brandbook) ou ao centro (LogoBranca). */
export function desenhoMarca(alinhar = "esquerda") {
  if (desenhos.has(alinhar)) return desenhos.get(alinhar);
  const regular = comfortaa(400);
  const negrito = comfortaa(700);
  const base1 = linhaDeBase(regular, TAMANHO);
  const base2 = ALTURA_LINHA * TAMANHO + linhaDeBase(regular, SUB);
  // Larguras de cada linha, para centralizar.
  const largura1 = escrever(negrito, "duarte", escrever(regular, "pedro", 0, 0, TAMANHO).fim, 0, TAMANHO).fim;
  const largura2 = escrever(regular, "VEREADOR DO RIO", 0, 0, SUB, ESPACO * SUB).fim;
  const maior = Math.max(largura1, largura2);
  const x1 = alinhar === "centro" ? (maior - largura1) / 2 : 0;
  const x2 = alinhar === "centro" ? (maior - largura2) / 2 : 0;

  const pedro = escrever(regular, "pedro", x1, base1, TAMANHO);
  const duarte = escrever(negrito, "duarte", pedro.fim, base1, TAMANHO);
  const vereador = escrever(regular, "VEREADOR DO RIO", x2, base2, SUB, ESPACO * SUB);
  const caixas = [pedro, duarte, vereador].map((t) => t.caminho.getBoundingBox());
  const x0 = Math.floor(Math.min(...caixas.map((c) => c.x1)));
  const y0 = Math.floor(Math.min(...caixas.map((c) => c.y1)));
  const xf = Math.ceil(Math.max(...caixas.map((c) => c.x2)));
  const yf = Math.ceil(Math.max(...caixas.map((c) => c.y2)));
  const desenho = {
    caixa: { x: x0, y: y0, largura: xf - x0, altura: yf - y0 },
    pedro: pedro.caminho.toPathData(1),
    duarte: duarte.caminho.toPathData(1),
    vereador: vereador.caminho.toPathData(1),
  };
  desenhos.set(alinhar, desenho);
  return desenho;
}

/** Os três caminhos da logo, já coloridos (para colocar dentro de outro SVG). */
export function caminhosMarca(variante = "azul", alinhar = "esquerda") {
  const d = desenhoMarca(alinhar);
  const c = CORES_MARCA[variante];
  return `<path fill="${c.nome}" d="${d.pedro}"/><path fill="${c.nome}" d="${d.duarte}"/><path fill="${c.sub}" d="${d.vereador}"/>`;
}

/** SVG da logo. A altura vem do CSS; a largura acompanha a proporção. */
export function logoSvg({ variante = "azul", alinhar = "esquerda", classe = "" } = {}) {
  const { caixa } = desenhoMarca(alinhar);
  const vb = `${caixa.x} ${caixa.y} ${caixa.largura} ${caixa.altura}`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" class="${classe}" role="img" ` +
    `aria-label="pedro duarte, vereador do Rio">${caminhosMarca(variante, alinhar)}</svg>`
  );
}

/**
 * Ícone do site (favicon): "p" regular e "d" bold, como na logo, em branco sobre o azul-escuro do
 * brandbook. O brandbook não traz um símbolo; esta é a forma reduzida proposta para a aba do
 * navegador (a logo inteira não se lê em 16 px).
 */
export function iconeSvg(lado = 64) {
  const regular = comfortaa(400);
  const negrito = comfortaa(700);
  const p = escrever(regular, "p", 0, 0, TAMANHO);
  const d = escrever(negrito, "d", p.fim, 0, TAMANHO);
  const caixas = [p, d].map((t) => t.caminho.getBoundingBox());
  const x0 = Math.min(...caixas.map((c) => c.x1));
  const y0 = Math.min(...caixas.map((c) => c.y1));
  const larg = Math.max(...caixas.map((c) => c.x2)) - x0;
  const alt = Math.max(...caixas.map((c) => c.y2)) - y0;
  const escala = (lado * 0.62) / Math.max(larg, alt);
  const tx = (lado - larg * escala) / 2 - x0 * escala;
  const ty = (lado - alt * escala) / 2 - y0 * escala;
  const r = Math.round(lado * 0.1875);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${lado} ${lado}">` +
    `<rect width="${lado}" height="${lado}" rx="${r}" fill="${CORES_MARCA.azul.nome}"/>` +
    `<g fill="#FFFFFF" transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${escala.toFixed(4)})">` +
    `<path d="${p.caminho.toPathData(1)}"/><path d="${d.caminho.toPathData(1)}"/></g></svg>`
  );
}

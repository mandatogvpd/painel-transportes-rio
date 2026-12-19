// Marca do Gabinete, identidade 2027 (guia de janeiro de 2027, skill pd-brandbook-id-com):
// - a logo "PEDRO DUARTE / O VEREADOR DA CIDADE" vem SEMPRE do arquivo oficial (src/assets/marca/PD_PRETO.svg), só em
//   preto (fundo claro) ou branco (fundo escuro), sem redesenhar, colorir nem digitar com fonte;
// - nada da identidade antiga (Comfortaa, "pedroduarte" junto, "VEREADOR DO RIO", paleta #0D3567/#02B2EA).
//
// As funções de texto em curvas (`escrever`, `lerFonte`) servem às imagens de compartilhar (src/lib/compartilhar.js),
// com as fontes do site (Archivo e Source Sans 3). Roda só no build (Node).
import fs from "node:fs";
import path from "node:path";
import opentype from "opentype.js";

const ALTURA_LINHA = 1.2;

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

// Ícone do site (favicon, ícones do app): o guia 2027 não tem símbolo e a logo inteira não se lê em 16 px. A forma reduzida
// usa as próprias letras do arquivo oficial, sem redesenhar: o "P" de PEDRO (caminho 0) e o "D" de DUARTE (caminho 5),
// em branco sobre o azul #005A91 da paleta (7,3:1), lado a lado com o mesmo respiro da logo. Proposta para a aba do
// navegador, a confirmar com a Comunicação (ponto em aberto do guia: tamanho mínimo da logo).
export const AZUL_ICONE = "#005A91";
const LETRAS_ICONE = [0, 5];

/**
 * Ícone "PD" em SVG. `mascaravel` (PWA): quadrado cheio, sem canto arredondado, com as letras dentro da zona segura
 * (círculo de 80% do lado), porque o Android recorta o ícone no formato do aparelho.
 */
export function iconeSvg(lado = 64, { mascaravel = false } = {}) {
  const { caminhos } = lerLogoOficial();
  // Caixas das duas letras no desenho oficial (viewBox 1665,68 × 269,12): P em x 0–136,1 e D em x 805,8–943,8, ambas
  // de y 3,3 a 170,4. O D é trazido para logo depois do P, com o mesmo vão entre letras da logo (8,8 unidades).
  const P = { x: 0, larg: 136.1 };
  const D = { x: 805.8, larg: 138.0 };
  const vao = 8.8;
  const larg = P.larg + vao + D.larg;
  const y0 = 3.3;
  const alt = 167.1;
  const escala = (lado * (mascaravel ? 0.5 : 0.76)) / larg;
  const tx = (lado - larg * escala) / 2;
  const ty = (lado - alt * escala) / 2 - y0 * escala;
  const r = mascaravel ? 0 : Math.round(lado * 0.16);
  const dx = P.larg + vao - D.x;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${lado} ${lado}">` +
    `<rect width="${lado}" height="${lado}" rx="${r}" fill="${AZUL_ICONE}"/>` +
    `<g fill="#FFFFFF" transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${escala.toFixed(5)})">` +
    `<path d="${caminhos[LETRAS_ICONE[0]]}"/><path transform="translate(${dx.toFixed(2)} 0)" d="${caminhos[LETRAS_ICONE[1]]}"/></g></svg>`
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

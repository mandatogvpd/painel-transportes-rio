// Imagens de compartilhamento do link (WhatsApp e redes sociais), geradas no build em PNG 1200×630.
// Identidade 2027 (guia de janeiro de 2027): capa azul #005A91 com título em Archivo condensada
// e caixa alta à esquerda, a logo do No Ponto Rio (a marca do produto) à direita, fio ciano, faixa de dados em azul escuro #003A5D
// (rótulo pequeno em ciano claro, valor em branco) e um pé branco com o texto do pé, a logo do Pedro Duarte (assinatura do mandato) e a
// parceria com o Diário do Rio (a logo do jornal sempre sobre branco). Só cores da paleta, sem degradê. Toda imagem traz a data do dado.
// O texto vira curvas: Archivo condensada (src/fontes/) e Source Sans 3 (pacote @fontsource/source-sans-3).
// A logo do jornal entra como imagem, reduzida uma vez por build. Roda só no build (Node).
import fs from "node:fs";
import path from "node:path";
import { Resvg } from "@resvg/resvg-js";
import { CAIXA_LOGO, desenhosLogoNoPonto, iconeSvg } from "./logo-no-ponto.js";
import { caminhosMarca, desenhoMarca, escrever, lerArquivoDeFonte, lerFonte } from "./marca.js";

const L = 1200;
const A = 630;
const MARGEM = 72;
const LARGURA_UTIL = L - 2 * MARGEM;

// Paleta do guia 2027 (e os apoios funcionais do guia: texto #1A1A1A e borda #D0D8E4).
const AZUL = "#005A91";
const AZUL_ESCURO = "#003A5D";
const CIANO = "#00BCE8";
const AMARELO = "#FFDA00";
const BRANCO = "#FFFFFF";
const SUAVE = "#C9E3F2"; // rótulos sobre o azul escuro (11,9:1)
const TEXTO = "#1A1A1A";
const BORDA = "#D0D8E4";
const CINZA_ROTULO = "#4A5568"; // rótulo "Em parceria com" sobre branco (7,5:1)

// Faixas, de cima para baixo: capa azul, fio ciano, faixa de dados, pé (fonte, assinatura e parceria), faixa ciano.
const FIM_CAPA = 388;
const FIO = 8;
const FAIXA = 100;
const PE = 10;
const CENTRO_DO_PE = Math.round((FIM_CAPA + FIO + FAIXA + (A - PE)) / 2);

const ALTURA_LOGO = 212; // No Ponto Rio, na capa
const LARGURA_LOGO = (ALTURA_LOGO * CAIXA_LOGO.largura) / CAIXA_LOGO.altura;
/** Largura livre à esquerda da logo do projeto. */
const LARGURA_DO_TITULO = LARGURA_UTIL - LARGURA_LOGO - 56;
const LARGURA_ASSINATURA = 208; // logo do Pedro Duarte, no pé
const ALTURA_LOGO_PARCEIRO = 60;

const texto400 = () => lerFonte("source-sans-3", "source-sans-3-latin-400-normal.woff");
const texto700 = () => lerFonte("source-sans-3", "source-sans-3-latin-700-normal.woff");
const titulo900 = () => lerArquivoDeFonte("src/fontes/archivo-condensada-900.woff");

// Todo texto já vai em curvas: sem carregar as fontes do sistema (levaria ~2 s por imagem).
const OPCOES_RESVG = { fitTo: { mode: "original" }, font: { loadSystemFonts: false } };

/** Troca caracteres que a fonte não tem (viram um quadrado) por um equivalente simples. */
function limpar(fonte, texto) {
  return [...String(texto ?? "")]
    .map((c) => (fonte.charToGlyphIndex(c) ? c : c.normalize("NFD").replace(/[̀-ͯ]/g, "") || "?"))
    .join("");
}

function largura(fonte, conteudo, tamanho, espacamento = 0) {
  return escrever(fonte, limpar(fonte, conteudo), 0, 0, tamanho, espacamento).fim;
}

function texto(fonte, conteudo, x, y, tamanho, cor, espacamento = 0) {
  const { caminho } = escrever(fonte, limpar(fonte, conteudo), x, y, tamanho, espacamento);
  return `<path fill="${cor}" d="${caminho.toPathData(1)}"/>`;
}

function textoADireita(fonte, conteudo, xFim, y, tamanho, cor, espacamento = 0) {
  return texto(fonte, conteudo, xFim - largura(fonte, conteudo, tamanho, espacamento), y, tamanho, cor, espacamento);
}

/** Rótulo em caixa alta e espaçado (`em` de espaço entre as letras), como os da Nota Técnica. */
function rotulo(conteudo, x, y, tamanho, cor, em) {
  return texto(texto700(), String(conteudo).toUpperCase(), x, y, tamanho, cor, tamanho * em);
}

function larguraDoRotulo(conteudo, tamanho, em) {
  return largura(texto700(), String(conteudo).toUpperCase(), tamanho, tamanho * em);
}

/** Maior tamanho (de `maximo` até `minimo`) em que o texto cabe em `limite` px. */
function caber(fonte, conteudo, maximo, limite, minimo) {
  let t = maximo;
  while (t > minimo && largura(fonte, conteudo, t) > limite) t -= 1;
  return t;
}

function reticencias(fonte, linha, tamanho, limite) {
  if (largura(fonte, linha, tamanho) <= limite) return linha;
  let corte = linha;
  while (corte.length > 1 && largura(fonte, `${corte}…`, tamanho) > limite) corte = corte.slice(0, -1).trimEnd();
  return `${corte}…`;
}

/** Quebra o texto em até `maximo` linhas que cabem em `limite` px; a última ganha "…" se sobrar. */
export function quebrar(fonte, conteudo, tamanho, limite, maximo) {
  const palavras = String(conteudo ?? "").split(/\s+/).filter(Boolean);
  const linhas = [];
  let atual = "";
  for (let i = 0; i < palavras.length; i += 1) {
    const tentativa = atual ? `${atual} ${palavras[i]}` : palavras[i];
    if (largura(fonte, tentativa, tamanho) <= limite || !atual) {
      atual = tentativa;
      continue;
    }
    linhas.push(atual);
    atual = palavras[i];
    if (linhas.length === maximo) {
      atual = "";
      linhas[maximo - 1] = reticencias(fonte, `${linhas[maximo - 1]} ${palavras.slice(i).join(" ")}`, tamanho, limite);
      break;
    }
  }
  if (atual) linhas.push(atual);
  return linhas.map((l) => reticencias(fonte, l, tamanho, limite));
}

/** Título em uma linha ou, se não couber, em duas de largura parecida ("COMO ESTÁ A / SUA LINHA?"). */
function linhasDoTitulo(conteudo, maximo, minimo, limite) {
  const fonte = titulo900();
  const palavras = String(conteudo).toUpperCase().split(/\s+/).filter(Boolean);
  for (let t = maximo; t >= minimo; t -= 2) {
    const inteira = palavras.join(" ");
    if (largura(fonte, inteira, t) <= limite) return { tamanho: t, linhas: [inteira] };
    let melhor = null;
    for (let i = 1; i < palavras.length; i += 1) {
      const par = [palavras.slice(0, i).join(" "), palavras.slice(i).join(" ")];
      const maior = Math.max(...par.map((l) => largura(fonte, l, t)));
      if (maior <= limite && (!melhor || maior < melhor.maior)) melhor = { maior, par };
    }
    if (melhor) return { tamanho: t, linhas: melhor.par };
  }
  return { tamanho: minimo, linhas: quebrar(fonte, palavras.join(" "), minimo, limite, 2) };
}

/** Logo do No Ponto Rio (letras brancas, ponto ciano), à direita da capa e centralizada na altura. */
function logoProjeto() {
  const escala = ALTURA_LOGO / CAIXA_LOGO.altura;
  const y = (FIM_CAPA - ALTURA_LOGO) / 2;
  return `<g transform="translate(${(L - MARGEM - LARGURA_LOGO).toFixed(1)} ${y.toFixed(1)}) scale(${escala.toFixed(4)})">${desenhosLogoNoPonto("fundo-escuro")}</g>`;
}

/** Logo do Pedro Duarte, preta, terminando em `xFim` e centralizada no pé. */
function logoAssinatura(xFim) {
  const { caixa } = desenhoMarca();
  const escala = LARGURA_ASSINATURA / caixa.largura;
  const x = xFim - LARGURA_ASSINATURA - caixa.x * escala;
  const y = CENTRO_DO_PE - (caixa.altura * escala) / 2 - caixa.y * escala;
  return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${escala.toFixed(4)})">${caminhosMarca("azul")}</g>`;
}

/** Reduz um PNG para `largura` × `altura` com o próprio resvg. */
function reduzirPng(png, largura, altura) {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${largura}" height="${altura}" viewBox="0 0 ${largura} ${altura}">` +
    `<image width="${largura}" height="${altura}" href="data:image/png;base64,${png.toString("base64")}"/></svg>`;
  return Buffer.from(new Resvg(svg, OPCOES_RESVG).render().asPng());
}

let parceiro;

/**
 * Logo do Diário do Rio (public/parceiros/diario-do-rio.png), reduzida uma vez por build ao tamanho
 * exato em que aparece. A redução vai pela metade a cada passo: de uma vez só, a letra serrilha.
 * Sem o arquivo, a imagem sai sem a parceria.
 */
function logoParceiro() {
  if (parceiro !== undefined) return parceiro;
  const arquivo = path.resolve(process.cwd(), "public", "parceiros", "diario-do-rio.png");
  if (!fs.existsSync(arquivo)) return (parceiro = null);
  let png = fs.readFileSync(arquivo);
  let larg = png.readUInt32BE(16); // cabeçalho do PNG (IHDR): largura e altura
  let alt = png.readUInt32BE(20);
  const altura = ALTURA_LOGO_PARCEIRO;
  const largura = Math.round((altura * larg) / alt);
  while (larg / 2 >= largura * 1.4) {
    larg = Math.round(larg / 2);
    alt = Math.round(alt / 2);
    png = reduzirPng(png, larg, alt);
  }
  png = reduzirPng(png, largura, altura);
  parceiro = { href: `data:image/png;base64,${png.toString("base64")}`, largura, altura };
  return parceiro;
}

/** Faixa de dados logo abaixo do fio ciano: colunas iguais, com divisória, rótulo e valor. */
function faixaDeDados(itens) {
  if (!itens.length) return "";
  const y0 = FIM_CAPA + FIO;
  const coluna = LARGURA_UTIL / itens.length;
  let s = `<rect y="${y0}" width="${L}" height="${FAIXA}" fill="${AZUL_ESCURO}"/>`;
  itens.forEach((item, i) => {
    const recuo = i > 0 ? 26 : 0;
    const x = MARGEM + i * coluna + recuo;
    const limite = coluna - recuo - 22;
    if (i > 0) {
      s += `<rect x="${(MARGEM + i * coluna).toFixed(1)}" y="${y0 + 20}" width="2" height="${FAIXA - 40}" fill="${BRANCO}" fill-opacity="0.22"/>`;
    }
    s += rotulo(item.rotulo, x, y0 + 38, 17, SUAVE, 0.16);
    const tamanho = caber(texto700(), item.valor, 30, limite, 20);
    const valor = reticencias(texto700(), item.valor, tamanho, limite);
    s += texto(texto700(), valor, x, y0 + 78, tamanho, BRANCO);
    if (item.detalhe) {
      const xDetalhe = x + largura(texto700(), valor, tamanho) + 10;
      const resta = x + limite - xDetalhe;
      const t = caber(texto400(), item.detalhe, 20, resta, 15);
      if (largura(texto400(), item.detalhe, t) <= resta) s += texto(texto400(), item.detalhe, xDetalhe, y0 + 78, t, SUAVE);
    }
  });
  return s;
}

/**
 * Pé branco: à esquerda, até três linhas de texto; à direita, a logo do Pedro Duarte, "Em parceria com" e a logo do jornal
 * (o pé já é branco, então a logo do Diário do Rio entra direto, sem placa).
 */
function pe(textoEsquerda) {
  const y0 = FIM_CAPA + FIO + FAIXA;
  let s = `<rect y="${y0}" width="${L}" height="${A - PE - y0}" fill="${BRANCO}"/>`;
  let fimDoTexto = L - MARGEM;
  const logo = logoParceiro();
  if (logo) {
    const xLogo = L - MARGEM - logo.largura;
    s += `<image x="${xLogo}" y="${CENTRO_DO_PE - logo.altura / 2}" width="${logo.largura}" height="${logo.altura}" href="${logo.href}"/>`;
    const xRotulo = xLogo - 24 - larguraDoRotulo("Em parceria com", 16, 0.18);
    s += rotulo("Em parceria com", xRotulo, CENTRO_DO_PE + 6, 16, CINZA_ROTULO, 0.18);
    fimDoTexto = xRotulo - 28;
    s += `<rect x="${(fimDoTexto - 1).toFixed(1)}" y="${CENTRO_DO_PE - 26}" width="2" height="52" fill="${BORDA}"/>`;
    fimDoTexto -= 28;
  }
  s += logoAssinatura(fimDoTexto);
  fimDoTexto -= LARGURA_ASSINATURA + 36;
  const xTexto = MARGEM;
  if (textoEsquerda) {
    const tamanho = [20, 19, 18, 17].find((t) => !quebrar(texto400(), textoEsquerda, t, fimDoTexto - xTexto, 3).join("").includes("…")) ?? 17;
    const linhas = quebrar(texto400(), textoEsquerda, tamanho, fimDoTexto - xTexto, 3);
    const primeira = CENTRO_DO_PE + 7 - ((linhas.length - 1) * 26) / 2;
    linhas.forEach((l, i) => (s += texto(texto400(), l, xTexto, primeira + i * 26, tamanho, TEXTO)));
  }
  return s;
}

function moldura({ capa, faixa, textoDoPe }) {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${L}" height="${A}" viewBox="0 0 ${L} ${A}">` +
    `<rect width="${L}" height="${A}" fill="${BRANCO}"/>` +
    `<rect width="${L}" height="${FIM_CAPA}" fill="${AZUL}"/>` +
    `<rect y="${FIM_CAPA}" width="${L}" height="${FIO}" fill="${CIANO}"/>` +
    logoProjeto() +
    capa +
    faixaDeDados(faixa) +
    pe(textoDoPe) +
    `<rect y="${A - PE}" width="${L}" height="${PE}" fill="${CIANO}"/>` +
    `</svg>`;
  return new Uint8Array(new Resvg(svg, OPCOES_RESVG).render().asPng());
}

/**
 * Imagem de uma linha: "Como está a linha", o código, o nome e a faixa com consórcio, nota e data do dado
 * (`faixa`, montada em landing.ts: metaDaLinha).
 */
export function imagemLinha({ codigo, nome, faixa }) {
  let capa = texto(titulo900(), "COMO ESTÁ A LINHA", MARGEM, 104, 54, BRANCO);
  const tamanho = caber(titulo900(), codigo, 212, LARGURA_DO_TITULO, 90);
  capa += texto(titulo900(), codigo, MARGEM - 4, 282, tamanho, BRANCO);
  if (nome) {
    const t = caber(texto700(), nome, 40, LARGURA_UTIL, 30);
    capa += texto(texto700(), reticencias(texto700(), nome, t, LARGURA_UTIL), MARGEM, 344, t, AMARELO);
  }
  return moldura({ capa, faixa, textoDoPe: "Dados abertos da Prefeitura do Rio" });
}

/** Imagem geral (página inicial, lista de linhas, mapa e painel): título, faixa com a data do dado e um resumo no pé. */
export function imagemGeral({ titulo, subtitulo, faixa }) {
  const { tamanho, linhas } = linhasDoTitulo(titulo, 140, 72, LARGURA_DO_TITULO);
  // Bloco do título centralizado na capa (a maiúscula da Archivo tem ~0,69 da letra).
  const ultima = FIM_CAPA / 2 + (tamanho * 0.69 + (linhas.length - 1) * tamanho) / 2;
  let capa = "";
  linhas.forEach((l, i) => {
    capa += texto(titulo900(), l, MARGEM - 3, ultima - (linhas.length - 1 - i) * tamanho, tamanho, BRANCO);
  });
  return moldura({ capa, faixa, textoDoPe: subtitulo });
}

/** Ícone do site em PNG (aba, tela inicial do celular e app instalado). */
export function iconePng(lado = 180, { formato = "comum" } = {}) {
  return new Uint8Array(
    new Resvg(iconeSvg(64, { formato }), { ...OPCOES_RESVG, fitTo: { mode: "width", value: lado } }).render().asPng(),
  );
}

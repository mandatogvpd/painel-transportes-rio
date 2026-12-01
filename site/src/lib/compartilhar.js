// Imagens de compartilhamento (redes sociais e WhatsApp), geradas no build em PNG 1200×630.
// O texto vira curvas com a fonte Poppins do painel (pacote @fontsource/poppins) e a logo do
// Gabinete entra como no brandbook (versão branca sobre o azul). Toda imagem traz a data do dado.
// Roda só no build (Node).
import { Resvg } from "@resvg/resvg-js";
import { caminhosMarca, desenhoMarca, escrever, iconeSvg, lerFonte } from "./marca.js";

const L = 1200;
const A = 630;
const MARGEM = 72;
const FUNDO = "#0E2C4F"; // marinho do painel
const TEXTO = "#FFFFFF";
const TEXTO_SUAVE = "#C9D6E5";
const DETALHE = "#7FD4F5"; // ciano-claro do painel (só em detalhe, sobre o marinho)
const FAIXA = "#08E0E9"; // ciano da marca

const poppins = (peso) => lerFonte("poppins", `poppins-latin-${peso}-normal.woff`);
// Todo texto já vai em curvas: sem carregar as fontes do sistema (levaria ~2 s por imagem).
const OPCOES_RESVG = { fitTo: { mode: "original" }, font: { loadSystemFonts: false } };

/** Troca caracteres que a fonte não tem (viram um quadrado) por um equivalente simples. */
function limpar(fonte, texto) {
  return [...String(texto ?? "")]
    .map((c) => (fonte.charToGlyphIndex(c) ? c : c.normalize("NFD").replace(/[̀-ͯ]/g, "") || "?"))
    .join("");
}

function largura(peso, texto, tamanho, espacamento = 0) {
  const fonte = poppins(peso);
  return escrever(fonte, limpar(fonte, texto), 0, 0, tamanho, espacamento).fim;
}

function texto(peso, conteudo, x, y, tamanho, cor, espacamento = 0) {
  const fonte = poppins(peso);
  const { caminho } = escrever(fonte, limpar(fonte, conteudo), x, y, tamanho, espacamento);
  return `<path fill="${cor}" d="${caminho.toPathData(1)}"/>`;
}

/** Quebra o texto em até `maximo` linhas que cabem em `limite` px; a última ganha "…" se sobrar. */
export function quebrar(peso, conteudo, tamanho, limite, maximo) {
  const palavras = String(conteudo ?? "").split(/\s+/).filter(Boolean);
  const linhas = [];
  let atual = "";
  for (let i = 0; i < palavras.length; i += 1) {
    const tentativa = atual ? `${atual} ${palavras[i]}` : palavras[i];
    if (largura(peso, tentativa, tamanho) <= limite || !atual) {
      atual = tentativa;
      continue;
    }
    linhas.push(atual);
    atual = palavras[i];
    if (linhas.length === maximo) {
      atual = "";
      linhas[maximo - 1] = reticencias(peso, `${linhas[maximo - 1]} ${palavras.slice(i).join(" ")}`, tamanho, limite);
      break;
    }
  }
  if (atual) linhas.push(atual);
  return linhas.map((l) => reticencias(peso, l, tamanho, limite));
}

function reticencias(peso, linha, tamanho, limite) {
  if (largura(peso, linha, tamanho) <= limite) return linha;
  let corte = linha;
  while (corte.length > 1 && largura(peso, `${corte}…`, tamanho) > limite) corte = corte.slice(0, -1).trimEnd();
  return `${corte}…`;
}

function logoBranca(larguraLogo) {
  const { caixa } = desenhoMarca("esquerda");
  const escala = larguraLogo / caixa.largura;
  const altura = caixa.altura * escala;
  const x = L - MARGEM - larguraLogo - caixa.x * escala;
  const y = A - MARGEM - altura - caixa.y * escala + 6;
  return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${escala.toFixed(4)})">${caminhosMarca("branca", "esquerda")}</g>`;
}

function moldura(conteudo) {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${L}" height="${A}" viewBox="0 0 ${L} ${A}">` +
    `<rect width="${L}" height="${A}" fill="${FUNDO}"/>` +
    `<rect y="${A - 10}" width="${L}" height="10" fill="${FAIXA}"/>` +
    texto(600, "PAINEL DE TRANSPORTES DO RIO", MARGEM, 104, 22, DETALHE, 3) +
    conteudo +
    logoBranca(280) +
    `</svg>`;
  return new Uint8Array(new Resvg(svg, OPCOES_RESVG).render().asPng());
}

/** Rodapé com uma ou duas linhas (a de baixo é sempre a data do dado). */
function rodape(linhas) {
  const limite = L - 2 * MARGEM - 280 - 48;
  return linhas
    .filter(Boolean)
    .reverse()
    .map((l, i) => texto(400, reticencias(400, l, 24, limite), MARGEM, A - MARGEM - 4 - i * 38, 24, i === 0 ? TEXTO_SUAVE : TEXTO))
    .join("");
}

/**
 * Imagem de uma linha: "Como está a linha", o código, o nome, o consórcio, a nota (se houver) e a
 * data do dado.
 */
export function imagemLinha({ codigo, nome, consorcio, linhaNota, linhaData }) {
  const limite = L - 2 * MARGEM;
  let partes = texto(500, "Como está a linha", MARGEM, 168, 40, TEXTO);
  partes += texto(700, codigo, MARGEM - 6, 304, 150, TEXTO);
  let y = 370;
  for (const l of quebrar(500, nome ?? "", 40, limite, 2)) {
    partes += texto(500, l, MARGEM, y, 40, TEXTO);
    y += 48;
  }
  if (consorcio) partes += texto(400, `Consórcio ${consorcio}`, MARGEM, y + 2, 30, TEXTO_SUAVE);
  partes += rodape([linhaNota, linhaData]);
  return moldura(partes);
}

/** Imagem geral (página inicial e lista de linhas). */
export function imagemGeral({ titulo, subtitulo, linhaData }) {
  const limite = L - 2 * MARGEM;
  let partes = "";
  let y = 214;
  for (const l of quebrar(700, titulo, 84, limite, 2)) {
    partes += texto(700, l, MARGEM - 4, y, 84, TEXTO);
    y += 94;
  }
  y += 6;
  for (const l of quebrar(400, subtitulo, 32, limite, 3)) {
    partes += texto(400, l, MARGEM, y, 32, TEXTO_SUAVE);
    y += 46;
  }
  partes += rodape([null, linhaData]);
  return moldura(partes);
}

/** Ícone em PNG (tela inicial do celular). */
export function iconePng(lado = 180) {
  return new Uint8Array(
    new Resvg(iconeSvg(64), { ...OPCOES_RESVG, fitTo: { mode: "width", value: lado } }).render().asPng(),
  );
}

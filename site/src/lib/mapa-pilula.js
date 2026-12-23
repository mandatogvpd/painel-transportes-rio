// Geometria e cores da pílula do veículo no mapa ao vivo. Sem DOM (testável em Node): o desenho em canvas
// fica em components/ilhas/mapa-imagens.js e usa estas mesmas medidas.
//
// Pílula = selo colorido na cor oficial da linha (ícone do veículo) + número da linha em alto contraste.
// A seta de rumo é um triângulo pequeno encostado na borda da pílula, no ângulo do rumo: o MapLibre a
// gira em volta do veículo e a afasta por `icon-offset`, na distância que esta conta devolve.

export const ALTURA = 22; // px (CSS)
export const SELO = 22; // largura do selo colorido
export const RECUO_E = 6; // do selo ao número
export const RECUO_D = 8; // do número à borda direita
export const TEXTO_PX = 12;
export const MARGEM = 5; // folga em volta da pílula na imagem (sombra e contorno de destaque)
export const SETA_ALTURA = 8;
export const D_MIN = 14;
export const D_MAX = 60;

let medidor = null;
const memoria = new Map();

/** O navegador registra aqui uma função que mede o texto de verdade (canvas); em Node vale a estimativa. */
export function usarMedidor(fn) {
  medidor = fn;
  memoria.clear();
}

/** Largura do texto do número da linha, em px CSS. */
export function larguraDoTexto(rotulo) {
  const texto = String(rotulo);
  if (memoria.has(texto)) return memoria.get(texto);
  const px = medidor ? medidor(texto) : texto.length * TEXTO_PX * 0.62;
  memoria.set(texto, px);
  return px;
}

/** Largura total da pílula (selo + número), arredondada para cima em px inteiros. */
export const larguraPilula = (rotulo) => Math.ceil(SELO + RECUO_E + larguraDoTexto(rotulo) + RECUO_D);

/**
 * Distância (px) do centro do veículo ao centro da seta, para a ponta apontar para `rumo` (graus, 0 = norte,
 * sentido horário) e a base do triângulo encostar na borda do retângulo da pílula. Inteiro entre D_MIN e D_MAX.
 */
export function distanciaDaSeta(rotulo, rumo) {
  const w = larguraPilula(rotulo);
  const rad = (((Number(rumo) || 0) % 360) * Math.PI) / 180;
  const sx = Math.abs(Math.sin(rad));
  const cy = Math.abs(Math.cos(rad));
  const aoLado = sx > 1e-6 ? w / 2 / sx : Infinity;
  const aoTopo = cy > 1e-6 ? ALTURA / 2 / cy : Infinity;
  const borda = Math.min(aoLado, aoTopo);
  return Math.max(D_MIN, Math.min(D_MAX, Math.round(borda + SETA_ALTURA / 2 - 0.5)));
}

/** Texto que vai na pílula: o código da linha; no VLT, "VLT 1" (e não "VLT-Linha 1"). */
export function rotuloDoVeiculo(linha, modo) {
  const l = String(linha ?? "");
  if (modo === "vlt" || /^VLT/i.test(l)) {
    const n = numeroDaLinhaVlt(l);
    return n ? `VLT ${n}` : "VLT";
  }
  return l;
}

/** Número da linha do VLT em "VLT-Linha 3", "VLT Linha 3 - Amarela" ou "Linha 3"; null se não houver. */
export function numeroDaLinhaVlt(nome) {
  const m = /linha\s*(\d+)/i.exec(String(nome ?? ""));
  return m ? m[1] : null;
}

/** Nome padronizado da linha do VLT ("VLT Linha 1"), igual para a API ao vivo e para o trilhos.json. */
export function nomePadraoDoVlt(nome) {
  const n = numeroDaLinhaVlt(nome);
  return n ? `VLT Linha ${n}` : String(nome ?? "VLT");
}

// --- cores -----------------------------------------------------------------------------------------

const lerHex = (hex) => {
  const h = String(hex).replace("#", "");
  return [0, 2, 4].map((i) => Number.parseInt(h.slice(i, i + 2), 16));
};
const luz = (hex) => {
  const [r, g, b] = lerHex(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** Relação de contraste WCAG entre duas cores "#rrggbb". */
export function contraste(a, b) {
  const [x, y] = [luz(a), luz(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** Branco ou azul-noite, o que tiver mais contraste sobre `fundo` (cor do selo). */
export function corSobre(fundo) {
  return contraste(fundo, "#ffffff") >= contraste(fundo, "#0b1628") ? "#ffffff" : "#0b1628";
}

/** Estilo do distintivo (pílula do número da linha, no painel): fundo = cor oficial; texto com contraste. */
export const estiloDoDistintivo = (cor) => ({ background: cor, color: corSobre(cor) });

// Quando a linha não está no GTFS (ou o arquivo de cores ainda não chegou): cor neutra do modal.
export const COR_PADRAO_DO_MODO = { onibus: "#4a6fa5", brt: "#ffbb00", vlt: "#1b7a37" };
// VLT: a Prefeitura nomeia as linhas pela cor (trilhos.json: "Linha 1 - Azul", "2 - Verde", "3 - Amarela").
// A Linha 4 não tem cor no cadastro: usa o verde padrão do VLT.
export const COR_DO_VLT = { 1: "#1b6fd0", 2: "#1b9a47", 3: "#e6a800" };

/** Cor "#rrggbb" da linha: a oficial do GTFS (`cores`: código -> "rrggbb"), senão a do modal. */
export function corDaLinha(codigo, modo, cores = null) {
  if (modo === "vlt" || /^VLT/i.test(String(codigo))) {
    return COR_DO_VLT[numeroDaLinhaVlt(codigo)] ?? COR_PADRAO_DO_MODO.vlt;
  }
  const oficial = cores?.[codigo];
  if (oficial && /^[0-9a-f]{6}$/i.test(oficial)) return `#${oficial.toLowerCase()}`;
  return COR_PADRAO_DO_MODO[modo] ?? COR_PADRAO_DO_MODO.onibus;
}

// --- nome das imagens do MapLibre (criadas sob demanda no evento "styleimagemissing") -----------------

export const nomeDaPilula = (tema, variante, modo, cor, rotulo) => `pil|${tema}|${variante}|${modo}|${cor}|${rotulo}`;
export const nomeDaSeta = (tema, cor) => `seta|${tema}|${cor}`;
export const nomeDoPonto = (tema) => `ponto|${tema}`;

/** Inverso dos nomes acima: { tipo, tema, variante, modo, cor, rotulo } ou null. */
export function lerNomeDaImagem(nome) {
  const p = String(nome).split("|");
  if (p[0] === "pil" && p.length >= 6) return { tipo: "pil", tema: p[1], variante: p[2], modo: p[3], cor: p[4], rotulo: p.slice(5).join("|") };
  if (p[0] === "ponto" && p.length === 2) return { tipo: "ponto", tema: p[1] };
  if (p[0] === "psel" && p.length === 2) return { tipo: "psel", tema: p[1] };
  if (p[0] === "tseta" && p.length === 3) return { tipo: "tseta", tema: p[1] };
  if (p[0] === "seta" && p.length === 3) return { tipo: "seta", tema: p[1], cor: p[2] };
  return null;
}

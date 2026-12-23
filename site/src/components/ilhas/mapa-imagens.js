// Desenho (canvas) das imagens do mapa ao vivo: a pílula do veículo e a seta de rumo. O MapLibre pede a
// imagem pelo nome quando precisa dela (resolvedor de imagem ausente do MapLibre); `criarImagem` lê o nome (ver
// lib/mapa-pilula.js) e devolve o desenho. Medidas e cores vêm de lá: nada é decidido aqui.
import { COR_PLACA_PONTO, PONTO_ESCOLHIDO } from './mapa-estilo.js';
import { ALTURA, MARGEM, RECUO_E, SELO, SETA_ALTURA, TEXTO_PX, corSobre, larguraDoTexto, larguraPilula, lerNomeDaImagem, usarMedidor } from '../../lib/mapa-pilula.js';

const FONTE = `700 ${TEXTO_PX}px "Source Sans 3", system-ui, -apple-system, "Segoe UI", sans-serif`;
const RAIO = 7;
const PR = 2; // densidade das imagens

// Superfície da pílula por tema: no claro, branca com texto azul-marinho; no escuro, azul-noite com texto branco.
const TEMAS = {
  claro: { corpo: '#ffffff', texto: '#0e2c4f', borda: 'rgba(14,44,79,0.30)', anel: '#0e2c4f', contorno: '#ffffff' },
  escuro: { corpo: '#0e1d33', texto: '#ffffff', borda: 'rgba(255,255,255,0.30)', anel: '#ffda00', contorno: '#0b1628' },
};

let telaMedida = null;
usarMedidor((texto) => {
  telaMedida ??= document.createElement('canvas').getContext('2d');
  telaMedida.font = FONTE;
  return telaMedida.measureText(texto).width;
});

function novaTela(w, h) {
  const tela = document.createElement('canvas');
  tela.width = Math.round(w * PR);
  tela.height = Math.round(h * PR);
  const g = tela.getContext('2d', { willReadFrequently: true });
  g.scale(PR, PR);
  return g;
}

const caminho = (g, x, y, w, h, r) => {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
};

/** Ícone pequeno do veículo (ônibus/BRT ou VLT) no centro do selo, na cor `c`; `fundo` recorta os vãos. */
function desenharIcone(g, modo, cx, cy, c, fundo) {
  g.fillStyle = c;
  g.strokeStyle = c;
  if (modo === 'vlt') {
    g.lineWidth = 1.3;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(cx - 3.2, cy - 6);
    g.lineTo(cx + 3.2, cy - 6);
    g.moveTo(cx, cy - 6);
    g.lineTo(cx, cy - 4.2);
    g.stroke();
    caminho(g, cx - 5, cy - 4.2, 10, 9, 2.6);
    g.fill();
    g.fillStyle = fundo;
    g.fillRect(cx - 3.6, cy - 2.6, 3, 3.2);
    g.fillRect(cx + 0.6, cy - 2.6, 3, 3.2);
    g.beginPath();
    g.arc(cx - 2.4, cy + 2.6, 0.95, 0, Math.PI * 2);
    g.arc(cx + 2.4, cy + 2.6, 0.95, 0, Math.PI * 2);
    g.fill();
    return;
  }
  caminho(g, cx - 5, cy - 5.6, 10, 10.4, 2.4);
  g.fill();
  g.fillStyle = fundo;
  g.fillRect(cx - 3.7, cy - 4, 7.4, 3.6);
  g.beginPath();
  g.arc(cx - 2.6, cy + 2.3, 0.95, 0, Math.PI * 2);
  g.arc(cx + 2.6, cy + 2.3, 0.95, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = c;
  g.fillRect(cx - 4, cy + 4.6, 2, 1.8);
  g.fillRect(cx + 2, cy + 4.6, 2, 1.8);
}

/** Pílula "simples": cápsula inteira na cor da linha, só com o número (sem ícone). A seta de rumo não é usada. */
function desenharPilulaSimples({ tema, variante, cor, rotulo }) {
  const t = TEMAS[tema] ?? TEMAS.claro;
  const w = Math.ceil(larguraDoTexto(rotulo) + 18);
  const g = novaTela(w + 2 * MARGEM, ALTURA + 2 * MARGEM);
  g.translate(MARGEM, MARGEM);
  g.save();
  g.shadowColor = variante ? 'rgba(0,0,0,0.38)' : 'rgba(0,0,0,0.26)';
  g.shadowBlur = variante ? 7 : 3;
  g.shadowOffsetY = variante ? 2 : 1;
  caminho(g, 0, 0, w, ALTURA, ALTURA / 2);
  g.fillStyle = cor;
  g.fill();
  g.restore();
  caminho(g, 0.5, 0.5, w - 1, ALTURA - 1, ALTURA / 2);
  g.lineWidth = 1.5;
  g.strokeStyle = t.contorno;
  g.stroke();
  if (variante) {
    caminho(g, -1, -1, w + 2, ALTURA + 2, ALTURA / 2 + 1);
    g.lineWidth = variante === 's' ? 2.5 : 2;
    g.strokeStyle = t.anel;
    g.stroke();
  }
  g.font = FONTE;
  g.fillStyle = corSobre(cor);
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  g.fillText(rotulo, w / 2, ALTURA / 2 + 0.5);
  const tela = g.canvas;
  return { data: g.getImageData(0, 0, tela.width, tela.height), opcoes: { pixelRatio: PR } };
}

function desenharPilula({ tema, variante, modo, cor, rotulo }) {
  if (variante.startsWith('x')) return desenharPilulaSimples({ tema, variante: variante.slice(1), cor, rotulo });
  const t = TEMAS[tema] ?? TEMAS.claro;
  const w = larguraPilula(rotulo);
  const g = novaTela(w + 2 * MARGEM, ALTURA + 2 * MARGEM);
  g.translate(MARGEM, MARGEM);
  // corpo (com a sombra, mais forte no destaque)
  g.save();
  g.shadowColor = variante ? 'rgba(0,0,0,0.38)' : 'rgba(0,0,0,0.26)';
  g.shadowBlur = variante ? 7 : 3;
  g.shadowOffsetY = variante ? 2 : 1;
  caminho(g, 0, 0, w, ALTURA, RAIO);
  g.fillStyle = t.corpo;
  g.fill();
  g.restore();
  // selo colorido (recortado pelo canto arredondado do corpo)
  g.save();
  caminho(g, 0, 0, w, ALTURA, RAIO);
  g.clip();
  g.fillStyle = cor;
  g.fillRect(0, 0, SELO, ALTURA);
  g.restore();
  desenharIcone(g, modo, SELO / 2, ALTURA / 2, corSobre(cor), cor);
  // fio da borda e, no destaque, o contorno que acompanha a silhueta
  caminho(g, 0.5, 0.5, w - 1, ALTURA - 1, RAIO - 0.5);
  g.lineWidth = 1;
  g.strokeStyle = t.borda;
  g.stroke();
  if (variante) {
    caminho(g, -0.5, -0.5, w + 1, ALTURA + 1, RAIO + 0.5);
    g.lineWidth = variante === 's' ? 2.5 : 2;
    g.strokeStyle = t.anel;
    g.stroke();
  }
  // número da linha
  g.font = FONTE;
  g.fillStyle = t.texto;
  g.textBaseline = 'middle';
  g.fillText(rotulo, SELO + RECUO_E, ALTURA / 2 + 0.5);
  const tela = g.canvas;
  return { data: g.getImageData(0, 0, tela.width, tela.height), opcoes: { pixelRatio: PR } };
}

function desenharSeta({ tema, cor }) {
  const t = TEMAS[tema] ?? TEMAS.claro;
  const lado = 16;
  const g = novaTela(lado, lado);
  const c = lado / 2;
  g.beginPath();
  g.moveTo(c, c - SETA_ALTURA / 2);
  g.lineTo(c + 4.6, c + SETA_ALTURA / 2);
  g.lineTo(c - 4.6, c + SETA_ALTURA / 2);
  g.closePath();
  g.lineJoin = 'round';
  g.lineWidth = 1.6;
  g.strokeStyle = t.contorno;
  g.stroke();
  g.fillStyle = cor;
  g.fill();
  return { data: g.getImageData(0, 0, g.canvas.width, g.canvas.height), opcoes: { pixelRatio: PR } };
}

/** Ponto de ônibus: selo azul ciano (cor das placas oficiais do Rio, calibrado em COR_PLACA_PONTO) com o ônibus BRANCO; fio branco no claro e marinho no escuro. */
function desenharPonto({ tema }) {
  const lado = 18;
  const g = novaTela(lado, lado);
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.3)';
  g.shadowBlur = 2;
  g.shadowOffsetY = 0.8;
  caminho(g, 2, 2, 14, 14, 4.5);
  g.fillStyle = COR_PLACA_PONTO;
  g.fill();
  g.restore();
  caminho(g, 2.6, 2.6, 12.8, 12.8, 4);
  g.lineWidth = 1.2;
  g.strokeStyle = tema === 'escuro' ? '#0b1628' : '#ffffff';
  g.stroke();
  g.save();
  g.translate(9, 9);
  g.scale(0.78, 0.78);
  desenharIcone(g, 'onibus', 0, 0, '#ffffff', COR_PLACA_PONTO);
  g.restore();
  return { data: g.getImageData(0, 0, g.canvas.width, g.canvas.height), opcoes: { pixelRatio: PR } };
}

/** Ponto escolhido: disco amarelo com a placa de ponto de ônibus (placa + poste) em marinho. Cores em PONTO_ESCOLHIDO. */
function desenharPontoEscolhido({ tema }) {
  const c = PONTO_ESCOLHIDO[tema] ?? PONTO_ESCOLHIDO.claro;
  const lado = 44;
  const meio = lado / 2;
  const g = novaTela(lado, lado);
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.35)';
  g.shadowBlur = 5;
  g.shadowOffsetY = 1.5;
  g.beginPath();
  g.arc(meio, meio, 17, 0, Math.PI * 2);
  g.fillStyle = c.fundo;
  g.fill();
  g.restore();
  g.beginPath();
  g.arc(meio, meio, 17, 0, Math.PI * 2);
  g.lineWidth = 2.5;
  g.strokeStyle = c.contorno;
  g.stroke();
  // poste e base
  g.fillStyle = c.icone;
  g.fillRect(meio - 1.1, meio + 3, 2.2, 8);
  caminho(g, meio - 4.5, meio + 10, 9, 2, 1);
  g.fill();
  // placa com o ônibus recortado no amarelo
  caminho(g, meio - 8.5, meio - 11.5, 17, 16, 3.6);
  g.fill();
  g.save();
  g.translate(meio, meio - 3.7);
  g.scale(0.98, 0.98);
  desenharIcone(g, 'onibus', 0, 0, c.fundo, c.icone);
  g.restore();
  return { data: g.getImageData(0, 0, g.canvas.width, g.canvas.height), opcoes: { pixelRatio: PR } };
}

/** Seta pequena (aponta para a direita = sentido do traçado) para repetir ao longo da linha escolhida. */
function desenharSetaTracado({ tema }) {
  const lado = 14;
  const g = novaTela(lado, lado);
  const c = lado / 2;
  g.beginPath();
  g.moveTo(c - 3, c - 3.6);
  g.lineTo(c + 3, c);
  g.lineTo(c - 3, c + 3.6);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.lineWidth = 4.2;
  g.strokeStyle = tema === 'escuro' ? '#0b1628' : '#0e2c4f';
  g.stroke();
  g.lineWidth = 2;
  g.strokeStyle = '#ffffff';
  g.stroke();
  return { data: g.getImageData(0, 0, g.canvas.width, g.canvas.height), opcoes: { pixelRatio: PR } };
}

/** Imagem do MapLibre para o nome pedido (ver lerNomeDaImagem); null se o nome não for das nossas. */
export function criarImagem(nome) {
  const p = lerNomeDaImagem(nome);
  if (!p) return null;
  if (p.tipo === 'ponto') return desenharPonto(p);
  if (p.tipo === 'psel') return desenharPontoEscolhido(p);
  if (p.tipo === 'tseta') return desenharSetaTracado(p);
  return p.tipo === 'pil' ? desenharPilula(p) : desenharSeta(p);
}

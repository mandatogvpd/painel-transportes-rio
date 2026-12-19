// Cartão vertical (1080×1920) para Stories e Status do WhatsApp, desenhado no navegador com Canvas.
// Segue, em escala menor, a identidade do relatório executivo (padrão Nota Técnica do Gabinete, ver
// relatorio.css): capa azul com fio ciano, rótulo e nome em amarelo, título e números em Archivo
// condensada, texto em Source Sans 3 e uma faixa de dados (consórcio, data e fonte). No alto fica a logo do
// Gabinete (arquivo oficial 2027, versão branca) e, no rodapé, o QR Code que leva à página da linha, a logo do Diário do Rio
// (parceiro) numa placa branca, a logo da Comissão de Assuntos Urbanos e a assinatura oficial. Sai em PNG. Só cores do guia
// 2027 (corpo em azul escuro #003A5D, sem degradê), fixas e iguais no tema claro e no escuro.
// Roda só no navegador; o QR vem de "qrcode-generator" (carregado só na hora de montar o cartão). As fontes
// são as mesmas do relatório (importadas em layouts/Landing.astro).

export const LARGURA = 1080;
export const ALTURA = 1920;

// Paleta do guia 2027: azul (capa), azul escuro (corpo), ciano (fios), amarelo (detalhe) e branco.
const AZUL = "#005a91";
const AZUL_ESCURO = "#003a5d";
const CIANO = "#00bce8";
const AMARELO = "#ffda00";
const BRANCO = "#ffffff";
const SUAVE = "#c9e3f2"; // texto secundário sobre o azul escuro (11,9:1)

const FONTE_TITULO = '"Archivo Variable", "Archivo", "Arial Narrow", Arial, sans-serif';
const FONTE_TEXTO = '"Source Sans 3", "Segoe UI", system-ui, sans-serif';
const MARGEM = 72;
const RAIO = 22;
// Assinatura aprovada pelo gabinete (17/12/2026), a mesma do rodapé do site e do relatório.
export const ASSINATURA = "Desenvolvido pelo mandato do vereador Pedro Duarte com apoio da Comissão de Assuntos Urbanos";
// Áreas seguras dos Stories do Instagram e do Status do WhatsApp (reunião de 15/12/2026): no alto ficam a foto, o nome e as
// barras de progresso; embaixo, o campo de resposta e os botões. Nada de texto, logo ou QR Code fora da faixa do meio.
export const TOPO_SEGURO = 250;
export const BASE_SEGURA = ALTURA - 250;
// Logo do Gabinete maior que antes (270 px, 25% da largura), a pedido do gabinete.
const LARGURA_LOGO = 360;

/** Texto corrido e rótulos: Source Sans 3. */
function texto(ctx, peso, tamanho) {
  ctx.font = `${peso} ${tamanho}px ${FONTE_TEXTO}`;
  if ("fontStretch" in ctx) ctx.fontStretch = "normal";
}

/** Títulos e números: Archivo peso 900 na largura "condensed" (a do título do relatório). Sem suporte ao
 *  eixo de largura no canvas, sai na largura normal e quem desenha encolhe a letra até caber. */
function titulo(ctx, tamanho) {
  ctx.font = `900 ${tamanho}px ${FONTE_TITULO}`;
  if ("fontStretch" in ctx) ctx.fontStretch = "condensed";
}

/** Garante as fontes do relatório antes de desenhar (senão o canvas usa a fonte do sistema). */
async function carregarFontes() {
  if (!document.fonts) return;
  await Promise.all(
    ['900 100px "Archivo Variable"', '700 30px "Source Sans 3"', '400 30px "Source Sans 3"'].map((f) =>
      document.fonts.load(f).catch(() => null),
    ),
  );
  await document.fonts.ready;
}

function carregarImagem(src) {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** Desenha uma imagem raster grande (a logo do parceiro tem 1722 px) reduzindo pela metade em etapas, sem serrilhado. */
function desenharImagemSuave(ctx, img, x, y, w, h) {
  let origem = img;
  let ow = img.naturalWidth;
  let oh = img.naturalHeight;
  while (ow / 2 >= w) {
    const metade = document.createElement("canvas");
    metade.width = Math.ceil(ow / 2);
    metade.height = Math.ceil(oh / 2);
    const c = metade.getContext("2d");
    c.imageSmoothingQuality = "high";
    c.drawImage(origem, 0, 0, metade.width, metade.height);
    origem = metade;
    ow = metade.width;
    oh = metade.height;
  }
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(origem, x, y, w, h);
}

function retanguloArredondado(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Quebra `texto` em até `maximo` linhas que cabem em `limite` px; a última ganha "…" se sobrar. */
function quebrar(ctx, texto, limite, maximo) {
  const palavras = String(texto ?? "").split(/\s+/).filter(Boolean);
  const linhas = [];
  let atual = "";
  for (let i = 0; i < palavras.length; i += 1) {
    const tentativa = atual ? `${atual} ${palavras[i]}` : palavras[i];
    if (ctx.measureText(tentativa).width <= limite || !atual) {
      atual = tentativa;
      continue;
    }
    linhas.push(atual);
    atual = palavras[i];
    if (linhas.length === maximo - 1) {
      atual = palavras.slice(i).join(" ");
      break;
    }
  }
  if (atual) linhas.push(atual);
  return linhas.map((l) => {
    if (ctx.measureText(l).width <= limite) return l;
    let corte = l;
    while (corte.length > 1 && ctx.measureText(`${corte}…`).width > limite) corte = corte.slice(0, -1).trimEnd();
    return `${corte}…`;
  });
}

/** Menor tamanho (entre `minimo` e `maximo`) em que `conteudo` cabe em `limite` px; deixa a fonte já ajustada. */
function caber(ctx, definir, conteudo, maximo, limite, minimo = 14) {
  let t = maximo;
  definir(t);
  while (t > minimo && ctx.measureText(conteudo).width > limite) {
    t -= 1;
    definir(t);
  }
  return t;
}

/** Espaça as letras de um texto em caixa-alta (o canvas só faz isso com letterSpacing). */
function textoEspacado(ctx, conteudo, x, y, espaco) {
  if ("letterSpacing" in ctx) {
    ctx.letterSpacing = `${espaco}px`;
    ctx.fillText(conteudo, x, y);
    ctx.letterSpacing = "0px";
    return;
  }
  ctx.fillText(conteudo, x, y);
}

/** Corpo em azul escuro liso; a capa azul e o fio ciano são desenhados depois, por `capa`. */
function fundo(ctx) {
  ctx.fillStyle = AZUL_ESCURO;
  ctx.fillRect(0, 0, LARGURA, ALTURA);
  ctx.fillStyle = CIANO;
  ctx.fillRect(0, ALTURA - 16, LARGURA, 16);
}

/**
 * Capa (como a do relatório): faixa azul com o rótulo amarelo e a logo do Gabinete, "Como está a linha" em
 * caixa alta, o código bem grande e o nome em amarelo; embaixo, o fio ciano. Devolve onde ela termina.
 */
function capa(ctx, spec, logo, linhasDoNome) {
  const grande = spec.titulo.length <= 5;
  const linhaDoRotulo = TOPO_SEGURO + 46;
  const linhaDaChamada = linhaDoRotulo + 92;
  const base = linhaDaChamada + (grande ? 214 : 172);
  const fim = base + 64 + (linhasDoNome.length - 1) * 50 + 18;

  ctx.fillStyle = AZUL;
  ctx.fillRect(0, 0, LARGURA, fim);
  ctx.fillStyle = CIANO;
  ctx.fillRect(0, fim, LARGURA, 8);

  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = AMARELO;
  const rotulo = "MAPA DE TRANSPORTES DO RIO";
  const espacoDoRotulo = LARGURA - 2 * MARGEM - (logo ? LARGURA_LOGO + 36 : 0);
  let t = 24;
  texto(ctx, 700, t);
  while (t > 16 && ctx.measureText(rotulo).width + rotulo.length * 6 > espacoDoRotulo) texto(ctx, 700, (t -= 1));
  textoEspacado(ctx, rotulo, MARGEM, linhaDoRotulo, 6);

  if (logo) {
    const altura = (logo.naturalHeight / logo.naturalWidth) * LARGURA_LOGO;
    ctx.drawImage(logo, LARGURA - MARGEM - LARGURA_LOGO, linhaDoRotulo - altura / 2 - 8, LARGURA_LOGO, altura);
  }

  ctx.fillStyle = BRANCO;
  const chamadaDaCapa = spec.kicker.toUpperCase();
  caber(
    ctx,
    (t) => {
      titulo(ctx, t);
      if ("letterSpacing" in ctx) ctx.letterSpacing = "1.5px";
    },
    chamadaDaCapa,
    58,
    LARGURA - 2 * MARGEM,
  );
  ctx.fillText(chamadaDaCapa, MARGEM, linhaDaChamada);
  if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";

  const codigo = spec.titulo.toUpperCase();
  caber(ctx, (t) => titulo(ctx, t), codigo, grande ? 260 : 190, LARGURA - 2 * MARGEM, 110);
  ctx.fillText(codigo, MARGEM - 6, base);

  ctx.fillStyle = AMARELO;
  texto(ctx, 700, 42);
  linhasDoNome.forEach((l, i) => ctx.fillText(l, MARGEM, base + 64 + i * 50));
  return fim + 8;
}

/** Faixa de dados (como a de metadados do relatório): rótulo pequeno em caixa-alta e valor em negrito, lado a lado. */
function faixaDeDados(ctx, itens, y, h) {
  if (!itens.length) return;
  ctx.fillStyle = "rgba(255, 255, 255, 0.07)";
  ctx.fillRect(0, y, LARGURA, h);
  const coluna = (LARGURA - 2 * MARGEM) / itens.length;
  itens.forEach((item, i) => {
    const x0 = MARGEM + i * coluna;
    const x = x0 + (i ? 30 : 0);
    if (i) {
      ctx.fillStyle = "rgba(255, 255, 255, 0.2)";
      ctx.fillRect(x0, y + 18, 2, h - 36);
    }
    ctx.fillStyle = SUAVE;
    texto(ctx, 700, 21);
    textoEspacado(ctx, item.rotulo.toUpperCase(), x, y + 37, 3.2);
    ctx.fillStyle = BRANCO;
    texto(ctx, 700, 31);
    const [valor] = quebrar(ctx, item.valor, coluna - (i ? 30 : 0) - 20, 1);
    ctx.fillText(valor ?? "", x, y + 73);
  });
}

function blocoDeNumero(ctx, m, x, y, w, h) {
  // Com muitos números (6, quando a linha tem manhã e tarde), os quadros ficam mais baixos: o que há dentro
  // encolhe junto, na mesma proporção. Até uns 140 px de altura, tudo no tamanho de sempre.
  const e = Math.min(1, h / 140);
  const u = (v) => Math.round(v * e);
  // Quadro com o fio ciano no topo, como os quadros de números do relatório.
  ctx.save();
  retanguloArredondado(ctx, x, y, w, h, RAIO);
  ctx.clip();
  ctx.fillStyle = "rgba(255, 255, 255, 0.075)";
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = CIANO;
  ctx.fillRect(x, y, w, 6);
  ctx.restore();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
  ctx.lineWidth = 2;
  retanguloArredondado(ctx, x + 1, y + 1, w - 2, h - 2, RAIO - 1);
  ctx.stroke();

  // Rótulo e número juntos, centralizados na altura do quadro (o fio do topo conta 6 px).
  const padX = 40;
  const miolo = u(20 + 16 + 62); // altura do rótulo + folga + altura dos algarismos
  const baseRotulo = y + Math.max(u(20), (h - miolo) / 2 + 3) + u(20);
  const baseValor = baseRotulo + u(16 + 62);
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = SUAVE;
  texto(ctx, 700, u(28));
  ctx.fillText(m.rotulo, x + padX, baseRotulo);

  ctx.fillStyle = BRANCO;
  titulo(ctx, u(90));
  ctx.fillText(m.valor, x + padX, baseValor);
  const larguraValor = ctx.measureText(m.valor).width;

  ctx.fillStyle = SUAVE;
  texto(ctx, 400, u(30));
  const limiteUnidade = (m.posicao ? w - 300 : w - padX) - (padX + larguraValor + 18);
  const [unidade] = quebrar(ctx, m.unidade, Math.max(limiteUnidade, 120), 1);
  ctx.fillText(unidade ?? "", x + padX + larguraValor + 18, baseValor - 2);

  if (m.posicao) {
    // Posição no ranking geral, em pílula ciano à direita: "12º" grande e "de 423" pequeno.
    const [lugar, resto] = m.posicao.split(" de ");
    titulo(ctx, u(60));
    const wLugar = ctx.measureText(lugar).width;
    texto(ctx, 700, u(28));
    const wResto = ctx.measureText(`de ${resto}`).width;
    const wPilula = wLugar + wResto + u(12) + 2 * u(28);
    const hPilula = u(84);
    const px = x + w - padX + 8 - wPilula;
    const py = baseValor - hPilula + u(14);
    ctx.fillStyle = "rgba(0, 188, 232, 0.16)";
    retanguloArredondado(ctx, px, py, wPilula, hPilula, hPilula / 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(0, 188, 232, 0.6)";
    ctx.lineWidth = 2;
    retanguloArredondado(ctx, px + 1, py + 1, wPilula - 2, hPilula - 2, hPilula / 2 - 1);
    ctx.stroke();
    ctx.fillStyle = CIANO;
    titulo(ctx, u(60));
    ctx.fillText(lugar, px + u(28), py + hPilula / 2 + u(21));
    ctx.fillStyle = SUAVE;
    texto(ctx, 700, u(28));
    ctx.fillText(`de ${resto}`, px + u(28) + wLugar + u(12), py + hPilula / 2 + u(10));
  }
}

async function desenharQr(ctx, url, x, y, lado) {
  const { default: qrcode } = await import("qrcode-generator");
  const qr = qrcode(0, "M");
  qr.addData(url);
  qr.make();
  const n = qr.getModuleCount();
  // Fundo branco com margem de silêncio (4 módulos), para leitores de QR lerem sem erro.
  ctx.fillStyle = BRANCO;
  retanguloArredondado(ctx, x, y, lado, lado, 28);
  ctx.fill();
  const passo = (lado - 2 * 22) / n;
  ctx.fillStyle = "#000000"; // preto: o contraste mais alto para qualquer leitor de QR
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      if (!qr.isDark(r, c)) continue;
      ctx.fillRect(Math.floor(x + 22 + c * passo), Math.floor(y + 22 + r * passo), Math.ceil(passo), Math.ceil(passo));
    }
  }
}

/**
 * Desenha o cartão no canvas (1080×1920).
 * @param {HTMLCanvasElement} canvas
 * @param {{kicker:string, titulo:string, subtitulo?:string|null, meta?:{rotulo:string,valor:string}[], metricas:{rotulo:string,valor:string,unidade:string,posicao:string|null}[], url:string, urlCurta:string, chamada:string, logo:string, parceiro?:string, comissao?:string}} spec
 */
export async function desenharCartao(canvas, spec) {
  canvas.width = LARGURA;
  canvas.height = ALTURA;
  const ctx = canvas.getContext("2d");
  await carregarFontes();
  const [logo, parceiro, comissao] = await Promise.all([
    carregarImagem(spec.logo),
    carregarImagem(spec.parceiro),
    carregarImagem(spec.comissao),
  ]);
  ctx.clearRect(0, 0, LARGURA, ALTURA);
  fundo(ctx);

  // Nome da linha (até duas linhas) antes da capa: a capa cresce se precisar.
  texto(ctx, 700, 44);
  const linhasDoNome = spec.subtitulo ? quebrar(ctx, spec.subtitulo, LARGURA - 2 * MARGEM, 2) : [];
  const fimDaCapa = capa(ctx, spec, logo, linhasDoNome);

  // Faixa de dados logo abaixo do fio ciano.
  const alturaFaixa = 88;
  faixaDeDados(ctx, spec.meta ?? [], fimDaCapa, alturaFaixa);

  // Números: de cima para baixo, em blocos do mesmo tamanho.
  const topo = fimDaCapa + ((spec.meta ?? []).length ? alturaFaixa : 0) + 32;
  // Embaixo dos números: a assinatura (logo da Comissão + frase oficial) e o QR Code, que terminam antes de BASE_SEGURA.
  const lado = 210;
  const yQr = BASE_SEGURA - lado;
  const alturaAssinatura = 64;
  const yAssinatura = yQr - 30 - alturaAssinatura;
  const base = yAssinatura - 40;
  const n = Math.max(1, spec.metricas.length);
  const folga = 18;
  const altura = Math.min(196, (base - topo - (n - 1) * folga) / n);
  spec.metricas.forEach((m, i) => blocoDeNumero(ctx, m, MARGEM, topo + i * (altura + folga), LARGURA - 2 * MARGEM, altura));

  // Rodapé: QR Code, chamada, endereço curto e, na mesma linha, "Em parceria com" + logo do Diário do Rio.
  await desenharQr(ctx, spec.url, MARGEM, yQr, lado);
  const xTexto = MARGEM + lado + 44;
  const limiteTexto = LARGURA - MARGEM - xTexto;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = BRANCO;
  caber(ctx, (t) => texto(ctx, 700, t), spec.chamada, 48, limiteTexto, 28);
  ctx.fillText(spec.chamada, xTexto, yQr + 50);
  ctx.fillStyle = CIANO;
  // O endereço sempre inteiro (é o que a pessoa digita se não ler o QR): a letra encolhe até caber.
  caber(ctx, (t) => texto(ctx, 700, t), spec.urlCurta, 32, limiteTexto, 18);
  ctx.fillText(spec.urlCurta, xTexto, yQr + 94);

  if (parceiro) {
    const alturaLogo = 72;
    const larguraLogo = (parceiro.naturalWidth / parceiro.naturalHeight) * alturaLogo;
    const placaW = larguraLogo + 2 * 22;
    const placaH = alturaLogo + 2 * 16;
    const placaX = LARGURA - MARGEM - placaW;
    const placaY = yQr + lado - placaH;
    ctx.fillStyle = BRANCO;
    retanguloArredondado(ctx, placaX, placaY, placaW, placaH, 22);
    ctx.fill();
    desenharImagemSuave(ctx, parceiro, placaX + 22, placaY + 16, larguraLogo, alturaLogo);
    ctx.fillStyle = SUAVE;
    texto(ctx, 700, 23);
    ctx.textAlign = "right";
    textoEspacado(ctx, "EM PARCERIA COM", placaX - 26 + 3.2, placaY + placaH / 2 + 8, 3.2);
    ctx.textAlign = "left";
  }

  // Assinatura, como o rodapé do site: fio, logo da Comissão (branca) e a frase oficial em até duas linhas.
  ctx.fillStyle = "rgba(255, 255, 255, 0.22)";
  ctx.fillRect(MARGEM, yAssinatura - 20, LARGURA - 2 * MARGEM, 2);
  let xFrase = MARGEM;
  if (comissao) {
    const larguraCau = (comissao.naturalWidth / comissao.naturalHeight) * alturaAssinatura;
    ctx.drawImage(comissao, MARGEM, yAssinatura, larguraCau, alturaAssinatura);
    xFrase = MARGEM + larguraCau + 32;
    ctx.fillStyle = "rgba(255, 255, 255, 0.22)";
    ctx.fillRect(xFrase - 16, yAssinatura + 4, 2, alturaAssinatura - 8);
  }
  ctx.fillStyle = SUAVE;
  texto(ctx, 400, 25);
  const linhasDaFrase = quebrar(ctx, ASSINATURA, LARGURA - MARGEM - xFrase, 2);
  const primeira = yAssinatura + alturaAssinatura / 2 + 9 - ((linhasDaFrase.length - 1) * 31) / 2;
  linhasDaFrase.forEach((l, i) => ctx.fillText(l, xFrase, primeira + i * 31));
}

export function canvasParaBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Não foi possível gerar a imagem"))), "image/png");
  });
}

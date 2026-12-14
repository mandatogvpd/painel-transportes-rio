// Topo da landing com o mapa do Rio que avança com a rolagem (scrollytelling).
// Aqui fica TUDO o que se ajusta à mão (duração da rolagem, suavidade, enquadramento) e as contas
// puras do motor (testadas em tests/hero-mapa.test.mjs). O motor que mexe na página está em
// hero-mapa-motor.ts; a marcação, em components/landing/HeroMapa.astro (texto em Pergunta.astro).

/** Ajustes do topo com o mapa. */
export const HERO_MAPA = {
  /** Altura total da seção, em vh. Mais alto = a animação dura mais rolagem. */
  alturaVh: 300,
  /** Suavidade (lerp): fração do caminho até o quadro certo a cada pintura. Menor = mais macio. */
  lerp: 0.12,
  /** Densidade máxima de pixels do canvas (telas de alta densidade desenham no máximo em 2x). */
  dprMaximo: 2,
  /**
   * Proporção (largura ÷ altura) máxima ocupada pelo mapa no formato paisagem. Em telas mais largas
   * que isso (ultrawide), o mapa para de crescer, fica encostado à direita e o resto é a cor da borda.
   */
  proporcaoMaxima: 2.1,
  /**
   * Telas mais estreitas que esta proporção (largura ÷ altura), como o celular em pé, usam os quadros
   * em retrato: um recorte vertical do vídeo, mais leve, centralizado na tela.
   */
  limiteRetrato: 0.8,
  /**
   * Cortina: depois do fim do vídeo, o mapa continua parado por mais esta fração da altura da tela
   * enquanto as seções seguintes sobem por cima dele (a câmera avança um pouco e o mapa recua).
   * 1 = uma tela inteira de rolagem: a cortina cobre o mapa exatamente quando ele solta.
   */
  cortina: 1,
  /**
   * Acabamento sobre o mapa (escolhido pelo gabinete em 04/12/2026, comparando no navegador as opções
   * original, blur, noise e blur + noise). Só age no mapa, nunca no texto:
   * - `desfoquePx`: desfoque (CSS blur) no canvas do mapa e no 1º quadro, em px CSS (0 desliga);
   * - `ruido`: grão e linhas finas por cima do mapa (Noise do React Bits, mistura "overlay"), abaixo do
   *   véu e do texto. `opacidade` e `linhas` vão de 0 a 1 (0 em `opacidade` desliga o grão).
   */
  acabamento: {
    desfoquePx: 0.2,
    ruido: { opacidade: 0.1, linhas: 0.3 },
  },
};

const limitar = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v));

/** Progresso (0 a 1) da rolagem dentro da seção: 0 com o topo da seção no topo do palco fixo. */
export function progressoDaSecao(topoDaSecao, alturaDaSecao, alturaDoPalco, topoDoPalco = 0) {
  const percurso = alturaDaSecao - alturaDoPalco;
  if (!(percurso > 0)) return 0;
  return limitar((topoDoPalco - topoDaSecao) / percurso);
}

/**
 * Progresso (0 a 1) da cortina: quanto as seções seguintes já subiram por cima do mapa. Começa
 * quando o vídeo acaba (a seção tem `cortina` px a mais que o percurso do vídeo) e chega a 1 quando
 * o mapa solta. Sem cortina, 0.
 */
export function progressoDaCortina(topoDaSecao, alturaDaSecao, alturaDoPalco, cortina, topoDoPalco = 0) {
  if (!(cortina > 0)) return 0;
  const percursoDoVideo = alturaDaSecao - cortina - alturaDoPalco;
  return limitar((topoDoPalco - topoDaSecao - Math.max(0, percursoDoVideo)) / cortina);
}

/** Aproxima `atual` de `alvo` (lerp); encosta no alvo quando falta menos que `folga`. */
export function aproximar(atual, alvo, fator, folga = 0.0004) {
  const proximo = atual + (alvo - atual) * fator;
  return Math.abs(alvo - proximo) < folga ? alvo : proximo;
}

/** Número do quadro (de 1 a total) que corresponde ao progresso. */
export function quadroDoProgresso(progresso, total) {
  if (!(total > 0)) return 1;
  return 1 + Math.round(limitar(progresso) * (total - 1));
}

/** Formato dos quadros para a tela: "retrato" quando ela é estreita e há quadros em retrato. */
export function formatoDaTela(larguraTela, alturaTela, limiteRetrato, temRetrato) {
  if (!temRetrato || !(alturaTela > 0)) return "paisagem";
  return larguraTela / alturaTela < limiteRetrato ? "retrato" : "paisagem";
}

/**
 * Onde desenhar o quadro (modo "cover"): cobre a área toda sem distorcer e corta o excesso por igual
 * em cima e embaixo. `foco` diz o que fica na tela quando sobra largura: 1 encosta à direita (o
 * mapa do formato paisagem fica do lado direito do vídeo) e 0,5 centraliza (formato retrato).
 * Em telas mais largas que `proporcaoMaxima`, o quadro cobre só uma parte da largura; o resto fica
 * com a cor de fundo.
 */
export function enquadrar(
  larguraTela,
  alturaTela,
  larguraImagem,
  alturaImagem,
  proporcaoMaxima = Infinity,
  foco = 1,
) {
  const larguraUtil = Math.min(larguraTela, alturaTela * proporcaoMaxima);
  const escala = Math.max(alturaTela / alturaImagem, larguraUtil / larguraImagem);
  const largura = larguraImagem * escala;
  const altura = alturaImagem * escala;
  return { x: (larguraTela - largura) * foco, y: (alturaTela - altura) / 2, largura, altura };
}

/** Pasta dos quadros de um tema e formato (ex.: "light", "dark-retrato"). */
export function pastaDosQuadros(tema, formato) {
  return formato === "retrato" ? `${tema}-retrato` : tema;
}

/** Endereço de um quadro, com a versão do manifesto (o cache de um ano não segura quadro velho). */
export function urlDoQuadro(pasta, numero, versao) {
  return `/frames/${pasta}/frame_${String(numero).padStart(4, "0")}.webp?v=${versao}`;
}

/**
 * Tema a desenhar: "dark" quando a página pede (data-theme="dark" no <html>) e há quadros escuros;
 * senão "light"; e, se só existir um tema, esse.
 */
export function temaDisponivel(pedido, disponiveis) {
  if (disponiveis.includes(pedido)) return pedido;
  if (disponiveis.includes("light")) return "light";
  return disponiveis[0] ?? null;
}

/**
 * Ordem de carga dos quadros: primeiro uma amostra espaçada (a animação já funciona, com saltos),
 * depois os buracos vão sendo preenchidos. Começa pelos que vêm em `primeiros`. `passoMinimo` (1, 2, 4, 8 ou 16)
 * para o preenchimento em quadros mais espaçados: usado em conexão lenta (o resto vem só se a rolagem chegar lá).
 */
export function ordemDeCarga(total, primeiros = [], passoMinimo = 1) {
  const vistos = new Set();
  const ordem = [];
  const pegar = (n) => {
    if (n >= 1 && n <= total && !vistos.has(n)) {
      vistos.add(n);
      ordem.push(n);
    }
  };
  primeiros.forEach(pegar);
  for (let passo = 16; passo >= passoMinimo; passo /= 2) {
    for (let n = 1; n <= total; n += passo) pegar(n);
  }
  pegar(total);
  return ordem;
}

/** Quadro carregado mais próximo do pedido (procura para os dois lados). */
export function quadroMaisProximo(carregados, numero) {
  const total = carregados.length - 1; // posição 0 não é usada (quadros começam em 1)
  for (let d = 0; d <= total; d++) {
    if (numero - d >= 1 && carregados[numero - d]) return numero - d;
    if (numero + d <= total && carregados[numero + d]) return numero + d;
  }
  return null;
}

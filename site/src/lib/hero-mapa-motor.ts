// Motor do topo com o mapa (roda no navegador). Lê a posição da rolagem, aproxima o quadro com
// lerp a cada pintura (requestAnimationFrame) e desenha no canvas. A pergunta e a busca ficam
// paradas por cima o tempo todo; quem anda é só o mapa.
//
// Duas fases, num só progresso de 0 a 2 (suavizado junto): de 0 a 1 o vídeo avança; de 1 a 2 é a
// cortina (HERO_MAPA.cortina): o mapa fica parado no último quadro enquanto as seções seguintes
// sobem por cima dele, e o CSS usa --hm-saida (0 a 1) para a câmera avançar e o mapa recuar.
// A altura da cortina, em px, vai em --hm-cortina no <html>: a seção cresce isso e as seções de
// baixo sobem isso por cima dela (landing.css).
// Ajustes (duração, suavidade, enquadramento): src/lib/hero-mapa.js. Marcação: HeroMapa.astro.
//
// Formato: telas estreitas (celular em pé) usam os quadros em retrato, mais leves; as outras, os
// quadros em paisagem. Tema: segue o data-theme do <html> (claro ou escuro) e redesenha na troca.
//
// Sem animação ("reduzir movimento" ou economia de dados): o canvas mostra só o 1º quadro do tema e
// do formato certos, e nenhum outro quadro é baixado. Sem JavaScript: fica a <img> do 1º quadro.
import {
  HERO_MAPA,
  aproximar,
  enquadrar,
  formatoDaTela,
  ordemDeCarga,
  pastaDosQuadros,
  progressoDaCortina,
  progressoDaSecao,
  quadroDoProgresso,
  quadroMaisProximo,
  temaDisponivel,
  urlDoQuadro,
} from "./hero-mapa.js";
import type { FormatoDosQuadros } from "./hero-mapa.js";

interface Formato {
  quadros: number;
  largura: number;
  altura: number;
  versao: string;
}

interface TemaDosQuadros extends Formato {
  fundo: string;
  retrato?: Formato;
}

/** Quantos quadros baixar ao mesmo tempo (o resto espera na fila). */
const DOWNLOADS_SIMULTANEOS = 6;

function temaPedidoPelaPagina(): string {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

export function ligarHeroMapa(secao: HTMLElement) {
  const temas = JSON.parse(secao.dataset.sequencia ?? "{}") as Record<string, TemaDosQuadros>;
  const disponiveis = Object.keys(temas);
  const palco = secao.querySelector<HTMLElement>(".hm__palco");
  const tela = secao.querySelector<HTMLCanvasElement>(".hm__tela");
  const ctx = tela?.getContext("2d", { alpha: false });
  if (!disponiveis.length || !palco || !tela || !ctx) return;

  // Economia de dados: fica sem animação de vez (o CSS não sabe disso sozinho).
  const conexao = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  const economia = Boolean(conexao?.saveData);
  if (economia) secao.classList.add("hm--estatico");

  const mqMovimento = matchMedia("(prefers-reduced-motion: reduce)");
  const animando = () => !economia && !mqMovimento.matches;

  let tema = temaDisponivel(temaPedidoPelaPagina(), disponiveis) ?? disponiveis[0];
  let formato: FormatoDosQuadros = "paisagem";
  let pasta = tema;

  /** Dados do formato em uso (quantidade, tamanho e versão dos quadros). */
  const formatoAtual = (): Formato =>
    formato === "retrato" && temas[tema].retrato ? temas[tema].retrato! : temas[tema];

  function escolherFormato() {
    formato = formatoDaTela(
      palco!.clientWidth,
      palco!.clientHeight,
      HERO_MAPA.limiteRetrato,
      Boolean(temas[tema].retrato),
    );
    pasta = pastaDosQuadros(tema, formato);
  }

  // ------------------------------------------------------------------ quadros (carga sob demanda)

  const versoes: Record<string, string> = {};
  const imagens: Record<string, HTMLImageElement[]> = {};
  const prontos: Record<string, boolean[]> = {};
  const filas: Record<string, number[]> = {};
  let baixando = 0;
  let liberado = false; // o resto dos quadros só vem depois da primeira pintura e do "load"

  function baixar(nome: string, numero: number, aoTerminar?: () => void) {
    imagens[nome] ??= [];
    prontos[nome] ??= [];
    if (imagens[nome][numero]) return;
    const img = new Image();
    img.decoding = "async";
    img.src = urlDoQuadro(nome, numero, versoes[nome]);
    imagens[nome][numero] = img;
    baixando++;
    img
      .decode()
      .then(() => {
        prontos[nome][numero] = true;
        if (nome === pasta) agendarPintura();
      })
      .catch(() => {
        // Quadro que falhou fica de fora; o mais próximo carregado ocupa o lugar.
      })
      .finally(() => {
        baixando--;
        aoTerminar?.();
        bombear();
      });
  }

  function bombear() {
    if (!liberado || !animando()) return;
    // Só a pasta em uso (tema e formato); as outras só se a tela ou o tema mudarem.
    const fila = filas[pasta];
    while (fila?.length && baixando < DOWNLOADS_SIMULTANEOS) {
      const n = fila.shift()!;
      if (!imagens[pasta]?.[n]) baixar(pasta, n);
    }
  }

  /** Garante o quadro da posição atual e, com animação, a fila do resto em segundo plano. */
  function prepararPasta() {
    const dados = formatoAtual();
    versoes[pasta] = dados.versao;
    const agora = quadroDoProgresso(Math.min(1, atual), dados.quadros);
    baixar(pasta, agora, () => {
      if (!liberado) liberarDepoisDoLoad();
    });
    if (!animando()) return;
    if (!filas[pasta]) filas[pasta] = ordemDeCarga(dados.quadros, [agora, 1]);
    else filas[pasta].unshift(agora); // já começada antes: o quadro atual vai para a frente
    bombear();
  }

  function liberarDepoisDoLoad() {
    const liberar = () => {
      liberado = true;
      bombear();
    };
    const ocioso = (fn: () => void) =>
      "requestIdleCallback" in window ? requestIdleCallback(fn, { timeout: 1500 }) : setTimeout(fn, 200);
    if (document.readyState === "complete") ocioso(liberar);
    else addEventListener("load", () => ocioso(liberar), { once: true });
  }

  // ------------------------------------------------------------------ pintura

  let atual = 0; // 0 a 1: vídeo; 1 a 2: cortina
  let alvo = 0;
  let topoDoPalco = 0;
  let cortina = 0; // px
  let ultimaPintura = "";

  function medirTopoDoPalco() {
    topoDoPalco = parseFloat(getComputedStyle(palco!).top) || 0;
  }

  /** Altura da cortina (px): uma fração da altura do palco, só com animação. */
  function medirCortina() {
    cortina = animando() ? Math.round(palco!.offsetHeight * HERO_MAPA.cortina) : 0;
    if (cortina) document.documentElement.style.setProperty("--hm-cortina", `${cortina}px`);
    else document.documentElement.style.removeProperty("--hm-cortina");
  }

  function medir() {
    const r = secao.getBoundingClientRect();
    const alturaDoPalco = palco!.offsetHeight;
    return (
      progressoDaSecao(r.top, r.height - cortina, alturaDoPalco, topoDoPalco) +
      progressoDaCortina(r.top, r.height, alturaDoPalco, cortina, topoDoPalco)
    );
  }

  function pintar() {
    const dados = formatoAtual();
    const pedido = quadroDoProgresso(Math.min(1, atual), dados.quadros);
    const numero = quadroMaisProximo(prontos[pasta] ?? [], pedido);
    if (numero == null) return; // nada desta pasta ainda: fica o que já está desenhado

    const dpr = Math.min(window.devicePixelRatio || 1, HERO_MAPA.dprMaximo);
    const largura = Math.round(tela!.clientWidth * dpr);
    const altura = Math.round(tela!.clientHeight * dpr);
    if (!largura || !altura) return;
    if (tela!.width !== largura || tela!.height !== altura) {
      tela!.width = largura;
      tela!.height = altura;
      ultimaPintura = "";
    }
    const chave = `${pasta}|${numero}|${largura}x${altura}`;
    if (chave === ultimaPintura) return;
    ultimaPintura = chave;

    const img = imagens[pasta][numero];
    const r =
      formato === "retrato"
        ? enquadrar(largura, altura, img.naturalWidth, img.naturalHeight, Infinity, 0.5)
        : enquadrar(largura, altura, img.naturalWidth, img.naturalHeight, HERO_MAPA.proporcaoMaxima, 1);
    ctx!.fillStyle = temas[tema].fundo;
    ctx!.fillRect(0, 0, largura, altura);
    ctx!.imageSmoothingQuality = "high";
    ctx!.drawImage(img, r.x, r.y, r.largura, r.altura);
    secao.classList.add("hm--desenhando");
  }

  let pinturaAgendada = false;
  function agendarPintura() {
    if (pinturaAgendada) return;
    pinturaAgendada = true;
    requestAnimationFrame(() => {
      pinturaAgendada = false;
      pintar();
    });
  }

  // ------------------------------------------------------------------ laço da rolagem

  let rodando = false;

  function aplicarProgresso(p: number) {
    secao.style.setProperty("--hm-saida", Math.max(0, p - 1).toFixed(4));
    // Passado um terço da cortina, a pergunta já sumiu (CSS): não pode mais receber cliques.
    secao.classList.toggle("hm--coberta", p - 1 >= 0.35);
  }

  function passo() {
    alvo = medir();
    atual = aproximar(atual, alvo, HERO_MAPA.lerp);
    aplicarProgresso(atual);
    pintar();
    if (atual !== alvo && animando()) requestAnimationFrame(passo);
    else rodando = false;
  }

  function pedirPasso() {
    if (rodando || !animando()) return;
    rodando = true;
    requestAnimationFrame(passo);
  }

  function iniciar() {
    medirTopoDoPalco();
    medirCortina();
    if (animando()) {
      atual = alvo = medir(); // recarregou no meio da página: vai direto ao ponto certo
      aplicarProgresso(atual);
    } else {
      atual = alvo = 0; // sem animação: o 1º quadro, parado
      secao.style.removeProperty("--hm-saida");
      secao.classList.remove("hm--coberta");
    }
    escolherFormato();
    prepararPasta();
    ultimaPintura = "";
    pintar();
    pedirPasso();
  }

  /** O tema da página ou o formato da tela mudou: troca a pasta e redesenha no mesmo ponto. */
  function reavaliar() {
    const novoTema = temaDisponivel(temaPedidoPelaPagina(), disponiveis) ?? tema;
    const pastaAntes = pasta;
    if (novoTema !== tema) {
      tema = novoTema;
      secao.dataset.tema = tema;
    }
    escolherFormato();
    if (pasta !== pastaAntes) prepararPasta();
    ultimaPintura = "";
    agendarPintura();
  }

  addEventListener("scroll", pedirPasso, { passive: true });
  addEventListener("resize", () => {
    medirTopoDoPalco();
    medirCortina();
    reavaliar();
    pedirPasso();
  });
  mqMovimento.addEventListener("change", () => {
    secao.classList.remove("hm--desenhando");
    iniciar();
  });
  new MutationObserver(reavaliar).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });

  secao.dataset.tema = tema;
  iniciar();
}

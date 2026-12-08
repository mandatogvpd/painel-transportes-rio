// Moldura da landing no navegador (Landing.astro): o botão de tema e, na página com o mapa, a barra
// do topo que só aparece no começo e no fim da página.

const CHAVE_TEMA = "painel-tema";
type Tema = "light" | "dark";

const temaAtual = (): Tema => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");

/** Tema escolhido no botão e guardado neste navegador, se houver. */
function temaGuardado(): Tema | null {
  try {
    const t = localStorage.getItem(CHAVE_TEMA);
    return t === "dark" || t === "light" ? t : null;
  } catch {
    return null;
  }
}

/**
 * Botão "Modo escuro" (liga e desliga). O tema inicial já veio do <head>; aqui o botão troca e
 * guarda a escolha. Sem escolha guardada, a página acompanha o aparelho se ele mudar de modo.
 * O topo com o mapa percebe a troca sozinho (observa o data-theme do <html>).
 */
export function ligarTema() {
  const botao = document.querySelector<HTMLButtonElement>("[data-alternar-tema]");
  const aplicar = (tema: Tema) => {
    document.documentElement.dataset.theme = tema;
    botao?.setAttribute("aria-pressed", String(tema === "dark"));
  };
  aplicar(temaAtual());
  botao?.addEventListener("click", () => {
    const novo = temaAtual() === "dark" ? "light" : "dark";
    try {
      localStorage.setItem(CHAVE_TEMA, novo);
    } catch {
      // Navegador sem armazenamento (janela privada etc.): a troca vale só nesta página.
    }
    // Troca com um esmaecer curto entre as duas aparências (View Transitions). Sem suporte do navegador
    // ou com "reduzir movimento", a troca é imediata, como antes. O estilo está em global.css.
    const semMovimento = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!semMovimento && typeof document.startViewTransition === "function") {
      document.startViewTransition(() => aplicar(novo));
    } else {
      aplicar(novo);
    }
  });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (e) => {
    if (!temaGuardado()) aplicar(e.matches ? "dark" : "light");
  });
}

/** Quanto a pessoa pode rolar e ainda estar "no começo da página" (px). */
const COMECO = 40;

/**
 * Na página com o mapa, a barra do topo aparece só em dois trechos: no começo da página (antes de a
 * pessoa rolar) e na última seção, a partir de "Quer ver mais?" ([data-fim-da-leitura]) até o
 * rodapé. Durante a leitura dos dados e dos rankings, fica escondida (data-oculto; o CSS a faz subir
 * e esmaecer), e volta enquanto a pessoa rola para cima. Com o foco do teclado dentro dela, aparece
 * de qualquer jeito (CSS).
 * Dois IntersectionObserver, sem conta a cada rolagem: um olha uma faixa fina no alto da página
 * (o começo) e o outro, a última seção e o rodapé. Os dois são blocos com altura, então um salto
 * (tecla End, link para o fim) também os faz trocar de estado.
 */
export function ligarTopoRecolhivel() {
  const topo = document.querySelector<HTMLElement>(".lp-topo");
  const abertura = document.querySelector<HTMLElement>("[data-fim-da-abertura]");
  if (!topo || !abertura || !("IntersectionObserver" in window)) return;

  // Faixa invisível no alto da página: enquanto ela está na tela, a pessoa está no começo.
  const comeco = document.createElement("div");
  comeco.setAttribute("aria-hidden", "true");
  comeco.style.cssText = `position:absolute;top:0;left:0;width:1px;height:${COMECO}px;pointer-events:none`;
  document.body.prepend(comeco);
  const fins = [...document.querySelectorAll<HTMLElement>("[data-fim-da-leitura], .lp-rodape")];

  let noComeco = true;
  let paraCima = false;
  const noFim = new Set<Element>();
  const aplicar = () => topo.toggleAttribute("data-oculto", !(noComeco || paraCima || noFim.size > 0));

  // Rolando para cima, a barra volta (tema, início e painel à mão no meio da página); rolando para baixo,
  // some de novo. Um ouvinte passivo que só compara a posição; ignora tremidas de menos de 8px.
  let ultimoY = scrollY;
  addEventListener(
    "scroll",
    () => {
      const dy = scrollY - ultimoY;
      if (Math.abs(dy) < 8) return;
      ultimoY = scrollY;
      const sobe = dy < 0;
      if (sobe !== paraCima) {
        paraCima = sobe;
        aplicar();
      }
    },
    { passive: true },
  );

  new IntersectionObserver(([e]) => {
    noComeco = e.isIntersecting;
    aplicar();
  }).observe(comeco);

  // A última seção conta a partir do momento em que o topo dela passa de 80% da altura da tela.
  const observarFim = new IntersectionObserver(
    (entradas) => {
      for (const e of entradas) {
        if (e.isIntersecting) noFim.add(e.target);
        else noFim.delete(e.target);
      }
      aplicar();
    },
    { rootMargin: "0px 0px -20% 0px" },
  );
  fins.forEach((f) => observarFim.observe(f));
}

/**
 * Fundo de grade das seções (GradeCursor.jsx): só aparece depois do mapa do topo. Marca o <html> com
 * data-pos-abertura enquanto a camada das seções (.lp-sequencia) ocupa pelo menos a metade de baixo
 * da tela; o CSS de .lp-grade faz a grade surgir devagar. Nas páginas sem o mapa, a marca já começa
 * ligada. Um IntersectionObserver, sem conta a cada rolagem.
 */
export function ligarFundoDasSecoes() {
  const raiz = document.documentElement;
  const secoes = document.querySelector<HTMLElement>(".lp-sequencia");
  if (!secoes) return;
  if (!document.querySelector("[data-fim-da-abertura]") || !("IntersectionObserver" in window)) {
    raiz.dataset.posAbertura = "";
    return;
  }
  new IntersectionObserver(([e]) => raiz.toggleAttribute("data-pos-abertura", e.isIntersecting), {
    rootMargin: "0px 0px -50% 0px",
  }).observe(secoes);
}

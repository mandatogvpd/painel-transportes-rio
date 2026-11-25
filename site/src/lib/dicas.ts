// Dicas do site no padrão dos nossos componentes (caixa branca, cantos de 14px, sombra suave,
// entrada com escala, como o Tooltip do Animate UI), no lugar da dica nativa do navegador.
// Vale para qualquer elemento com `title` (siglas, "N.A.", setas de variação…) e para os desenhos
// SVG com <title>. O `title` sai do elemento só enquanto a dica está aberta (para o navegador não
// mostrar a dele por cima) e volta em seguida: leitores de tela continuam lendo o texto.

let caixa: HTMLDivElement | null = null;
let atual: Element | null = null;
let guardado: string | null = null;

function criarCaixa() {
  caixa = document.createElement("div");
  caixa.className = "dica dica--global";
  caixa.setAttribute("role", "tooltip");
  caixa.hidden = true;
  document.body.append(caixa);
  return caixa;
}

function posicionar(el: Element) {
  if (!caixa) return;
  const r = el.getBoundingClientRect();
  const c = caixa.getBoundingClientRect();
  const margem = 8;
  let x = r.left + r.width / 2 - c.width / 2;
  x = Math.max(margem, Math.min(x, innerWidth - c.width - margem));
  const acima = r.top - c.height - 10;
  const y = acima > 70 ? acima : r.bottom + 10;
  caixa.style.left = `${x}px`;
  caixa.style.top = `${y}px`;
  caixa.dataset.lado = acima > 70 ? "cima" : "baixo";
}

function abrir(el: Element) {
  const texto = el.getAttribute("title") ?? el.getAttribute("data-dica");
  if (!texto) return;
  fechar();
  atual = el;
  if (el.hasAttribute("title")) {
    guardado = texto;
    el.removeAttribute("title");
    el.setAttribute("data-dica", texto);
  }
  const c = caixa ?? criarCaixa();
  c.textContent = texto;
  c.hidden = false;
  c.classList.remove("dica--visivel");
  posicionar(el);
  requestAnimationFrame(() => c.classList.add("dica--visivel"));
}

function fechar() {
  if (atual && guardado !== null) atual.setAttribute("title", guardado);
  atual = null;
  guardado = null;
  if (caixa) {
    caixa.classList.remove("dica--visivel");
    caixa.hidden = true;
  }
}

const alvoDe = (t: EventTarget | null) =>
  t instanceof Element ? t.closest("[title], [data-dica]:not(.dica)") : null;

export function ligarDicas() {
  // <title> dentro de desenhos SVG vira data-dica do elemento (a dica nativa do SVG não é estilizável).
  document.querySelectorAll("svg title").forEach((t) => {
    const pai = t.parentElement;
    if (!pai || pai.tagName.toLowerCase() === "svg") return;
    pai.setAttribute("data-dica", t.textContent ?? "");
    pai.setAttribute("aria-label", t.textContent ?? "");
    t.remove();
  });
  document.addEventListener("pointerover", (e) => {
    const el = alvoDe(e.target);
    if (el && el !== atual && !el.closest("iframe")) abrir(el);
    else if (!el && atual) fechar();
  });
  document.addEventListener("focusin", (e) => {
    const el = alvoDe(e.target);
    if (el) abrir(el);
  });
  document.addEventListener("focusout", fechar);
  window.addEventListener("scroll", fechar, { passive: true });
}

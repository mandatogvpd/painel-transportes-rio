// Border Glow dos cartões da landing: os cartões de destaque (.lp-destaque, "Quer ver mais?" e "Acompanhe os
// próximos painéis", proximidade de 110px) e, bem mais leve, os cartões "Critério" e as listas dos rankings
// (proximidade de 64px). A borda do cartão acende perto do cursor, do mesmo jeito que o "borderGlow" do Spotlight
// Card dos gráficos (rb/SpotlightCard.jsx): a luz aparece quando o cursor chega perto da borda, fica forte dentro
// do cartão e some aos poucos quando ele se afasta. Também acompanha o foco do teclado (o brilho vai para o
// campo ou botão focado).
//
// O script só escreve três variáveis CSS no cartão (--glow-x e --glow-y, em px, e --glow-forca, de 0 a 1); o
// desenho está em styles/landing.css (.lp-destaque__borda nos cartões finais; ::before dos cartões "Critério" e
// das listas, no bloco "Border Glow sutil"). Sem JavaScript ou em tela de toque, os finais ficam com o fio e o
// halo parados e os sutis não mostram nada. Com "reduzir movimento" o brilho segue o cursor na hora, sem suavização.
// Cada chamada de ligarBordaLuz cuida do seu grupo de cartões.
//
// A parte matemática é pura e fica exportada para os testes (tests/borda-luz.test.mjs).

/** Distância do cursor, em px, até onde o brilho ainda aparece fora do cartão. */
export const PROXIMIDADE = 110;

/** Distância (px) de um ponto ao retângulo (0, 0, largura, altura); 0 se estiver dentro ou na borda. */
export function distanciaAoRetangulo(x, y, largura, altura) {
  return Math.hypot(Math.max(0, -x, x - largura), Math.max(0, -y, y - altura));
}

/** Força do brilho, de 0 a 1: 1 dentro do cartão e cai com o quadrado da distância até zerar na proximidade. */
export function forcaDaBorda(distancia, proximidade = PROXIMIDADE) {
  if (!(distancia > 0)) return 1;
  if (!(proximidade > 0)) return 0;
  return Math.max(0, 1 - distancia / proximidade) ** 2;
}

/**
 * Liga o Border Glow nos cartões do seletor. Só mouse e caneta (toque não tem cursor).
 * @param {string} [seletor]
 * @param {number} [proximidade]
 */
export function ligarBordaLuz(seletor = ".lp-destaque", proximidade = PROXIMIDADE) {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const cartoes = [...document.querySelectorAll(seletor)];
  if (!cartoes.length) return;
  const reduzir = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const itens = cartoes.map((el) => ({ el, visivel: true, x: 0, y: 0, forca: 0, foco: null, escrito: "" }));
  const ponteiro = { x: 0, y: 0, ativo: false };
  let quadro = 0;
  let ultimo = 0;

  const escrever = (item) => {
    const chave = `${item.x.toFixed(1)}|${item.y.toFixed(1)}|${item.forca.toFixed(3)}`;
    if (chave === item.escrito) return;
    item.escrito = chave;
    item.el.style.setProperty("--glow-x", `${item.x.toFixed(1)}px`);
    item.el.style.setProperty("--glow-y", `${item.y.toFixed(1)}px`);
    item.el.style.setProperty("--glow-forca", item.forca.toFixed(3));
  };

  const passo = (agora) => {
    quadro = 0;
    const dt = Math.min(0.05, Math.max(0.001, (agora - ultimo) / 1000));
    ultimo = agora;
    let seguir = false;
    for (const item of itens) {
      if (!item.visivel && item.forca === 0) continue;
      const r = item.el.getBoundingClientRect();
      let tx = item.x;
      let ty = item.y;
      let alvo = 0;
      if (item.foco && item.el.contains(item.foco)) {
        const c = item.foco.getBoundingClientRect();
        tx = c.left + c.width / 2 - r.left;
        ty = c.top + c.height / 2 - r.top;
        alvo = 1;
      } else if (ponteiro.ativo) {
        tx = ponteiro.x - r.left;
        ty = ponteiro.y - r.top;
        alvo = forcaDaBorda(distanciaAoRetangulo(tx, ty, r.width, r.height), proximidade);
      }
      // A luz nasce já no ponto certo, em vez de deslizar de onde parou da última vez.
      if (item.forca < 0.02 && alvo > 0) {
        item.x = tx;
        item.y = ty;
      }
      const segue = reduzir ? 1 : 1 - Math.exp(-dt / 0.06);
      const muda = reduzir ? 1 : 1 - Math.exp(-dt / (alvo > item.forca ? 0.1 : 0.32));
      item.x += (tx - item.x) * segue;
      item.y += (ty - item.y) * segue;
      item.forca += (alvo - item.forca) * muda;
      if (Math.abs(alvo - item.forca) < 0.002) item.forca = alvo;
      escrever(item);
      if (Math.abs(tx - item.x) > 0.1 || Math.abs(ty - item.y) > 0.1 || item.forca !== alvo) seguir = true;
    }
    if (seguir) quadro = requestAnimationFrame(passo);
  };

  const acordar = () => {
    if (quadro) return;
    ultimo = performance.now();
    quadro = requestAnimationFrame(passo);
  };

  window.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType === "touch") return;
      ponteiro.x = e.clientX;
      ponteiro.y = e.clientY;
      ponteiro.ativo = true;
      acordar();
    },
    { passive: true },
  );
  // O cursor saiu da janela: a luz some aos poucos.
  document.addEventListener("pointerout", (e) => {
    if (e.relatedTarget) return;
    ponteiro.ativo = false;
    acordar();
  });
  // Rolar a página muda a posição do cartão sob o cursor parado.
  window.addEventListener(
    "scroll",
    () => {
      if (ponteiro.ativo || itens.some((i) => i.forca > 0)) acordar();
    },
    { capture: true, passive: true },
  );

  for (const item of itens) {
    item.el.addEventListener("focusin", (e) => {
      if (!(e.target instanceof Element) || !e.target.matches(":focus-visible")) return;
      item.foco = e.target;
      acordar();
    });
    item.el.addEventListener("focusout", (e) => {
      if (item.el.contains(e.relatedTarget)) return;
      item.foco = null;
      acordar();
    });
  }

  if ("IntersectionObserver" in window) {
    const observador = new IntersectionObserver((entradas) => {
      for (const entrada of entradas) {
        const item = itens.find((i) => i.el === entrada.target);
        if (item) item.visivel = entrada.isIntersecting;
      }
      acordar();
    });
    itens.forEach((i) => observador.observe(i.el));
  }
}

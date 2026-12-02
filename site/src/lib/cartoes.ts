// Entrada dos cartões e tabelas de dados no painel e nas páginas da landing (o seletor de cada
// layout diz quais: Spotlight Cards, listas de ranking, números da cidade, tabelas, indicadores):
// cada cartão aparece e sobe um pouco quando chega na tela, uma vez só; os que chegam juntos saem
// um depois do outro. Ao aparecer, uma faixa de luz atravessa o cartão uma vez (CSS, global.css,
// bloco "cartões que entram"). As barras dentro do cartão (.barra-medida, .barra-partes) crescem
// junto.
// Só marca o que ainda está abaixo da tela quando o script roda: o que já está à vista nunca some.
// Peças que já entram por outro caminho (data-entra, landing-entrada.ts) ficam de fora. Com "reduzir
// movimento", sem IntersectionObserver ou sem JavaScript, nada é marcado.

/** Intervalo entre os cartões que chegam juntos (ms) e o máximo de degraus. */
const DEGRAU = 80;
const DEGRAUS = 3;

export function ligarCartoes(seletor = ".cartao-luz") {
  if (!("IntersectionObserver" in window)) return;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const cartoes = [...document.querySelectorAll<HTMLElement>(seletor)].filter(
    (el) =>
      el.getBoundingClientRect().top > innerHeight &&
      !el.hasAttribute("data-entra") &&
      !el.parentElement?.closest("[data-entra], [data-cartao]"),
  );
  const observador = new IntersectionObserver(
    (entradas) => {
      let degrau = 0;
      for (const e of entradas) {
        if (!e.isIntersecting) continue;
        const el = e.target as HTMLElement;
        el.style.setProperty("--cartao-atraso", `${Math.min(degrau++, DEGRAUS) * DEGRAU}ms`);
        el.dataset.cartao = "visivel";
        observador.unobserve(el);
        // Depois da entrada, o atraso sai: o cartão responde ao mouse na hora.
        setTimeout(() => el.style.removeProperty("--cartao-atraso"), 1200);
      }
    },
    { rootMargin: "0px 0px -8% 0px" },
  );
  cartoes.forEach((el) => {
    el.dataset.cartao = "";
    observador.observe(el);
  });
}

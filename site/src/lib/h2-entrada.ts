// Entrada suave dos títulos <h2> no CELULAR (landing, página da linha e painel): aparecem e sobem um pouco quando
// chegam na tela, uma vez só (CSS: h2[data-h2-entra], bloco "h2 no celular" de global.css). Só opacidade e
// transform, então nada empurra o texto (sem salto de layout).
// - Só celular (até 639 px de largura) e só com movimento: com "reduzir movimento", em tela maior, sem
//   IntersectionObserver ou sem JavaScript, nada é marcado e todos os títulos ficam como estão.
// - Não mexe em quem já tem animação: títulos dentro de [data-entra] (página inicial, landing-entrada.ts) ou de
//   [data-revelar] (blocos da página da linha), das janelas (<dialog>) e do modelo do relatório.
// - Nunca esconde o que já está à vista (ou já passou, quando a página recarrega no meio): só marca o que está
//   abaixo da tela. Dispara assim que o primeiro pixel do título entra (limiar 0 e sem margem), então nenhum
//   título fica invisível em tela pequena, nem o último da página.
// - Títulos dentro de ilhas do React (astro-island) só são marcados depois de hidratadas: mexer no HTML antes
//   gera aviso de hidratação.
// Deve rodar depois de ligarEntrada() (landing-entrada.ts), para os [data-entra] já estarem marcados.

const CELULAR = "(max-width: 639px)";
const JA_ANIMADOS = "[data-entra], [data-revelar], dialog, template";
/** Intervalo entre títulos que chegam juntos (ms) e o máximo de degraus. */
const DEGRAU = 60;
const DEGRAUS = 3;

export function ligarEntradaDosTitulos() {
  if (!("IntersectionObserver" in window)) return;
  if (!matchMedia(CELULAR).matches || matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const observador = new IntersectionObserver((entradas) => {
    let degrau = 0;
    for (const e of entradas) {
      if (!e.isIntersecting) continue;
      const el = e.target as HTMLElement;
      el.style.setProperty("--entra-atraso", `${Math.min(degrau++, DEGRAUS) * DEGRAU}ms`);
      el.dataset.h2Entra = "visivel";
      observador.unobserve(el);
    }
  });

  const preparar = (h2: HTMLElement) => {
    if (h2.dataset.h2Entra !== undefined || h2.closest(JA_ANIMADOS)) return;
    // À vista ou já passado: fica como está. Escondido (aba fechada, bloco recolhido): entra quando aparecer.
    if (h2.getClientRects().length > 0 && h2.getBoundingClientRect().top <= innerHeight) return;
    h2.dataset.h2Entra = "";
    observador.observe(h2);
  };

  const esperando = new Set<Element>();
  document.querySelectorAll<HTMLElement>("h2").forEach((h2) => {
    const ilha = h2.closest("astro-island[ssr]");
    if (!ilha) return preparar(h2);
    if (esperando.has(ilha)) return;
    esperando.add(ilha);
    ilha.addEventListener("astro:hydrate", () => ilha.querySelectorAll<HTMLElement>("h2").forEach(preparar), { once: true });
  });
}

// Entrada editorial das seções da página inicial: títulos, textos e cartões aparecem e sobem 16px
// quando chegam na tela, uma vez só (CSS: [data-entra], bloco "entrada suave" de landing.css). As
// peças que chegam juntas saem uma depois da outra, com um pequeno intervalo.
// Na página da linha (sem a rota), só o título e o texto de "As melhores e as piores linhas" entram
// assim; os blocos abaixo deles já têm a própria entrada ([data-revelar], em Landing.astro).
// Só marca o que ainda está abaixo da tela na hora em que o script roda: o que já está à vista (ou
// já passou, quando a página recarrega no meio) nunca some. Com "reduzir movimento", sem
// IntersectionObserver ou sem JavaScript, nada é marcado e tudo fica como está.

const NA_ROTA = [
  ".lp-secao__titulo",
  ".lp-secao__intro",
  ".lp-secao__nota",
  ".numeros__item",
  ".passo__titulo",
  ".passo__explicacao",
  ".passo__ficha-cartao",
  ".passo__melhor",
  ".ranking__lista",
  ".passo__completo",
  ".lp-destaque",
].map((s) => `.lp-rota ${s}`);

// Na página inicial estas duas peças já estão em NA_ROTA (o seletor junto não repete o elemento).
const CABECALHO_DOS_RANKINGS = ["#rankings > .lp-secao__titulo", "#rankings > .lp-secao__intro"];

const PECAS = [...NA_ROTA, ...CABECALHO_DOS_RANKINGS].join(", ");

/** Intervalo entre as peças que chegam juntas (ms) e o máximo de degraus. */
const DEGRAU = 70;
const DEGRAUS = 4;

export function ligarEntrada() {
  if (!("IntersectionObserver" in window)) return;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const pecas = [...document.querySelectorAll<HTMLElement>(PECAS)].filter(
    // Cartão de destaque: entra inteiro (o título dentro dele não entra de novo).
    (el) => el.getBoundingClientRect().top > innerHeight && !el.parentElement?.closest(".lp-destaque"),
  );
  const observador = new IntersectionObserver(
    (entradas) => {
      let degrau = 0;
      for (const e of entradas) {
        if (!e.isIntersecting) continue;
        const el = e.target as HTMLElement;
        el.style.setProperty("--entra-atraso", `${Math.min(degrau++, DEGRAUS) * DEGRAU}ms`);
        el.dataset.entra = "visivel";
        observador.unobserve(el);
      }
    },
    { rootMargin: "0px 0px -6% 0px" },
  );
  pecas.forEach((el) => {
    el.dataset.entra = "";
    observador.observe(el);
  });
}

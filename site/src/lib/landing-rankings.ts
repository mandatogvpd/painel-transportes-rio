// Rankings da landing (RankingsPassos.astro e ListaRanking.astro), no navegador:
//   1. barras: cada lista corre sozinha quando chega na tela (data-barras="correr"); se a pessoa chega
//      nela rolando para cima (a lista entra pelo alto da tela), as barras aparecem prontas ("pronto");
//   2. abas no celular: as listas "melhores" e "piores" de cada ranking viram abas (tablist), uma
//      visível por vez; no computador, as duas ficam lado a lado e as abas somem;
//   3. ficha no celular: amostra mínima, linhas no ranking e o link da metodologia ficam recolhidos
//      em "Mais sobre o ranking" (critério e período ficam sempre à vista).
// Sem JavaScript: barras cheias, as duas listas e a ficha inteira. O que é só do celular segue a
// mesma largura do CSS (CELULAR) e se desfaz se a tela crescer.

const CELULAR = "(max-width: 759px)";

function ligarBarras() {
  const listas = document.querySelectorAll<HTMLElement>("[data-barras]");
  if (!("IntersectionObserver" in window)) {
    listas.forEach((l) => (l.dataset.barras = "pronto"));
    return;
  }
  const observador = new IntersectionObserver(
    (entradas) => {
      for (const e of entradas) {
        if (!e.isIntersecting) continue;
        (e.target as HTMLElement).dataset.barras = e.boundingClientRect.top < 0 ? "pronto" : "correr";
        observador.unobserve(e.target);
      }
    },
    { threshold: 0, rootMargin: "0px 0px -15% 0px" },
  );
  listas.forEach((l) => observador.observe(l));
}

/** Abas "melhores" / "piores" de um ranking, só no celular. */
function ligarAbas(abas: HTMLElement, celular: MediaQueryList) {
  const botoes = [...abas.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  const painel = (b: HTMLButtonElement) => document.getElementById(b.getAttribute("aria-controls") ?? "");

  const escolher = (alvo: HTMLButtonElement, focar = false) => {
    botoes.forEach((b) => {
      const ativo = b === alvo;
      b.setAttribute("aria-selected", String(ativo));
      b.tabIndex = ativo ? 0 : -1;
      const p = painel(b);
      if (!p) return;
      p.hidden = !ativo;
      if (ativo) {
        // Entrada da lista escolhida (CSS, só com movimento): recomeça a cada troca.
        p.classList.remove("ranking__lista--entra");
        void p.offsetWidth;
        p.classList.add("ranking__lista--entra");
      }
    });
    abas.dataset.aba = alvo.dataset.aba ?? "";
    if (focar) alvo.focus();
  };

  const aplicar = () => {
    const ligado = celular.matches;
    abas.hidden = !ligado;
    botoes.forEach((b) => {
      const p = painel(b);
      if (!p) return;
      if (ligado) {
        p.setAttribute("role", "tabpanel");
        p.setAttribute("aria-labelledby", b.id);
      } else {
        p.removeAttribute("role");
        p.removeAttribute("aria-labelledby");
        p.hidden = false;
      }
    });
    if (ligado) escolher(botoes.find((b) => b.getAttribute("aria-selected") === "true") ?? botoes[0]);
  };

  botoes.forEach((b, i) => {
    b.addEventListener("click", () => escolher(b));
    b.addEventListener("keydown", (e) => {
      const ir = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: botoes.length - 1 }[e.key];
      if (ir === undefined) return;
      e.preventDefault();
      escolher(botoes[(ir + botoes.length) % botoes.length], true);
    });
  });
  celular.addEventListener("change", aplicar);
  aplicar();
}

/** "Mais sobre o ranking": recolhe a parte longa da ficha, só no celular. */
function ligarFicha(ficha: HTMLElement, celular: MediaQueryList) {
  const botao = ficha.querySelector<HTMLButtonElement>("[data-alternar-detalhes]");
  if (!botao) return;
  const abrir = (aberto: boolean) => {
    botao.setAttribute("aria-expanded", String(aberto));
    ficha.toggleAttribute("data-recolhido", !aberto);
  };
  const aplicar = () => {
    botao.hidden = !celular.matches;
    abrir(!celular.matches);
  };
  botao.addEventListener("click", () => abrir(botao.getAttribute("aria-expanded") !== "true"));
  celular.addEventListener("change", aplicar);
  aplicar();
}

export function ligarRankings() {
  ligarBarras();
  const celular = matchMedia(CELULAR);
  document.querySelectorAll<HTMLElement>("[data-abas]").forEach((a) => ligarAbas(a, celular));
  document.querySelectorAll<HTMLElement>("[data-ficha]").forEach((f) => ligarFicha(f, celular));
}

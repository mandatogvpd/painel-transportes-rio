// Realce deslizante da barra do topo (.topo-nav), pedido de 17/12/2026: em vez de cada link acender sozinho, uma pílula
// só desliza até o link sob o mouse e acompanha a largura dele. Na primeira entrada ela aparece no lugar (sem vir de
// longe); ao sair da barra, some devagar. Só com mouse; no toque e sem JavaScript vale o :hover simples de global.css.
// Com "reduzir movimento", a pílula troca de lugar sem deslizar.
export function ligarRealceDaBarra(): void {
  if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  for (const nav of document.querySelectorAll<HTMLElement>(".topo-nav")) {
    if (nav.querySelector(".topo-nav__realce")) continue;
    const realce = document.createElement("span");
    realce.className = "topo-nav__realce";
    realce.setAttribute("aria-hidden", "true");
    nav.prepend(realce);
    nav.classList.add("topo-nav--com-realce");

    const mover = (link: HTMLElement) => {
      const visivel = nav.classList.contains("topo-nav--realce-visivel");
      if (!visivel) realce.classList.add("topo-nav__realce--sem-deslizar");
      // A pílula pintada é a caixa de dentro do link (a borda transparente de 5 px em cima e embaixo é só alvo de toque).
      const borda = parseFloat(getComputedStyle(link).borderTopWidth) || 0;
      realce.style.setProperty("--realce-x", `${link.offsetLeft}px`);
      realce.style.setProperty("--realce-y", `${link.offsetTop + borda}px`);
      realce.style.setProperty("--realce-l", `${link.offsetWidth}px`);
      realce.style.setProperty("--realce-a", `${link.offsetHeight - 2 * borda}px`);
      nav.querySelectorAll("a.topo-nav__sob").forEach((a) => a.classList.remove("topo-nav__sob"));
      link.classList.add("topo-nav__sob");
      if (!visivel) {
        // Primeiro quadro no lugar certo; só depois liga o deslize para os próximos links.
        void realce.offsetWidth;
        realce.classList.remove("topo-nav__realce--sem-deslizar");
        nav.classList.add("topo-nav--realce-visivel");
      }
    };

    nav.addEventListener("pointerover", (e) => {
      if ((e as PointerEvent).pointerType !== "mouse") return;
      const link = (e.target as Element).closest<HTMLElement>("a");
      if (!link || !nav.contains(link) || link.getAttribute("aria-current") === "page") return;
      mover(link);
    });
    const esconder = () => {
      nav.classList.remove("topo-nav--realce-visivel");
      nav.querySelectorAll("a.topo-nav__sob").forEach((a) => a.classList.remove("topo-nav__sob"));
    };
    nav.addEventListener("pointerleave", esconder);
    // Passar do link para a página atual (que já é pintada) também apaga a pílula.
    nav.addEventListener("pointerover", (e) => {
      const link = (e.target as Element).closest("a");
      if (link?.getAttribute("aria-current") === "page") esconder();
    });
  }
}

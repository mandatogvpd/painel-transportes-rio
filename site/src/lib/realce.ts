// Realce deslizante, no padrão do Highlight do Animate UI: um único fundo em pílula que desliza até o
// item sob o cursor, em vez de cada item acender sozinho.
// - Listas (barra lateral): a pílula segue o link sob o cursor e volta para a aba atual ao sair.
// - Tabelas: cruz de linha e coluna sob o cursor, com o brilho do Spotlight Card seguindo o mouse
//   na linha e a pílula no cabeçalho da coluna. Só em telas com mouse; no toque, nada muda.
// Tudo é enfeite: sem JavaScript as listas e tabelas funcionam igual.

const comMouse = () => window.matchMedia("(hover: hover) and (pointer: fine)").matches;

/** Posição de um elemento dentro do `pai` (que tem position: relative), já contando a rolagem. */
function caixa(el: Element, pai: HTMLElement) {
  const r = el.getBoundingClientRect();
  const p = pai.getBoundingClientRect();
  return {
    x: r.left - p.left - pai.clientLeft + pai.scrollLeft,
    y: r.top - p.top - pai.clientTop + pai.scrollTop,
    w: r.width,
    h: r.height,
  };
}

function criar(pai: HTMLElement, classe: string): HTMLElement {
  const el = document.createElement("span");
  el.className = `realce ${classe}`;
  el.setAttribute("aria-hidden", "true");
  pai.append(el);
  return el;
}

/** Move a camada; se ela estava escondida, aparece já no lugar (sem deslizar do canto). */
function mover(el: HTMLElement, x: number, y: number, w: number, h: number) {
  window.clearTimeout(prazos.get(el));
  const escondida = !el.classList.contains("realce--visivel");
  if (escondida) el.classList.add("realce--instantaneo");
  el.style.transform = `translate(${x}px, ${y}px)`;
  el.style.width = `${w}px`;
  el.style.height = `${h}px`;
  if (escondida) {
    void el.offsetWidth; // aplica a posição antes de ligar a transição
    el.classList.remove("realce--instantaneo");
  }
  el.classList.add("realce--visivel");
}

// As camadas do realce são absolutas dentro da área de rolagem da tabela: mesmo invisíveis, o tamanho e a posição da
// última passada do mouse contam para a largura rolável. Se a janela encolhia depois (ou a tabela mudava de largura), a
// camada larga ficava lá e a tabela rolava para um espaço em branco, sem parar na última coluna. Por isso, depois de
// escondida (e da transição de opacidade), a camada é "estacionada": tamanho zero no canto, sem ocupar espaço.
const prazos = new WeakMap<HTMLElement, number>();

function estacionar(el: HTMLElement) {
  el.style.width = "0px";
  el.style.height = "0px";
  el.style.transform = "translate(0px, 0px)";
}

const esconder = (...els: HTMLElement[]) =>
  els.forEach((el) => {
    el.classList.remove("realce--visivel");
    window.clearTimeout(prazos.get(el));
    prazos.set(
      el,
      window.setTimeout(() => {
        if (!el.classList.contains("realce--visivel")) estacionar(el);
      }, 300),
    );
  });

// ------------------------------------------------------------------ listas

function ligarLista(lista: HTMLElement) {
  if (lista.dataset.realceLigado) return;
  lista.dataset.realceLigado = "1";
  const pilula = criar(lista, "realce--lista");
  const atual = () => lista.querySelector<HTMLElement>('[data-realce-item][aria-current="page"]');
  const ir = (item: HTMLElement | null) => {
    if (!item) return esconder(pilula);
    const c = caixa(item, lista);
    mover(pilula, c.x, c.y, c.w, c.h);
  };
  lista.addEventListener("pointerover", (e) => {
    const item = (e.target as HTMLElement).closest<HTMLElement>("[data-realce-item]");
    if (item && lista.contains(item)) ir(item);
  });
  lista.addEventListener("pointerleave", () => ir(atual()));
  // A pílula começa no item atual e volta para ele quando a lista muda de tamanho (lateral
  // recolhida e aberta) ou é redesenhada (botões de página da tabela).
  ir(atual());
  new ResizeObserver(() => ir(atual())).observe(lista);
  new MutationObserver(() => requestAnimationFrame(() => ir(atual()))).observe(lista, {
    childList: true,
    subtree: true,
    attributeFilter: ["aria-current"],
  });
}

// ------------------------------------------------------------------ tabelas

export function ligarTabela(caixaTabela: HTMLElement) {
  const tabela = caixaTabela.querySelector("table");
  if (!tabela || caixaTabela.dataset.realce) return;
  caixaTabela.dataset.realce = "1";
  const linha = criar(caixaTabela, "realce--linha");
  const coluna = criar(caixaTabela, "realce--coluna");
  const cabeca = criar(caixaTabela, "realce--cabecalho");
  const todas = [linha, coluna, cabeca];

  // A cruz de coluna só vale quando o cabeçalho é uma linha simples (sem células mescladas).
  const cabecalhos = () => {
    const linhas = tabela.tHead?.rows;
    if (!linhas || linhas.length !== 1) return null;
    const ths = [...linhas[0].cells];
    return ths.every((th) => th.colSpan === 1) ? ths : null;
  };

  let pendente: PointerEvent | null = null;
  const desenhar = () => {
    const e = pendente;
    pendente = null;
    if (!e) return;
    const celula = (e.target as HTMLElement).closest<HTMLTableCellElement>("th, td");
    if (!celula || !tabela.contains(celula) || celula.closest("caption")) return esconder(...todas);
    const naCabeca = celula.parentElement?.parentElement === tabela.tHead;
    const ths = cabecalhos();
    const indice = celula.cellIndex;
    const corpo = tabela.tBodies[0];

    // Linha sob o cursor, com o brilho seguindo o mouse.
    if (!naCabeca && celula.colSpan === 1) {
      const tr = celula.parentElement as HTMLTableRowElement;
      const c = caixa(tr, caixaTabela);
      mover(linha, c.x, c.y, c.w, c.h);
      linha.style.setProperty("--mx", `${e.clientX - tr.getBoundingClientRect().left}px`);
    } else {
      esconder(linha);
    }

    // Coluna e pílula no cabeçalho dela.
    const th = ths?.[indice];
    if (th && corpo && corpo.rows.length > 0) {
      const ct = caixa(th, caixaTabela);
      const cc = caixa(corpo, caixaTabela);
      mover(coluna, ct.x, cc.y, ct.w, cc.h);
      mover(cabeca, ct.x + 4, ct.y + 5, ct.w - 8, ct.h - 10);
    } else {
      esconder(coluna, cabeca);
    }
  };

  caixaTabela.addEventListener("pointermove", (e) => {
    if (!comMouse()) return;
    if (!pendente) requestAnimationFrame(desenhar);
    pendente = e;
  });
  caixaTabela.addEventListener("pointerleave", () => esconder(...todas));
  // A tabela mudou de largura (janela redimensionada, lateral aberta ou recolhida): some e libera o espaço.
  new ResizeObserver(() => esconder(...todas)).observe(tabela);
  // Rolagem interna ou tabela redesenhada (filtros, página): some e reaparece no próximo movimento.
  caixaTabela.addEventListener("scroll", () => esconder(...todas), { passive: true });
  if (tabela.tBodies[0]) {
    new MutationObserver(() => esconder(...todas)).observe(tabela.tBodies[0], { childList: true });
  }
}

export function ligarRealces() {
  document.querySelectorAll<HTMLElement>("[data-realce-lista]").forEach(ligarLista);
  // Tabelas dentro de ilhas React (data-ilha) se ligam sozinhas depois de carregar; mexer nelas
  // antes atrapalharia a hidratação.
  document.querySelectorAll<HTMLElement>(".tabela-rolagem:not([data-ilha])").forEach((c) => {
    if (!c.closest("astro-island")) ligarTabela(c);
  });
}

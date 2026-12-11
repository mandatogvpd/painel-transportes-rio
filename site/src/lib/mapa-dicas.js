// Dicas (tooltips) do mapa na identidade do Gabinete, no lugar do balão preto nativo do navegador (atributo `title`).
// Um único elemento flutuante serve a página toda. Como funciona:
//  - Todo elemento com `title` vira `data-dica` e perde o `title` (nunca aparecem dois balões). Se o elemento não tem texto próprio
//    nem `aria-label`, o texto da dica vira o `aria-label`, e a acessibilidade continua igual.
//  - Aparece com o mouse (hover) e com o teclado (foco visível); não aparece em toque. Some com Esc, rolagem, clique ou saída.
//  - Posição: abaixo do elemento; se não couber, acima; sempre dentro da tela (margem de 8 px).
// Sem dependências: o React continua definindo `title` normalmente nos componentes, e um MutationObserver converte na hora.

const MARGEM = 8;
const DISTANCIA = 8;

/** Converte um elemento: `title` -> `data-dica` (+ `aria-label` quando faltava nome). */
export function converterTitulo(el) {
  if (!el || el.nodeType !== 1 || !el.hasAttribute('title')) return false;
  const texto = (el.getAttribute('title') || '').trim();
  el.removeAttribute('title');
  if (!texto) {
    el.removeAttribute('data-dica');
    return true;
  }
  el.setAttribute('data-dica', texto);
  if (!el.hasAttribute('aria-label') && !el.hasAttribute('aria-labelledby') && !(el.textContent || '').trim()) {
    el.setAttribute('aria-label', texto);
  }
  return true;
}

/** Calcula a posição (canto superior esquerdo) da dica, dentro da tela. Pura, para testar sem DOM. */
export function posicionarDica(alvo, dica, tela) {
  let lado = 'abaixo';
  let top = alvo.bottom + DISTANCIA;
  if (top + dica.altura > tela.altura - MARGEM) {
    const acima = alvo.top - DISTANCIA - dica.altura;
    if (acima >= MARGEM) {
      top = acima;
      lado = 'acima';
    } else {
      top = Math.max(MARGEM, tela.altura - MARGEM - dica.altura);
    }
  }
  const centro = alvo.left + alvo.width / 2;
  let left = centro - dica.largura / 2;
  left = Math.min(Math.max(MARGEM, left), Math.max(MARGEM, tela.largura - MARGEM - dica.largura));
  return { left: Math.round(left), top: Math.round(top), lado, seta: Math.round(Math.min(Math.max(12, centro - left), dica.largura - 12)) };
}

/** Liga as dicas na página. Devolve a função que desfaz tudo. */
export function instalarDicas(raiz = document.body) {
  if (typeof document === 'undefined') return () => {};
  const comMouse = matchMedia('(hover: hover)');
  const caixa = document.createElement('div');
  caixa.className = 'mv-tip';
  caixa.setAttribute('role', 'tooltip');
  caixa.id = 'mv-tip';
  caixa.hidden = true;
  document.body.appendChild(caixa);

  let atual = null;
  let tempo = 0;

  const esconder = () => {
    clearTimeout(tempo);
    if (atual) atual.removeAttribute('aria-describedby');
    atual = null;
    caixa.classList.remove('mv-tip--vista');
    caixa.hidden = true;
  };
  const mostrar = (el) => {
    const texto = el.getAttribute('data-dica');
    if (!texto || el.disabled) return;
    atual = el;
    caixa.textContent = texto;
    caixa.hidden = false;
    caixa.style.left = '0px';
    caixa.style.top = '0px';
    const r = el.getBoundingClientRect();
    const d = caixa.getBoundingClientRect();
    const p = posicionarDica(r, { largura: d.width, altura: d.height }, { largura: innerWidth, altura: innerHeight });
    caixa.style.left = `${p.left}px`;
    caixa.style.top = `${p.top}px`;
    caixa.style.setProperty('--seta', `${p.seta}px`);
    caixa.dataset.lado = p.lado;
    el.setAttribute('aria-describedby', 'mv-tip');
    caixa.classList.add('mv-tip--vista');
  };
  const agendar = (el, atraso) => {
    clearTimeout(tempo);
    tempo = setTimeout(() => mostrar(el), atraso);
  };
  const alvoDe = (n) => (n && n.closest ? n.closest('[data-dica]') : null);

  const aoEntrar = (e) => {
    if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
    if (!comMouse.matches) return;
    const el = alvoDe(e.target);
    if (!el || el === atual) return;
    esconder();
    agendar(el, 60);
  };
  const aoSair = (e) => {
    const el = alvoDe(e.target);
    if (!el) return;
    if (e.relatedTarget && el.contains(e.relatedTarget)) return;
    if (el === atual || tempo) esconder();
  };
  const aoFocar = (e) => {
    const el = alvoDe(e.target);
    if (!el || !el.matches(':focus-visible')) return;
    esconder();
    mostrar(el);
  };
  const aoDesfocar = (e) => {
    if (alvoDe(e.target)) esconder();
  };
  const aoTeclar = (e) => {
    if (e.key === 'Escape') esconder();
  };

  const ouvidos = [
    ['pointerover', aoEntrar],
    ['pointerout', aoSair],
    ['focusin', aoFocar],
    ['focusout', aoDesfocar],
    ['pointerdown', esconder],
    ['keydown', aoTeclar],
    ['scroll', esconder],
  ];
  ouvidos.forEach(([n, f]) => document.addEventListener(n, f, { capture: true, passive: true }));

  const varrer = (no) => {
    if (no.nodeType !== 1) return;
    converterTitulo(no);
    no.querySelectorAll?.('[title]').forEach(converterTitulo);
  };
  varrer(raiz);
  const observador = new MutationObserver((lista) => {
    for (const m of lista) {
      if (m.type === 'attributes') {
        const era = m.target === atual;
        converterTitulo(m.target);
        if (era) mostrar(m.target);
      } else m.addedNodes.forEach(varrer);
    }
  });
  observador.observe(raiz, { subtree: true, childList: true, attributes: true, attributeFilter: ['title'] });

  return () => {
    observador.disconnect();
    ouvidos.forEach(([n, f]) => document.removeEventListener(n, f, { capture: true }));
    esconder();
    caixa.remove();
  };
}

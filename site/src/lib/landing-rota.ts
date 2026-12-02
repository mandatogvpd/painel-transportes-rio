// Trilho de progresso da landing (Rota.astro), no navegador.
//
// O preenchimento e o ponto de luz ficam presos a uma altura fixa da tela (CSS: position sticky,
// LINHA_DA_PONTA) e a página passa por eles; o comprimento do trilho é o da própria seção (CSS), sem
// medida aqui. Este script só acende cada marco (data-chegou) quando a ponta passa por ele, e o
// apaga na volta. Sem JavaScript, o CSS deixa todos os marcos acesos.

/** Altura da ponta na tela (fração da altura). Igual ao `top` do CSS (.lp-rota__trilho e __ponta). */
const LINHA_DA_PONTA = 0.58;

/** O centro do marco já subiu acima da ponta? (Marco escondido, fora do trilho: sim.) */
function chegou(marco: Element) {
  const r = marco.getBoundingClientRect();
  return r.top + r.height / 2 <= innerHeight * LINHA_DA_PONTA;
}

export function ligarRota(rota: HTMLElement) {
  const marcos = [...rota.querySelectorAll<HTMLElement>("[data-parada]")];
  if (!marcos.length) return;

  // O observador olha só a faixa da tela acima da ponta e é avisado sempre que um marco entra ou
  // sai dela.
  const conferir = (m: HTMLElement) => m.toggleAttribute("data-chegou", chegou(m));
  const observador = new IntersectionObserver((entradas) => entradas.forEach((e) => conferir(e.target as HTMLElement)), {
    rootMargin: `0px 0px -${Math.round((1 - LINHA_DA_PONTA) * 100)}% 0px`,
    threshold: [0, 0.5, 1],
  });
  marcos.forEach((m) => {
    conferir(m); // recarregou no meio da página: os marcos já passados acendem de uma vez
    observador.observe(m);
  });
}

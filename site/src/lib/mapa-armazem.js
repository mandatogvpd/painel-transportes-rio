// Armazenamento seguro do mapa: tudo que o mapa lê ou grava no aparelho passa por aqui. `localStorage` pode lançar
// erro só de ser acessado (navegador interno do WhatsApp/Instagram, cookies bloqueados, aba restrita) ou ao gravar
// (cota cheia, modo privado). Nesses casos o valor fica numa memória da página (vale até fechar a aba) e nada quebra.
const memoria = new Map();
const soNaMemoria = new Set(); // chaves que não couberam no armazenamento real (cota cheia, modo privado)

function localReal() {
  try {
    const l = globalThis.localStorage;
    if (!l) return null;
    const teste = "__mapa_teste__";
    l.setItem(teste, "1");
    l.removeItem?.(teste);
    return l;
  } catch {
    return null;
  }
}

/** Parecido com `localStorage` (getItem, setItem, removeItem), mas que nunca lança erro. */
export function armazemSeguro(real = undefined) {
  const fonte = () => (real === undefined ? localReal() : real);
  return {
    getItem(chave) {
      try {
        const a = fonte();
        if (a && !soNaMemoria.has(chave)) return a.getItem(chave);
      } catch {
        /* cai na memória */
      }
      return memoria.has(chave) ? memoria.get(chave) : null;
    },
    setItem(chave, valor) {
      memoria.set(chave, String(valor));
      try {
        const a = fonte();
        if (!a) {
          soNaMemoria.add(chave);
          return false;
        }
        a.setItem(chave, String(valor));
        soNaMemoria.delete(chave);
        return true;
      } catch {
        soNaMemoria.add(chave);
        return false;
      }
    },
    removeItem(chave) {
      memoria.delete(chave);
      soNaMemoria.delete(chave);
      try {
        fonte()?.removeItem(chave);
      } catch {
        /* sem armazenamento */
      }
    },
  };
}

export const armazemPadrao = () => armazemSeguro();
export const _limparMemoria = () => {
  memoria.clear();
  soNaMemoria.clear();
};

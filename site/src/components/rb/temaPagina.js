// Lê o tema da página (data-theme="dark" no <html>) e acompanha a troca do botão de lua e sol.
// No servidor e no primeiro desenho vale false (claro); depois lê o tema real. Serve para o que não dá
// para pintar só com variável de CSS: as cores que os componentes animados (Spotlight Card, Magic
// Bento, Pixel Card) desenham em canvas e no brilho que segue o cursor, e a rampa do mapa de calor.
import { useEffect, useState } from 'react';

export function useTemaEscuro() {
  const [escuro, setEscuro] = useState(false);
  useEffect(() => {
    const raiz = document.documentElement;
    const ler = () => setEscuro(raiz.dataset.theme === 'dark');
    ler();
    const ob = new MutationObserver(ler);
    ob.observe(raiz, { attributes: true, attributeFilter: ['data-theme'] });
    return () => ob.disconnect();
  }, []);
  return escuro;
}

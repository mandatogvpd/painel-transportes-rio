// Fundo das seções da página inicial depois do mapa: a grade do Cursor Grid (React Bits,
// rb/CursorGrid.jsx), bem fraca, com as células perto do cursor acendendo de leve. Intensidade do
// preset "Minimal" da página do componente (linha de 0,5 px, grade a 3%, brilho máximo de 10%).
// - Fica atrás do texto e não recebe clique (o CSS de .lp-grade cuida da camada; o componente lê o
//   ponteiro na janela inteira, então tabelas, links e botões continuam funcionando normalmente).
// - Acompanha a rolagem: a camada fica parada na tela (sticky), mas a grade desliza junto com a
//   página (translateY de 0 a uma célula, então parece presa ao conteúdo). Um quadro por rolagem.
// - Some aos poucos antes do rodapé: --grade-corte (px) diz quanto do rodapé já está na tela, e a
//   máscara de .lp-grade (landing.css) apaga a grade acima dele.
// - Só aparece com mouse ou caneta (em tela de toque não há cursor para seguir) e só depois que o
//   mapa do topo sai da tela (data-pos-abertura no <html>, landing-moldura.ts).
// - Cores do tema: marinho no claro, branco no escuro; troca junto com o botão de tema.
// - "Reduzir movimento": a grade não desliza com a rolagem e o próprio componente desliga a
//   abertura e o pulso do clique; as células só acendem de leve onde o cursor passa.
import { useEffect, useRef, useState } from 'react';
import CursorGrid from '../rb/CursorGrid';

const CELULA = 60;

const TEMAS = {
  light: { color: '#005a91', gridColor: '#0e2c4f', lightMode: true },
  dark: { color: '#ffffff', gridColor: '#ffffff', lightMode: false }
};

function temaAtual() {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

export default function GradeCursor() {
  const [ligada, setLigada] = useState(false);
  const [tema, setTema] = useState('light');
  const camada = useRef(null);

  useEffect(() => {
    const ponteiro = window.matchMedia?.('(hover: hover) and (pointer: fine)');
    if (!ponteiro?.matches) return undefined;
    setTema(temaAtual());
    setLigada(true);
    const observador = new MutationObserver(() => setTema(temaAtual()));
    observador.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observador.disconnect();
  }, []);

  useEffect(() => {
    if (!ligada) return undefined;
    const grade = camada.current?.closest('.lp-grade');
    const rodape = document.querySelector('.lp-rodape, body > footer, footer');
    const reduzir = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let quadro = 0;
    const atualizar = () => {
      quadro = 0;
      if (camada.current && !reduzir) {
        camada.current.style.transform = `translate3d(0, ${-(window.scrollY % CELULA)}px, 0)`;
      }
      if (grade && rodape) {
        const corte = Math.max(0, window.innerHeight - rodape.getBoundingClientRect().top);
        grade.style.setProperty('--grade-corte', `${Math.round(corte)}px`);
      }
    };
    const pedir = () => {
      if (!quadro) quadro = requestAnimationFrame(atualizar);
    };
    atualizar();
    window.addEventListener('scroll', pedir, { passive: true });
    window.addEventListener('resize', pedir, { passive: true });
    return () => {
      window.removeEventListener('scroll', pedir);
      window.removeEventListener('resize', pedir);
      if (quadro) cancelAnimationFrame(quadro);
    };
  }, [ligada]);

  if (!ligada) return null;
  const cores = TEMAS[tema];
  return (
    <div ref={camada} className="lp-grade__trilho">
      <CursorGrid
        key={tema}
        cellSize={CELULA}
        radius={140}
        falloff="linear"
        highlight="area"
        gridStyle="lines"
        lineWidth={0.5}
        color={cores.color}
        gridColor={cores.gridColor}
        lightMode={cores.lightMode}
        gridOpacity={0.03}
        fillOpacity={0.06}
        maxOpacity={0.1}
        spotlight={0.6}
        holdTime={400}
        fadeDuration={800}
        cellRadius={0}
        cellGap={0}
        ambient={0}
        edgeFade={0.5}
        clickPulse
        pulseSpeed={600}
        intro
      />
    </div>
  );
}

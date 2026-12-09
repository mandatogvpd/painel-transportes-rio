// Prévia rápida dos dados ao vivo: janela compacta por cima do mapa, independente do painel da esquerda.
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { HugeiconsIcon } from '@hugeicons/react';
import { Cancel01Icon } from '@hugeicons/core-free-icons';
import DadosAoVivo from './DadosAoVivo.jsx';

export default function PreviaDados({ vivo, onAbrirLinha, onFechar }) {
  const botao = useRef(null);
  useEffect(() => {
    const anterior = document.activeElement;
    botao.current?.focus();
    const tecla = (e) => e.key === 'Escape' && onFechar();
    document.addEventListener('keydown', tecla);
    return () => {
      document.removeEventListener('keydown', tecla);
      anterior?.focus?.();
    };
  }, [onFechar]);
  return createPortal(
    <div className="mv-modal" onPointerDown={(e) => e.target === e.currentTarget && onFechar()}>
      <section className="mv-modal__janela" role="dialog" aria-modal="true" aria-label="Prévia dos dados ao vivo">
        <header className="mv-modal__topo">
          <h2>Dados ao vivo</h2>
          <button ref={botao} type="button" className="mv-fechar" onClick={onFechar} aria-label="Fechar a prévia dos dados">
            <HugeiconsIcon icon={Cancel01Icon} size={18} strokeWidth={1.8} aria-hidden="true" />
          </button>
        </header>
        <DadosAoVivo vivo={vivo} onAbrirLinha={(c) => { onFechar(); onAbrirLinha(c); }} />
      </section>
    </div>,
    document.body,
  );
}

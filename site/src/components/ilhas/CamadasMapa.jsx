// Seletor de camadas do mapa ao vivo (ônibus, BRT, VLT, metrô, trem, barcas e pontos): botão flutuante
// no canto do mapa que abre um popover com uma chave (liga/desliga) por modal. Cada camada tem texto,
// símbolo de traço e contagem; nada depende só da cor. Alvos de toque de 44 px.
import { useEffect, useRef, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Layers01Icon } from '@hugeicons/core-free-icons';
import { CAMADAS, COR_DO_MODO, COR_DO_VEICULO } from '../../lib/mapa-camadas.js';

const TRACO = { metro: null, trem: '5 3', vlt: null, barcas: '1 4' };

function Simbolo({ id, tema }) {
  if (id === 'onibus' || id === 'brt') {
    return <span className="mv-camada__ponto" style={{ background: COR_DO_VEICULO[tema][id].fundo }} aria-hidden="true" />;
  }
  const cor = COR_DO_MODO[tema][id] ?? COR_DO_VEICULO[tema][id]?.fundo;
  if (!cor) return <span className="mv-camada__simbolo mv-camada__simbolo--neutro" aria-hidden="true" />;
  return (
    <svg className="mv-camada__simbolo" viewBox="0 0 28 10" aria-hidden="true" focusable="false">
      <line x1="1" y1="5" x2="27" y2="5" stroke={cor} strokeWidth={id === 'vlt' ? 3 : 4} strokeLinecap={TRACO[id] ? 'butt' : 'round'} strokeDasharray={TRACO[id] ?? undefined} />
    </svg>
  );
}

export default function CamadasMapa({ camadas, onMudar, contagem, tema }) {
  const [aberto, setAberto] = useState(false);
  const raiz = useRef(null);
  const desligadas = CAMADAS.filter((c) => !camadas[c.id]).length;

  // Fecha com Esc ou ao tocar fora.
  useEffect(() => {
    if (!aberto) return undefined;
    const fora = (e) => raiz.current && !raiz.current.contains(e.target) && setAberto(false);
    const tecla = (e) => e.key === 'Escape' && setAberto(false);
    document.addEventListener('pointerdown', fora);
    document.addEventListener('keydown', tecla);
    return () => {
      document.removeEventListener('pointerdown', fora);
      document.removeEventListener('keydown', tecla);
    };
  }, [aberto]);

  return (
    <div className="mv-camadas" ref={raiz}>
      <button type="button" className="mv-controle mv-controle--rotulo" aria-expanded={aberto} aria-controls="mv-camadas-lista" onClick={() => setAberto((a) => !a)}>
        <HugeiconsIcon icon={Layers01Icon} size={20} strokeWidth={1.8} aria-hidden="true" />
        <span className="mv-controle__texto">Camadas{desligadas > 0 ? ` (${desligadas})` : ''}</span>
        <span className="visualmente-oculto">{desligadas > 0 ? `, ${desligadas} desligada${desligadas > 1 ? 's' : ''}` : ''}</span>
      </button>
      {aberto && (
        <div className="mv-camadas__popover" id="mv-camadas-lista" role="group" aria-label="Camadas do mapa">
          <p className="mv-camadas__titulo">O que aparece no mapa</p>
          <ul className="mv-camadas__lista">
            {CAMADAS.map((c) => {
              const ligada = camadas[c.id];
              const n = contagem?.[c.id];
              return (
                <li key={c.id}>
                  <button type="button" role="switch" aria-checked={ligada} className="mv-camada" onClick={() => onMudar(c.id, !ligada)}>
                    <Simbolo id={c.id} tema={tema} />
                    <span className="mv-camada__nome">{c.rotulo}</span>
                    <span className="mv-camada__nota">{c.aovivo === false ? 'sem GPS ao vivo' : n !== undefined ? `${n.toLocaleString('pt-BR')} agora` : ''}</span>
                    <span className="mv-camada__estado">{ligada ? 'Ligada' : 'Desligada'}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

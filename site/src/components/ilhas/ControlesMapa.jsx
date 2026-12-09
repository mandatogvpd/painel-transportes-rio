// Régua flutuante do canto direito do mapa, de cima para baixo: Minha localização, Camadas, Aproximar,
// Afastar e Tema (claro/escuro). O botão "Norte para cima" só aparece quando o mapa está girado
// (bearing diferente de 0). Botões redondos de 40 px com ponteiro de mouse e de 44 px ou mais no toque.
// Falam com o mapa por `mapaRef` (o mapa não é estado do React).
import { useEffect, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Add01Icon, Gps01Icon, MinusSignIcon, Moon02Icon, Navigation03Icon, Sun03Icon } from '@hugeicons/core-free-icons';
import CamadasMapa from './CamadasMapa.jsx';

function Icone({ icone, tamanho = 20 }) {
  return <HugeiconsIcon icon={icone} size={tamanho} strokeWidth={1.8} aria-hidden="true" />;
}

const CHAVE_TEMA = 'painel-tema';

/** Troca o tema da página (mesma chave e mesmo atributo das outras páginas), com esmaecer curto. */
function alternarTema() {
  const raiz = document.documentElement;
  const novo = raiz.dataset.theme === 'dark' ? 'light' : 'dark';
  try {
    localStorage.setItem(CHAVE_TEMA, novo);
  } catch {
    /* janela privada: a troca vale só nesta página */
  }
  const aplicar = () => {
    raiz.dataset.theme = novo;
  };
  const semMovimento = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!semMovimento && typeof document.startViewTransition === 'function') document.startViewTransition(aplicar);
  else aplicar();
}

export default function ControlesMapa({ mapaRef, mapaPronto, camadas, onMudarCamada, contagem, tema, onGps, pedindoGps }) {
  const [rumo, setRumo] = useState(0);
  useEffect(() => {
    const map = mapaRef.current;
    if (!map || !mapaPronto) return undefined;
    const ler = () => setRumo(Math.round(map.getBearing()));
    ler();
    map.on('rotate', ler);
    return () => map.off('rotate', ler);
  }, [mapaRef, mapaPronto]);

  const semMovimento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mexer = (fn) => () => mapaRef.current && fn(mapaRef.current, { animate: !semMovimento() });
  const escuro = tema === 'escuro';
  return (
    <div className="mv-controles">
      <button type="button" className="mv-controle" onClick={onGps} disabled={pedindoGps} aria-label="Ver pontos perto da minha localização">
        <Icone icone={Gps01Icon} />
      </button>
      <CamadasMapa camadas={camadas} onMudar={onMudarCamada} contagem={contagem} tema={tema} />
      <div className="mv-controles__zoom" role="group" aria-label="Zoom">
        <button type="button" className="mv-controle" onClick={mexer((m, o) => m.zoomIn(o))} aria-label="Aproximar o mapa">
          <Icone icone={Add01Icon} />
        </button>
        <button type="button" className="mv-controle" onClick={mexer((m, o) => m.zoomOut(o))} aria-label="Afastar o mapa">
          <Icone icone={MinusSignIcon} />
        </button>
      </div>
      <button type="button" className="mv-controle" data-mapa-tema aria-pressed={escuro} onClick={alternarTema} aria-label={escuro ? 'Mudar para o modo claro' : 'Mudar para o modo escuro'}>
        <Icone icone={escuro ? Sun03Icon : Moon02Icon} />
      </button>
      {rumo !== 0 && (
        <button type="button" className="mv-controle mv-controle--norte" onClick={mexer((m, o) => m.resetNorth(o))} aria-label="Apontar o mapa para o norte">
          <span style={{ display: 'inline-grid', transform: `rotate(${-rumo}deg)` }}>
            <Icone icone={Navigation03Icon} />
          </span>
        </button>
      )}
    </div>
  );
}

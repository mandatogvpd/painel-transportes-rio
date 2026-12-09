// Controles flutuantes do canto superior direito do mapa: Camadas, minha localização, zoom e norte.
// Todos com 44 px de alvo e nome acessível. Falam com o mapa por `mapaRef` (o mapa não é estado do React).
import { useEffect, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Add01Icon, Compass01Icon, Gps01Icon, MinusSignIcon } from '@hugeicons/core-free-icons';
import CamadasMapa from './CamadasMapa.jsx';

function Icone({ icone, tamanho = 20 }) {
  return <HugeiconsIcon icon={icone} size={tamanho} strokeWidth={1.8} aria-hidden="true" />;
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
  return (
    <div className="mv-controles">
      <CamadasMapa camadas={camadas} onMudar={onMudarCamada} contagem={contagem} tema={tema} />
      <button type="button" className="mv-controle" onClick={onGps} disabled={pedindoGps} aria-label="Ver pontos perto da minha localização">
        <Icone icone={Gps01Icon} />
      </button>
      <div className="mv-controles__zoom" role="group" aria-label="Zoom">
        <button type="button" className="mv-controle" onClick={mexer((m, o) => m.zoomIn(o))} aria-label="Aproximar o mapa">
          <Icone icone={Add01Icon} />
        </button>
        <button type="button" className="mv-controle" onClick={mexer((m, o) => m.zoomOut(o))} aria-label="Afastar o mapa">
          <Icone icone={MinusSignIcon} />
        </button>
      </div>
      <button type="button" className="mv-controle" onClick={mexer((m, o) => m.resetNorth(o))} aria-label={rumo === 0 ? 'Mapa apontando para o norte' : 'Apontar o mapa para o norte'}>
        <span style={{ display: 'inline-grid', transform: `rotate(${-rumo}deg)` }}>
          <Icone icone={Compass01Icon} />
        </span>
      </button>
    </div>
  );
}

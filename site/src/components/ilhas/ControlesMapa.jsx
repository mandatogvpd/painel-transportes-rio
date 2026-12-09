// Régua flutuante do canto direito do mapa, de cima para baixo: Minha localização (liga e desliga), Camadas,
// Aproximar, Afastar e "Ver dados e baixar CSV". O botão "Norte para cima" só aparece quando o mapa está
// girado (bearing diferente de 0). O tema (claro/escuro) fica na barra do topo. Botões redondos de 44 px.
// Falam com o mapa por `mapaRef` (o mapa não é estado do React).
import { useEffect, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Add01Icon, Download01Icon, Gps01Icon, MinusSignIcon, Navigation03Icon } from '@hugeicons/core-free-icons';
import CamadasMapa from './CamadasMapa.jsx';

function Icone({ icone, tamanho = 20 }) {
  return <HugeiconsIcon icon={icone} size={tamanho} strokeWidth={1.8} aria-hidden="true" />;
}

export default function ControlesMapa({ mapaRef, mapaPronto, camadas, onMudarCamada, contagem, tema, onGps, gpsAtivo, pedindoGps, temDados, dadosAbertos, onDados }) {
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
      <button
        type="button"
        className={`mv-controle${gpsAtivo ? ' mv-controle--ativo' : ''}`}
        onClick={onGps}
        disabled={pedindoGps}
        aria-pressed={gpsAtivo}
        aria-label={gpsAtivo ? 'Limpar a minha localização' : 'Ver pontos perto da minha localização'}
        title={gpsAtivo ? 'Limpar a minha localização' : 'Minha localização'}
      >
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
      <button
        type="button"
        className="mv-controle"
        onClick={onDados}
        disabled={!temDados}
        aria-pressed={dadosAbertos}
        aria-label="Ver dados e baixar CSV"
        title="Ver dados e baixar CSV"
      >
        <Icone icone={Download01Icon} />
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

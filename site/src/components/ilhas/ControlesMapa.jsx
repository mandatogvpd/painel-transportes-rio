// Régua flutuante do canto direito do mapa, de cima para baixo: Minha localização (liga e desliga), Camadas,
// Radar de atrasos e lentidão (liga e desliga), Aproximar e Afastar. O download de dados/CSV saiu da régua (11/12/2026): fica só no /painel/. O botão "Norte para cima" só aparece quando o mapa está
// girado (bearing diferente de 0). O tema (claro/escuro) fica na barra do topo. Botões redondos de 44 px.
// Falam com o mapa por `mapaRef` (o mapa não é estado do React).
import { useEffect, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Add01Icon, Gps01Icon, MinusSignIcon, Navigation03Icon, Pulse01Icon } from '@hugeicons/core-free-icons';
import CamadasMapa from './CamadasMapa.jsx';

function Icone({ icone, tamanho = 20 }) {
  return <HugeiconsIcon icon={icone} size={tamanho} strokeWidth={1.8} aria-hidden="true" />;
}

export default function ControlesMapa({ mapaRef, mapaPronto, camadas, onMudarCamada, contagem, tema, onGps, gpsAtivo, pedindoGps, opcoes, onOpcao, temaEscolha, onTema, nFavoritas, radar, onRadar, onOnibus, realistaDisponivel }) {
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
      <CamadasMapa camadas={camadas} onMudar={onMudarCamada} contagem={contagem} tema={tema} opcoes={opcoes} onOpcao={onOpcao} temaEscolha={temaEscolha} onTema={onTema} nFavoritas={nFavoritas} onOnibus={onOnibus} realistaDisponivel={realistaDisponivel} />
      <button
        type="button"
        className={`mv-controle mv-controle--radar${radar ? ' mv-controle--ativo' : ''}`}
        onClick={onRadar}
        aria-pressed={Boolean(radar)}
        aria-label="Radar de atrasos e lentidão"
        title="Radar de atrasos e lentidão"
      >
        <Icone icone={Pulse01Icon} />
      </button>
      <div className="mv-controles__zoom" role="group" aria-label="Zoom">
        <button type="button" className="mv-controle" onClick={mexer((m, o) => m.zoomIn(o))} aria-label="Aproximar o mapa">
          <Icone icone={Add01Icon} />
        </button>
        <button type="button" className="mv-controle" onClick={mexer((m, o) => m.zoomOut(o))} aria-label="Afastar o mapa">
          <Icone icone={MinusSignIcon} />
        </button>
      </div>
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

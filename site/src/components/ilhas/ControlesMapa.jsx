// Régua flutuante do canto direito do mapa, de cima para baixo: Minha localização (liga e desliga), Camadas,
// Radar de atrasos e lentidão (liga e desliga), Aproximar, Afastar e "Dados e CSV" (mini-popover ancorado no botão: baixar agora ou ver a prévia; nunca mexe no painel). O botão "Norte para cima" só aparece quando o mapa está
// girado (bearing diferente de 0). O tema (claro/escuro) fica na barra do topo. Botões redondos de 44 px.
// Falam com o mapa por `mapaRef` (o mapa não é estado do React).
import { useEffect, useRef, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Add01Icon, Download01Icon, Gps01Icon, MinusSignIcon, Navigation03Icon, Pulse01Icon, TableIcon } from '@hugeicons/core-free-icons';
import CamadasMapa from './CamadasMapa.jsx';

function Icone({ icone, tamanho = 20 }) {
  return <HugeiconsIcon icon={icone} size={tamanho} strokeWidth={1.8} aria-hidden="true" />;
}

/** Botão de dados: abre um mini-popover com "Baixar CSV agora" e "Prévia rápida dos dados". */
function BotaoDados({ temDados, onBaixar, onPrevia }) {
  const [aberto, setAberto] = useState(false);
  const raiz = useRef(null);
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
    <div className="mv-camadas mv-dados-menu" ref={raiz}>
      <button type="button" className="mv-controle" onClick={() => setAberto((a) => !a)} disabled={!temDados} aria-expanded={aberto} aria-controls="mv-dados-menu" aria-label="Ver dados e baixar CSV" title="Ver dados e baixar CSV">
        <Icone icone={Download01Icon} />
      </button>
      {aberto && (
        <div className="mv-camadas__popover mv-dados-menu__popover" id="mv-dados-menu" role="menu" aria-label="Dados do mapa">
          <button type="button" role="menuitem" className="mv-dados-menu__item" onClick={() => { onBaixar(); setAberto(false); }}>
            <Icone icone={Download01Icon} tamanho={18} />
            <span><strong>Baixar CSV agora</strong><small>Uma linha por linha de ônibus</small></span>
          </button>
          <button type="button" role="menuitem" className="mv-dados-menu__item" onClick={() => { onPrevia(); setAberto(false); }}>
            <Icone icone={TableIcon} tamanho={18} />
            <span><strong>Prévia rápida dos dados</strong><small>Tabela sem sair do mapa</small></span>
          </button>
        </div>
      )}
    </div>
  );
}

export default function ControlesMapa({ mapaRef, mapaPronto, camadas, onMudarCamada, contagem, tema, onGps, gpsAtivo, pedindoGps, temDados, onBaixarCsv, onPreviaDados, opcoes, onOpcao, temaEscolha, onTema, nFavoritas, radar, onRadar, onOnibus, realistaDisponivel }) {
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
      <BotaoDados temDados={temDados} onBaixar={onBaixarCsv} onPrevia={onPreviaDados} />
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

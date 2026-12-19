// Faixa dos avisos de proximidade: o selo "N alertas" no topo do mapa (abre a lista, com som ligado/mudo, teste do som e cancelar em 1 toque)
// e os avisos de destaque ("Linha 474 chegando perto - a 380 m do ponto"). A lógica fica no MapaVivo (lib/mapa-sino.js).
import { useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Cancel01Icon, Notification01Icon, Volume02Icon } from '@hugeicons/core-free-icons';
import { chaveDoAlerta, ehAlertaDoPonto, nomeDoAlerta } from '../../lib/mapa-sino.js';
import '../../styles/mapa-rodada3.css';

export default function AvisosSino({ alertas, avisos, somLigado, permissao, onCancelar, onSom, onTestar, onDispensar }) {
  const [aberto, setAberto] = useState(false);
  return (
    <div className="mvl-sino-faixa">
      {alertas.length > 0 && (
        <div className="mvl-sino-selo">
          <button type="button" className="mvl-sino-selo__botao" aria-expanded={aberto} onClick={() => setAberto((a) => !a)}>
            <HugeiconsIcon icon={Notification01Icon} size={16} strokeWidth={1.9} aria-hidden="true" />
            <span>{alertas.length === 1 ? '1 alerta ativo' : `${alertas.length} alertas ativos`}</span>
          </button>
          {aberto && (
            <div className="mvl-sino-painel" role="group" aria-label="Alertas de chegada">
              <ul>
                {alertas.map((a) => (
                  <li key={chaveDoAlerta(a)}>
                    <span><strong>{nomeDoAlerta(a)}</strong><small>{a.alvoNome ?? 'perto de você'}</small></span>
                    <button type="button" onClick={() => onCancelar(a)} aria-label={ehAlertaDoPonto(a) ? `Cancelar o alerta de todas as linhas de ${a.alvoNome ?? 'este ponto'}` : `Cancelar o alerta da linha ${a.linha}`}>
                      <HugeiconsIcon icon={Cancel01Icon} size={16} strokeWidth={2} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
              <div className="mvl-sino-painel__som">
                <button type="button" aria-pressed={somLigado} onClick={onSom}>
                  <HugeiconsIcon icon={Volume02Icon} size={16} strokeWidth={1.8} aria-hidden="true" /> {somLigado ? 'Som ligado' : 'Som mudo'}
                </button>
                <button type="button" onClick={onTestar}>Testar som</button>
              </div>
              {permissao === 'denied' && <small>Notificações do navegador bloqueadas: o aviso aparece só na tela{somLigado ? ' e com som' : ''}.</small>}
              {permissao === 'default' && <small>Permita as notificações do navegador para receber o aviso com a aba em segundo plano.</small>}
            </div>
          )}
        </div>
      )}
      {avisos.map((a) => (
        <div key={a.id} className="mvl-sino-aviso" role="alert">
          <HugeiconsIcon icon={Notification01Icon} size={18} strokeWidth={1.9} aria-hidden="true" />
          <span>{a.texto}</span>
          <button type="button" onClick={() => onDispensar(a.id)} aria-label="Dispensar o aviso"><HugeiconsIcon icon={Cancel01Icon} size={16} strokeWidth={2} aria-hidden="true" /></button>
        </div>
      ))}
    </div>
  );
}

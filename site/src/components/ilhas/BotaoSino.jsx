// Sino de "avisar quando chegar perto": um botão pequeno ao lado de cada linha (cartão do ponto e cartão da linha).
import { HugeiconsIcon } from '@hugeicons/react';
import { Notification01Icon } from '@hugeicons/core-free-icons';
import '../../styles/mapa-rodada3.css';

export default function BotaoSino({ ativo, onClick, linha, className = '' }) {
  return (
    <button
      type="button"
      className={`mvl-sino ${ativo ? 'mvl-sino--ativo' : ''} ${className}`}
      aria-pressed={ativo}
      aria-label={ativo ? `Parar de avisar sobre a linha ${linha}` : `Avisar quando a linha ${linha} chegar perto`}
      title={ativo ? 'Aviso ligado: toque para desligar' : 'Avisar quando chegar perto'}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      <HugeiconsIcon icon={Notification01Icon} size={18} strokeWidth={1.8} aria-hidden="true" />
    </button>
  );
}

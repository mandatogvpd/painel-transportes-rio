// "Saiba mais": o texto completo de uma chamada fica recolhido e abre com o Collapsible do
// Animate UI (Base UI), que anima a altura. O texto entra com desfoque, como o Blur Text.
// Sem JavaScript, o CSS mostra o texto aberto (ver .recolhivel__painel em global.css).
import { Collapsible } from '@animate-ui/react/primitives/base-ui/collapsible';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowDown01Icon } from '@hugeicons/core-free-icons';

export default function Recolhivel({ children, abrir = 'Saiba mais', fechar = 'Mostrar menos' }) {
  return (
    <Collapsible.Root className="recolhivel">
      <Collapsible.Panel className="recolhivel__painel" hiddenUntilFound>
        <div className="recolhivel__conteudo">{children}</div>
      </Collapsible.Panel>
      <Collapsible.Trigger className="recolhivel__gatilho">
        <span className="recolhivel__abrir">{abrir}</span>
        <span className="recolhivel__fechar">{fechar}</span>
        <HugeiconsIcon icon={ArrowDown01Icon} size={15} strokeWidth={2} className="recolhivel__seta" />
      </Collapsible.Trigger>
    </Collapsible.Root>
  );
}

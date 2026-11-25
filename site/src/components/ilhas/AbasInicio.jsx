// Abas do painel na página inicial, em grade "bento" (Magic Bento): a luz segue o cursor e acende
// as bordas dos cartões vizinhos. Cada cartão leva à aba.
// As ilustrações prontas do Magic Bento NÃO são usadas: elas mostram números de exemplo, e o painel
// não exibe número que não venha dos dados.
import MagicBento from '../rb/MagicBento';
import { HugeiconsIcon } from '@hugeicons/react';
import { ICONE_ABA } from '../../lib/icones';

// Cartões mais largos para as abas principais.
const LARGO = new Set(['/qualidade/', '/mapa-de-calor/', '/subsidio/']);

export default function AbasInicio({ abas }) {
  return (
    <MagicBento
      className="abas-inicio"
      theme="light"
      glowColor="0, 176, 240"
      columns={4}
      rowHeight={150}
      gap={12}
      radius={24}
      spotlightRadius={320}
      clickEffect
      items={abas.map(aba => ({
        id: aba.href,
        href: aba.href,
        label: aba.grupo,
        title: aba.rotulo,
        description: aba.resumo,
        icon: <HugeiconsIcon icon={ICONE_ABA[aba.href]} size={18} strokeWidth={1.8} />,
        colSpan: LARGO.has(aba.href) ? 2 : 1
      }))}
    />
  );
}

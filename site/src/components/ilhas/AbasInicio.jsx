// Abas do painel na página inicial, em grade "bento" (Magic Bento): a luz segue o cursor e acende
// as bordas dos cartões vizinhos. Cada cartão leva à aba.
// As ilustrações prontas do Magic Bento NÃO são usadas: elas mostram números de exemplo, e o painel
// não exibe número que não venha dos dados.
import MagicBento from '../rb/MagicBento';
import { HugeiconsIcon } from '@hugeicons/react';
import { ICONE_ABA } from '../../lib/icones';

// Cartões mais largos para as abas principais.
const LARGO = new Set(['/qualidade/', '/mapa-de-calor/', '/subsidio/']);

const COLUNAS = 4;

/** Largura de cada cartão. Se a última fileira ficaria incompleta, os últimos cartões estreitos
 *  crescem até fechar a grade (o número de abas muda, por exemplo, com a aba interna da frota). */
function larguras(abas) {
  const spans = abas.map(a => (LARGO.has(a.href) ? 2 : 1));
  let falta = (COLUNAS - (spans.reduce((s, n) => s + n, 0) % COLUNAS)) % COLUNAS;
  for (let i = spans.length - 1; i >= 0 && falta > 0; i--) {
    if (spans[i] === 1) {
      spans[i] = 2;
      falta--;
    }
  }
  return spans;
}

export default function AbasInicio({ abas }) {
  const spans = larguras(abas);
  return (
    <MagicBento
      className="abas-inicio"
      theme="light"
      glowColor="0, 176, 240"
      columns={COLUNAS}
      rowHeight={150}
      gap={12}
      radius={24}
      spotlightRadius={320}
      clickEffect
      items={abas.map((aba, i) => ({
        id: aba.href,
        href: aba.href,
        label: aba.grupo,
        title: aba.rotulo,
        description: aba.resumo,
        icon: <HugeiconsIcon icon={ICONE_ABA[aba.href]} size={18} strokeWidth={1.8} />,
        colSpan: spans[i]
      }))}
    />
  );
}

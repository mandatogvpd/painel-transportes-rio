// Abas do painel na página inicial, em grade "bento" (Magic Bento): a luz segue o cursor e acende
// as bordas dos cartões vizinhos. Cada cartão leva à aba.
// As ilustrações prontas do Magic Bento NÃO são usadas: elas mostram números de exemplo, e o painel
// não exibe número que não venha dos dados.
// Cada cartão tem o próprio miolo (prop `content` do Magic Bento): selo com o ícone e a categoria em cima, uma seta
// de navegação no canto (que se move ao passar o mouse) e, embaixo, o título e a descrição. O cartão largo (2 colunas)
// só existe para quem tem um número real para mostrar à direita (`destaques`, vindo dos dados no build): hoje, a nota
// das linhas (IQT). Cartão largo sem número (só quando a última fileira precisa fechar) leva o ícone da aba grande e
// apagado à direita, em vez de um vão em branco. Estilo: global.css,
// bloco "início (Magic Bento + Pixel Card)". Cada grupo de abas tem um tom discreto no selo (data-tom: Qualidade azul,
// Passageiros ciano, Dinheiro âmbar, Entenda os dados cinza). A categoria usa o rótulo curto (Dinheiro, Dados) para
// não ser cortada. O título fica sempre na mesma altura dentro da fileira (corpo alinhado pelo topo); no cartão largo
// estreito (container query), o número desce para baixo do texto.
import MagicBento from '../rb/MagicBento';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowUpRight01Icon } from '@hugeicons/core-free-icons';
import { ICONE_ABA } from '../../lib/icones';

const COLUNAS = 4;

/** Rótulo curto da categoria (cabe em qualquer largura de cartão) e a chave do tom discreto de cada grupo. */
const CURTO = { 'Dinheiro e fiscalização': 'Dinheiro', 'Entenda os dados': 'Dados' };
const TOM = { Qualidade: 'qualidade', Passageiros: 'passageiros', 'Dinheiro e fiscalização': 'dinheiro', 'Entenda os dados': 'dados' };

/** Largura de cada cartão: 2 colunas só para quem tem destaque; se a última fileira ficaria incompleta, os últimos
 *  cartões estreitos crescem até fechar a grade (o número de abas muda, por exemplo, com a aba interna da frota). */
function larguras(abas, destaques) {
  const spans = abas.map(a => (destaques[a.href] ? 2 : 1));
  let falta = (COLUNAS - (spans.reduce((s, n) => s + n, 0) % COLUNAS)) % COLUNAS;
  for (let i = spans.length - 1; i >= 0 && falta > 0; i--) {
    if (spans[i] === 1) {
      spans[i] = 2;
      falta--;
    }
  }
  return spans;
}

function Miolo({ aba, destaque, largo }) {
  return (
    <div className={`abas-card${largo ? ' abas-card--largo' : ''}`} data-tom={TOM[aba.grupo] ?? 'dados'}>
      <div className="abas-card__topo">
        <span className="abas-card__icone">
          <HugeiconsIcon icon={ICONE_ABA[aba.href]} size={22} strokeWidth={1.8} />
        </span>
        <span className="abas-card__categoria" title={aba.grupo}>
          {CURTO[aba.grupo] ?? aba.grupo}
        </span>
        <span className="abas-card__seta" aria-hidden="true">
          <HugeiconsIcon icon={ArrowUpRight01Icon} size={20} strokeWidth={1.8} />
        </span>
      </div>
      <div className="abas-card__corpo">
        <div className="abas-card__texto">
          <h3 className="abas-card__titulo">{aba.rotulo}</h3>
          <p className="abas-card__descricao">{aba.resumo}</p>
        </div>
        {largo && !destaque && (
          <span className="abas-card__marca" aria-hidden="true">
            <HugeiconsIcon icon={ICONE_ABA[aba.href]} size={96} strokeWidth={1.2} />
          </span>
        )}
        {destaque && (
          <p className="abas-card__dado">
            <strong>{destaque.valor}</strong>
            <span>{destaque.legenda}</span>
          </p>
        )}
      </div>
    </div>
  );
}

export default function AbasInicio({ abas, destaques = {} }) {
  const spans = larguras(abas, destaques);
  return (
    <MagicBento
      className="abas-inicio"
      theme="light"
      glowColor="0, 188, 232"
      columns={COLUNAS}
      minCell={215}
      minPair={300}
      rowHeight={150}
      gap={12}
      radius={24}
      spotlightRadius={320}
      clickEffect
      items={abas.map((aba, i) => ({
        id: aba.href,
        href: aba.href,
        content: <Miolo aba={aba} destaque={destaques[aba.href]} largo={spans[i] > 1} />,
        colSpan: spans[i]
      }))}
    />
  );
}

// Linha do tempo vertical do trajeto: os pontos em ordem e os ônibus ao vivo exatamente entre os pontos onde estão agora, com a distância
// real até o próximo ponto (pelo traçado oficial). Nunca estima minutos. Recolhida mostra só o começo, o fim e a vizinhança de cada ônibus.
import { useMemo, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Bus01Icon } from '@hugeicons/core-free-icons';
import { linhaDoTempo, recolherLinhaDoTempo, textoAoProximo } from '../../lib/mapa-linha.js';
import { textoIdade } from '../../lib/mapa-vivo.js';
import { numero } from '../../lib/landing-comum.js';

export default function LinhaDoTempo({ sentido, veiculos, selecionado, onPonto, cor = null }) {
  const [aberta, setAberta] = useState(true);
  const { paradas, antesDoPrimeiro } = useMemo(() => linhaDoTempo(sentido, veiculos), [sentido, veiculos]);
  const itens = useMemo(() => (aberta ? paradas.map((parada) => ({ parada })) : recolherLinhaDoTempo(paradas)), [aberta, paradas]);
  if (!sentido || !paradas.length) return null;
  const onibus = (b, k) => (
    <li key={`o${k}`} className="mvl-tempo__onibus">
      <span className="mvl-tempo__no mvl-tempo__no--onibus" aria-hidden="true"><HugeiconsIcon icon={Bus01Icon} size={14} strokeWidth={2} /></span>
      <span>
        <strong>{textoAoProximo(b.metrosAoProximo)}</strong>
        <small>sinal de há {textoIdade(b.idade)}{b.ordem ? ` · veículo ${b.ordem}` : ''}</small>
      </span>
    </li>
  );
  return (
    <section className="mvl-tempo" aria-label="Trajeto da linha" style={cor ? { '--tempo-cor': cor } : undefined}>
      <div className="mvl-tempo__cab">
        <h3>{numero(paradas.length)} pontos</h3>
        <button type="button" onClick={() => setAberta((a) => !a)} aria-expanded={aberta}>{aberta ? 'Recolher trajeto' : 'Ver trajeto'}</button>
      </div>
      <ol className="mvl-tempo__lista">
        {antesDoPrimeiro.map(onibus)}
        {itens.map((it, n) =>
          it.lacuna ? (
            <li key={`l${n}`} className="mvl-tempo__lacuna"><span aria-hidden="true" className="mvl-tempo__no mvl-tempo__no--lacuna" /><small>{numero(it.lacuna)} {it.lacuna === 1 ? 'ponto' : 'pontos'} no meio</small></li>
          ) : (
            <li key={it.parada.id} className="mvl-tempo__parada">
              <span className="mvl-tempo__no" aria-hidden="true" />
              <button type="button" className="mvl-tempo__nome" aria-pressed={selecionado === it.parada.nome} onClick={() => onPonto?.(it.parada, it.parada.i)}>{it.parada.nome}</button>
              {it.parada.onibus.length > 0 && <ul className="mvl-tempo__entre">{it.parada.onibus.map(onibus)}</ul>}
            </li>
          ),
        )}
      </ol>
    </section>
  );
}

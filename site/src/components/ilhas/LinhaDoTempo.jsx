// Linha do tempo vertical do trajeto: os pontos em ordem e os ônibus ao vivo exatamente entre os pontos onde estão agora, com a distância
// real até o próximo ponto (pelo traçado oficial). Nunca estima minutos.
// Ajuste de 19/12/2026: começa RECOLHIDA (só o botão "Ver os N pontos desta linha" e quantos ônibus estão no trajeto agora), para o
// cartão não abrir com dezenas de paradas; "Qual é o seu ponto nesta linha?" fica acima, sempre à mão. Aberta, mostra todas.
import { useMemo, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowDown01Icon, Bus01Icon } from '@hugeicons/core-free-icons';
import { linhaDoTempo, textoAoProximo } from '../../lib/mapa-linha.js';
import { textoIdade } from '../../lib/mapa-vivo.js';
import { numero } from '../../lib/landing-comum.js';

export default function LinhaDoTempo({ sentido, veiculos, selecionado, onPonto, cor = null }) {
  const [aberta, setAberta] = useState(false);
  const { paradas, antesDoPrimeiro } = useMemo(() => linhaDoTempo(sentido, veiculos), [sentido, veiculos]);
  if (!sentido || !paradas.length) return null;
  const noTrajeto = antesDoPrimeiro.length + paradas.reduce((n, p) => n + p.onibus.length, 0);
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
      <button type="button" className="mvl-tempo__abrir" onClick={() => setAberta((a) => !a)} aria-expanded={aberta} aria-controls="mvl-tempo-lista">
        <span className="mvl-tempo__abrir-texto">
          <strong>{aberta ? 'Recolher os pontos' : `Ver os ${numero(paradas.length)} pontos desta linha`}</strong>
          <small>
            {noTrajeto ? `${numero(noTrajeto)} ônibus no trajeto agora, entre os pontos` : 'Nenhum ônibus com sinal no trajeto agora'}
          </small>
        </span>
        <HugeiconsIcon icon={ArrowDown01Icon} size={18} strokeWidth={2} aria-hidden="true" className="mvl-tempo__seta" />
      </button>
      {aberta && (
        <ol className="mvl-tempo__lista" id="mvl-tempo-lista">
          {antesDoPrimeiro.map(onibus)}
          {paradas.map((parada) => (
            <li key={parada.id} className="mvl-tempo__parada">
              <span className="mvl-tempo__no" aria-hidden="true" />
              <button type="button" className="mvl-tempo__nome" aria-pressed={selecionado === parada.nome} onClick={() => onPonto?.(parada, parada.i)}>{parada.nome}</button>
              {parada.onibus.length > 0 && <ul className="mvl-tempo__entre">{parada.onibus.map(onibus)}</ul>}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

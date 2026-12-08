// Seletor de camadas do mapa ao vivo (ônibus, BRT, VLT, metrô, trem, barcas e pontos) e o cartão
// que aparece ao tocar num traçado ou estação. Cada camada é um botão de liga/desliga com texto,
// símbolo de traço e contagem; nada depende só da cor. Alvos de toque de 44 px.
import { useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Cancel01Icon, Layers01Icon } from '@hugeicons/core-free-icons';
import { CAMADAS, COR_DO_MODO, NOMES_DO_MODO, avisoDoModo } from '../../lib/mapa-camadas.js';

const TRACO = { metro: null, trem: '5 3', vlt: null, barcas: '1 4' };

function Simbolo({ id, tema }) {
  const cor = COR_DO_MODO[tema][id];
  if (!cor) return <span className="mv-camada__simbolo mv-camada__simbolo--neutro" aria-hidden="true" />;
  return (
    <svg className="mv-camada__simbolo" viewBox="0 0 28 10" aria-hidden="true" focusable="false">
      <line x1="1" y1="5" x2="27" y2="5" stroke={cor} strokeWidth={id === 'vlt' ? 3 : 4} strokeLinecap={TRACO[id] ? 'butt' : 'round'} strokeDasharray={TRACO[id] ?? undefined} />
    </svg>
  );
}

export default function CamadasMapa({ camadas, onMudar, contagem, tema, selecionado, onFecharSelecionado }) {
  const [aberto, setAberto] = useState(false);
  const desligadas = CAMADAS.filter((c) => !camadas[c.id]).length;
  return (
    <div className="mv-camadas">
      <button type="button" className="mv-camadas__botao" aria-expanded={aberto} aria-controls="mv-camadas-lista" onClick={() => setAberto((a) => !a)}>
        <HugeiconsIcon icon={Layers01Icon} size={18} strokeWidth={1.8} aria-hidden="true" />
        Camadas{desligadas > 0 ? ` (${desligadas} desligada${desligadas > 1 ? 's' : ''})` : ''}
      </button>
      {aberto && (
        <ul className="mv-camadas__lista" id="mv-camadas-lista">
          {CAMADAS.map((c) => {
            const ligada = camadas[c.id];
            const n = contagem?.[c.id];
            return (
              <li key={c.id}>
                <button type="button" role="switch" aria-checked={ligada} className="mv-camada" onClick={() => onMudar(c.id, !ligada)}>
                  <Simbolo id={c.id} tema={tema} />
                  <span className="mv-camada__nome">{c.rotulo}</span>
                  <span className="mv-camada__nota">
                    {c.aovivo === false ? 'sem GPS ao vivo' : n !== undefined ? `${n.toLocaleString('pt-BR')} agora` : ''}
                  </span>
                  <span className="mv-camada__estado">{ligada ? 'Ligada' : 'Desligada'}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {selecionado && (
        <div className="mv-trilho" role="status">
          <div className="mv-trilho__topo">
            <strong>{selecionado.nome}</strong>
            <button type="button" className="mv-fechar" onClick={onFecharSelecionado} aria-label="Fechar">
              <HugeiconsIcon icon={Cancel01Icon} size={18} strokeWidth={1.8} aria-hidden="true" />
            </button>
          </div>
          <p>
            <span className="mv-trilho__modo">{NOMES_DO_MODO[selecionado.modo]}</span>
            {selecionado.estacao ? ' · estação' : ' · traçado'}
          </p>
          <p>{avisoDoModo(selecionado.modo)}</p>
        </div>
      )}
    </div>
  );
}

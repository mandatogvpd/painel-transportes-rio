// Letreiro de ônibus: o texto em pontos de LED amarelo (#FFDA00) sobre grade apagada de fundo escuro (#08111F). SVG leve, sem
// fonte externa (matriz em lib/mapa-led.js). O texto real vai num elemento só para leitor de tela e para copiar.
// `texto` fica à esquerda; `direita` (opcional) fica encostado na borda direita. `colunas` define a largura do visor
// (padrão: o mínimo que cabe, ou COLUNAS_MIN). O fundo apagado é um padrão SVG (uma só <circle> repetida), não centenas de nós.
import { useId, useMemo } from 'react';
import { COLUNAS_MIN, LINHAS_DA_MATRIZ, pontosDoTexto } from '../../lib/mapa-led.js';
import '../../styles/mapa-rodada3.css';

export default function LetreiroLed({ texto, direita = '', colunas = null, minimo = COLUNAS_MIN, className = '', rotulo = null }) {
  const id = useId().replace(/:/g, '');
  const { acesos, total } = useMemo(() => {
    const e = pontosDoTexto(texto);
    const d = direita ? pontosDoTexto(direita) : { pontos: [], colunas: 0 };
    const largura = colunas ?? Math.max(minimo, e.colunas + (d.colunas ? d.colunas + 3 : 0) + 2);
    const deslocar = largura - d.colunas - 1;
    const lista = [...e.pontos.map(([x, y]) => [x + (direita ? 1 : 0), y]), ...d.pontos.map(([x, y]) => [x + deslocar, y])];
    return { acesos: lista, total: largura };
  }, [texto, direita, colunas, minimo]);
  return (
    <span className={`mg-led ${className}`}>
      <span className="visualmente-oculto">{rotulo ?? [texto, direita].filter(Boolean).join(' ')}</span>
      <svg className="mg-led__svg" viewBox={`0 0 ${total} ${LINHAS_DA_MATRIZ}`} aria-hidden="true" focusable="false" preserveAspectRatio="xMinYMid meet">
        <defs>
          <pattern id={`led-${id}`} width="1" height="1" patternUnits="userSpaceOnUse">
            <circle cx="0.5" cy="0.5" r="0.34" fill="#172944" />
          </pattern>
        </defs>
        <rect className="mg-led__apagado" width={total} height={LINHAS_DA_MATRIZ} fill={`url(#led-${id})`} />
        <g className="mg-led__aceso" fill="#ffda00">
          {acesos.map(([x, y]) => <circle key={`${x},${y}`} cx={x + 0.5} cy={y + 0.5} r={0.4} />)}
        </g>
      </svg>
    </span>
  );
}

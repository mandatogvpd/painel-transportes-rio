// Letreiro de ônibus: o texto em pontos de LED âmbar (#FFDA00) sobre grade apagada de fundo escuro (#08111F). SVG leve, sem
// fonte externa (matriz em lib/mapa-led.js). O texto real vai num elemento só para leitor de tela e para copiar.
import { useMemo } from 'react';
import { COLUNAS_MIN, LINHAS_DA_MATRIZ, pontosDoTexto } from '../../lib/mapa-led.js';

export default function LetreiroLed({ texto, className = '' }) {
  const { pontos, colunas, total } = useMemo(() => {
    const r = pontosDoTexto(texto);
    return { ...r, total: Math.max(COLUNAS_MIN, r.colunas + 2) };
  }, [texto]);
  const acesos = useMemo(() => new Set(pontos.map(([x, y]) => `${x},${y}`)), [pontos]);
  const apagados = [];
  for (let y = 0; y < LINHAS_DA_MATRIZ; y++) for (let x = 0; x < total; x++) if (!acesos.has(`${x},${y}`)) apagados.push([x, y]);
  return (
    <span className={`mg-led ${className}`}>
      <span className="visualmente-oculto">{texto}</span>
      <svg className="mg-led__svg" viewBox={`0 0 ${total} ${LINHAS_DA_MATRIZ}`} aria-hidden="true" focusable="false" preserveAspectRatio="xMinYMid meet">
        <g className="mg-led__apagado">
          {apagados.map(([x, y]) => <circle key={`${x},${y}`} cx={x + 0.5} cy={y + 0.5} r={0.34} />)}
        </g>
        <g className="mg-led__aceso">
          {pontos.map(([x, y]) => <circle key={`${x},${y}`} cx={x + 0.5} cy={y + 0.5} r={0.4} />)}
        </g>
      </svg>
    </span>
  );
}

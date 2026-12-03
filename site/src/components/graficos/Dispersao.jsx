// Dispersão: cada ponto é um item (ex.: uma linha de ônibus) com duas medidas (ex.: nota × passageiros
// por dia). Eixo Y em escala logarítmica opcional. Pontos abaixo da `referenciaX` ficam em vermelho
// de alerta, e a legenda e a dica dizem isso em texto. Ao passar o mouse, a dica traz o item.
import { motion } from 'motion/react';
import { useState } from 'react';
import { COR_ALERTA, ConteudoDica, Dica, cor, escala, formatar, useDica, useEntrada, useLargura } from './comum';

const A = 360;

export default function Dispersao({
  pontos,
  formatoX = 'nota',
  formatoY = 'inteiro',
  logY = false,
  referenciaX,
  rotuloX,
  rotuloY,
  rotuloAbaixo = 'abaixo da referência',
  rotuloAcima = 'na referência ou acima'
}) {
  const [ref, visto] = useEntrada();
  const { caixa, dica, mostrar, esconder } = useDica();
  const L = useLargura(caixa);
  const [ativo, setAtivo] = useState(null);
  const validos = pontos.filter(p => p.x !== null && p.y !== null && (!logY || p.y > 0));
  const xs = validos.map(p => p.x);
  const ys = validos.map(p => p.y);
  const ex = escala(Math.max(...xs), Math.min(...xs), 5);
  const m = { topo: 14, dir: 16, base: 44, esq: 64 };
  const w = L - m.esq - m.dir;
  const h = A - m.topo - m.base;
  // Coordenadas arredondadas: o servidor (Node) e o navegador podem diferir na 14ª casa de log10.
  const r2 = v => Math.round(v * 100) / 100;
  const x = v => r2(m.esq + ((v - ex.ini) / (ex.fim - ex.ini || 1)) * w);
  let y;
  let ticksY;
  if (logY) {
    const lo = Math.floor(Math.log10(Math.min(...ys)));
    const hi = Math.ceil(Math.log10(Math.max(...ys)));
    y = v => r2(m.topo + h - ((Math.log10(v) - lo) / (hi - lo || 1)) * h);
    ticksY = Array.from({ length: hi - lo + 1 }, (_, i) => 10 ** (lo + i));
  } else {
    const ey = escala(Math.max(...ys), Math.min(0, ...ys));
    y = v => r2(m.topo + h - ((v - ey.ini) / (ey.fim - ey.ini || 1)) * h);
    ticksY = ey.ticks;
  }
  const abaixo = p => referenciaX !== undefined && p.x < referenciaX;

  return (
    <div className="grafico-ilha" ref={caixa}>
      {referenciaX !== undefined && (
        <ul className="legenda" aria-hidden="true">
          <li>
            <i style={{ background: COR_ALERTA }} />
            {rotuloAbaixo}
          </li>
          <li>
            <i style={{ background: cor(0) }} />
            {rotuloAcima}
          </li>
        </ul>
      )}
      <svg ref={ref} viewBox={`0 0 ${L} ${A}`} role="presentation" onPointerLeave={() => { setAtivo(null); esconder(); }}>
        {ticksY.map(t => (
          <g key={t}>
            <line x1={m.esq} x2={L - m.dir} y1={y(t)} y2={y(t)} className="grafico__grade" />
            <text x={m.esq - 8} y={y(t) + 4} textAnchor="end" className="grafico__eixo">
              {formatar(t, formatoY === 'inteiro' ? 'compacto' : formatoY)}
            </text>
          </g>
        ))}
        {ex.ticks.map(t => (
          <text key={t} x={x(t)} y={A - 24} textAnchor="middle" className="grafico__eixo">
            {formatar(t, formatoX)}
          </text>
        ))}
        {rotuloX && (
          <text x={m.esq + w} y={A - 6} textAnchor="end" className="grafico__eixo grafico__eixo--forte">
            {rotuloX} →
          </text>
        )}
        {rotuloY && (
          <text x={m.esq} y={m.topo + 2} dx={6} className="grafico__eixo grafico__eixo--forte">
            ↑ {rotuloY}
          </text>
        )}
        {referenciaX !== undefined && (
          <line x1={x(referenciaX)} x2={x(referenciaX)} y1={m.topo} y2={m.topo + h} className="grafico__referencia" />
        )}
        {validos.map((p, i) => (
          <motion.circle
            key={p.rotulo ?? i}
            cx={x(p.x)}
            cy={y(p.y)}
            r={ativo === i ? 7 : 4.5}
            fill={abaixo(p) ? COR_ALERTA : cor(0)}
            fillOpacity={ativo === null || ativo === i ? 0.72 : 0.25}
            stroke="var(--papel)"
            strokeWidth={1.5}
            initial={{ opacity: 0, scale: 0 }}
            animate={visto ? { opacity: 1, scale: 1 } : {}}
            transition={{ duration: 0.5, delay: Math.min(0.004 * i, 0.8) }}
            style={{ transformOrigin: `${x(p.x)}px ${y(p.y)}px`, transformBox: 'view-box' }}
            onPointerMove={e => {
              setAtivo(i);
              mostrar(
                e,
                <ConteudoDica
                  titulo={p.rotulo}
                  itens={[
                    ...(p.detalhe ? [{ nome: p.detalhe, valor: '' }] : []),
                    { nome: rotuloX ?? 'x', valor: formatar(p.x, formatoX) },
                    { nome: rotuloY ?? 'y', valor: formatar(p.y, formatoY) }
                  ]}
                />
              );
            }}
          />
        ))}
      </svg>
      <Dica dica={dica} />
    </div>
  );
}

// Rosca (ou pizza, com furo 0): parte de cada categoria no total. As fatias crescem ao aparecer
// na tela; ao passar o mouse, a fatia se destaca e o centro mostra o nome, o valor e a parte.
// Mais de `maxFatias` categorias: as menores viram "Outros" (cinza), nunca uma cor nova.
import { motion } from 'motion/react';
import { useState } from 'react';
import { COR_OUTROS, cor, formatar, useEntrada, viaTema } from './comum';

const L = 260;
const C = L / 2;

function agrupar(dados, maxFatias) {
  const ordenados = [...dados].filter(d => d.valor > 0).sort((a, b) => b.valor - a.valor);
  if (ordenados.length <= maxFatias) return ordenados;
  const ficam = ordenados.slice(0, maxFatias - 1);
  const resto = ordenados.slice(maxFatias - 1).reduce((s, d) => s + d.valor, 0);
  return [...ficam, { rotulo: 'Outros', valor: resto, outros: true }];
}

export default function Rosca({ dados, formato = 'inteiro', furo = 0.6, maxFatias = 6, rotuloTotal = 'total', cores }) {
  const [ref, visto] = useEntrada();
  const [ativa, setAtiva] = useState(null);
  const fatias = agrupar(dados ?? [], maxFatias);
  const total = fatias.reduce((s, d) => s + d.valor, 0) || 1;
  const externo = C - 8;
  const interno = externo * furo;
  // Cada fatia é um arco de círculo com traço grosso: raio no meio do anel, largura = espessura.
  const raio = (externo + interno) / 2;
  const espessura = externo - interno;
  const circ = 2 * Math.PI * raio;
  let acumulado = 0;
  const corDe = (d, i) => (d.outros ? COR_OUTROS : viaTema(cores?.[d.rotulo]) ?? cor(i));
  const foco = ativa === null ? null : fatias[ativa];

  return (
    <div className="rosca" ref={ref}>
      <svg viewBox={`0 0 ${L} ${L}`} className="rosca__svg" role="presentation">
        <g transform={`rotate(-90 ${C} ${C})`}>
          {fatias.map((d, i) => {
            const parte = d.valor / total;
            const comprimento = Math.max(0, parte * circ - (fatias.length > 1 ? 2 : 0));
            const inicio = acumulado;
            acumulado += parte * circ;
            return (
              <motion.circle
                key={d.rotulo}
                cx={C}
                cy={C}
                r={raio}
                fill="none"
                stroke={corDe(d, i)}
                strokeWidth={espessura}
                strokeDasharray={`${comprimento} ${circ}`}
                initial={{ strokeDashoffset: -inicio + comprimento, opacity: 0 }}
                animate={
                  visto
                    ? {
                        strokeDashoffset: -inicio,
                        opacity: ativa === null || ativa === i ? 1 : 0.35,
                        strokeWidth: ativa === i ? espessura + 8 : espessura
                      }
                    : {}
                }
                transition={{ duration: 0.9, delay: 0.08 * i, ease: [0.22, 1, 0.36, 1] }}
                onPointerEnter={() => setAtiva(i)}
                onPointerLeave={() => setAtiva(null)}
                style={{ cursor: 'default' }}
              />
            );
          })}
        </g>
        {furo > 0.3 && (
          <g className="rosca__centro" aria-hidden="true">
            <text x={C} y={C - 6} textAnchor="middle" className="rosca__valor">
              {foco ? `${formatar(foco.valor / total, 'percentual')}` : formatar(total, formato)}
            </text>
            <text x={C} y={C + 16} textAnchor="middle" className="rosca__rotulo">
              {foco ? foco.rotulo : rotuloTotal}
            </text>
          </g>
        )}
      </svg>
      <ul className="rosca__legenda">
        {fatias.map((d, i) => (
          <li
            key={d.rotulo}
            data-ativa={ativa === i ? '' : undefined}
            onPointerEnter={() => setAtiva(i)}
            onPointerLeave={() => setAtiva(null)}
          >
            <i style={{ background: corDe(d, i) }} />
            <span className="rosca__nome">{d.rotulo}</span>
            <span className="rosca__num">{formatar(d.valor, formato)}</span>
            <span className="rosca__parte">{formatar(d.valor / total, 'percentual')}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

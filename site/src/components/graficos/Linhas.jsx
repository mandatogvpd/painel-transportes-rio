// Linhas no tempo (uma ou várias séries). As linhas se desenham ao aparecer; ao passar o mouse,
// uma régua vertical marca o ponto e a dica traz o valor de cada série. Até 4 séries ganham o nome
// na ponta da linha; sempre há legenda com 2 ou mais. Opcional: linha de referência (ex.: 0,80).
import { motion } from 'motion/react';
import { useState } from 'react';
import { ConteudoDica, Dica, Legenda, cor, escala, formatar, useDica, useEntrada, useLargura, viaTema } from './comum';

const A = 280;

export default function Linhas({
  rotulos,
  series,
  formato = 'inteiro',
  referencia,
  area = false,
  minimo,
  maximo,
  altura = A
}) {
  const [ref, visto] = useEntrada();
  const { caixa, dica, mostrar, esconder } = useDica();
  const L = useLargura(caixa);
  const [indice, setIndice] = useState(null);
  const valores = series.flatMap(s => s.valores).filter(v => v !== null && v !== undefined);
  const vmax = Math.max(maximo ?? -Infinity, ...valores, referencia?.valor ?? -Infinity);
  const vmin = minimo ?? Math.min(0, ...valores);
  const { ini, fim, ticks } = escala(vmax, vmin);
  const nomesNaPonta = series.length <= 4 && series.length > 1;
  const larguraRotulo = Math.max(...ticks.map(t => formatar(t, formato).length)) * 7 + 14;
  const m = { topo: 16, dir: nomesNaPonta ? 110 : 16, base: 28, esq: Math.max(44, larguraRotulo) };
  const w = L - m.esq - m.dir;
  const h = altura - m.topo - m.base;
  const n = rotulos.length;
  const x = i => m.esq + (n <= 1 ? w / 2 : (i / (n - 1)) * w);
  const y = v => m.topo + h - ((v - ini) / (fim - ini || 1)) * h;
  const cada = Math.max(1, Math.ceil(n / 10));

  const caminho = vals => {
    let d = '';
    vals.forEach((v, i) => {
      if (v === null || v === undefined) return;
      const anterior = i > 0 && vals[i - 1] !== null && vals[i - 1] !== undefined;
      d += `${anterior ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
    });
    return d;
  };

  const aoMover = e => {
    const svg = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - svg.left) / svg.width) * L;
    const i = Math.max(0, Math.min(n - 1, Math.round(((px - m.esq) / w) * (n - 1))));
    setIndice(i);
    mostrar(
      e,
      <ConteudoDica
        titulo={rotulos[i]}
        itens={series.map((s, k) => ({ nome: s.nome, valor: formatar(s.valores[i], formato), cor: viaTema(s.cor) ?? cor(k) }))}
      />
    );
  };

  // Nomes na ponta sem se sobrepor: empurra para baixo quem ficaria a menos de 14px.
  const pontas = series
    .map((s, k) => {
      const ult = [...s.valores].reverse().findIndex(v => v !== null && v !== undefined);
      const i = s.valores.length - 1 - ult;
      return { k, i, y: ult < 0 ? null : y(s.valores[i]) };
    })
    .filter(p => p.y !== null)
    .sort((a, b) => a.y - b.y);
  for (let j = 1; j < pontas.length; j++) pontas[j].y = Math.max(pontas[j].y, pontas[j - 1].y + 14);

  return (
    <div className="grafico-ilha" ref={caixa}>
      <Legenda series={series.map((s, k) => ({ nome: s.nome, cor: viaTema(s.cor) ?? cor(k) }))} />
      <svg
        ref={ref}
        viewBox={`0 0 ${L} ${altura}`}
        role="presentation"
        onPointerMove={aoMover}
        onPointerLeave={() => {
          setIndice(null);
          esconder();
        }}
      >
        {ticks.map(t => (
          <g key={t}>
            <line x1={m.esq} x2={L - m.dir} y1={y(t)} y2={y(t)} className="grafico__grade" />
            <text x={m.esq - 8} y={y(t) + 4} textAnchor="end" className="grafico__eixo">
              {formatar(t, formato)}
            </text>
          </g>
        ))}
        {rotulos.map((r, i) =>
          i % cada === 0 || i === n - 1 ? (
            <text key={i} x={x(i)} y={altura - 8} textAnchor="middle" className="grafico__eixo">
              {r}
            </text>
          ) : null
        )}
        {referencia && (
          <g>
            <line
              x1={m.esq}
              x2={L - m.dir}
              y1={y(referencia.valor)}
              y2={y(referencia.valor)}
              className="grafico__referencia"
            />
            <text x={L - m.dir} y={y(referencia.valor) - 6} textAnchor="end" className="grafico__eixo grafico__eixo--forte">
              {referencia.rotulo}
            </text>
          </g>
        )}
        {indice !== null && (
          <line x1={x(indice)} x2={x(indice)} y1={m.topo} y2={m.topo + h} className="grafico__regua" />
        )}
        {series.map((s, k) => {
          const c = viaTema(s.cor) ?? cor(k);
          const d = caminho(s.valores);
          return (
            <g key={s.nome}>
              {area && series.length === 1 && (
                <motion.path
                  d={`${d}L${x(n - 1)},${m.topo + h}L${x(0)},${m.topo + h}Z`}
                  fill={c}
                  initial={{ opacity: 0 }}
                  animate={visto ? { opacity: 0.1 } : {}}
                  transition={{ duration: 1, delay: 0.4 }}
                />
              )}
              <motion.path
                d={d}
                fill="none"
                stroke={c}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                initial={{ pathLength: 0 }}
                animate={visto ? { pathLength: 1 } : {}}
                transition={{ duration: 1.3, delay: 0.12 * k, ease: [0.22, 1, 0.36, 1] }}
              />
              {s.valores.map((v, i) =>
                v === null || v === undefined || (n > 16 && i !== indice) ? null : (
                  <motion.circle
                    key={i}
                    cx={x(i)}
                    cy={y(v)}
                    r={i === indice ? 5 : 3.5}
                    fill="var(--papel)"
                    stroke={c}
                    strokeWidth={2}
                    initial={{ opacity: 0 }}
                    animate={visto ? { opacity: 1 } : {}}
                    transition={{ delay: 0.9 + 0.12 * k }}
                  />
                )
              )}
            </g>
          );
        })}
        {nomesNaPonta &&
          pontas.map(p => (
            <text key={p.k} x={x(p.i) + 8} y={p.y + 4} className="grafico__eixo grafico__eixo--forte">
              {series[p.k].nome}
            </text>
          ))}
      </svg>
      <Dica dica={dica} />
    </div>
  );
}

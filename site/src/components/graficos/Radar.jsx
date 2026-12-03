// Radar: o perfil de várias notas de uma vez (ex.: as sete notas do IQT), para até 3 séries
// sobrepostas. As áreas crescem do centro ao aparecer; ao passar o mouse num eixo, a dica traz o
// valor de cada série naquele eixo. Escala de 0 a `maximo` (padrão 1).
import { motion } from 'motion/react';
import { useState } from 'react';
import { ConteudoDica, Dica, Legenda, cor, formatar, useDica, useEntrada, useLargura, viaTema } from './comum';

export default function Radar({ eixos, nomesEixos, series, formato = 'nota', maximo = 1, aneis = [0.2, 0.4, 0.6, 0.8, 1] }) {
  const [ref, visto] = useEntrada();
  const { caixa, dica, mostrar, esconder } = useDica();
  // Desenha na largura real (até 420): o texto dos eixos fica sempre no mesmo tamanho.
  const L = Math.min(420, useLargura(caixa, 360));
  const C = L / 2;
  const R = C - 46;
  const [eixoAtivo, setEixoAtivo] = useState(null);
  const n = eixos.length;
  const ang = i => -Math.PI / 2 + (i / n) * Math.PI * 2;
  // Arredonda: seno e cosseno podem diferir na última casa entre o servidor e o navegador.
  const r2 = v => Math.round(v * 100) / 100;
  const ponto = (i, v) => {
    const r = (Math.max(0, Math.min(v ?? 0, maximo)) / maximo) * R;
    return [r2(C + r * Math.cos(ang(i))), r2(C + r * Math.sin(ang(i)))];
  };
  const poligono = valores => valores.map((v, i) => ponto(i, v).map(c => c.toFixed(1)).join(',')).join(' ');

  return (
    <div className="grafico-ilha radar" ref={caixa}>
      <Legenda series={series.map((s, k) => ({ nome: s.nome, cor: viaTema(s.cor) ?? cor(k) }))} />
      <svg ref={ref} viewBox={`0 0 ${L} ${L}`} role="presentation" onPointerLeave={() => { setEixoAtivo(null); esconder(); }}>
        {aneis.map(a => (
          <polygon key={a} points={poligono(eixos.map(() => a * maximo))} className="radar__anel" />
        ))}
        {aneis.map(a => (
          <text key={`t${a}`} x={C + 4} y={C - (a * R) + 12} className="grafico__eixo radar__escala">
            {formatar(a * maximo, formato)}
          </text>
        ))}
        {eixos.map((e, i) => {
          const [x, y] = ponto(i, maximo);
          const [tx, ty] = [r2(C + (R + 22) * Math.cos(ang(i))), r2(C + (R + 22) * Math.sin(ang(i)))];
          return (
            <g
              key={e}
              onPointerMove={ev => {
                setEixoAtivo(i);
                mostrar(
                  ev,
                  <ConteudoDica
                    titulo={nomesEixos?.[i] ? `${e} · ${nomesEixos[i]}` : e}
                    itens={series.map((s, k) => ({ nome: s.nome, valor: formatar(s.valores[i], formato), cor: viaTema(s.cor) ?? cor(k) }))}
                  />
                );
              }}
            >
              <line x1={C} y1={C} x2={x} y2={y} className={`radar__raio${eixoAtivo === i ? ' radar__raio--ativo' : ''}`} />
              <circle cx={tx} cy={ty} r={20} fill="transparent" />
              <text x={tx} y={ty + 4} textAnchor="middle" className={`grafico__eixo radar__nome${eixoAtivo === i ? ' radar__nome--ativo' : ''}`}>
                {e}
              </text>
            </g>
          );
        })}
        {series.map((s, k) => {
          const c = viaTema(s.cor) ?? cor(k);
          return (
            <motion.g
              key={s.nome}
              initial={{ scale: 0, opacity: 0 }}
              animate={visto ? { scale: 1, opacity: 1 } : {}}
              transition={{ duration: 0.9, delay: 0.15 * k, ease: [0.22, 1, 0.36, 1] }}
              style={{ transformOrigin: `${C}px ${C}px`, transformBox: 'view-box', pointerEvents: 'none' }}
            >
              <polygon points={poligono(s.valores)} fill={c} fillOpacity={series.length > 1 ? 0.1 : 0.16} stroke={c} strokeWidth={2} strokeLinejoin="round" />
              {s.valores.map((v, i) => {
                const [x, y] = ponto(i, v);
                return <circle key={i} cx={x} cy={y} r={eixoAtivo === i ? 5 : 3} fill="var(--papel)" stroke={c} strokeWidth={2} />;
              })}
            </motion.g>
          );
        })}
      </svg>
      <Dica dica={dica} />
    </div>
  );
}

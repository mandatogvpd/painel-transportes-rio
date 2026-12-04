// Linhas no tempo (uma ou várias séries). As linhas se desenham ao aparecer; ao passar o mouse,
// uma régua vertical marca o ponto e a dica traz o valor de cada série. Até 4 séries ganham o nome
// na ponta da linha (com uma bolinha da cor da série, sem se sobrepor); sempre há legenda com 2 ou mais. Opcional: linha
// de referência (ex.: 0,80), cujo rótulo também vai para a margem quando há nomes na ponta. `ajustar`: o eixo vertical
// acompanha os dados (de pouco abaixo do menor valor a pouco acima do maior, sempre incluindo a referência), em vez de
// partir do zero; nenhum valor fica de fora.
import { motion } from 'motion/react';
import { useState } from 'react';
import { ConteudoDica, Dica, Legenda, cor, escala, formatar, useAreaAltura, useDica, useEntrada, useLargura, viaTema } from './comum';

const A = 280;

export default function Linhas({
  rotulos,
  series,
  formato = 'inteiro',
  referencia,
  area = false,
  minimo,
  maximo,
  ajustar = false,
  altura = A
}) {
  const [ref, visto] = useEntrada();
  const { caixa, dica, mostrar, esconder } = useDica();
  const L = useLargura(caixa);
  const [areaRef, livre] = useAreaAltura();
  const naturalA = altura;
  altura = Math.max(naturalA, livre);
  const [indice, setIndice] = useState(null);
  const valores = series.flatMap(s => s.valores).filter(v => v !== null && v !== undefined);
  let vmax = Math.max(maximo ?? -Infinity, ...valores, referencia?.valor ?? -Infinity);
  let vmin = minimo ?? Math.min(0, ...valores);
  if (ajustar && valores.length) {
    const todos = referencia ? [...valores, referencia.valor] : valores;
    const baixo = Math.min(...todos);
    const alto = Math.max(...todos);
    const folga = Math.max((alto - baixo) * 0.2, Math.abs(alto) * 0.02);
    vmin = minimo ?? Math.max(0, baixo - folga);
    vmax = maximo ?? alto + folga;
  }
  const { ini, fim, ticks } = escala(vmax, vmin);
  // Nomes na ponta só quando há largura (no celular a legenda basta e o gráfico fica com a largura toda).
  const nomesNaPonta = series.length <= 4 && series.length > 1 && L >= 520;
  const larguraRotulo = Math.max(...ticks.map(t => formatar(t, formato).length)) * 7 + 14;
  // Margem direita para os nomes na ponta: acompanha o maior nome (≈7,4px por letra a 13px) e nunca passa de 30% da caixa.
  const maiorNome = Math.max(...series.map(s => s.nome.length), referencia ? referencia.rotulo.length : 0);
  const dir = nomesNaPonta ? Math.min(Math.max(110, maiorNome * 7.4 + 30), L * 0.3) : 16;
  const m = { topo: 16, dir, base: 28, esq: Math.max(44, larguraRotulo) };
  const w = L - m.esq - m.dir;
  const h = altura - m.topo - m.base;
  const n = rotulos.length;
  const x = i => m.esq + (n <= 1 ? w / 2 : (i / (n - 1)) * w);
  const y = v => m.topo + h - ((v - ini) / (fim - ini || 1)) * h;
  // Rótulos do eixo: no máximo ~10 e nunca mais juntos que ~56px (o texto de 11 a 13px precisa de espaço).
  const cada = Math.max(1, Math.ceil(n / 10), Math.ceil((n * 56) / Math.max(w, 1)));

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

  // Rótulo da referência (quando não vai para a margem): tenta ponta direita/esquerda, acima/abaixo da linha, e fica
  // no primeiro canto onde nenhuma série passa perto do texto (as pontas das séries são o que costuma bater nele).
  let rotuloRef = null;
  if (referencia && !nomesNaPonta) {
    const yr = y(referencia.valor);
    const pontos = [0, n - 1].map(i => series.map(s => s.valores[i]).filter(v => v !== null && v !== undefined).map(y));
    const livre = (lado, acima) => {
      const topo = acima ? yr - 20 : yr + 2;
      return !pontos[lado].some(py => py > topo - 6 && py < topo + 22);
    };
    const opcoes = [
      [1, true],
      [0, true],
      [1, false],
      [0, false]
    ];
    // Sem canto livre, o rótulo some (o eixo já escreve o valor da linha) em vez de ficar por cima das séries.
    const achada = opcoes.find(([l, a]) => livre(l, a));
    if (achada) {
      const [lado, acima] = achada;
      rotuloRef =
        lado === 1
          ? { x: L - m.dir, y: acima ? yr - 6 : yr + 15, ancora: 'end' }
          : { x: m.esq + 4, y: acima ? yr - 6 : yr + 15, ancora: 'start' };
    }
  }

  // Nomes na ponta sem se sobrepor: empurra para baixo quem ficaria a menos de 17px do de cima (o texto chega a 13px
  // em telas grandes). A referência (ex.: 100%) entra na mesma fila, para o rótulo dela não bater nos das séries.
  const pontas = series
    .map((s, k) => {
      const ult = [...s.valores].reverse().findIndex(v => v !== null && v !== undefined);
      const i = s.valores.length - 1 - ult;
      return { k, i, y: ult < 0 ? null : y(s.valores[i]) };
    })
    .filter(p => p.y !== null);
  if (nomesNaPonta && referencia) pontas.push({ k: -1, i: n - 1, y: y(referencia.valor) });
  pontas.sort((a, b) => a.y - b.y);
  for (let j = 1; j < pontas.length; j++) pontas[j].y = Math.max(pontas[j].y, pontas[j - 1].y + 17);

  return (
    <div className="grafico-ilha" ref={caixa}>
      <Legenda series={series.map((s, k) => ({ nome: s.nome, cor: viaTema(s.cor) ?? cor(k) }))} />
      <div className="grafico-ilha__area" ref={areaRef} style={{ minHeight: naturalA }}>
      <svg
        ref={ref}
        viewBox={`0 0 ${L} ${altura}`}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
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
          (i % cada === 0 && n - 1 - i >= cada * 0.6) || i === n - 1 ? (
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
            {!nomesNaPonta && rotuloRef && (
              <text x={rotuloRef.x} y={rotuloRef.y} textAnchor={rotuloRef.ancora} className="grafico__eixo grafico__eixo--forte">
                {referencia.rotulo}
              </text>
            )}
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
          pontas.map(p =>
            p.k < 0 ? (
              <g key="referencia">
                <line x1={L - m.dir + 4} x2={L - m.dir + 14} y1={p.y} y2={p.y} className="grafico__referencia" />
                <text x={L - m.dir + 18} y={p.y + 4} className="grafico__eixo">
                  {referencia.rotulo}
                </text>
              </g>
            ) : (
              <g key={p.k}>
                <circle cx={L - m.dir + 9} cy={p.y} r={3.5} fill={viaTema(series[p.k].cor) ?? cor(p.k)} />
                <text x={L - m.dir + 18} y={p.y + 4} className="grafico__eixo grafico__eixo--forte">
                  {series[p.k].nome}
                </text>
              </g>
            )
          )}
      </svg>
      </div>
      <Dica dica={dica} />
    </div>
  );
}

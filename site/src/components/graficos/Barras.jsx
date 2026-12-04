// Barras: verticais (no tempo, categorias) ou horizontais (listas e rankings), com uma ou várias
// séries, lado a lado ou empilhadas (opção "percentual": cada barra soma 100%).
// As barras crescem a partir da base ao aparecer (cada coluna cresce inteira, presa ao eixo); ao
// passar o mouse, a dica traz os valores.
// Verticais: uma linha de trajetória liga o topo das barras e marca o pico (maior valor) e o vale
// (menor valor acima de zero), com o número escrito ao lado. Fica ligada por padrão
// (linhaGuia={false} desliga); no modo "percentual" (todas as barras somam 100%) não aparece.
// Barras com `destaque` (índices) ficam em vermelho de alerta, sempre com o texto explicando.
import { motion } from 'motion/react';
import { ConteudoDica, COR_ALERTA, Dica, Legenda, cor, escala, formatar, useAreaAltura, useDica, useEntrada, useLargura, viaTema } from './comum';


function topoArredondado(x, y0, larg, alt, r) {
  // Retângulo com os cantos de cima arredondados (a ponta do dado), base reta no eixo.
  const rr = Math.min(r, larg / 2, alt);
  return `M${x},${y0} V${y0 - alt + rr} Q${x},${y0 - alt} ${x + rr},${y0 - alt} H${x + larg - rr} Q${x + larg},${y0 - alt} ${x + larg},${y0 - alt + rr} V${y0} Z`;
}

function pontaDireita(x0, y, larg, alt, r) {
  const rr = Math.min(r, alt / 2, larg);
  return `M${x0},${y} H${x0 + larg - rr} Q${x0 + larg},${y} ${x0 + larg},${y + rr} V${y + alt - rr} Q${x0 + larg},${y + alt} ${x0 + larg - rr},${y + alt} H${x0} Z`;
}

const ABSOLUTO = { position: 'absolute', inset: 0, width: '100%', height: '100%' };

export default function Barras({
  rotulos,
  series,
  formato = 'inteiro',
  empilhado = false,
  percentual = false,
  horizontal = false,
  destaque = [],
  referencia,
  altura,
  rotuloValor = true,
  // Horizontais: parte da largura reservada aos nomes (aumente para rótulos longos, como descrições).
  fracaoNomes = 0.4,
  // Verticais: números no topo das barras e linha-guia ligando os topos (picos e vales).
  rotulosTopo = false,
  linhaGuia = true
}) {
  const [ref, visto] = useEntrada();
  const { caixa, dica, mostrar, esconder } = useDica();
  const L = useLargura(caixa);
  const [areaRef, livre] = useAreaAltura();
  const n = rotulos.length;
  const ns = series.length;
  const totais = rotulos.map((_, i) => series.reduce((s, se) => s + (se.valores[i] ?? 0), 0));
  const val = (k, i) => {
    const v = series[k].valores[i] ?? 0;
    return percentual ? (totais[i] ? v / totais[i] : 0) : v;
  };
  const fmt = percentual ? 'percentual' : formato;
  const maximo = percentual ? 1 : Math.max(...(empilhado ? totais : series.flatMap(s => s.valores.map(v => v ?? 0))), referencia?.valor ?? 0, 1e-9);
  const { fim, ticks } = escala(maximo);
  const corSerie = (k, i) => (destaque.includes(i) && ns === 1 ? COR_ALERTA : viaTema(series[k].cor) ?? cor(k));

  const dicaDe = (e, i) =>
    mostrar(
      e,
      <ConteudoDica
        titulo={rotulos[i]}
        itens={series.map((s, k) => ({
          nome: s.nome,
          valor: percentual
            ? `${formatar(val(k, i), 'percentual')} · ${formatar(s.valores[i], formato)}`
            : formatar(s.valores[i], formato),
          cor: ns > 1 ? viaTema(s.cor) ?? cor(k) : undefined
        }))}
      />
    );

  if (horizontal) {
    const naturalA = altura ?? n * 30 + 24;
    const A = Math.max(naturalA, livre);
    // Sobrou altura (cartão esticado pela grade): as linhas se afastam um pouco, até 46px, em vez de deixar vão embaixo.
    const linha = Math.min(46, Math.max(30, (A - 24) / Math.max(n, 1)));
    // Coluna dos nomes: no máximo ~40% da largura do gráfico; nome maior que isso vira "…" (o nome
    // inteiro aparece na dica ao passar o mouse e na tabela "Ver dados"). Assim nada esbarra na borda.
    const larguraNome = Math.min(Math.max(120, L * fracaoNomes),Math.max(...rotulos.map(r => String(r).length)) * 7 + 16);
    const cabem = Math.max(6, Math.floor((larguraNome - 16) / 7));
    const curto = r => (String(r).length > cabem ? `${String(r).slice(0, cabem - 1).trimEnd()}…` : String(r));
    const m = { esq: larguraNome, dir: rotuloValor ? 90 : 16, topo: 8 };
    const w = L - m.esq - m.dir;
    const xs = v => (v / fim) * w;
    const alt = Math.min(18 + (linha - 30) * 0.8, linha - 8);
    return (
      <div className="grafico-ilha" ref={caixa}>
        <Legenda series={series.map((s, k) => ({ nome: s.nome, cor: viaTema(s.cor) ?? cor(k) }))} />
        <div className="grafico-ilha__area" ref={areaRef} style={{ minHeight: naturalA }}>
        <svg ref={ref} viewBox={`0 0 ${L} ${A}`} style={ABSOLUTO} role="presentation" onPointerLeave={esconder}>
          {rotulos.map((r, i) => {
            const yb = m.topo + i * linha + (linha - alt) / 2;
            let acum = 0;
            return (
              <g key={i} className="grafico__ponto" onPointerMove={e => dicaDe(e, i)}>
                <rect x={0} y={m.topo + i * linha} width={L} height={linha} className="grafico__alvo" />
                <text x={m.esq - 10} y={yb + alt / 2 + 4} textAnchor="end" className="grafico__eixo grafico__eixo--nome">
                  {curto(r)}
                </text>
                <motion.g
                  initial={{ scaleX: 0 }}
                  animate={visto ? { scaleX: 1 } : {}}
                  style={{ transformBox: 'fill-box', originX: 0, originY: 0.5 }}
                  transition={{ duration: 0.8, delay: Math.min(0.03 * i, 0.6), ease: [0.22, 1, 0.36, 1] }}
                >
                {series.map((s, k) => {
                  const v = val(k, i);
                  const larg = xs(v);
                  const x0 = m.esq + (empilhado ? xs(acum) : 0);
                  const yy = empilhado || ns === 1 ? yb : yb + (k * alt) / ns;
                  const hh = empilhado || ns === 1 ? alt : alt / ns;
                  acum += v;
                  const ultima = !empilhado || k === ns - 1;
                  return (
                    <path
                      key={k}
                      d={ultima ? pontaDireita(x0, yy, Math.max(larg, 0.5), hh, 4) : `M${x0},${yy}h${larg}v${hh}h${-larg}Z`}
                      fill={corSerie(k, i)}
                      stroke="var(--papel)"
                      strokeWidth={empilhado ? 1 : 0}
                    />
                  );
                })}
                </motion.g>
                {rotuloValor && (
                  <motion.text
                    x={m.esq + xs(empilhado ? series.reduce((s, _, k) => s + val(k, i), 0) : Math.max(...series.map((_, k) => val(k, i)))) + 8}
                    y={yb + alt / 2 + 4}
                    className="grafico__eixo grafico__eixo--valor"
                    initial={{ opacity: 0 }}
                    animate={visto ? { opacity: 1 } : {}}
                    transition={{ delay: 0.5 + Math.min(0.03 * i, 0.6) }}
                  >
                    {ns === 1 ? formatar(series[0].valores[i], formato) : formatar(totais[i], formato)}
                  </motion.text>
                )}
              </g>
            );
          })}
        </svg>
        </div>
        <Dica dica={dica} />
      </div>
    );
  }

  const naturalV = altura ?? 260;
  const A = Math.max(naturalV, livre);
  const larguraRotulo = Math.max(...ticks.map(t => formatar(t, fmt).length)) * 7 + 14;
  const m = { topo: rotulosTopo || (linhaGuia && !percentual) ? 30 : 14, dir: 8, base: 28, esq: Math.max(40, larguraRotulo) };
  const w = L - m.esq - m.dir;
  const h = A - m.topo - m.base;
  const banda = w / Math.max(n, 1);
  const grupo = Math.max(2, Math.min(empilhado || ns === 1 ? 30 : 44, banda - 4));
  const larg = empilhado || ns === 1 ? grupo : grupo / ns;
  const y = v => m.topo + h - (v / fim) * h;
  const base = m.topo + h;
  const cada = Math.max(1, Math.ceil(n / 12));
  // Topo de cada barra (soma das séries, se empilhadas; a maior, se lado a lado).
  const topos = rotulos.map((_, i) =>
    empilhado || ns === 1 ? series.reduce((s, _, k) => s + val(k, i), 0) : Math.max(...series.map((_, k) => val(k, i)))
  );
  const iPico = topos.indexOf(Math.max(...topos));
  const positivos = topos.filter(v => v > 0);
  const iVale = topos.indexOf(Math.min(...positivos));
  // Com muitas barras, número só no pico, no vale e na última (o resto fica na dica e na tabela).
  const comNumero = i => n <= 14 || i === iPico || i === iVale || i === n - 1;
  // Sem os números no topo, a trajetória ainda escreve o valor do pico e do vale.
  const nomeExtremo = i => (i === iPico ? 'pico' : i === iVale ? 'vale' : '');
  const cx = i => m.esq + i * banda + banda / 2;
  const comGuia = linhaGuia && !percentual && n > 2 && positivos.length > 1;
  const guia = topos
    .map((v, i) => `${i === 0 ? 'M' : 'L'}${cx(i).toFixed(1)},${(y(v) - 6).toFixed(1)}`)
    .join('');

  return (
    <div className="grafico-ilha" ref={caixa}>
      <Legenda series={series.map((s, k) => ({ nome: s.nome, cor: viaTema(s.cor) ?? cor(k) }))} />
      <div className="grafico-ilha__area" ref={areaRef} style={{ minHeight: naturalV }}>
      <svg ref={ref} viewBox={`0 0 ${L} ${A}`} style={ABSOLUTO} role="presentation" onPointerLeave={esconder}>
        {ticks.map(t => (
          <g key={t}>
            <line x1={m.esq} x2={L - m.dir} y1={y(t)} y2={y(t)} className="grafico__grade" />
            <text x={m.esq - 8} y={y(t) + 4} textAnchor="end" className="grafico__eixo">
              {formatar(t, fmt)}
            </text>
          </g>
        ))}
        {referencia && (
          <g>
            <line x1={m.esq} x2={L - m.dir} y1={y(referencia.valor)} y2={y(referencia.valor)} className="grafico__referencia" />
            <text x={L - m.dir} y={y(referencia.valor) - 6} textAnchor="end" className="grafico__eixo grafico__eixo--forte">
              {referencia.rotulo}
            </text>
          </g>
        )}
        {rotulos.map((r, i) => {
          const x0 = m.esq + i * banda + (banda - grupo) / 2;
          let acum = 0;
          return (
            <g key={i} className="grafico__ponto" onPointerMove={e => dicaDe(e, i)}>
              <rect x={m.esq + i * banda} y={m.topo} width={banda} height={h} className="grafico__alvo" />
              <motion.g
                initial={{ scaleY: 0 }}
                animate={visto ? { scaleY: 1 } : {}}
                style={{ transformBox: 'fill-box', originX: 0.5, originY: 1 }}
                transition={{ duration: 0.8, delay: Math.min(0.025 * i, 0.6), ease: [0.22, 1, 0.36, 1] }}
              >
              {series.map((s, k) => {
                const v = val(k, i);
                const alt = Math.max(0, base - y(v));
                const yb = empilhado ? base - (base - y(acum)) : base;
                acum += v;
                const xx = empilhado || ns === 1 ? x0 : x0 + k * larg;
                const topo = !empilhado || k === ns - 1;
                if (alt <= 0) return null;
                return (
                  <path
                    key={k}
                    d={topo ? topoArredondado(xx, yb, larg - (ns > 1 && !empilhado ? 1 : 0), alt, 4) : `M${xx},${yb}h${larg}v${-alt}h${-larg}Z`}
                    fill={corSerie(k, i)}
                    stroke="var(--papel)"
                    strokeWidth={empilhado ? 1 : 0}
                  />
                );
              })}
              </motion.g>
            </g>
          );
        })}
        {comGuia && (
          <g className="grafico__guia" aria-hidden="true">
            <motion.path
              d={guia}
              fill="none"
              initial={{ pathLength: 0, opacity: 0 }}
              animate={visto ? { pathLength: 1, opacity: 1 } : {}}
              transition={{ duration: 1.4, delay: 0.5, ease: [0.22, 1, 0.36, 1] }}
            />
            {topos.map((v, i) =>
              v > 0 && (i === iPico || i === iVale) ? (
                <motion.circle
                  key={i}
                  cx={cx(i)}
                  cy={y(v) - 6}
                  r={4}
                  className={i === iPico ? 'grafico__guia-pico' : 'grafico__guia-vale'}
                  initial={{ scale: 0 }}
                  animate={visto ? { scale: 1 } : {}}
                  transition={{ delay: 1.6 }}
                  style={{ transformOrigin: `${cx(i)}px ${y(v) - 6}px`, transformBox: 'view-box' }}
                />
              ) : null
            )}
          </g>
        )}
        {comGuia && !rotulosTopo &&
          [iPico, iVale].map(i => (
            <motion.text
              key={`e${i}`}
              x={Math.min(Math.max(cx(i), m.esq + 24), L - m.dir - 24)}
              y={y(topos[i]) - 14}
              textAnchor="middle"
              className={`grafico__eixo grafico__topo${i === iPico ? ' grafico__topo--pico' : ' grafico__topo--vale'}`}
              initial={{ opacity: 0 }}
              animate={visto ? { opacity: 1 } : {}}
              transition={{ delay: 1.6 }}
            >
              {nomeExtremo(i)} {formatar(topos[i], fmt === 'inteiro' ? 'compacto' : fmt)}
            </motion.text>
          ))}
        {rotulosTopo &&
          topos.map((v, i) =>
            v > 0 && comNumero(i) ? (
              <motion.text
                key={i}
                x={cx(i)}
                y={y(v) - (linhaGuia ? 14 : 6)}
                textAnchor="middle"
                className={`grafico__eixo grafico__topo${comGuia && i === iPico ? ' grafico__topo--pico' : comGuia && i === iVale ? ' grafico__topo--vale' : ''}`}
                initial={{ opacity: 0 }}
                animate={visto ? { opacity: 1 } : {}}
                transition={{ delay: 0.8 + Math.min(0.025 * i, 0.6) }}
              >
                {comGuia && (i === iPico || i === iVale) ? `${nomeExtremo(i)} ` : ''}
                {formatar(v, fmt === 'inteiro' ? 'compacto' : fmt)}
              </motion.text>
            ) : null
          )}
        {rotulos.map((r, i) =>
          i % cada === 0 ? (
            <text key={i} x={m.esq + i * banda + banda / 2} y={A - 8} textAnchor="middle" className="grafico__eixo">
              {r}
            </text>
          ) : null
        )}
      </svg>
      </div>
      <Dica dica={dica} />
    </div>
  );
}

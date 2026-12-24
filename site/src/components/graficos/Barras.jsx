// Barras: verticais (no tempo, categorias) ou horizontais (listas e rankings), com uma ou várias
// séries, lado a lado ou empilhadas (opção "percentual": cada barra soma 100%).
// As barras crescem a partir da base ao aparecer (cada coluna cresce inteira, presa ao eixo); ao
// passar o mouse, a dica traz os valores.
// Verticais: `linhaGuia` liga uma linha pelo topo das barras (com nome na legenda) e marca o pico (maior
// valor) e o vale (menor valor acima de zero). Só faz sentido quando as barras são uma sequência
// (meses, horas, dias): em categorias soltas, ou com séries lado a lado, ela não aparece.
// `parciais` (índices) são meses incompletos: ficam hachurados e fora da marca de pico e vale.
// Os números procuram um lugar livre: nunca ficam sobre barra, linha ou outro número.
// Barras com `destaque` (índices) ficam em vermelho de alerta, sempre com o texto explicando.
import { motion } from 'motion/react';
import { useId } from 'react';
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

// Largura aproximada de um texto do gráfico (letra de ~11,5px).
const larguraTexto = t => String(t).length * 6.8;

// Quebra um nome em até `maximo` linhas de `cabem` letras, sem cortar palavra; o que passar vira "…".
export function quebrarNome(texto, cabem, maximo = 2) {
  const linhas = [''];
  for (const palavra of String(texto).split(' ')) {
    const atual = linhas[linhas.length - 1];
    if (!atual || `${atual} ${palavra}`.length <= cabem) linhas[linhas.length - 1] = atual ? `${atual} ${palavra}` : palavra;
    else linhas.push(palavra);
  }
  const cortou = linhas.length > maximo;
  const ficam = linhas.slice(0, maximo).map(l => (l.length > cabem ? `${l.slice(0, cabem - 1)}…` : l));
  if (cortou && !ficam[maximo - 1].endsWith('…')) ficam[maximo - 1] = `${ficam[maximo - 1].slice(0, cabem - 1).trimEnd()}…`;
  return ficam;
}

// Escolhe o lugar de cada número: acima de tudo o que há (barras e linha) na largura do texto e, se
// outro número já estiver ali, um pouco para o lado. Sem lugar livre, o número não aparece (ele está
// na dica e em "Ver dados"). `obstaculo(x1, x2)` devolve o y mais alto ocupado nesse trecho.
export function posicionarNumeros(pedidos, { obstaculo, esq, dir, minimo = 11 }) {
  const postos = [];
  for (const p of pedidos) {
    const meia = larguraTexto(p.texto) / 2 + 5;
    // Pico e vale podem ir um pouco para o lado ou subir acima de outro número: fica o lugar mais perto.
    const opcoes = [];
    for (const passo of p.importante ? [0, 0.6, -0.6, 1.2, -1.2] : [0]) {
      const x = Math.min(Math.max(p.cx + passo * meia, esq + meia), dir - meia);
      const y0 = Math.min(p.topo, obstaculo(x - meia, x + meia)) - 7;
      for (const y of p.importante ? [y0, ...postos.map(q => q.y - 19).filter(v => v < y0)] : [y0]) {
        const bate = postos.some(q => Math.abs(q.x - x) < q.meia + meia && Math.abs(q.y - y) < 18);
        if (!bate && y >= minimo) opcoes.push({ x, y, custo: Math.abs(x - p.cx) * 1.5 + p.topo - y });
      }
    }
    if (!opcoes.length) continue;
    const { x, y } = opcoes.reduce((a, o) => (o.custo < a.custo ? o : a));
    postos.push({ ...p, x, y, meia });
  }
  return postos;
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
  linhaGuia = false,
  parciais = [],
  // Horizontais: em quantas linhas um nome comprido pode quebrar.
  linhasNome = 3,
  // Horizontais com séries lado a lado: um valor por barra, numa coluna à direita (nunca sobre a barra ou a referência).
  valorCadaSerie = false
}) {
  const hachura = `parcial${useId().replace(/[^A-Za-z0-9]/g, '')}`;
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
    // Coluna dos nomes: no máximo ~40% da largura do gráfico; nome maior que isso quebra em linhas.
    const larguraNome = Math.min(Math.max(120, L * fracaoNomes),Math.max(...rotulos.map(r => String(r).length)) * 7 + 16);
    const cabem = Math.max(6, Math.floor((larguraNome - 16) / 6.6));
    const nomes = rotulos.map(r => quebrarNome(r, cabem, linhasNome));
    const cadaValor = valorCadaSerie && ns > 1 && !empilhado;
    const topoRef = referencia ? 20 : 0;
    const minimaLinha = Math.max(30, Math.max(...nomes.map(q => q.length)) * 14 + 8, cadaValor ? ns * 20 + 16 : 0);
    const naturalA = Math.max(altura ?? 0, n * minimaLinha + 24 + topoRef);
    const A = Math.max(naturalA, livre);
    // Sobrou altura (cartão esticado pela grade): as linhas se afastam um pouco, até 46px, em vez de deixar vão embaixo.
    const linha = Math.max(minimaLinha, Math.min(46, (A - 24 - topoRef) / Math.max(n, 1)));
    const maiorValor = Math.max(...rotulos.map((_, i) => larguraTexto(formatar(ns === 1 ? series[0].valores[i] : totais[i], formato))), 0);
    const larguraValores = cadaValor ? Math.max(...series.flatMap(s => s.valores.map(v => larguraTexto(formatar(v, formato))))) : maiorValor;
    const m = { esq: larguraNome, dir: rotuloValor ? larguraValores + (cadaValor ? 10 : 22) : 16, topo: 8 + topoRef };
    const w = L - m.esq - m.dir;
    // Com valor por barra não há eixo: a escala vai só até o maior valor, e as diferenças aparecem melhor.
    const ate = cadaValor ? maximo * 1.01 : fim;
    const xs = v => (v / ate) * w;
    const alt = cadaValor ? ns * 20 : Math.min(18 + Math.max(0, linha - minimaLinha) * 0.8, linha - 8, 30);
    const xRef = referencia ? m.esq + xs(referencia.valor) : 0;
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
                <text x={m.esq - 10} textAnchor="end" className="grafico__eixo grafico__eixo--nome">
                  {nomes[i].map((parte, j) => (
                    <tspan key={j} x={m.esq - 10} y={yb + alt / 2 + 4 + (j - (nomes[i].length - 1) / 2) * 14}>
                      {parte}
                    </tspan>
                  ))}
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
                  const hh = empilhado || ns === 1 ? alt : alt / ns - (cadaValor ? 3 : 0);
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
                {rotuloValor && cadaValor && series.map((s, k) => (
                  <text key={`v${k}`} x={L - 2} y={yb + (k * alt) / ns + 12.5} textAnchor="end" className="grafico__eixo grafico__eixo--valor">
                    {formatar(s.valores[i], formato)}
                  </text>
                ))}
                {rotuloValor && !cadaValor && (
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
          {referencia && (
            <g aria-hidden="true">
              <line x1={xRef} x2={xRef} y1={m.topo - 4} y2={m.topo + n * linha} className="grafico__referencia" />
              <text x={Math.min(xRef + larguraTexto(referencia.rotulo) / 2, L - 2)} y={14} textAnchor="end" className="grafico__eixo grafico__eixo--forte">
                {referencia.rotulo}
              </text>
            </g>
          )}
        </svg>
        </div>
        <Dica dica={dica} />
      </div>
    );
  }

  const naturalV = altura ?? 260;
  const A = Math.max(naturalV, livre);
  const larguraRotulo = Math.max(...ticks.map(t => formatar(t, fmt).length)) * 7 + 14;
  const m = { topo: percentual ? 14 : linhaGuia ? 48 : 34, dir: 8, base: 32, esq: Math.max(40, larguraRotulo) };
  const w = L - m.esq - m.dir;
  const h = A - m.topo - m.base;
  const banda = w / Math.max(n, 1);
  const grupo = Math.max(2, Math.min(empilhado || ns === 1 ? 30 : 44, banda - 4));
  const larg = empilhado || ns === 1 ? grupo : grupo / ns;
  const y = v => m.topo + h - (v / fim) * h;
  const base = m.topo + h;
  // Nomes no eixo: só os que cabem na largura de verdade, sem encostar um no outro.
  const cada = Math.max(1, Math.ceil(n / 12), Math.ceil((Math.max(...rotulos.map(larguraTexto)) + 10) / banda));
  // Topo de cada barra (soma das séries, se empilhadas; a maior, se lado a lado).
  const topos = rotulos.map((_, i) =>
    empilhado || ns === 1 ? series.reduce((s, _, k) => s + val(k, i), 0) : Math.max(...series.map((_, k) => val(k, i)))
  );
  // Pico e vale só entre as barras completas: um mês pela metade não é o menor de verdade.
  const completas = topos.map((v, i) => i).filter(i => topos[i] > 0 && !parciais.includes(i));
  const marca = linhaGuia && !percentual && n > 2 && completas.length > 1 && (ns === 1 || empilhado);
  const iPico = marca ? completas.reduce((a, i) => (topos[i] > topos[a] ? i : a)) : -1;
  const iVale = marca ? completas.reduce((a, i) => (topos[i] < topos[a] ? i : a)) : -1;
  // Com muitas barras, número só no pico, no vale e na última (o resto fica na dica e na tabela).
  const comNumero = i => i === iPico || i === iVale || (rotulosTopo && (n <= 14 || i === n - 1));
  const nomeExtremo = i => (i === iPico ? 'pico' : i === iVale ? 'vale' : '');
  const cx = i => m.esq + i * banda + banda / 2;
  const guia = topos
    .map((v, i) => `${i === 0 ? 'M' : 'L'}${cx(i).toFixed(1)},${y(v).toFixed(1)}`)
    .join('');
  // Ponto mais alto ocupado entre x1 e x2: topo das barras e, se houver, a linha que as liga.
  const obstaculo = (x1, x2) => {
    let alto = base;
    topos.forEach((v, i) => {
      const meio = cx(i);
      if (v > 0 && meio + grupo / 2 >= x1 && meio - grupo / 2 <= x2) alto = Math.min(alto, y(v));
      if (!marca || i === n - 1) return;
      const [xa, xb] = [Math.max(x1, meio), Math.min(x2, cx(i + 1))];
      if (xa > xb) return;
      const na = p => y(v) + ((y(topos[i + 1]) - y(v)) * (p - meio)) / banda;
      alto = Math.min(alto, na(xa), na(xb));
    });
    if (referencia && x2 > L - m.dir - larguraTexto(referencia.rotulo)) {
      const yr = y(referencia.valor);
      if (Math.abs(alto - 12 - yr) < 26) alto = Math.min(alto, yr - 18);
    }
    return alto;
  };
  const fmtTopo = fmt === 'inteiro' ? 'compacto' : fmt;
  const numeros = percentual
    ? []
    : posicionarNumeros(
        [iPico, iVale, n - 1, ...topos.keys()]
          .filter((i, k, todos) => i >= 0 && todos.indexOf(i) === k && topos[i] > 0 && comNumero(i))
          .map(i => ({
            i,
            cx: cx(i),
            topo: y(topos[i]),
            importante: i === iPico || i === iVale,
            texto: `${nomeExtremo(i) ? `${nomeExtremo(i)} ` : ''}${formatar(topos[i], fmtTopo)}`
          })),
        { obstaculo, esq: m.esq, dir: L }
      );

  return (
    <div className="grafico-ilha" ref={caixa}>
      <Legenda
        series={series.map((s, k) => ({ nome: s.nome, cor: viaTema(s.cor) ?? cor(k) }))}
        extras={[
          ...(marca ? [{ tipo: 'linha', nome: 'Linha: liga o topo das barras' }] : []),
          ...(parciais.length ? [{ tipo: 'parcial', nome: 'Mês incompleto' }] : [])
        ]}
      />
      <div className="grafico-ilha__area" ref={areaRef} style={{ minHeight: naturalV }}>
      <svg ref={ref} viewBox={`0 0 ${L} ${A}`} style={ABSOLUTO} role="presentation" onPointerLeave={esconder}>
        {parciais.length > 0 && (
          <pattern id={hachura} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="3" height="6" className="grafico__hachura" />
          </pattern>
        )}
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
              {parciais.includes(i) && topos[i] > 0 && (
                <path d={topoArredondado(x0, base, grupo, base - y(topos[i]), 4)} fill={`url(#${hachura})`} />
              )}
              </motion.g>
            </g>
          );
        })}
        {marca && (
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
                  cy={y(v)}
                  r={4}
                  className={i === iPico ? 'grafico__guia-pico' : 'grafico__guia-vale'}
                  initial={{ scale: 0 }}
                  animate={visto ? { scale: 1 } : {}}
                  transition={{ delay: 1.6 }}
                  style={{ transformOrigin: `${cx(i)}px ${y(v)}px`, transformBox: 'view-box' }}
                />
              ) : null
            )}
          </g>
        )}
        {numeros.map(p => (
          <motion.g
            key={`n${p.i}`}
            initial={{ opacity: 0 }}
            animate={visto ? { opacity: 1 } : {}}
            transition={{ delay: p.importante ? 1.2 : 0.8 + Math.min(0.025 * p.i, 0.6) }}
          >
            {/* Número que subiu ou foi para o lado: um traço fino o liga ao ponto dele. */}
            {p.importante && (p.topo - p.y > 16 || Math.abs(p.x - p.cx) > p.meia) && (
              <line x1={p.x} y1={p.y + 3} x2={p.cx} y2={p.topo - 5} className="grafico__chamada" />
            )}
            <text
              x={p.x}
              y={p.y}
              textAnchor="middle"
              className={`grafico__eixo grafico__topo${p.i === iPico ? ' grafico__topo--pico' : p.i === iVale ? ' grafico__topo--vale' : ''}`}
            >
              {p.texto}
            </text>
          </motion.g>
        ))}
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

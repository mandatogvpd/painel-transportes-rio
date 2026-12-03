// Mapa das estações do BRT: um círculo por estação, do tamanho da média de embarques por dia, sobre o
// contorno dos bairros. A cor compara os picos: azul = embarca mais de manhã (5h–8h, típico de quem sai
// de casa), laranja = mais à tarde (16h–19h, típico de quem volta), cinza = equilibrado.
// As coordenadas vêm do cadastro oficial de linhas e estações (rj-smtr.cadastro.servicos).
import { motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { ConteudoDica, Dica, formatar, useDica, useEntrada, useLargura } from '../graficos/comum';

const MANHA = 'var(--g1)';
const TARDE = 'var(--g2)';
const NEUTRO = '#9aa5b1';
const COS = Math.cos((-22.9 * Math.PI) / 180);
const r2 = v => Math.round(v * 100) / 100;

function corDo(saldo) {
  // saldo de −1 (só tarde) a +1 (só manhã); faixa central de ±0,15 = equilibrado.
  if (saldo > 0.15) return MANHA;
  if (saldo < -0.15) return TARDE;
  return NEUTRO;
}

export default function MapaEstacoes({ estacoes }) {
  const [ref, visto] = useEntrada();
  const { caixa, dica, mostrar, esconder } = useDica();
  const L = useLargura(caixa, 900);
  const [bairros, setBairros] = useState(null);
  useEffect(() => {
    fetch('/dados/mapa/bairros.json')
      .then(r => (r.ok ? r.json() : null))
      .then(d => setBairros(d?.bairros ?? null))
      .catch(() => setBairros(null));
  }, []);

  // Limites: o contorno da cidade (se carregado) ou as estações.
  const caixaGeo = useMemo(() => {
    const pts = bairros ? bairros.flatMap(b => b.poligonos.flat()) : estacoes.map(e => [e.lon, e.lat]);
    const xs = pts.map(p => p[0] * COS);
    const ys = pts.map(p => -p[1]);
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  }, [bairros, estacoes]);
  const margem = 12;
  const esc = (L - 2 * margem) / Math.max(caixaGeo.x1 - caixaGeo.x0, 1e-9);
  const A = Math.round((caixaGeo.y1 - caixaGeo.y0) * esc + 2 * margem);
  const px = lon => r2(margem + (lon * COS - caixaGeo.x0) * esc);
  const py = lat => r2(margem + (-lat - caixaGeo.y0) * esc);
  const maior = Math.max(...estacoes.map(e => e.media));
  const raio = v => r2(3 + Math.sqrt(v / maior) * (L > 700 ? 20 : 13));
  const ordenadas = [...estacoes].sort((a, b) => b.media - a.media);

  return (
    <div className="grafico-ilha mapa-estacoes" ref={caixa}>
      <ul className="legenda" aria-hidden="true">
        <li><i style={{ background: MANHA }} />Embarca mais de manhã (5h–8h)</li>
        <li><i style={{ background: TARDE }} />Embarca mais à tarde (16h–19h)</li>
        <li><i style={{ background: NEUTRO }} />Equilibrado</li>
        <li>Tamanho = embarques por dia</li>
      </ul>
      <svg ref={ref} viewBox={`0 0 ${L} ${A}`} role="img" aria-label="Mapa das estações do BRT" onPointerLeave={esconder}>
        {bairros?.map(b =>
          b.poligonos.map((p, i) => (
            <path
              key={`${b.id}-${i}`}
              d={`M${p.map(([lon, lat]) => `${px(lon)},${py(lat)}`).join('L')}Z`}
              className="mapa-estacoes__bairro"
            />
          ))
        )}
        {ordenadas.map((e, i) => {
          const saldo = (e.manha - e.tarde) / Math.max(e.manha + e.tarde, 1);
          return (
            <motion.circle
              key={e.servico}
              cx={px(e.lon)}
              cy={py(e.lat)}
              r={raio(e.media)}
              fill={corDo(saldo)}
              fillOpacity={0.62}
              stroke="var(--papel)"
              strokeWidth={1.2}
              initial={{ scale: 0, opacity: 0 }}
              animate={visto ? { scale: 1, opacity: 1 } : {}}
              transition={{ duration: 0.6, delay: Math.min(i * 0.008, 0.9), ease: [0.22, 1, 0.36, 1] }}
              style={{ transformOrigin: `${px(e.lon)}px ${py(e.lat)}px`, transformBox: 'view-box' }}
              onPointerMove={ev =>
                mostrar(
                  ev,
                  <ConteudoDica
                    titulo={e.descricao}
                    itens={[
                      { nome: 'Embarques por dia', valor: formatar(e.media, 'inteiro') },
                      { nome: 'Pico da manhã (média/dia)', valor: formatar(e.manha, 'inteiro'), cor: MANHA },
                      { nome: 'Pico da tarde (média/dia)', valor: formatar(e.tarde, 'inteiro'), cor: TARDE }
                    ]}
                  />
                )
              }
            />
          );
        })}
      </svg>
      <Dica dica={dica} />
    </div>
  );
}

// Cartões de números de destaque: Magic Bento (luz que segue o cursor) + Count Up (o número conta
// até o valor). O valor final é o MESMO texto que o site já formatou ("R$ 9,0 mi", "5.349",
// "86,6%"): aqui ele só é lido de volta em número para animar, sem nenhum cálculo novo.
import { useEffect, useState } from 'react';
import MagicBento from '../rb/MagicBento';
import CountUp from '../rb/CountUp';

const NUMERO = /^(.*?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?(.*)$/s;

/** "R$ 9,0 mi" → { prefixo: "R$ ", numero: 9, casas: 1, sufixo: " mi" }. Sem número → null. */
export function lerNumero(texto) {
  const m = NUMERO.exec(String(texto ?? ''));
  if (!m) return null;
  const [, prefixo, inteiro, frac = '', sufixo] = m;
  const numero = Number(inteiro.replace(/\./g, '') + (frac ? `.${frac}` : ''));
  if (!Number.isFinite(numero)) return null;
  return { prefixo, numero, casas: frac.length, sufixo };
}

function Valor({ valor }) {
  // No HTML do build vai o valor final (vale sem JavaScript). Com JavaScript, o CSS o esconde até a
  // ilha carregar (.indicador__espera), para não aparecer "0" parado nem o número piscar.
  const [montado, setMontado] = useState(false);
  useEffect(() => setMontado(true), []);
  const n = lerNumero(valor);
  if (!n) return <span className="indicador__valor">{valor}</span>;
  if (!montado) {
    return (
      <span className="indicador__valor">
        <span className="indicador__espera">{valor}</span>
      </span>
    );
  }
  return (
    <span className="indicador__valor">
      {/* Leitores de tela ouvem o valor final, não a contagem. */}
      <span className="visualmente-oculto">{valor}</span>
      <span aria-hidden="true">
        <CountUp
          from={0}
          to={n.numero}
          decimals={n.casas}
          separator="."
          decimalSeparator=","
          prefix={n.prefixo}
          suffix={n.sufixo}
          duration={2.2}
          delay={0.15}
          easing="easeOut"
          trigger="view"
          replayOnHover
        />
      </span>
    </span>
  );
}

export default function Indicadores({ itens, colunas }) {
  const n = itens.length;
  const cols = colunas ?? (n <= 4 ? n : n === 6 ? 3 : 4);
  return (
    <MagicBento
      className="indicadores"
      theme="light"
      glowColor="27, 79, 138"
      columns={cols}
      rowHeight={128}
      gap={12}
      radius={24}
      spotlightRadius={260}
      clickEffect={false}
      textAutoHide={false}
      items={itens.map((i, k) => ({
        id: k,
        content: (
          <div className="indicador">
            <Valor valor={i.valor} />
            <span className="indicador__rotulo">{i.rotulo}</span>
          </div>
        )
      }))}
    />
  );
}

// Cartões de números de destaque: Magic Bento (luz que segue o cursor) + Count Up (o número conta
// até o valor). O valor final é o MESMO texto que o site já formatou ("R$ 9,0 mi", "5.349",
// "86,6%"): aqui ele só é lido de volta em número para animar, sem nenhum cálculo novo.
import { useEffect, useState } from 'react';
import MagicBento from '../rb/MagicBento';
import CountUp from '../rb/CountUp';
import { useTemaEscuro } from '../rb/temaPagina';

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

function Valor({ valor, dica }) {
  // No HTML do build vai o valor final (vale sem JavaScript). Com JavaScript, o CSS o esconde até a
  // ilha carregar (.indicador__espera), para não aparecer "0" parado nem o número piscar.
  // `dica` (opcional): texto com o valor completo, num balão ao passar o mouse ou focar com o teclado.
  // `--caracteres`: tamanho do texto final; o CSS diminui um valor longo ("R$ 73.009.405,19") até caber
  // no cartão, sem mexer nos curtos.
  const [montado, setMontado] = useState(false);
  useEffect(() => setMontado(true), []);
  const n = lerNumero(valor);
  const estilo = { '--caracteres': String(valor ?? '').length };
  const comDica = dica
    ? { tabIndex: 0, 'data-dica': dica, className: 'indicador__valor indicador__valor--dica', style: estilo }
    : { className: 'indicador__valor', style: estilo };
  if (!n) return <span {...comDica}>{valor}</span>;
  if (!montado) {
    return (
      <span {...comDica}>
        <span className="indicador__espera">{valor}</span>
      </span>
    );
  }
  return (
    <span {...comDica}>
      {dica && <span className="visualmente-oculto">{dica}. </span>}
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
        />
      </span>
    </span>
  );
}

export default function Indicadores({ itens, colunas }) {
  // O brilho dos cartões é desenhado em canvas: no escuro, em azul claro (o azul da marca some no fundo).
  const escuro = useTemaEscuro();
  const n = itens.length;
  const cols = colunas ?? (n <= 4 ? n : n === 6 ? 3 : 4);
  return (
    <MagicBento
      className="indicadores"
      theme="light"
      glowColor={escuro ? "158, 203, 247" : "0, 90, 145"}
      columns={cols}
      rowHeight={128}
      // Altura mínima, não fixa: rótulo longo (com período) cresce o cartão em vez de ser cortado.
      style={{ gridAutoRows: "minmax(128px, auto)" }}
      gap={12}
      radius={24}
      spotlightRadius={260}
      clickEffect={false}
      textAutoHide={false}
      items={itens.map((i, k) => ({
        id: k,
        content: (
          <div className="indicador">
            <Valor valor={i.valor} dica={i.dica} />
            <span className="indicador__rotulo">{i.rotulo}</span>
          </div>
        )
      }))}
    />
  );
}

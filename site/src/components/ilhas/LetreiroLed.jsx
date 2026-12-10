// Letreiro de ônibus: o texto em pontos de LED amarelo (#FFDA00) sobre grade apagada de fundo escuro (#08111F). SVG leve, sem
// fonte externa (matriz em lib/mapa-led.js). O texto real vai num elemento só para leitor de tela e para copiar.
//
// Como um letreiro de verdade:
//  - `fixo` (ex.: número da linha) fica parado à esquerda; `textos` (lista) ocupa a janela do meio e alterna a cada
//    poucos segundos; um texto maior que a janela ROLA em loop (pausa no começo e no fim) e só então passa ao próximo;
//  - `direita` (distância, valor) fica parado na borda direita;
//  - ao trocar de texto ou de valor, os pontos "acendem" da esquerda para a direita (varredura curta);
//  - `reduzir movimento`: nada rola, nada alterna, sem varredura (mostra o 1º texto cortado com ".").
// `texto` (uma só frase) continua valendo, como atalho de `textos={[texto]}` sem parte fixa.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { COLUNAS_MIN, LINHAS_DA_MATRIZ, caberNoVisor, planoDoLetreiro, pontosDoTexto } from '../../lib/mapa-led.js';
import '../../styles/mapa-rodada3.css';

const PAUSA_ENTRE_TEXTOS_MS = 3800;

function useReduzirMovimento() {
  const [reduzir, setReduzir] = useState(() => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return undefined;
    const m = matchMedia('(prefers-reduced-motion: reduce)');
    const f = () => setReduzir(m.matches);
    m.addEventListener?.('change', f);
    return () => m.removeEventListener?.('change', f);
  }, []);
  return reduzir;
}

const Pontos = ({ texto, x0 = 0 }) => pontosDoTexto(texto).pontos.map(([x, y]) => <circle key={`${x},${y}`} cx={x + x0 + 0.5} cy={y + 0.5} r={0.4} />);

export default function LetreiroLed({ texto = '', fixo = '', textos = null, direita = '', colunas = null, minimo = COLUNAS_MIN, className = '', rotulo = null, alternarMs = PAUSA_ENTRE_TEXTOS_MS }) {
  const id = useId().replace(/:/g, '');
  const reduzir = useReduzirMovimento();
  const lista = useMemo(() => (textos?.length ? textos : [texto]).filter((t) => t != null), [textos, texto]);
  const chaveLista = lista.join('\u0001');
  const [i, setI] = useState(0);
  const indice = i < lista.length ? i : 0;
  useEffect(() => setI(0), [chaveLista]);

  const plano = useMemo(() => planoDoLetreiro({ fixo, textos: lista, direita, colunas, minimo }), [fixo, chaveLista, direita, colunas, minimo]); // eslint-disable-line react-hooks/exhaustive-deps
  const atual = plano.textos[indice] ?? plano.textos[0];

  // Alterna entre os textos: um que rola espera a volta inteira; os demais ficam alguns segundos.
  useEffect(() => {
    if (reduzir || lista.length < 2) return undefined;
    const espera = atual?.rola ? atual.ciclo * 1000 : alternarMs;
    const t = window.setTimeout(() => setI((n) => (n + 1) % lista.length), espera);
    return () => window.clearTimeout(t);
  }, [indice, chaveLista, reduzir, atual?.rola, atual?.ciclo, alternarMs, lista.length]);

  // Varredura de acendimento só quando algo MUDA (não na primeira pintura nem a cada retrato igual).
  const montado = useRef(false);
  useEffect(() => {
    montado.current = true;
  }, []);
  const anima = montado.current && !reduzir;

  const mostrado = reduzir ? caberNoVisor(atual?.texto ?? '', plano.janela.largura) : atual?.texto ?? '';
  const rola = !reduzir && atual?.rola;
  const resumo = rotulo ?? [fixo, ...lista, direita].filter(Boolean).join(' ');
  return (
    <span className={`mg-led${rola ? ' mg-led--corre' : ''} ${className}`}>
      <span className="visualmente-oculto">{resumo}</span>
      <svg className="mg-led__svg" viewBox={`0 0 ${plano.total} ${LINHAS_DA_MATRIZ}`} aria-hidden="true" focusable="false" preserveAspectRatio="xMinYMid meet">
        <defs>
          <pattern id={`led-${id}`} width="1" height="1" patternUnits="userSpaceOnUse">
            <circle cx="0.5" cy="0.5" r="0.34" fill="#172944" />
          </pattern>
          <clipPath id={`janela-${id}`}>
            <rect x={plano.janela.x} y="0" width={plano.janela.largura} height={LINHAS_DA_MATRIZ} />
          </clipPath>
        </defs>
        <rect className="mg-led__apagado" width={plano.total} height={LINHAS_DA_MATRIZ} fill={`url(#led-${id})`} />
        {fixo && (
          <g className="mg-led__aceso" fill="#ffda00">
            <Pontos texto={fixo} x0={1} />
          </g>
        )}
        <g clipPath={`url(#janela-${id})`}>
          <g
            key={`${indice}|${mostrado}`}
            className={`mg-led__aceso${anima ? ' mg-led__aceso--acende' : ''}`}
            fill="#ffda00"
            style={{ '--cols': plano.janela.largura }}
          >
            <g
              className={rola ? 'mg-led__corre' : undefined}
              style={rola ? { '--d': atual.deslocamento, '--t': `${atual.ciclo}s` } : undefined}
            >
              <Pontos texto={mostrado} x0={plano.janela.x} />
            </g>
          </g>
        </g>
        {plano.direita && (
          <g key={`d|${direita}`} className={`mg-led__aceso${anima ? ' mg-led__aceso--acende' : ''}`} fill="#ffda00" style={{ '--cols': plano.direita.colunas }}>
            <Pontos texto={direita} x0={plano.direita.x} />
          </g>
        )}
      </svg>
    </span>
  );
}

// Peças comuns dos gráficos do painel (ilhas React em SVG).
// - Cores: paleta categórica validada (guia de visualização: todas as checagens de daltonismo e
//   separação passam nesta ordem). A ordem é fixa: a 1ª série é sempre azul, a 2ª laranja etc.
//   Nunca se gera cor nova: o que passa de 7 vira "Outros" (cinza).
// - Formatos: as ilhas recebem só dados (o Astro não passa funções), então o formato é um nome.
// - Dica: caixa que segue o cursor, com o mesmo texto que vai para a tabela do cartão.
import { useEffect, useRef, useState } from 'react';
import { useInView } from 'motion/react';

/** Largura real do contêiner (o desenho usa essa largura, então o texto não encolhe). No servidor
 *  e no primeiro desenho vale o padrão; depois acompanha o tamanho do cartão. */
export function useLargura(ref, padrao = 720) {
  const [largura, setLargura] = useState(padrao);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([e]) => {
      const w = Math.round(e.contentRect.width);
      if (w > 0) setLargura(Math.max(300, w));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return largura;
}

/**
 * Altura livre para o gráfico: quando o cartão é esticado pela grade (o vizinho é mais alto), a área do gráfico
 * (`.grafico-ilha__area`, que cresce com o cartão) ganha a sobra, e o gráfico se redesenha com essa altura, em vez de
 * deixar um vão em branco antes do rodapé. Devolve [ref da área, altura medida]; o gráfico usa max(altura natural, medida).
 * A área tem altura mínima igual à natural e o SVG fica nela por posição absoluta, então a medida pode voltar a encolher.
 */
export function useAreaAltura() {
  const area = useRef(null);
  const [altura, setAltura] = useState(0);
  useEffect(() => {
    const el = area.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([e]) => setAltura(Math.round(e.contentRect.height)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [area, altura];
}

// Tema escuro: o hook mora em rb/temaPagina.js (os componentes animados também o usam).
export { useTemaEscuro } from '../rb/temaPagina';

// Cores dos gráficos como variáveis de CSS (--g1 a --g7 etc., em global.css): no modo escuro ficam mais
// claras, para ter contraste com o cartão. O que chegar como hexadecimal conhecido (as cores antigas, que
// páginas ainda passam em `cor:`) vira a variável equivalente em viaTema().
export const CORES = ['var(--g1)', 'var(--g2)', 'var(--g3)', 'var(--g4)', 'var(--g5)', 'var(--g6)', 'var(--g7)'];
export const COR_OUTROS = 'var(--g-outros)';
export const COR_ALERTA = 'var(--g-alerta)';
export const cor = i => (i < CORES.length ? CORES[i] : COR_OUTROS);
const VARIAVEIS = {
  '#2a6db5': '--g1',
  '#f47230': '--g2',
  '#00a6a6': '--g3',
  '#f2a600': '--g4',
  '#d6457f': '--g5',
  '#7a5cd6': '--g6',
  '#2f9a4b': '--g7',
  '#9aa5b1': '--g-outros',
  '#b42318': '--g-alerta',
  '#1b4f8a': '--g-azul-escuro',
  '#7fa9d9': '--g-azul-medio',
  '#c9d3de': '--g-neutro',
};
export const viaTema = c => (typeof c === 'string' && VARIAVEIS[c.toLowerCase()] ? `var(${VARIAVEIS[c.toLowerCase()]})` : c);

const nf = casas =>
  new Intl.NumberFormat('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });

function compacto(v) {
  const a = Math.abs(v);
  if (a >= 1e9) return `${nf(1).format(v / 1e9)} bi`;
  if (a >= 1e6) return `${nf(1).format(v / 1e6)} mi`;
  if (a >= 1e4) return `${nf(0).format(v / 1e3)} mil`;
  return nf(0).format(v);
}

/** Formata um número pelo nome do formato. */
export function formatar(v, formato = 'inteiro') {
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  switch (formato) {
    case 'nota':
      return nf(2).format(v);
    case 'decimal':
      return nf(1).format(v);
    case 'compacto':
      return compacto(v);
    case 'reais':
      return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    case 'reais_compacto':
      return `R$ ${compacto(v)}`;
    case 'percentual':
      return `${nf(1).format(v * 100)}%`;
    case 'km_h':
      return `${nf(1).format(v)} km/h`;
    case 'hora':
      return `${v}h`;
    default:
      return nf(0).format(v);
  }
}

/** Escala "redonda" de 0 até um pouco acima do máximo: passos de 1, 2 ou 5 × 10^n. */
export function escala(maximo, minimo = 0, partes = 4) {
  const amplitude = Math.max(maximo - minimo, 1e-9);
  const passo0 = amplitude / partes;
  const pot = 10 ** Math.floor(Math.log10(passo0));
  const passo = [1, 2, 2.5, 5, 10].map(k => k * pot).find(p => p >= passo0) ?? passo0;
  const ini = Math.floor(minimo / passo) * passo;
  const fim = Math.ceil(maximo / passo) * passo;
  const ticks = [];
  for (let t = ini; t <= fim + passo / 2; t += passo) ticks.push(Number(t.toFixed(10)));
  return { ini, fim, ticks };
}

/** Liga a animação de entrada quando o gráfico aparece na tela (uma vez só). */
export function useEntrada() {
  const ref = useRef(null);
  const visto = useInView(ref, { once: true, margin: '0px 0px -10% 0px' });
  return [ref, visto];
}

/** Dica que segue o cursor dentro do contêiner do gráfico. */
export function useDica() {
  const caixa = useRef(null);
  const [dica, setDica] = useState(null);
  const mostrar = (e, conteudo) => {
    const r = caixa.current?.getBoundingClientRect();
    if (!r) return;
    setDica({ x: e.clientX - r.left, y: e.clientY - r.top, largura: r.width, conteudo });
  };
  const esconder = () => setDica(null);
  return { caixa, dica, mostrar, esconder };
}

export function Dica({ dica }) {
  if (!dica) return null;
  const esquerda = dica.x > dica.largura * 0.62;
  return (
    <div
      className="dica"
      role="presentation"
      style={{
        left: esquerda ? undefined : dica.x + 14,
        right: esquerda ? dica.largura - dica.x + 14 : undefined,
        top: dica.y + 14
      }}
    >
      {dica.conteudo}
    </div>
  );
}

/** Conteúdo padrão da dica: título e linhas "● nome  valor". */
export function ConteudoDica({ titulo, itens }) {
  return (
    <>
      {titulo && <strong className="dica__titulo">{titulo}</strong>}
      {itens.map((it, i) => (
        <span className="dica__linha" key={i}>
          {it.cor && <i style={{ background: viaTema(it.cor) }} />}
          <span className="dica__nome">{it.nome}</span>
          <b>{it.valor}</b>
        </span>
      ))}
    </>
  );
}

/** Legenda em pílulas (sempre presente com 2 ou mais séries: a cor nunca é o único sinal). */
// `extras`: o que não é barra (a linha que liga os topos, o mês incompleto). Com eles, a legenda aparece
// mesmo com uma série só, para ninguém ter de adivinhar o que é cada traço.
export function Legenda({ series, extras = [] }) {
  if (!series || (series.length < 2 && !extras.length)) return null;
  return (
    <ul className="legenda" aria-hidden="true">
      {series.map((s, i) => (
        <li key={s.nome}>
          <i style={{ background: viaTema(s.cor) ?? cor(i) }} />
          {s.nome}
        </li>
      ))}
      {extras.map(e => (
        <li key={e.nome}>
          <i className={`legenda__${e.tipo}`} />
          {e.nome}
        </li>
      ))}
    </ul>
  );
}

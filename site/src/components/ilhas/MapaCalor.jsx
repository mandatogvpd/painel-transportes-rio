// Mapa de calor dos embarques do Jaé (média por dia nos 28 dias mais recentes).
// - Escolha o horário, o modo e o desenho (hexágonos, círculos ou bairros); arraste e use a roda do
//   mouse (ou os botões) para dar zoom.
// - Clique num hexágono, círculo ou bairro: o painel abaixo mostra os embarques daquele ponto por
//   horário e por modo e as linhas com mais embarques ali (arquivo baixado só no primeiro clique).
// Os desenhos (hexágonos H3 e bairros) e a ligação hexágono → bairro são feitos no build.
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Cancel01Icon, MinusSignIcon, PlusSignIcon, RefreshIcon } from '@hugeicons/core-free-icons';
import Barras from '../graficos/Barras';
import Rosca from '../graficos/Rosca';
import CartaoR from '../graficos/CartaoR';
import { ConteudoDica, Dica, cor, formatar, useDica, useTemaEscuro } from '../graficos/comum';
import { Segmentos } from './PainelEmbarques';

// Rampa sequencial de um tom (azul do site), do claro ao escuro: mais embarques, mais escuro.
// Rampa de cinco faixas, da menor para a maior. No claro, mais embarques = mais escuro; no escuro,
// mais embarques = mais claro (a cor mais forte é sempre a de maior valor).
const RAMPA_CLARA = ['#dbe7f3', '#a9c6e3', '#6f9fcf', '#3a74b0', '#0e2c4f'];
const RAMPA_ESCURA = ['#1b3250', '#27507f', '#3d78b5', '#6aa3dd', '#cfe3f8'];
const VAZIO_CLARO = '#eef2f6';
const VAZIO_ESCURO = '#142133';
// Posições no vetor de valores de cada hexágono (ver mapa-de-calor.astro).
const IDX = { embarques: 0, madrugada: 1, pico_manha: 2, entrepico: 3, pico_tarde: 4, noite: 5, onibus: 6, brt: 7, van: 8, outros_modos: 9 };
const HORARIO = { madrugada: '0h–4h59', pico_manha: '5h–8h59', entrepico: '9h–15h59', pico_tarde: '16h–19h59', noite: '20h–23h59' };
const FAIXAS = [
  { valor: 'embarques', rotulo: 'Dia inteiro', dica: 'Dia inteiro: das 0h às 23h59' },
  { valor: 'madrugada', rotulo: 'Madrugada', dica: `Madrugada: ${HORARIO.madrugada}` },
  { valor: 'pico_manha', rotulo: 'Pico manhã', dica: `Pico da manhã: ${HORARIO.pico_manha}` },
  { valor: 'entrepico', rotulo: 'Entrepico', dica: `Entrepico (entre os picos): ${HORARIO.entrepico}` },
  { valor: 'pico_tarde', rotulo: 'Pico tarde', dica: `Pico da tarde: ${HORARIO.pico_tarde}` },
  { valor: 'noite', rotulo: 'Noite', dica: `Noite: ${HORARIO.noite}` }
];
const DICA_HORARIOS = `Madrugada ${HORARIO.madrugada} · Pico manhã ${HORARIO.pico_manha} · Entrepico ${HORARIO.entrepico} · Pico tarde ${HORARIO.pico_tarde} · Noite ${HORARIO.noite}`;
const MODOS = [
  { valor: 'embarques', rotulo: 'Todos' },
  { valor: 'onibus', rotulo: 'Ônibus' },
  { valor: 'brt', rotulo: 'BRT' },
  { valor: 'van', rotulo: 'Van' },
  { valor: 'outros_modos', rotulo: 'Outros' }
];
const VISUAIS = [
  { valor: 'hex', rotulo: 'Hexágonos' },
  { valor: 'circulo', rotulo: 'Círculos' },
  { valor: 'bairro', rotulo: 'Bairros' }
];

/** Quatro cortes por quantis (cada cor com ~1/5 das áreas com embarque). */
function cortes(valores) {
  const v = valores.filter(x => x > 0).sort((a, b) => a - b);
  return [0.2, 0.4, 0.6, 0.8].map(q => v[Math.floor(q * (v.length - 1))] ?? 0);
}
const classe = (v, c) => (v <= 0 ? -1 : c.filter(x => v > x).length);

// `universo` e `universoLinhas`: universo dos cartões (src/lib/universo.ts), com os textos prontos.
export default function MapaCalor({ hexs, bairros, largura, altura, periodo, dias, urlLinhas, universo, universoLinhas }) {
  const escuro = useTemaEscuro();
  const RAMPA = escuro ? RAMPA_ESCURA : RAMPA_CLARA;
  const VAZIO = escuro ? VAZIO_ESCURO : VAZIO_CLARO;
  const [faixa, setFaixa] = useState('embarques');
  const [modo, setModo] = useState('embarques');
  const [visual, setVisual] = useState('hex');
  const [escolha, setEscolha] = useState(null); // { tipo: 'hex' | 'bairro', i }
  const [vista, setVista] = useState({ x: 0, y: 0, k: 1 });
  const [linhasHex, setLinhasHex] = useState(null);
  const { caixa, dica, mostrar, esconder } = useDica();
  const arrasto = useRef(null);
  const svgRef = useRef(null);

  // Com modo escolhido, vale o dia inteiro (a fonte só divide por modo o total do dia).
  const medida = modo !== 'embarques' ? modo : faixa;
  const valor = h => h[4][IDX[medida]] ?? 0;
  const porBairro = useMemo(() => {
    const s = bairros.map(() => 0);
    for (const h of hexs) if (h[3] !== null && h[3] >= 0) s[h[3]] += valor(h);
    return s;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hexs, bairros, medida]);
  const cHex = useMemo(() => cortes(hexs.map(valor)), [hexs, medida]); // eslint-disable-line react-hooks/exhaustive-deps
  const cBairro = useMemo(() => cortes(porBairro), [porBairro]);
  const total = useMemo(() => hexs.reduce((s, h) => s + valor(h), 0), [hexs, medida]); // eslint-disable-line react-hooks/exhaustive-deps
  const maior = useMemo(() => Math.max(...hexs.map(valor)), [hexs, medida]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!escolha || linhasHex) return;
    fetch(urlLinhas)
      .then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(setLinhasHex)
      .catch(() => setLinhasHex({ erro: true, hexagonos: {}, linhas: [] }));
  }, [escolha, linhasHex, urlLinhas]);

  // Esc limpa a seleção (área ou bairro) e volta à visão geral.
  useEffect(() => {
    if (!escolha) return undefined;
    const aoTecla = e => e.key === 'Escape' && setEscolha(null);
    window.addEventListener('keydown', aoTecla);
    return () => window.removeEventListener('keydown', aoTecla);
  }, [escolha]);

  // Trocar o horário, o modo ou o desenho fecha a dica que estava aberta.
  useEffect(() => esconder(), [visual, faixa, modo]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------- zoom e arraste
  const zoom = (fator, cx = largura / 2, cy = altura / 2) =>
    setVista(v => {
      const k = Math.min(12, Math.max(1, v.k * fator));
      const f = k / v.k;
      return { k, x: cx - (cx - v.x) * f, y: cy - (cy - v.y) * f };
    });
  const pontoSvg = e => {
    const r = svgRef.current.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * largura, y: ((e.clientY - r.top) / r.height) * altura };
  };
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return undefined;
    const roda = e => {
      e.preventDefault();
      const p = pontoSvg(e);
      zoom(e.deltaY < 0 ? 1.25 : 0.8, p.x, p.y);
    };
    svg.addEventListener('wheel', roda, { passive: false });
    return () => svg.removeEventListener('wheel', roda);
  });

  // ---------------------------------------------------------------- dicas e clique (delegação)
  const alvo = e => {
    const el = e.target.closest?.('[data-i]');
    return el ? { tipo: el.dataset.tipo, i: Number(el.dataset.i) } : null;
  };
  const aoMover = e => {
    if (arrasto.current) {
      const p = pontoSvg(e);
      const a = arrasto.current;
      if (Math.abs(p.x - a.x0) + Math.abs(p.y - a.y0) > 4) a.moveu = true;
      setVista(v => ({ ...v, x: a.vx + (p.x - a.x0), y: a.vy + (p.y - a.y0) }));
      esconder();
      return;
    }
    const t = alvo(e);
    if (!t) return esconder();
    if (t.tipo === 'bairro') {
      const b = bairros[t.i];
      mostrar(e, <ConteudoDica titulo={b.nome} itens={[{ nome: 'Embarques por dia', valor: formatar(porBairro[t.i], 'inteiro') }, { nome: 'Região', valor: b.regiao ?? '—' }]} />);
    } else {
      const h = hexs[t.i];
      const b = h[3] !== null && h[3] >= 0 ? bairros[h[3]].nome : 'fora dos bairros';
      mostrar(e, <ConteudoDica titulo={b} itens={[{ nome: 'Embarques por dia', valor: formatar(valor(h), 'inteiro') }, { nome: 'Clique para ver', valor: 'o detalhe' }]} />);
    }
  };
  const aoApertar = e => {
    const p = pontoSvg(e);
    arrasto.current = { x0: p.x, y0: p.y, vx: vista.x, vy: vista.y, moveu: false, alvo: alvo(e) };
  };
  const aoSoltar = () => {
    const a = arrasto.current;
    arrasto.current = null;
    if (a && !a.moveu && a.alvo) setEscolha(a.alvo);
  };

  // ---------------------------------------------------------------- detalhe do ponto escolhido
  const detalhe = useMemo(() => {
    if (!escolha) return null;
    const lista = escolha.tipo === 'bairro' ? hexs.filter(h => h[3] === escolha.i) : [hexs[escolha.i]];
    const soma = k => lista.reduce((s, h) => s + (h[4][IDX[k]] ?? 0), 0);
    const b = escolha.tipo === 'bairro' ? bairros[escolha.i] : hexs[escolha.i][3] >= 0 ? bairros[hexs[escolha.i][3]] : null;
    const linhas = new Map();
    if (linhasHex && !linhasHex.erro) {
      for (const h of lista) {
        for (const [li, v] of linhasHex.hexagonos[h[0]] ?? []) linhas.set(li, (linhas.get(li) ?? 0) + v);
      }
    }
    const top = [...linhas.entries()].sort((a, c) => c[1] - a[1]).slice(0, 12).map(([li, v]) => ({ linha: linhasHex.linhas[li], v }));
    const ranking = escolha.tipo === 'bairro' ? [...porBairro].sort((a, c) => c - a).indexOf(porBairro[escolha.i]) + 1 : null;
    return {
      titulo: escolha.tipo === 'bairro' ? b.nome : `Área em ${b?.nome ?? 'região fora dos bairros'}`,
      sub: b ? `${b.regiao ?? ''}${b.subprefeitura ? ` · subprefeitura ${b.subprefeitura}` : ''}` : '',
      hexagonos: lista.length,
      total: soma('embarques'),
      faixas: FAIXAS.slice(1).map(f => ({ rotulo: `${f.rotulo} (${HORARIO[f.valor]})`, valor: soma(f.valor) })),
      modos: MODOS.slice(1).map(m => ({ rotulo: m.rotulo, valor: soma(m.valor) })),
      top,
      ranking
    };
  }, [escolha, hexs, bairros, linhasHex, porBairro]);

  const rankingBairros = useMemo(
    () =>
      bairros
        .map((b, i) => ({ nome: b.nome, v: porBairro[i] }))
        .sort((a, c) => c.v - a.v)
        .slice(0, 15),
    [bairros, porBairro]
  );
  const c = visual === 'bairro' ? cBairro : cHex;
  const rotuloMedida = modo !== 'embarques' ? MODOS.find(m => m.valor === modo).rotulo : FAIXAS.find(f => f.valor === faixa).rotulo;
  const legenda = [`até ${formatar(c[0])}`, `${formatar(c[0])} a ${formatar(c[1])}`, `${formatar(c[1])} a ${formatar(c[2])}`, `${formatar(c[2])} a ${formatar(c[3])}`, `mais de ${formatar(c[3])}`];
  const marcado = (tipo, i) => escolha && escolha.tipo === tipo && escolha.i === i;

  return (
    <div className="mapa-calor">
      <div className="mapa-calor__controles">
        <div className="seletor">
          <span className="seletor__rotulo" title={DICA_HORARIOS}>Horário {modo !== 'embarques' ? '(com modo escolhido, vale o dia inteiro)' : ''}</span>
          <Segmentos nome="faixa" rotulo="Horário" opcoes={FAIXAS} valor={modo !== 'embarques' ? 'embarques' : faixa} aoMudar={v => { setFaixa(v); setModo('embarques'); }} />
        </div>
        <div className="seletor">
          <span className="seletor__rotulo">Modo</span>
          <Segmentos nome="modo" rotulo="Modo" opcoes={MODOS} valor={modo} aoMudar={setModo} />
        </div>
        <div className="seletor">
          <span className="seletor__rotulo">Desenho</span>
          <Segmentos nome="visual" rotulo="Desenho" opcoes={VISUAIS} valor={visual} aoMudar={setVisual} />
        </div>
        {escolha && (
          <button type="button" className="dados__botao mapa-calor__limpar" onClick={() => setEscolha(null)} title="Tira a seleção e volta à visão geral (tecla Esc)">
            <HugeiconsIcon icon={Cancel01Icon} size={14} strokeWidth={2} /> Limpar seleção
          </button>
        )}
      </div>

      <CartaoR
        universo={universo}
        titulo={`Embarques por dia, em média · ${rotuloMedida}${modo === 'embarques' && faixa !== 'embarques' ? ` (${HORARIO[faixa]})` : ''}`}
        descricao={`Validações no Jaé ${periodo} (${dias} dias): ${formatar(total, 'inteiro')} por dia neste recorte. ${visual === 'bairro' ? 'Cada bairro soma as áreas cujo centro fica dentro dele.' : 'Cada área do mapa cobre cerca de 0,1 km².'} Clique para ver o detalhe; arraste e use a roda do mouse para dar zoom.`}
      >
        <div className="mapa-calor__area" ref={caixa}>
          <div className="mapa-calor__zoom">
            <button type="button" onClick={() => zoom(1.4)} aria-label="Aproximar"><HugeiconsIcon icon={PlusSignIcon} size={16} strokeWidth={2} /></button>
            <button type="button" onClick={() => zoom(1 / 1.4)} aria-label="Afastar"><HugeiconsIcon icon={MinusSignIcon} size={16} strokeWidth={2} /></button>
            <button type="button" onClick={() => setVista({ x: 0, y: 0, k: 1 })} aria-label="Voltar ao mapa inteiro"><HugeiconsIcon icon={RefreshIcon} size={15} strokeWidth={2} /></button>
          </div>
          <svg
            ref={svgRef}
            viewBox={`0 0 ${largura} ${altura}`}
            className="mapa-calor__svg"
            role="img"
            aria-label={`Mapa de calor: ${rotuloMedida}`}
            onPointerMove={aoMover}
            onPointerDown={aoApertar}
            onPointerUp={aoSoltar}
            onPointerLeave={() => { arrasto.current = null; esconder(); }}
          >
            <g transform={`translate(${vista.x} ${vista.y}) scale(${vista.k})`}>
              {bairros.map((b, i) => {
                const k = visual === 'bairro' ? classe(porBairro[i], cBairro) : -1;
                return (
                  <path
                    key={`b${i}`}
                    d={b.d}
                    data-tipo={visual === 'bairro' ? 'bairro' : undefined}
                    data-i={visual === 'bairro' ? i : undefined}
                    className={`mapa-calor__bairro${visual === 'bairro' ? ' mapa-calor__bairro--ativo' : ''}${marcado('bairro', i) ? ' mapa-calor__marcado' : ''}`}
                    fill={visual === 'bairro' ? (k < 0 ? VAZIO : RAMPA[k]) : VAZIO}
                    strokeWidth={(marcado('bairro', i) ? 2.5 : 0.6) / vista.k}
                  />
                );
              })}
              {visual === 'hex' &&
                hexs.map((h, i) => {
                  const k = classe(valor(h), cHex);
                  return k < 0 ? null : (
                    <path key={h[0]} d={h[1]} data-tipo="hex" data-i={i} fill={RAMPA[k]} className={marcado('hex', i) ? 'mapa-calor__marcado' : undefined} strokeWidth={marcado('hex', i) ? 2 / vista.k : undefined} />
                  );
                })}
              {visual === 'circulo' &&
                [...hexs.keys()]
                  .filter(i => valor(hexs[i]) > 0)
                  .sort((a, b) => valor(hexs[b]) - valor(hexs[a]))
                  .map(i => {
                    const h = hexs[i];
                    const k = classe(valor(h), cHex);
                    return (
                      <circle
                        key={h[0]}
                        cx={h[2][0]}
                        cy={h[2][1]}
                        r={(1.2 + Math.sqrt(valor(h) / maior) * 14) / Math.sqrt(vista.k)}
                        data-tipo="hex"
                        data-i={i}
                        fill={RAMPA[Math.max(k, 1)]}
                        fillOpacity={0.75}
                        className={marcado('hex', i) ? 'mapa-calor__marcado' : undefined}
                      />
                    );
                  })}
            </g>
          </svg>
          <Dica dica={dica} />
        </div>
        <div className="mapa__legenda" aria-label="Legenda">
          {legenda.map((t, i) => (
            <span key={t}><i style={{ background: RAMPA[i] }} aria-hidden="true" />{t}</span>
          ))}
          <span className="nota-de-rodape">embarques por dia {visual === 'bairro' ? 'no bairro' : 'na área'}</span>
        </div>
        <p className="nota-de-rodape mapa-calor__horarios">
          <strong>Horários:</strong> madrugada {HORARIO.madrugada} · pico da manhã {HORARIO.pico_manha} · entrepico{' '}
          {HORARIO.entrepico} · pico da tarde {HORARIO.pico_tarde} · noite {HORARIO.noite}.
        </p>
      </CartaoR>

      <AnimatePresence mode="wait">
        {detalhe ? (
          <motion.section
            key={`${escolha.tipo}-${escolha.i}`}
            className="mapa-calor__detalhe"
            initial={{ opacity: 0, y: 12, filter: 'blur(4px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.3 }}
            aria-live="polite"
          >
            <div className="mapa-calor__cabeca">
              <div>
                <p className="ranking__detalhe-rotulo">{escolha.tipo === 'bairro' ? 'Bairro escolhido' : 'Ponto escolhido'}</p>
                <h3 className="ranking__detalhe-titulo">{detalhe.titulo}</h3>
                <p className="ranking__detalhe-sub">{detalhe.sub}</p>
              </div>
              <button type="button" className="dados__botao" onClick={() => setEscolha(null)}>
                <HugeiconsIcon icon={Cancel01Icon} size={14} strokeWidth={2} /> Limpar seleção
              </button>
            </div>
            <ul className="mapa-calor__numeros">
              <li><strong>{formatar(detalhe.total, 'inteiro')}</strong><span>embarques por dia, todos os horários e modos</span></li>
              <li><strong>{formatar(detalhe.total / (hexs.reduce((s, h) => s + h[4][0], 0) || 1), 'percentual')}</strong><span>do total da cidade</span></li>
              {escolha.tipo === 'bairro' ? (
                <li><strong>{detalhe.ranking}º</strong><span>bairro com mais embarques ({rotuloMedida.toLowerCase()})</span></li>
              ) : (
                <li><strong>{formatar(detalhe.faixas.reduce((a, f) => (f.valor > a.valor ? f : a)).valor, 'inteiro')}</strong><span>no horário mais movimentado: {detalhe.faixas.reduce((a, f) => (f.valor > a.valor ? f : a)).rotulo}</span></li>
              )}
              {escolha.tipo === 'bairro' && <li><strong>{detalhe.hexagonos}</strong><span>áreas com embarque no bairro (cerca de 0,1 km² cada)</span></li>}
            </ul>
            <div className="grade-graficos">
              <CartaoR
                universo={universo}
                titulo="Por horário do dia"
                descricao="Embarques por dia, em média, em cada faixa."
                tabela={{ colunas: ['Faixa', 'Embarques por dia'], linhas: detalhe.faixas.map(f => [f.rotulo, formatar(f.valor, 'inteiro')]) }}
              >
                <Barras rotulos={detalhe.faixas.map(f => f.rotulo.split(' (')[0])} series={[{ nome: 'Embarques por dia', valores: detalhe.faixas.map(f => f.valor) }]} formato="inteiro" rotulosTopo altura={240} />
              </CartaoR>
              <CartaoR
                universo={universo}
                titulo="Por modo"
                descricao="“Outros” reúne metrô, VLT e o que a fonte não identifica."
                tabela={{ colunas: ['Modo', 'Embarques por dia'], linhas: detalhe.modos.map(m => [m.rotulo, formatar(m.valor, 'inteiro')]) }}
              >
                <Rosca dados={detalhe.modos} formato="inteiro" rotuloTotal="por dia" cores={{ Ônibus: cor(0), BRT: cor(1), Van: cor(2), Outros: cor(3) }} />
              </CartaoR>
            </div>
            <CartaoR
              titulo="As linhas com mais embarques aqui"
              universo={universoLinhas}
              descricao={`Média de embarques por dia de cada linha ${escolha.tipo === 'bairro' ? 'nas áreas do bairro' : 'nesta área'}. Combinações de área e linha com menos de 10 embarques no dia ficam de fora (privacidade).`}
              tabela={detalhe.top.length ? { colunas: ['Linha', 'Modo', 'Embarques por dia'], linhas: detalhe.top.map(t => [`${t.linha[0]}${t.linha[2] ? ` · ${t.linha[2]}` : ''}`, t.linha[1], formatar(t.v, 'inteiro')]) } : undefined}
            >
              {!linhasHex ? (
                <p className="carregando">Carregando as linhas…</p>
              ) : detalhe.top.length === 0 ? (
                <p className="carregando">Sem linha com embarques suficientes aqui no período.</p>
              ) : (
                <Barras
                  key={`${escolha.tipo}-${escolha.i}`}
                  horizontal
                  rotulos={detalhe.top.map(t => `${t.linha[0]}${t.linha[2] ? ` · ${t.linha[2]}` : ''}`)}
                  series={[{ nome: 'Embarques por dia', valores: detalhe.top.map(t => t.v) }]}
                  formato="inteiro"
                />
              )}
            </CartaoR>
          </motion.section>
        ) : (
          <motion.p key="dica" className="mapa-calor__convite" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            Clique numa área ou num bairro do mapa para ver os embarques por horário e por modo e as linhas que passam ali.
          </motion.p>
        )}
      </AnimatePresence>

      <CartaoR
        universo={universo}
        titulo={`Os 15 bairros com mais embarques · ${rotuloMedida}`}
        descricao="Soma das áreas de cada bairro, em embarques por dia. Escolha o horário abaixo (é o mesmo filtro do mapa)."
        tabela={{ colunas: ['Bairro', 'Embarques por dia'], linhas: rankingBairros.map(b => [b.nome, formatar(b.v, 'inteiro')]) }}
      >
        <div className="seletor">
          <span className="seletor__rotulo" title={DICA_HORARIOS}>
            Horário {modo !== 'embarques' ? '(com modo escolhido, vale o dia inteiro)' : ''}
          </span>
          <Segmentos nome="faixa-ranking" rotulo="Horário do ranking" opcoes={FAIXAS} valor={modo !== 'embarques' ? 'embarques' : faixa} aoMudar={v => { setFaixa(v); setModo('embarques'); }} />
        </div>
        <Barras key={medida} horizontal rotulos={rankingBairros.map(b => b.nome)} series={[{ nome: 'Embarques por dia', valores: rankingBairros.map(b => b.v) }]} formato="inteiro" />
      </CartaoR>
    </div>
  );
}

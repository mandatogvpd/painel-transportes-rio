// Painel de embarques (abas Demanda e BRT): filtro por modo e por uma ou mais linhas (ou estações),
// gráficos com número no topo das barras e linha-guia dos picos e vales, e a tabela interativa
// (clicar numa linha a manda para os gráficos). Os embarques mês a mês de cada linha só são baixados
// quando alguém escolhe uma linha (/dados/demanda/linhas_mensal.json).
// Tudo é soma ou média das validações do Jaé feitas no robô; aqui só se escolhe o recorte.
import { LayoutGroup, motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import Barras from '../graficos/Barras';
import Linhas from '../graficos/Linhas';
import Rosca from '../graficos/Rosca';
import CartaoR from '../graficos/CartaoR';
import { cor, formatar } from '../graficos/comum';
import SeletorLinhas from './SeletorLinhas';
import TabelaInterativa from './TabelaInterativa';
import { nomeComVariantes, somarVariantes } from '../../lib/variantes.js';

const MOLA = { type: 'spring', stiffness: 380, damping: 34 };
export const ORDEM_MODOS = ['Ônibus', 'BRT', 'Van', 'Metrô', 'VLT'];
export const corModo = m => cor(Math.max(0, ORDEM_MODOS.indexOf(m)));
const HORAS = Array.from({ length: 24 }, (_, h) => `${h}h`);
const SEMANA = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
/** "2026-10" → "out/26". */
export const mesCurto = m => {
  const [a, mm] = String(m).split('-');
  return `${MESES[Number(mm) - 1]}/${a.slice(2)}`;
};
const soma = listas => listas[0].map((_, i) => listas.reduce((s, l) => s + (l[i] ?? 0), 0));

export function Segmentos({ opcoes, valor, aoMudar, nome, rotulo }) {
  return (
    <LayoutGroup id={nome}>
      <div className="segmentos" role="radiogroup" aria-label={rotulo}>
        {opcoes.map(o => {
          const ativo = o.valor === valor;
          return (
            <button key={o.valor} type="button" role="radio" aria-checked={ativo} className="segmentos__opcao" onClick={() => aoMudar(o.valor)} title={o.dica}>
              {ativo && <motion.span layoutId={`segmento-${nome}`} className="segmentos__fundo" transition={MOLA} />}
              <span className="segmentos__texto">{o.rotulo}</span>
            </button>
          );
        })}
      </div>
    </LayoutGroup>
  );
}

export default function PainelEmbarques({
  linhas,
  meses,
  parciais = [],
  mensalPorModo,
  horasPorModo,
  semanaPorModo,
  urlMensal,
  dias,
  periodo,
  periodoMensal,
  // Universo de cada cartão (src/lib/universo.ts): { mensal, recente, semana }, já com os textos prontos.
  universos = {},
  modoFixo,
  termo = 'linha'
}) {
  const plural = termo === 'estação' ? 'estações' : 'linhas';
  const [modo, setModo] = useState(modoFixo ?? '');
  const [escolhidas, setEscolhidas] = useState([]);
  const [mensalLinhas, setMensalLinhas] = useState(null);
  const porId = useMemo(() => new Map(linhas.map(l => [l.id, l])), [linhas]);
  const modos = ORDEM_MODOS.filter(m => mensalPorModo[m]);

  useEffect(() => {
    if (!escolhidas.length || mensalLinhas) return;
    fetch(urlMensal)
      .then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(setMensalLinhas)
      .catch(() => setMensalLinhas({ erro: true, linhas: {}, meses: [] }));
  }, [escolhidas, mensalLinhas, urlMensal]);

  const nome = id => {
    const l = porId.get(id);
    return l ? `${l.servico}${termo === 'estação' ? ` · ${l.descricao}` : ''}` : id;
  };
  const sel = escolhidas.map(id => porId.get(id)).filter(Boolean);
  const modosVisiveis = modo ? [modo] : modos;
  const recorte = sel.length
    ? `${sel.length === 1 ? termo : plural} ${sel.map(l => l.servico).join(', ')}`
    : modo
      ? modo
      : 'todos os modos';

  // ---------------------------------------------------------------- mês a mês
  let mensal;
  if (!sel.length) {
    const series = modosVisiveis.map(m => ({ nome: m, valores: mensalPorModo[m], cor: corModo(m) }));
    mensal = { tipo: 'barras', rotulos: meses, series, empilhado: series.length > 1 };
  } else if (!mensalLinhas) {
    mensal = { tipo: 'carregando' };
  } else {
    const rot = mensalLinhas.meses.map(mesCurto);
    const series = sel.map((l, k) => ({ nome: l.servico, valores: mensalLinhas.linhas[l.id]?.embarques ?? rot.map(() => 0), cor: cor(k) }));
    mensal = sel.length === 1 ? { tipo: 'barras', rotulos: rot, series: [{ ...series[0], cor: cor(0) }] } : { tipo: 'linhas', rotulos: rot, series };
  }

  // ---------------------------------------------------------------- hora do dia (média por dia)
  const horas = sel.length
    ? sel.length === 1
      ? { tipo: 'barras', series: [{ nome: sel[0].servico, valores: sel[0].perfil }] }
      : { tipo: 'linhas', series: sel.map((l, k) => ({ nome: l.servico, valores: l.perfil, cor: cor(k) })) }
    : {
        tipo: 'barras',
        series: modosVisiveis.map(m => ({ nome: m, valores: horasPorModo[m] ?? HORAS.map(() => 0), cor: corModo(m) })),
        empilhado: modosVisiveis.length > 1
      };
  const horaPico = serie => {
    const t = soma(serie.map(s => s.valores));
    return t.indexOf(Math.max(...t));
  };

  // ---------------------------------------------------------------- dia da semana e divisão
  const semana = modosVisiveis.map(m => ({ nome: m, valores: semanaPorModo?.[m] ?? SEMANA.map(() => 0), cor: corModo(m) }));
  const daVez = linhas.filter(l => !modo || l.modo === modo);
  // Ranking por linha: as variantes (SV, SN, SP…) entram somadas na linha principal, como na Nota Técnica.
  // A tabela de baixo continua com cada variante separada. Estações do BRT não têm variante.
  const top = (termo === 'estação' ? [...daVez].sort((a, b) => b.media - a.media) : somarVariantes(daVez, ['media', 'embarques'])).slice(0, 10);
  const comVariantes = top.filter(l => l.variantes?.length);
  const divisao = sel.length
    ? sel.map(l => ({ rotulo: l.servico, valor: l.embarques }))
    : modo || modoFixo
      ? top.slice(0, 6).map(l => ({ rotulo: termo === 'estação' ? l.descricao : nomeComVariantes(l), valor: l.embarques }))
      : modos.map(m => ({ rotulo: m, valor: linhas.filter(l => l.modo === m).reduce((s, l) => s + l.embarques, 0) }));
  const coresDivisao = !sel.length && !modo && !modoFixo ? Object.fromEntries(modos.map(m => [m, corModo(m)])) : undefined;

  const alternar = id => setEscolhidas(e => (e.includes(id) ? e.filter(x => x !== id) : e.length < 8 ? [...e, id] : e));
  const tabelaSerie = (rotulos, series) => ({
    colunas: ['', ...series.map(s => s.nome)],
    linhas: rotulos.map((r, i) => [r, ...series.map(s => formatar(s.valores[i], 'inteiro'))])
  });

  return (
    <div className="painel-embarques">
      <div className="painel-embarques__controles">
        <SeletorLinhas
          rotulo={`Escolha ${termo === 'estação' ? 'estações' : 'uma ou mais linhas'}`}
          opcoes={linhas.map(l => ({ valor: l.id, rotulo: termo === 'estação' ? l.descricao : l.servico, detalhe: termo === 'estação' ? l.servico : `${l.descricao} · ${l.modo}` }))}
          escolhidas={escolhidas}
          aoMudar={setEscolhidas}
          exemplo={termo === 'estação' ? 'Buscar estação (ex.: Alvorada, Madureira)' : 'Buscar linha (ex.: 371, Madureira, BRT)'}
        />
        {!modoFixo && (
          <div className="seletor">
            <span className="seletor__rotulo">Modo {sel.length ? '(vale sem linha escolhida)' : ''}</span>
            <Segmentos nome="modo" rotulo="Modo" opcoes={[{ valor: '', rotulo: 'Todos' }, ...modos.map(m => ({ valor: m, rotulo: m }))]} valor={modo} aoMudar={setModo} />
          </div>
        )}
      </div>
      <p className="painel-embarques__recorte" aria-live="polite">
        Mostrando: <strong>{recorte}</strong>
      </p>

      <CartaoR
        titulo={`Embarques por mês · ${recorte}`}
        descricao={`Validações no Jaé ${periodoMensal}. Os meses incompletos ficam de fora do pico e do vale.`}
        tabela={mensal.rotulos ? tabelaSerie(mensal.rotulos, mensal.series) : undefined}
        universo={universos.mensal}
      >
        {mensal.tipo === 'carregando' && <p className="carregando">Carregando os meses de cada {termo}…</p>}
        {mensal.tipo === 'barras' && (
          <Barras key={recorte} rotulos={mensal.rotulos} series={mensal.series} empilhado={mensal.empilhado} formato="compacto" rotulosTopo linhaGuia parciais={parciais} altura={300} />
        )}
        {mensal.tipo === 'linhas' && <Linhas key={recorte} rotulos={mensal.rotulos} series={mensal.series} formato="compacto" />}
      </CartaoR>

      <div className="grade-graficos">
        <CartaoR
          titulo={`Embarques por hora do dia · ${recorte}`}
          descricao={`Média por dia ${periodo} (${dias} dias). Pico às ${HORAS[horaPico(horas.series)]}.`}
          tabela={tabelaSerie(HORAS, horas.series)}
          universo={universos.recente}
        >
          {horas.tipo === 'barras' ? (
            <Barras key={`h${recorte}`} rotulos={HORAS} series={horas.series} empilhado={horas.empilhado} formato="compacto" rotulosTopo linhaGuia />
          ) : (
            <Linhas key={`h${recorte}`} rotulos={HORAS} series={horas.series} formato="compacto" />
          )}
        </CartaoR>

        <CartaoR
          titulo={sel.length ? `Divisão entre ${plural} escolhidas` : modo || modoFixo ? `As ${termo === 'estação' ? 'estações' : 'linhas'} com mais embarques` : 'Embarques por modo'}
          descricao={`Total de validações ${periodo}.`}
          tabela={{ colunas: ['', 'Embarques'], linhas: divisao.map(d => [d.rotulo, formatar(d.valor, 'inteiro')]) }}
          universo={universos.recente}
        >
          <Rosca key={`r${recorte}`} dados={divisao} formato="compacto" rotuloTotal="embarques" cores={coresDivisao} />
        </CartaoR>
      </div>

      <div className="grade-graficos">
        {semanaPorModo && (
          <CartaoR
            titulo={`Média por dia da semana · ${modo || modoFixo || 'todos os modos'}`}
            descricao="Últimas 12 semanas. Só para o total do modo (não há este recorte por linha)."
            tabela={tabelaSerie(SEMANA, semana)}
            universo={universos.semana}
          >
            <Barras key={`s${modo}`} rotulos={SEMANA} series={semana} empilhado={semana.length > 1} formato="compacto" rotulosTopo linhaGuia />
          </CartaoR>
        )}
        <CartaoR
          titulo={`As 10 ${termo === 'estação' ? 'estações' : modo || modoFixo ? 'linhas' : 'linhas e estações'} com mais embarques · ${modo || modoFixo || 'todos os modos'}`}
          descricao={`Média por dia ${periodo}. ${comVariantes.length ? 'As variantes (SV, SN, SP e outras) estão somadas à linha principal; na tabela abaixo, cada uma aparece separada. ' : ''}Clique numa ${termo} da tabela abaixo para vê-la nos gráficos.`}
          tabela={{
            colunas: [termo, 'Média por dia', ...(comVariantes.length ? ['Variantes somadas'] : [])],
            linhas: top.map(l => [`${l.servico} · ${l.descricao}`, formatar(l.media, 'inteiro'), ...(comVariantes.length ? [l.variantes?.join(', ') || '—'] : [])])
          }}
          universo={universos.recente}
        >
          <Barras
            key={`t${modo}`}
            horizontal
            rotulos={top.map(l => (termo === 'estação' ? l.descricao : `${nomeComVariantes(l)} · ${l.descricao}`))}
            series={[{ nome: 'Média por dia', valores: top.map(l => l.media), cor: modo ? corModo(modo) : undefined }]}
            formato="inteiro"
          />
        </CartaoR>
      </div>

      <h2 id={termo === 'estação' ? 'estacoes' : 'linhas'}>Embarques por {termo}</h2>
      <TabelaInterativa
        titulo={`Embarques por ${termo} ${periodo}`}
        linhas={linhas.map(l => ({ ...l, variacao: l.anterior ? l.embarques / l.anterior - 1 : null, pico: l.perfil?.length ? l.perfil.indexOf(Math.max(...l.perfil)) : null }))}
        colunas={[
          { chave: 'servico', rotulo: termo === 'estação' ? 'Código' : 'Linha', tipo: 'texto' },
          { chave: 'descricao', rotulo: 'Descrição', tipo: 'texto' },
          ...(modoFixo ? [] : [{ chave: 'modo', rotulo: 'Modo', tipo: 'texto' }]),
          { chave: 'consorcio', rotulo: 'Consórcio', tipo: 'texto' },
          { chave: 'media', rotulo: 'Média por dia', tipo: 'numero', barra: true },
          { chave: 'embarques', rotulo: `Total (${dias} dias)`, tipo: 'numero' },
          { chave: 'variacao', rotulo: 'Variação', variacao: true, tipo: 'numero', dica: `Total contra os ${dias} dias anteriores` },
          { chave: 'pico', rotulo: 'Hora de pico', tipo: 'numero', formato: 'hora' }
        ]}
        filtros={modoFixo ? [{ chave: 'consorcio', rotulo: 'Consórcio' }] : [{ chave: 'modo', rotulo: 'Modo' }, { chave: 'consorcio', rotulo: 'Consórcio' }]}
        busca={{ chaves: ['servico', 'descricao', 'consorcio'], exemplo: termo === 'estação' ? 'Buscar estação' : 'Buscar linha ou descrição', rotulo: `Buscar ${termo}` }}
        ordemInicial={{ chave: 'media', dir: 'desc' }}
        aoEscolher={alternar}
        universo={universos.recente}
        escolhidas={escolhidas}
        chaveLinha="id"
      />
    </div>
  );
}

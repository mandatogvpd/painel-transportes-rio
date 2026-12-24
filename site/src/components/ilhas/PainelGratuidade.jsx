// Painel de gratuidade e integração: como o Jaé classifica cada embarque (tipo de transação, tipo de
// usuário, meio de pagamento e produto), com filtro por uma ou mais linhas e tabela interativa.
// Os dados de cada linha mês a mês e por tipo de usuário só são baixados quando alguém escolhe linhas.
// As categorias são as da fonte, sem reclassificação.
import { useEffect, useMemo, useState } from 'react';
import Barras from '../graficos/Barras';
import Linhas from '../graficos/Linhas';
import Rosca from '../graficos/Rosca';
import CartaoR from '../graficos/CartaoR';
import { cor, formatar } from '../graficos/comum';
import SeletorLinhas from './SeletorLinhas';
import TabelaInterativa from './TabelaInterativa';
import { mesCurto } from './PainelEmbarques';

const somaObj = (objs, chaves) => Object.fromEntries(chaves.map(k => [k, objs.reduce((s, o) => s + (o?.[k] ?? 0), 0)]));
const pct = (p, t) => (t ? p / t : null);

function useJson(url, ligado) {
  const [dados, setDados] = useState(null);
  useEffect(() => {
    if (!ligado || dados) return;
    fetch(url)
      .then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(setDados)
      .catch(() => setDados({ erro: true, linhas: {}, meses: [] }));
  }, [url, ligado, dados]);
  return dados;
}

export default function PainelGratuidade({
  linhas,
  meses,
  parciais = [],
  transacaoPorMes,
  pagamentoPorMes,
  usuarioRecente,
  transacaoPorModo,
  produtos,
  periodo,
  periodoMensal,
  // Universo de cada cartão (src/lib/universo.ts): { mensal, recente }, já com os textos prontos.
  universos = {}
}) {
  const [escolhidas, setEscolhidas] = useState([]);
  const mensalLinhas = useJson('/dados/gratuidade/linhas_mensal.json', escolhidas.length > 0);
  const usuarioLinhas = useJson('/dados/gratuidade/linhas_usuario.json', escolhidas.length > 0);
  const porId = useMemo(() => new Map(linhas.map(l => [l.id, l])), [linhas]);
  const sel = escolhidas.map(id => porId.get(id)).filter(Boolean);
  const recorte = sel.length ? `${sel.length === 1 ? 'linha' : 'linhas'} ${sel.map(l => l.servico).join(', ')}` : 'todas as linhas';
  const rotMeses = meses.map(mesCurto);
  const tiposTransacao = Object.keys(transacaoPorMes).sort(
    (a, b) => transacaoPorMes[b].reduce((s, v) => s + v, 0) - transacaoPorMes[a].reduce((s, v) => s + v, 0)
  );

  // ---------------------------------------------------------------- mês a mês
  let mensal;
  if (!sel.length) {
    mensal = {
      tipo: 'barras',
      rotulos: rotMeses,
      series: tiposTransacao.map((t, k) => ({ nome: t, valores: transacaoPorMes[t], cor: cor(k) })),
      empilhado: true
    };
  } else if (!mensalLinhas) {
    mensal = { tipo: 'carregando' };
  } else if (sel.length === 1) {
    const d = mensalLinhas.linhas[sel[0].id] ?? { embarques: [], gratuidades: [], integracoes: [] };
    mensal = {
      tipo: 'barras',
      rotulos: mensalLinhas.meses.map(mesCurto),
      series: [
        { nome: 'Gratuidade', valores: d.gratuidades, cor: cor(0) },
        { nome: 'Integração', valores: d.integracoes, cor: cor(1) },
        { nome: 'Demais embarques', valores: d.embarques.map((v, i) => v - d.gratuidades[i] - d.integracoes[i]), cor: '#c9d3de' }
      ],
      empilhado: true
    };
  } else {
    mensal = {
      tipo: 'linhas',
      formato: 'percentual',
      rotulos: mensalLinhas.meses.map(mesCurto),
      series: sel.map((l, k) => {
        const d = mensalLinhas.linhas[l.id];
        return { nome: l.servico, valores: d ? d.embarques.map((v, i) => pct(d.gratuidades[i], v)) : [], cor: cor(k) };
      })
    };
  }

  // ---------------------------------------------------------------- quem embarca
  const usuarios = sel.length
    ? usuarioLinhas
      ? Object.entries(
          sel.reduce((acc, l) => {
            for (const [k, v] of Object.entries(usuarioLinhas.linhas[l.id] ?? {})) acc[k] = (acc[k] ?? 0) + v;
            return acc;
          }, {})
        )
      : []
    : Object.entries(usuarioRecente);
  const dadosUsuarios = usuarios.map(([rotulo, valor]) => ({ rotulo, valor }));

  // ---------------------------------------------------------------- pagamento
  const meios = Object.keys(pagamentoPorMes).sort(
    (a, b) => pagamentoPorMes[b].reduce((s, v) => s + v, 0) - pagamentoPorMes[a].reduce((s, v) => s + v, 0)
  );
  const meioRecente = meios.map(m => ({ rotulo: m, valor: produtos.filter(p => p.meio === m).reduce((s, p) => s + p.embarques, 0) }));
  const topProdutos = [...produtos].sort((a, b) => b.embarques - a.embarques).slice(0, 10);
  const modos = Object.keys(transacaoPorModo).sort(
    (a, b) => Object.values(transacaoPorModo[b]).reduce((s, v) => s + v, 0) - Object.values(transacaoPorModo[a]).reduce((s, v) => s + v, 0)
  );

  const alternar = id => setEscolhidas(e => (e.includes(id) ? e.filter(x => x !== id) : e.length < 8 ? [...e, id] : e));
  const tabelaSerie = (rotulos, series, formato = 'inteiro') => ({
    colunas: ['', ...series.map(s => s.nome)],
    linhas: rotulos.map((r, i) => [r, ...series.map(s => formatar(s.valores[i], formato))])
  });
  const linhasTabela = linhas.map(l => ({
    ...l,
    pGratuidade: pct(l.gratuidade, l.embarques),
    pIntegracao: pct(l.integracao, l.embarques)
  }));
  const totais = somaObj(linhas, ['embarques', 'gratuidade', 'integracao']);

  return (
    <div className="painel-embarques">
      <div className="painel-embarques__controles">
        <SeletorLinhas
          rotulo="Escolha uma ou mais linhas"
          opcoes={linhas.map(l => ({ valor: l.id, rotulo: l.servico, detalhe: `${l.descricao ?? ''} · ${l.modo}` }))}
          escolhidas={escolhidas}
          aoMudar={setEscolhidas}
        />
      </div>
      <p className="painel-embarques__recorte" aria-live="polite">
        Mostrando: <strong>{recorte}</strong>
        {!sel.length && (
          <>
            {' '}· gratuidade {formatar(pct(totais.gratuidade, totais.embarques), 'percentual')} e integração{' '}
            {formatar(pct(totais.integracao, totais.embarques), 'percentual')} dos embarques {periodo}
          </>
        )}
      </p>

      <CartaoR
        titulo={sel.length > 1 ? `Parte de gratuidades por mês · ${recorte}` : `Embarques por tipo de transação, por mês · ${recorte}`}
        descricao={`${periodoMensal}. Nos primeiros meses a parte de gratuidades sobe mês a mês, o que parece acompanhar a implantação gradual do Jaé: compare esse trecho com cuidado.`}
        tabela={mensal.rotulos ? tabelaSerie(mensal.rotulos, mensal.series, mensal.formato ?? 'inteiro') : undefined}
        universo={universos.mensal}
      >
        {mensal.tipo === 'carregando' && <p className="carregando">Carregando os meses de cada linha…</p>}
        {mensal.tipo === 'barras' && <Barras key={recorte} rotulos={mensal.rotulos} series={mensal.series} empilhado formato="compacto" rotulosTopo linhaGuia parciais={parciais} altura={300} />}
        {mensal.tipo === 'linhas' && <Linhas key={recorte} rotulos={mensal.rotulos} series={mensal.series} formato="percentual" />}
      </CartaoR>

      <div className="grade-graficos">
        <CartaoR
          titulo={`Quem embarca: tipo de usuário · ${recorte}`}
          descricao={`Como o Jaé classifica quem passou na catraca, ${periodo}.`}
          tabela={{ colunas: ['Tipo de usuário', 'Embarques'], linhas: dadosUsuarios.map(d => [d.rotulo, formatar(d.valor, 'inteiro')]) }}
          universo={universos.recente}
        >
          {sel.length && !usuarioLinhas ? <p className="carregando">Carregando…</p> : <Rosca key={`u${recorte}`} dados={dadosUsuarios} formato="compacto" rotuloTotal="embarques" maxFatias={7} />}
        </CartaoR>
        <CartaoR
          titulo="Como se paga: meio de pagamento"
          descricao={`Todas as linhas, ${periodo}.`}
          tabela={{ colunas: ['Meio de pagamento', 'Embarques'], linhas: meioRecente.map(d => [d.rotulo, formatar(d.valor, 'inteiro')]) }}
          universo={universos.recente}
        >
          <Rosca dados={meioRecente} formato="compacto" rotuloTotal="embarques" maxFatias={6} />
        </CartaoR>
      </div>

      <CartaoR
        titulo="Meio de pagamento mês a mês (parte de cada um)"
        descricao={`${periodoMensal}. Cada barra soma 100%: mostra o avanço de cada forma de pagar ao longo do tempo.`}
        tabela={tabelaSerie(rotMeses, meios.map(m => ({ nome: m, valores: pagamentoPorMes[m] })))}
        universo={universos.mensal}
      >
        <Barras rotulos={rotMeses} series={meios.map((m, k) => ({ nome: m, valores: pagamentoPorMes[m], cor: cor(k) }))} empilhado percentual altura={280} />
      </CartaoR>

      <div className="grade-graficos">
        <CartaoR
          titulo="Tipo de transação em cada modo (parte de cada um)"
          descricao={`Todas as linhas de cada modo, ${periodo}. Cada barra soma 100%.`}
          tabela={{ colunas: ['Modo', ...tiposTransacao], linhas: modos.map(m => [m, ...tiposTransacao.map(t => formatar(transacaoPorModo[m][t] ?? 0, 'inteiro'))]) }}
          universo={universos.recente}
        >
          <Barras horizontal rotulos={modos} series={tiposTransacao.map((t, k) => ({ nome: t, valores: modos.map(m => transacaoPorModo[m][t] ?? 0), cor: cor(k) }))} empilhado percentual rotuloValor={false} />
        </CartaoR>
        <CartaoR
          titulo="Os 10 produtos mais usados"
          descricao={`Produto do Jaé usado no embarque (vale-transporte, carteira, gratuidade etc.), ${periodo}.`}
          tabela={{ colunas: ['Produto', 'Meio', 'Embarques'], linhas: topProdutos.map(p => [p.produto, p.meio, formatar(p.embarques, 'inteiro')]) }}
          universo={universos.recente}
        >
          <Barras horizontal rotulos={topProdutos.map(p => `${p.produto} (${p.meio})`)} series={[{ nome: 'Embarques', valores: topProdutos.map(p => p.embarques) }]} formato="compacto" />
        </CartaoR>
      </div>

      <h2 id="linhas">Por linha</h2>
      <TabelaInterativa
        titulo={`Gratuidade e integração por linha ${periodo}`}
        linhas={linhasTabela}
        colunas={[
          { chave: 'servico', rotulo: 'Linha', tipo: 'texto' },
          { chave: 'descricao', rotulo: 'Descrição', tipo: 'texto' },
          { chave: 'modo', rotulo: 'Modo', tipo: 'texto' },
          { chave: 'consorcio', rotulo: 'Consórcio', tipo: 'texto' },
          { chave: 'embarques', rotulo: 'Embarques', tipo: 'numero', barra: true },
          { chave: 'gratuidade', rotulo: 'Gratuidades', tipo: 'numero' },
          { chave: 'pGratuidade', rotulo: '% gratuidade', tipo: 'numero', formato: 'percentual' },
          { chave: 'integracao', rotulo: 'Integrações', tipo: 'numero' },
          { chave: 'pIntegracao', rotulo: '% integração', tipo: 'numero', formato: 'percentual' }
        ]}
        filtros={[{ chave: 'modo', rotulo: 'Modo' }, { chave: 'consorcio', rotulo: 'Consórcio' }]}
        busca={{ chaves: ['servico', 'descricao', 'consorcio'], exemplo: 'Buscar linha ou descrição', rotulo: 'Buscar linha' }}
        ordemInicial={{ chave: 'embarques', dir: 'desc' }}
        aoEscolher={alternar}
        escolhidas={escolhidas}
        chaveLinha="id"
        universo={universos.recente}
      />
    </div>
  );
}

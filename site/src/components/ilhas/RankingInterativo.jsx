// Rankings interativos: escolha o índice (IQT ou uma das sete notas) e o consórcio; os piores e os
// melhores aparecem em barras que se reorganizam com animação. Clique num serviço para ver o perfil
// das sete notas (radar, contra a média de todos) e a nota trimestre a trimestre.
// Os números são os publicados pela SMTR; a regra do ranking (empates, N.A.) é a de lib/linhas.ts.
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { ranking } from '../../lib/linhas';
import Radar from '../graficos/Radar';
import Linhas from '../graficos/Linhas';
import { formatar } from '../graficos/comum';

const ALERTA = 0.8;
const MOLA = { type: 'spring', stiffness: 380, damping: 34 };

function Segmentos({ opcoes, valor, aoMudar, nome, rotulo }) {
  return (
    <div className="segmentos" role="radiogroup" aria-label={rotulo}>
      {opcoes.map(o => {
        const ativo = o.valor === valor;
        return (
          <button
            key={o.valor}
            type="button"
            role="radio"
            aria-checked={ativo}
            className="segmentos__opcao"
            onClick={() => aoMudar(o.valor)}
            title={o.dica}
          >
            {ativo && <motion.span layoutId={`segmento-${nome}`} className="segmentos__fundo" transition={MOLA} />}
            <span className="segmentos__texto">{o.rotulo}</span>
          </button>
        );
      })}
    </div>
  );
}

function Lista({ titulo, resultado, chave, selecionado, aoEscolher, lado, cascata }) {
  const { itens, empate } = resultado;
  // Cascata lenta só na abertura da página; ao trocar de filtro a lista se refaz rápido.
  const atraso = i => (cascata ? 0.1 + i * 0.045 : i * 0.012);
  return (
    <section className="ranking__lista">
      <h3 className="ranking__titulo">
        <span className={`ranking__marca ranking__marca--${lado}`} aria-hidden="true" />
        {titulo}
      </h3>
      {itens.length === 0 ? (
        <p className="nota-de-rodape">Sem dado no período.</p>
      ) : (
        <ol className="ranking__itens">
          {/* Entrada ao abrir a página: cada linha surge em cascata (sobe e desfoca → nítida), no
              estilo do Blur Text; com "reduzir movimento" no sistema, a lista aparece parada. */}
          <AnimatePresence mode="popLayout">
            {itens.map((s, i) => {
              const v = s.notas[chave];
              const baixa = chave === 'iqt' && v < ALERTA;
              return (
                <motion.li
                  key={s.servico}
                  layout
                  initial={{ opacity: 0, y: 14, filter: 'blur(6px)' }}
                  animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                  exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.12, delay: 0 } }}
                  transition={{ ...MOLA, delay: atraso(i), filter: { duration: 0.4, delay: atraso(i) } }}
                >
                  <button
                    type="button"
                    className="ranking__item"
                    aria-pressed={selecionado === s.servico}
                    onClick={() => aoEscolher(s.servico)}
                  >
                    <span className="ranking__pos">{i + 1}</span>
                    <span className="ranking__nome">
                      <strong>{s.servico}</strong>
                      <span>{s.consorcio ?? '—'} · {formatar(s.km, 'compacto')} km</span>
                    </span>
                    <span className="ranking__trilho" aria-hidden="true">
                      <motion.span
                        className={`ranking__barra${baixa ? ' ranking__barra--alerta' : ''}`}
                        initial={false}
                        animate={{ width: `${Math.max(2, Math.min(v, 1) * 100)}%` }}
                        transition={MOLA}
                      />
                    </span>
                    <span className={`ranking__valor${baixa ? ' nota--baixa' : ''}`}>
                      {baixa && <span aria-hidden="true">⚠ </span>}
                      {formatar(v, 'nota')}
                      {baixa && <span className="visualmente-oculto"> (abaixo de 0,80)</span>}
                    </span>
                  </button>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ol>
      )}
      {empate && (
        <p className="nota-de-rodape">
          {empate.quantidade} serviços empatam com nota {formatar(empate.valor, 'nota')}: aparecem os {empate.mostrados} de
          maior km planejada.
        </p>
      )}
    </section>
  );
}

export default function RankingInterativo({ servicos, historico, trimestres, medias, nomes, indicadores, trimestre }) {
  const [chave, setChave] = useState('iqt');
  const [consorcio, setConsorcio] = useState('');
  const [tamanho, setTamanho] = useState(10);
  const consorcios = useMemo(() => [...new Set(servicos.map(s => s.consorcio).filter(Boolean))].sort(), [servicos]);
  const lista = useMemo(() => (consorcio ? servicos.filter(s => s.consorcio === consorcio) : servicos), [servicos, consorcio]);
  // Cada quadro mostra no máximo `tamanho` linhas (10 ou 20). Em caso de empate na borda, entram os
  // de maior km planejada e o texto abaixo da lista informa quantos empataram.
  const piores = useMemo(() => ranking(lista, chave, 'piores', tamanho, tamanho), [lista, chave, tamanho]);
  const melhores = useMemo(() => ranking(lista, chave, 'melhores', tamanho, tamanho), [lista, chave, tamanho]);
  // Nenhum serviço vem selecionado ao abrir. Clicar de novo no mesmo serviço, no botão "Limpar
  // seleção" ou na tecla Esc tira a seleção.
  const [escolhido, setEscolhido] = useState(null);
  const atual = escolhido ? servicos.find(s => s.servico === escolhido) : null;
  const [cascata, setCascata] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setCascata(false), 2200);
    return () => clearTimeout(t);
  }, []);
  const alternar = servico => setEscolhido(anterior => (anterior === servico ? null : servico));
  useEffect(() => {
    if (!escolhido) return undefined;
    const aoTecla = e => e.key === 'Escape' && setEscolhido(null);
    window.addEventListener('keydown', aoTecla);
    return () => window.removeEventListener('keydown', aoTecla);
  }, [escolhido]);
  const opcoesIndice = [
    { valor: 'iqt', rotulo: 'IQT', dica: 'Índice de Qualidade de Transportes (nota geral)' },
    ...indicadores.map(c => ({ valor: c, rotulo: c.toUpperCase(), dica: nomes[c] }))
  ];

  return (
    <div className="ranking">
      <div className="ranking__controles">
        <LayoutGroup id="indice">
          <Segmentos nome="indice" rotulo="Índice" opcoes={opcoesIndice} valor={chave} aoMudar={setChave} />
        </LayoutGroup>
        <div className="ranking__controles-linha">
          <LayoutGroup id="consorcio">
            <Segmentos
              nome="consorcio"
              rotulo="Consórcio"
              opcoes={[{ valor: '', rotulo: 'Todos' }, ...consorcios.map(c => ({ valor: c, rotulo: c }))]}
              valor={consorcio}
              aoMudar={setConsorcio}
            />
          </LayoutGroup>
          <LayoutGroup id="tamanho">
            <Segmentos
              nome="tamanho"
              rotulo="Quantos"
              opcoes={[10, 20].map(n => ({ valor: n, rotulo: `${n} de cada` }))}
              valor={tamanho}
              aoMudar={setTamanho}
            />
          </LayoutGroup>
        </div>
        <p className="ranking__indice">
          <strong>{chave === 'iqt' ? 'IQT' : chave.toUpperCase()}</strong> ·{' '}
          {chave === 'iqt' ? 'Índice de Qualidade de Transportes (nota geral)' : nomes[chave]} · {trimestre}
          {consorcio ? ` · ${consorcio}` : ''} · média de todos os serviços: {formatar(medias[chave], 'nota')}
        </p>
      </div>

      <div className="ranking__corpo">
        <LayoutGroup id="listas">
          <Lista
            titulo={`${tamanho} piores`}
            resultado={piores}
            chave={chave}
            lado="piores"
            cascata={cascata}
            selecionado={atual?.servico}
            aoEscolher={alternar}
          />
          <Lista
            titulo={`${tamanho} melhores`}
            resultado={melhores}
            chave={chave}
            lado="melhores"
            cascata={cascata}
            selecionado={atual?.servico}
            aoEscolher={alternar}
          />
        </LayoutGroup>

        {!atual && (
          <aside className="ranking__detalhe ranking__detalhe--vazio">
            <p className="ranking__detalhe-rotulo">Serviço selecionado</p>
            <p>Clique num serviço das listas para ver as sete notas dele e a evolução trimestre a trimestre.</p>
          </aside>
        )}
        {atual && (
          <aside className="ranking__detalhe" aria-live="polite">
            <AnimatePresence mode="wait">
              <motion.div
                key={atual.servico}
                initial={{ opacity: 0, y: 8, filter: 'blur(4px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                exit={{ opacity: 0, y: -8, filter: 'blur(4px)' }}
                transition={{ duration: 0.3 }}
              >
                <div className="ranking__detalhe-cabeca">
                  <div>
                    <p className="ranking__detalhe-rotulo">Serviço selecionado</p>
                    <h3 className="ranking__detalhe-titulo">{atual.servico}</h3>
                  </div>
                  <button type="button" className="dados__botao" onClick={() => setEscolhido(null)} title="Tira a seleção (tecla Esc)">
                    Limpar seleção
                  </button>
                </div>
                <p className="ranking__detalhe-sub">
                  {atual.consorcio ?? 'consórcio não informado'} · {formatar(atual.km, 'inteiro')} km planejados ·
                  IQT{' '}
                  <strong className={atual.notas.iqt !== null && atual.notas.iqt < ALERTA ? 'nota--baixa' : ''}>
                    {atual.notas.iqt !== null && atual.notas.iqt < ALERTA ? '⚠ ' : ''}
                    {formatar(atual.notas.iqt, 'nota')}
                  </strong>
                </p>
                <Radar
                  eixos={indicadores.map(c => c.toUpperCase())}
                  nomesEixos={indicadores.map(c => nomes[c])}
                  series={[
                    { nome: atual.servico, valores: indicadores.map(c => atual.notas[c]) },
                    { nome: 'Média de todos', valores: indicadores.map(c => medias[c]), cor: '#9aa5b1' }
                  ]}
                />
                {historico[atual.servico] && (
                  <>
                    <p className="ranking__detalhe-rotulo">IQT a cada trimestre</p>
                    <Linhas
                      rotulos={trimestres}
                      series={[{ nome: 'IQT', valores: historico[atual.servico] }]}
                      formato="nota"
                      minimo={0}
                      maximo={1}
                      referencia={{ valor: ALERTA, rotulo: '0,80' }}
                      altura={200}
                    />
                  </>
                )}
                <p className="nota-de-rodape">Nota N.A. (não se aplica ao serviço) aparece no centro do radar.</p>
              </motion.div>
            </AnimatePresence>
          </aside>
        )}
      </div>
    </div>
  );
}

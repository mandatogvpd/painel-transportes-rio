// Rankings interativos: escolha o índice (IQT ou uma das sete notas) e o consórcio; os piores e os
// melhores aparecem em barras que se reorganizam com animação. Clique num serviço para ver o perfil
// das sete notas (radar, contra a média de todos) e a nota trimestre a trimestre.
// Os números são os publicados pela SMTR; a regra do ranking (empates, N.A.) é a de lib/linhas.ts.
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import { useMemo, useState } from 'react';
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

function Lista({ titulo, resultado, chave, selecionado, aoEscolher, lado }) {
  const { itens, empate } = resultado;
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
          <AnimatePresence initial={false} mode="popLayout">
            {itens.map((s, i) => {
              const v = s.notas[chave];
              const baixa = chave === 'iqt' && v < ALERTA;
              return (
                <motion.li
                  key={s.servico}
                  layout
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ ...MOLA, delay: i * 0.015 }}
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
  const piores = useMemo(() => ranking(lista, chave, 'piores', tamanho, tamanho * 2), [lista, chave, tamanho]);
  const melhores = useMemo(() => ranking(lista, chave, 'melhores', tamanho, tamanho * 2), [lista, chave, tamanho]);
  const [escolhido, setEscolhido] = useState(null);
  const atual = servicos.find(s => s.servico === (escolhido ?? piores.itens[0]?.servico));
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
            selecionado={atual?.servico}
            aoEscolher={setEscolhido}
          />
          <Lista
            titulo={`${tamanho} melhores`}
            resultado={melhores}
            chave={chave}
            lado="melhores"
            selecionado={atual?.servico}
            aoEscolher={setEscolhido}
          />
        </LayoutGroup>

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
                <p className="ranking__detalhe-rotulo">Serviço selecionado</p>
                <h3 className="ranking__detalhe-titulo">{atual.servico}</h3>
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

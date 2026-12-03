// Rankings da página inicial ("Como está a sua linha?") dentro do painel: os mesmos três (tempo entre
// ônibus, quilometragem cumprida e ar-condicionado) com a lista COMPLETA de linhas, não só as 10
// melhores e as 10 piores. Dá para escolher o ranking, o consórcio e quantas linhas ver (10 ou 20 de
// cada lado, ou todas), e a tabela de baixo traz exatamente as linhas filtradas, com "Baixar CSV".
// Os números vêm prontos do robô (pipeline/src/painel/landing.py): aqui só se filtra, ordena e formata.
// A posição é sempre a do ranking da cidade inteira (com empate: 1º, 2º, 2º, 4º), mesmo com consórcio.
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import PainelDados from '../graficos/PainelDados';
import Segmentos from './Segmentos';
import { numero, periodoBR, recortarRanking, valorDoRanking } from '../../lib/landing-comum.js';

const MOLA = { type: 'spring', stiffness: 380, damping: 34 };
const ORDEM = ['intervalo', 'cumprimento', 'ar'];
const ROTULOS = { intervalo: 'Tempo entre ônibus', cumprimento: 'Quilometragem cumprida', ar: 'Ar-condicionado' };
const MELHOR = { intervalo: 'Quanto menor, melhor', cumprimento: 'Quanto maior, melhor', ar: 'Quanto maior, melhor' };
const nomeDaLinha = l => [l[2], l[3]].filter(Boolean).join(' · ');

function Lista({ titulo, lado, itens, chave, largura, empate, aoVerTodas, cascata }) {
  const atraso = i => (cascata ? 0.08 + i * 0.04 : i * 0.01);
  return (
    <section className="ranking__lista" suppressHydrationWarning>
      <h3 className="ranking__titulo">
        {lado && <span className={`ranking__marca ranking__marca--${lado}`} aria-hidden="true" />}
        {titulo}
      </h3>
      {itens.length === 0 ? (
        <p className="nota-de-rodape">Nenhuma linha com dado suficiente neste recorte.</p>
      ) : (
        <ol className="ranking__itens">
          <AnimatePresence mode="popLayout" initial={cascata}>
            {itens.map((l, i) => (
              <motion.li
                key={l[1]}
                layout
                initial={{ opacity: 0, y: 14, filter: 'blur(6px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.12, delay: 0 } }}
                transition={{ ...MOLA, delay: atraso(i), filter: { duration: 0.4, delay: atraso(i) } }}
              >
                <a
                  className="ranking__item"
                  href={`/linha/${l[1]}/`}
                  title={nomeDaLinha(l) ? `Linha ${l[1]} · ${nomeDaLinha(l)}` : undefined}
                >
                  <span className="ranking__pos">{l[0]}º</span>
                  <span className="ranking__nome">
                    <strong>{l[1]}</strong>
                    <span>{nomeDaLinha(l)}</span>
                  </span>
                  <span className="ranking__trilho" aria-hidden="true">
                    <motion.span
                      className={`ranking__barra${lado === 'piores' ? ' ranking__barra--alerta' : ''}`}
                      initial={false}
                      animate={{ width: `${Math.max(2, largura(l[4]) * 100)}%` }}
                      transition={MOLA}
                    />
                  </span>
                  <span className="ranking__valor">{valorDoRanking(chave, l[4])}</span>
                </a>
              </motion.li>
            ))}
          </AnimatePresence>
        </ol>
      )}
      {empate && (
        <p className="nota-de-rodape">
          {numero(empate.quantidade)} linhas empatam com {valorDoRanking(chave, empate.valor)}; nem todas cabem na lista.{' '}
          <button type="button" className="ranking__ver-todas" onClick={aoVerTodas}>
            Ver todas as linhas
          </button>
          .
        </p>
      )}
    </section>
  );
}

export default function RankingsLinhas({ rankings, inicial = 'intervalo' }) {
  const chaves = ORDEM.filter(c => rankings[c]);
  const [chave, setChave] = useState(chaves.includes(inicial) ? inicial : chaves[0]);
  const [consorcio, setConsorcio] = useState('');
  const [quantos, setQuantos] = useState(10);
  // Vindo da página inicial (/rankings/?ranking=ar#ranking-linhas): abre já no ranking que a pessoa estava vendo.
  useEffect(() => {
    const pedido = new URLSearchParams(window.location.search).get('ranking');
    if (pedido && chaves.includes(pedido)) setChave(pedido);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const r = rankings[chave];
  const consorcios = useMemo(() => [...new Set(r.ordem.map(l => l[3]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [r]);
  // Se o consórcio escolhido não tem linhas neste ranking, volta para "Todos".
  const filtro = consorcios.includes(consorcio) ? consorcio : '';
  const ordem = useMemo(() => (filtro ? r.ordem.filter(l => l[3] === filtro) : r.ordem), [r, filtro]);
  const recorte = useMemo(() => (quantos === 0 ? null : recortarRanking(ordem, quantos)), [ordem, quantos]);
  // Barras: porcentagem até 100%; no intervalo, proporcional ao maior valor da lista inteira.
  const maior = useMemo(() => Math.max(...r.ordem.map(l => l[4]), 1e-9), [r]);
  const largura = v => (chave === 'intervalo' ? v / maior : Math.min(1, v));
  const periodo = r.periodo ? periodoBR(r.periodo) : 'em construção';

  const tabela = useMemo(
    () => ({
      colunas: ['Posição', 'Linha', 'Nome', 'Consórcio', 'Valor'],
      linhas: ordem.map(l => [`${l[0]}º`, l[1], l[2] ?? '—', l[3] ?? '—', valorDoRanking(chave, l[4])]),
      alinhar: ['esq', 'esq', 'esq', 'esq', 'dir'],
    }),
    [ordem, chave]
  );

  return (
    <div className="ranking">
      <div className="ranking__controles">
        <LayoutGroup id="ranking-linhas-tipo">
          <Segmentos
            nome="ranking-linhas-tipo"
            rotulo="Ranking das linhas"
            opcoes={chaves.map(c => ({ valor: c, rotulo: ROTULOS[c], dica: rankings[c].titulo }))}
            valor={chave}
            aoMudar={setChave}
          />
        </LayoutGroup>
        <div className="ranking__controles-linha">
          <LayoutGroup id="ranking-linhas-consorcio">
            <Segmentos
              nome="ranking-linhas-consorcio"
              rotulo="Consórcio das linhas"
              opcoes={[{ valor: '', rotulo: 'Todos' }, ...consorcios.map(c => ({ valor: c, rotulo: c }))]}
              valor={filtro}
              aoMudar={setConsorcio}
            />
          </LayoutGroup>
          <LayoutGroup id="ranking-linhas-quantos">
            <Segmentos
              nome="ranking-linhas-quantos"
              rotulo="Quantas linhas"
              opcoes={[
                { valor: 10, rotulo: '10 de cada' },
                { valor: 20, rotulo: '20 de cada' },
                { valor: 0, rotulo: 'Todas' },
              ]}
              valor={quantos}
              aoMudar={setQuantos}
            />
          </LayoutGroup>
        </div>
        <p className="ranking__indice">
          <strong>{r.titulo}</strong> · {MELHOR[chave]} · {r.criterio} Período: {periodo}. Para entrar: {r.amostra_minima}.{' '}
          {numero(r.linhas_ranqueadas)} linhas no ranking{filtro ? `, ${numero(ordem.length)} do consórcio ${filtro}` : ''}.
        </p>
      </div>

      <div className="ranking__corpo ranking__corpo--duas">
        <LayoutGroup id={`ranking-linhas-${chave}`}>
          {recorte === null ? (
            <Lista
              titulo={`Todas as ${numero(ordem.length)} linhas, da melhor para a pior`}
              itens={ordem}
              chave={chave}
              largura={largura}
              cascata={false}
            />
          ) : (
            <>
              <Lista
                titulo={recorte.unica ? `Todas as ${recorte.melhores.length} linhas` : `${recorte.melhores.length} melhores`}
                lado="melhores"
                itens={recorte.melhores}
                chave={chave}
                largura={largura}
                empate={recorte.empateMelhores}
                aoVerTodas={() => setQuantos(0)}
                cascata={false}
              />
              {recorte.piores.length > 0 && (
                <Lista
                  titulo={`${recorte.piores.length} piores`}
                  lado="piores"
                  itens={recorte.piores}
                  chave={chave}
                  largura={largura}
                  empate={recorte.empatePiores}
                  aoVerTodas={() => setQuantos(0)}
                  cascata={false}
                />
              )}
            </>
          )}
        </LayoutGroup>
      </div>

      <PainelDados titulo={`Ranking: ${r.titulo}${filtro ? ` (${filtro})` : ''}`} colunas={tabela.colunas} linhas={tabela.linhas} alinhar={tabela.alinhar} />
      <p className="nota-de-rodape">
        Linha sem dado ou sem a amostra mínima não entra. Linhas com o mesmo valor ficam na mesma posição (empate). A posição é a
        do ranking da cidade inteira. Como cada número é calculado: <a href="/como-calculamos/#rankings">Como calculamos</a>.
      </p>
    </div>
  );
}

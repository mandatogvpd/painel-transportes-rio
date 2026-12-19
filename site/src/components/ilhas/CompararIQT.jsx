// Comparar até 3 consórcios ou empresas (sociedades consorciadas).
// - IQT, nº de serviços e km planejada: números OFICIAIS da SMTR (por_consorcio.json e
//   por_sociedade.json), trimestre a trimestre, sem recálculo.
// - As sete notas (IA, IFPA, IMF, IR, ID, IAC, ISU) só existem por serviço. Para CONSÓRCIOS o painel
//   as agrega (média ponderada pela km, conferida contra o IQT oficial). Para EMPRESAS isso não é
//   possível sem adivinhar quais serviços são de quem: a SMTR não publica essa divisão. Por isso, para
//   empresas, a página mostra só os números oficiais e diz o motivo. Nenhum valor é estimado.
import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useState } from 'react';
import Barras from '../graficos/Barras';
import Radar from '../graficos/Radar';
import CartaoR from '../graficos/CartaoR';
import { cor, formatar } from '../graficos/comum';
import { trimestreCurto } from '../../lib/linhas';
import { Segmentos } from './PainelEmbarques';

const MAXIMO = 3;
const TIPOS = [
  { valor: 'consorcio', rotulo: 'Consórcios', um: 'consórcio', varios: 'consórcios' },
  { valor: 'empresa', rotulo: 'Empresas', um: 'empresa', varios: 'empresas' }
];

/** Escolhas iniciais: Internorte e Santa Cruz (consórcios); as duas empresas de maior nota. */
const inicial = (tabela, preferidos) => {
  const nomes = tabela.linhas.map(l => l.nome);
  const achados = preferidos.filter(n => nomes.includes(n));
  return (achados.length >= 2 ? achados : nomes.slice(0, 2)).slice(0, MAXIMO);
};

const semAcento = t => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const sinal = v => (v > 0 ? '▲ +' : v < 0 ? '▼ −' : '＝ ');

// `fonte`: nome da fonte para o universo dos cartões (src/lib/universo.ts). O período e o "dados até" saem dos
// trimestres da própria tabela.
export default function CompararIQT({ consorcios, empresas, perfis, indicadores, nomes, desvioMaximo, alerta = 0.8, fonte }) {
  const tabelas = { consorcio: consorcios, empresa: empresas };
  const [tipo, setTipo] = useState('consorcio');
  const [escolhas, setEscolhas] = useState({
    consorcio: inicial(consorcios, ['Internorte', 'Santa Cruz']),
    empresa: inicial(empresas, [])
  });
  const [busca, setBusca] = useState('');

  const tabela = tabelas[tipo];
  const selecionados = escolhas[tipo];
  const trimestres = tabela.trimestres;
  const ultimo = trimestres[trimestres.length - 1];
  const penultimo = trimestres[trimestres.length - 2];
  const [triPerfil, setTriPerfil] = useState(Object.keys(perfis).sort().pop());
  const { um, varios } = TIPOS.find(t => t.valor === tipo);

  const alternar = nome =>
    setEscolhas(e => {
      const atual = e[tipo];
      const novo = atual.includes(nome) ? atual.filter(n => n !== nome) : atual.length < MAXIMO ? [...atual, nome] : atual;
      return { ...e, [tipo]: novo };
    });
  const limpar = () => setEscolhas(e => ({ ...e, [tipo]: [] }));

  const linhas = useMemo(() => {
    const termo = semAcento(busca.trim());
    return tabela.linhas.filter(l => termo === '' || semAcento(l.nome).includes(termo));
  }, [tabela, busca]);

  const dados = selecionados.map(nome => tabela.linhas.find(l => l.nome === nome)).filter(Boolean);
  const cheio = selecionados.length >= MAXIMO;

  // Posição por IQT oficial entre todos do mesmo tipo, no último trimestre (empate: mesma posição).
  const posicao = nome => {
    const notas = tabela.linhas.map(l => l.porTrimestre[ultimo]?.iqt).filter(v => v !== undefined);
    const minha = tabela.linhas.find(l => l.nome === nome)?.porTrimestre[ultimo]?.iqt;
    return minha === undefined ? null : { lugar: notas.filter(v => v > minha).length + 1, de: notas.length };
  };

  // ---- as sete notas (só consórcios; calculadas pelo painel)
  const perfilDoTri = perfis[triPerfil];
  const perfisEscolhidos =
    tipo === 'consorcio' && perfilDoTri
      ? dados.map(l => perfilDoTri.consorcios.find(p => p.nome === l.nome)).filter(Boolean)
      : [];
  const siglas = indicadores.map(i => i.toUpperCase());
  const maiorDiferenca = useMemo(() => {
    if (perfisEscolhidos.length < 2) return null;
    let melhor = null;
    indicadores.forEach(i => {
      const v = perfisEscolhidos.map(p => ({ nome: p.nome, v: p.notas[i] })).filter(x => x.v !== null);
      if (v.length < 2) return;
      v.sort((a, b) => b.v - a.v);
      const d = v[0].v - v[v.length - 1].v;
      if (!melhor || d > melhor.d) melhor = { i, d, alto: v[0], baixo: v[v.length - 1] };
    });
    return melhor;
  }, [perfisEscolhidos, indicadores]);

  return (
    <div className="comparar">
      <div className="comparar__controles">
        <div className="seletor">
          <span className="seletor__rotulo">Comparar</span>
          <Segmentos
            nome="comparar-tipo"
            rotulo="Tipo de comparação"
            opcoes={TIPOS}
            valor={tipo}
            aoMudar={t => {
              setTipo(t);
              setBusca('');
            }}
          />
        </div>
        <div className="comparar__estado" aria-live="polite">
          <strong>{selecionados.length}</strong> de {MAXIMO} escolhidos
          {selecionados.length > 0 && (
            <button type="button" className="dados__botao" onClick={limpar} title={`Tira todos os ${varios} escolhidos`}>
              Limpar seleção
            </button>
          )}
        </div>
      </div>

      {tabela.linhas.length > 8 && (
        <div className="comparar__busca">
          <label htmlFor="comparar-busca">Buscar {um}</label>
          <input id="comparar-busca" type="search" value={busca} onChange={e => setBusca(e.target.value)} placeholder="Ex.: Jabour" autoComplete="off" />
        </div>
      )}

      <div className="comparar__chips" role="group" aria-label={`Escolha até ${MAXIMO} ${varios}`}>
        {linhas.map(l => {
          const ligado = selecionados.includes(l.nome);
          const k = selecionados.indexOf(l.nome);
          const nota = l.porTrimestre[ultimo]?.iqt;
          return (
            <button
              key={l.nome}
              type="button"
              className="comparar__chip"
              aria-pressed={ligado}
              disabled={!ligado && cheio}
              onClick={() => alternar(l.nome)}
              title={!ligado && cheio ? `Máximo de ${MAXIMO}: tire um para escolher outro` : undefined}
            >
              {ligado && <i style={{ background: cor(k) }} aria-hidden="true" />}
              {l.nome}
              <span className="comparar__chip-nota">{nota === undefined ? '—' : formatar(nota, 'nota')}</span>
            </button>
          );
        })}
        {linhas.length === 0 && <p className="nota-de-rodape">Nenhum resultado para “{busca}”.</p>}
      </div>

      {dados.length === 0 ? (
        <p className="comparar__vazio">Escolha pelo menos um {um} acima para ver a comparação.</p>
      ) : (
        <>
          <ul className="comparar__cartoes">
            <AnimatePresence initial={false}>
              {dados.map((l, k) => {
                const atual = l.porTrimestre[ultimo];
                const antes = penultimo ? l.porTrimestre[penultimo] : null;
                const var_ = atual && antes ? Math.round((atual.iqt - antes.iqt) * 100) / 100 : null;
                const pos = posicao(l.nome);
                const perfil = tipo === 'consorcio' ? perfis[ultimo]?.consorcios.find(p => p.nome === l.nome) : null;
                return (
                  <motion.li
                    key={l.nome}
                    className="comparar__cartao"
                    initial={{ opacity: 0, y: 12, filter: 'blur(4px)' }}
                    animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    transition={{ type: 'spring', stiffness: 380, damping: 34 }}
                  >
                    <span className="comparar__nome">
                      <i style={{ background: cor(k) }} aria-hidden="true" />
                      {l.nome}
                    </span>
                    <strong className={atual && atual.iqt < alerta ? 'nota--baixa' : ''}>
                      {atual ? `${atual.iqt < alerta ? '⚠ ' : ''}${formatar(atual.iqt, 'nota')}` : '—'}
                    </strong>
                    <span className="comparar__sub">
                      IQT oficial em {trimestreCurto(ultimo)}
                      {var_ !== null && ` · ${sinal(var_)}${formatar(Math.abs(var_), 'nota')} vs. ${trimestreCurto(penultimo)}`}
                    </span>
                    <span className="comparar__sub">
                      {atual ? `${formatar(atual.servicos, 'inteiro')} serviços · ${formatar(atual.km, 'decimal')} mi km planejados` : 'sem nota neste trimestre'}
                    </span>
                    {pos && (
                      <span className="comparar__sub">
                        {pos.lugar}º de {pos.de} {tipo === 'empresa' ? 'empresas' : 'consórcios'} na nota
                      </span>
                    )}
                    {perfil && perfil.comIqt > 0 && (
                      <span className="comparar__sub">
                        {perfil.abaixo} de {perfil.comIqt} serviços abaixo de {formatar(alerta, 'nota')} ({formatar(perfil.abaixo / perfil.comIqt, 'percentual')})
                      </span>
                    )}
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ul>

          <CartaoR
            titulo={`IQT de cada ${um}, trimestre a trimestre`}
            descricao={`Nota oficial publicada pela SMTR. A linha tracejada marca ${formatar(alerta, 'nota')}.`}
            tabela={{
              colunas: [um === 'empresa' ? 'Empresa' : 'Consórcio', ...trimestres.map(trimestreCurto)],
              linhas: dados.map(l => [l.nome, ...trimestres.map(t => (l.porTrimestre[t] ? formatar(l.porTrimestre[t].iqt, 'nota') : '—'))])
            }}
            universo={{
              periodo: trimestres.length > 1 ? `${trimestreCurto(trimestres[0])} a ${trimestreCurto(trimestres[trimestres.length - 1])}` : trimestres.length ? trimestreCurto(trimestres[0]) : undefined,
              dadosAte: trimestres.length ? trimestreCurto(trimestres[trimestres.length - 1]) : undefined,
              fonte,
              conta: um === 'empresa' ? 'empresa (nota publicada pela SMTR)' : 'consórcio (nota publicada pela SMTR)'
            }}
          >
            <Barras
              key={`${tipo}-${selecionados.join('|')}`}
              rotulos={trimestres.map(trimestreCurto)}
              series={dados.map((l, k) => ({ nome: l.nome, cor: cor(k), valores: trimestres.map(t => l.porTrimestre[t]?.iqt ?? null) }))}
              formato="nota"
              referencia={{ valor: alerta, rotulo: formatar(alerta, 'nota') }}
              rotulosTopo
              altura={300}
            />
          </CartaoR>

          {tipo === 'empresa' && (
            <p className="comparar__aviso">
              <strong>Por que não há as sete notas (IA, IFPA, IMF…) por empresa?</strong> A SMTR publica essas notas só por serviço e,
              por empresa, só o IQT geral. O relatório não informa quais serviços pertencem a cada empresa, e o cadastro de operadoras
              mostra quem opera hoje (e muitos serviços têm mais de uma empresa). Ligar uma coisa à outra seria estimativa, e o painel
              não estima: a conta só reproduziria a nota oficial em poucas empresas. Para ver as sete notas, compare <em>consórcios</em>.
            </p>
          )}

          {tipo === 'consorcio' && perfilDoTri && perfisEscolhidos.length > 0 && (
            <>
              <div className="comparar__controles">
                <div className="seletor">
                  <span className="seletor__rotulo">Trimestre das sete notas</span>
                  <Segmentos
                    nome="comparar-tri"
                    rotulo="Trimestre das sete notas"
                    opcoes={Object.keys(perfis)
                      .sort()
                      .map(t => ({ valor: t, rotulo: trimestreCurto(t) }))}
                    valor={triPerfil}
                    aoMudar={setTriPerfil}
                  />
                </div>
              </div>
              {maiorDiferenca && (
                <p className="comparar__destaque">
                  Maior diferença em {trimestreCurto(triPerfil)}: <strong>{maiorDiferenca.i.toUpperCase()}</strong> ({nomes[maiorDiferenca.i]}),
                  com {formatar(maiorDiferenca.d, 'nota')} ponto{maiorDiferenca.d === 1 ? '' : 's'} entre {maiorDiferenca.alto.nome} ({formatar(maiorDiferenca.alto.v, 'nota')}) e{' '}
                  {maiorDiferenca.baixo.nome} ({formatar(maiorDiferenca.baixo.v, 'nota')}).
                </p>
              )}
              <div className="grade-graficos">
                <CartaoR
                  titulo={`As sete notas em ${trimestreCurto(triPerfil)}`}
                  descricao="Quanto mais perto da borda, melhor a nota. A linha cinza é a média de todos os consórcios. Passe o mouse num eixo para ler os valores."
                  tabela={{
                    colunas: ['Indicador', ...perfisEscolhidos.map(p => p.nome), 'Todos os consórcios'],
                    linhas: indicadores.map(i => [
                      `${i.toUpperCase()} · ${nomes[i]}`,
                      ...perfisEscolhidos.map(p => formatar(p.notas[i], 'nota')),
                      formatar(perfilDoTri.geral.notas[i], 'nota')
                    ])
                  }}
                  universo={{
                    periodo: trimestreCurto(triPerfil),
                    dadosAte: trimestres.length ? trimestreCurto(trimestres[trimestres.length - 1]) : undefined,
                    fonte,
                    conta: 'média das notas dos serviços do consórcio, ponderada pela km'
                  }}
                >
                  <Radar
                    key={`${triPerfil}-${selecionados.join('|')}`}
                    eixos={siglas}
                    nomesEixos={indicadores.map(i => nomes[i])}
                    series={[
                      ...perfisEscolhidos.map(p => ({ nome: p.nome, valores: indicadores.map(i => p.notas[i]), cor: cor(dados.findIndex(d => d.nome === p.nome)) })),
                      { nome: 'Todos os consórcios', valores: indicadores.map(i => perfilDoTri.geral.notas[i]), cor: '#9aa5b1' }
                    ]}
                  />
                </CartaoR>
                <CartaoR
                  titulo={`Nota em cada indicador, em ${trimestreCurto(triPerfil)}`}
                  descricao="Mesmos números do radar, lado a lado."
                  tabela={{
                    colunas: ['Indicador', ...perfisEscolhidos.map(p => p.nome)],
                    linhas: indicadores.map(i => [`${i.toUpperCase()} · ${nomes[i]}`, ...perfisEscolhidos.map(p => formatar(p.notas[i], 'nota'))])
                  }}
                  universo={{
                    periodo: trimestreCurto(triPerfil),
                    dadosAte: trimestres.length ? trimestreCurto(trimestres[trimestres.length - 1]) : undefined,
                    fonte,
                    conta: 'média das notas dos serviços do consórcio, ponderada pela km'
                  }}
                >
                  <Barras
                    key={`ind-${triPerfil}-${selecionados.join('|')}`}
                    rotulos={siglas}
                    series={perfisEscolhidos.map(p => ({ nome: p.nome, cor: cor(dados.findIndex(d => d.nome === p.nome)), valores: indicadores.map(i => p.notas[i]) }))}
                    formato="nota"
                    rotulosTopo
                    altura={300}
                  />
                </CartaoR>
              </div>
              <p className="nota-de-rodape">
                <strong>De onde vêm as sete notas:</strong> a SMTR publica cada nota só por serviço. Aqui, cada nota do consórcio é a média
                das notas dos seus serviços, ponderada pela quilometragem planejada (o mesmo critério da nota oficial por consórcio; serviços
                com N.A. naquele indicador ficam de fora dele). É um cálculo do painel, não um número publicado. Conferência: o IQT calculado
                assim difere do oficial em no máximo {desvioMaximo.toLocaleString('pt-BR', { minimumFractionDigits: 3, maximumFractionDigits: 3 })} (arredondamento), com a mesma quantidade de serviços.
              </p>
            </>
          )}
        </>
      )}
    </div>
  );
}

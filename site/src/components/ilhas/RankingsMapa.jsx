// Rankings dentro do painel flutuante do mapa ao vivo: a pessoa vê quem está melhor e pior sem sair do mapa
// (tocar numa linha a seleciona e foca no mapa; quem decide o que fazer é o pai, por `onAbrirLinha`).
// Duas abas:
//  - Qualidade (IQT): as 10 piores ou melhores notas oficiais da Prefeitura (último trimestre publicado);
//  - Ranking de espera: o intervalo entre ônibus registrado pelo GPS no pico da manhã, comparado ao programado
//    ("Mais espera" ou "Mais regulares").
// Todo número vem de /dados/landing/linhas.json (robô, ver docs/METODOLOGIA-LANDING.md); a escolha, a ordem e
// o texto saem de src/lib/mapa-rankings.js (testado). Nada é estimado: sem dado, a tela diz "sem dado no período".
// Props: onVoltar (volta ao painel do mapa), onAbrirLinha(codigo), coresLinhas (código → "rrggbb", GTFS) e vivo
// (retrato ao vivo, opcional: só para mostrar "N ônibus agora" na linha).
import { Fragment, useEffect, useId, useMemo, useRef, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Alert02Icon, ArrowDown01Icon, InformationCircleIcon, ArrowLeft01Icon, ArrowUp01Icon, ArrowUpRight01Icon, MinusSignIcon } from '@hugeicons/core-free-icons';
import { corDaLinha, estiloDoDistintivo, rotuloDoVeiculo } from '../../lib/mapa-pilula.js';
import { numero } from '../../lib/landing-comum.js';
import { nivelDoIqt } from '../../lib/mapa-iqt.js';
import {
  NOTA_DE_ALERTA,
  ORDENS_ESPERA,
  apoioDoItem,
  fonteDaQualidade,
  montarRankingEspera,
  montarRankingQualidade,
  veiculosPorLinha
} from '../../lib/mapa-rankings.js';
import '../../styles/mapa-rankings.css';

const Icone = ({ icone, tamanho = 16, forca = 1.8 }) => <HugeiconsIcon icon={icone} size={tamanho} strokeWidth={forca} aria-hidden="true" />;

const ABAS = [
  { id: 'qualidade', rotulo: 'Qualidade (IQT)' },
  { id: 'espera', rotulo: 'Ranking de espera' }
];
const LADOS = [
  { valor: 'piores', rotulo: 'Piores' },
  { valor: 'melhores', rotulo: 'Melhores' }
];
const ORDENS = Object.entries(ORDENS_ESPERA).map(([valor, o]) => ({ valor, rotulo: o.rotulo }));

// --- dados ----------------------------------------------------------------------------------------------

let promessa = null;

/** Baixa linhas.json uma vez (o navegador também guarda o arquivo); em caso de erro, a próxima abertura tenta de novo. */
function carregarLinhas() {
  promessa ??= fetch('/dados/landing/linhas.json', { headers: { Accept: 'application/json' } })
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(d => {
      if (!d || typeof d.linhas !== 'object') throw new Error('formato inesperado');
      return d;
    })
    .catch(erro => {
      promessa = null;
      throw erro;
    });
  return promessa;
}

// --- peças -----------------------------------------------------------------------------------------------

/** Alternância de dois botões (Piores | Melhores, Mais espera | Mais regulares). */
function Alternancia({ rotulo, opcoes, valor, aoMudar }) {
  return (
    <div className="mvr-alternancia" role="group" aria-label={rotulo}>
      {opcoes.map(o => (
        <button key={o.valor} type="button" aria-pressed={valor === o.valor} onClick={() => aoMudar(o.valor)}>
          {o.rotulo}
        </button>
      ))}
    </div>
  );
}

/** Uma linha do ranking: posição, pílula na cor oficial, nome, apoio, valor e (na espera) os minutos por sentido. */
function Item({ posicao, codigo, nome, apoio, cores, aoAbrir, valor, detalhes, atual = false }) {
  const cor = corDaLinha(codigo, 'onibus', cores);
  return (
    <li value={posicao}>
      <button type="button" className={atual ? 'mvr-item mvr-item--atual' : 'mvr-item'} aria-current={atual ? 'true' : undefined} onClick={() => aoAbrir?.(codigo)}>
        <span className="mvr-item__pos" aria-hidden="true">{posicao}</span>
        {atual && <span className="mvr-item__sua">Sua linha</span>}
        <span className="mvr-pilula" style={estiloDoDistintivo(cor)}>
          <span className="mvr-oculto">Linha </span>
          {rotuloDoVeiculo(codigo, 'onibus')}
        </span>
        <span className="mvr-item__nome">{nome ?? `Linha ${codigo}`}</span>
        {apoio && <span className="mvr-item__apoio">{apoio}</span>}
        {valor}
        {detalhes}
      </button>
    </li>
  );
}

/** Nota do IQT: número grande e, abaixo, "nota" ou o aviso (ícone + texto) quando fica abaixo de 0,80. */
function ValorNota({ item }) {
  return (
    <span className="mvr-valor" data-alerta={item.abaixoDoAlerta ? 'sim' : undefined}>
      <strong className="mvr-valor__numero mv-iqt" data-nivel={nivelDoIqt(item.nota)?.nivel}>{item.notaTexto}</strong>
      <small>
        {item.abaixoDoAlerta ? (
          <>
            <Icone icone={Alert02Icon} tamanho={13} forca={2} /> abaixo de {numero(NOTA_DE_ALERTA, 2)}
          </>
        ) : (
          nivelDoIqt(item.nota)?.texto.toLowerCase() ?? 'nota'
        )}
      </small>
    </span>
  );
}

const ICONE_DA_DIFERENCA = { mais: ArrowUp01Icon, menos: ArrowDown01Icon, igual: MinusSignIcon };

/** Notas e critérios, recolhidos por padrão (a tela fica só com a lista). */
function ComoFunciona({ children }) {
  return (
    <details className="mvr-info">
      <summary>
        <Icone icone={InformationCircleIcon} tamanho={15} /> Como funciona
      </summary>
      <div className="mvr-info__corpo">{children}</div>
    </details>
  );
}

/** Diferença da espera: "+156%" com seta e texto ("mais espera"). Vermelho só quando passa de 25%, e sempre com o ícone e o texto. */
function ValorEspera({ item }) {
  const d = item.diferenca;
  return (
    <span className="mvr-valor" data-alerta={d.ruim ? 'sim' : undefined}>
      <strong className="mvr-valor__numero" data-grad="" style={{ '--t': item.gradiente }}>{d.texto}</strong>
      <small>
        {ICONE_DA_DIFERENCA[d.tipo] && <Icone icone={ICONE_DA_DIFERENCA[d.tipo]} tamanho={13} forca={2} />} {d.rotuloCurto}
        <span className="mvr-oculto"> ({d.rotulo})</span>
      </small>
    </span>
  );
}

/**
 * Os dois números de cada sentido, em minutos: o registrado e o programado. Na tela, uma grade curta com o cabeçalho
 * uma vez só (cabe em 260 px); para o leitor de tela, as frases inteiras ("Ida: passa a cada 30,5 min, previsto 15 min").
 */
function Sentidos({ sentidos }) {
  return (
    <span className="mvr-sentidos">
      <span className="mvr-oculto">{sentidos.map(s => `${s.rotulo}: passa a cada ${s.registrado}, previsto ${s.planejado}. `).join('')}</span>
      <span className="mvr-sentidos__grade" aria-hidden="true">
        <span />
        <span className="mvr-sentidos__cab">Passa a cada</span>
        <span className="mvr-sentidos__cab">Previsto</span>
        {sentidos.map(s => (
          <Fragment key={s.chave}>
            <b>{s.rotulo}</b>
            <strong>{s.registrado}</strong>
            <span>{s.planejado}</span>
          </Fragment>
        ))}
      </span>
    </span>
  );
}

function Lista({ itens, vazio, renderizar }) {
  if (itens.length === 0) return <p className="mvr-vazio">{vazio}</p>;
  return <ol className="mvr-lista">{itens.map(renderizar)}</ol>;
}

/**
 * "11ª linha" (Rodada B, 18/12/2026): a linha aberta no mapa, quando não está entre as 10, aparece numa linha à parte com a posição
 * real ("⋯ 87º"); sem a amostra mínima, só o aviso (nunca uma posição inventada).
 */
function SuaLinha({ sua, total, renderizar, semPosicao }) {
  if (!sua) return null;
  if (sua.semPosicao) return <p className="mvr-sua mvr-sua--fora">{semPosicao(sua.codigo)}</p>;
  return (
    <div className="mvr-sua">
      <p className="mvr-sua__sep" aria-hidden="true">⋯</p>
      <p className="mvr-oculto">Sua linha, fora das 10 primeiras: {sua.posicao}ª de {total}.</p>
      <ol className="mvr-lista">{renderizar({ ...sua, posicao: `${sua.posicao}º` })}</ol>
    </div>
  );
}

// --- abas ------------------------------------------------------------------------------------------------

function PainelQualidade({ dados, lado, aoMudarLado, incluirPoucos, aoMudarPoucos, ...resto }) {
  const r = useMemo(
    () => montarRankingQualidade(dados, { lado, soComDadosSuficientes: !incluirPoucos, linhaAtual: resto.linhaAtual }),
    [dados, lado, incluirPoucos, resto.linhaAtual],
  );
  const { empate } = r;
  const renderizar = i => (
    <Item
      key={i.codigo}
      posicao={i.posicao}
      codigo={i.codigo}
      nome={i.nome}
      apoio={apoioDoItem(i.consorcio, resto.porLinha.get(i.codigo))}
      cores={resto.cores}
      aoAbrir={resto.aoAbrir}
      valor={<ValorNota item={i} />}
      atual={i.atual}
    />
  );
  return (
    <>
      <Alternancia rotulo="Quais notas mostrar" opcoes={LADOS} valor={lado} aoMudar={aoMudarLado} />
      <div className="mvr-bloco" key={`q-${lado}-${incluirPoucos}`}>
        <p className="mvr-resumo">{r.itens.length > 0 ? `As ${r.itens.length} ${lado === 'piores' ? 'piores' : 'melhores'} notas (IQT):` : ''}</p>
        <Lista
          itens={r.itens}
          vazio="Sem dado no período: nenhuma linha com nota oficial."
          renderizar={renderizar}
        />
        <SuaLinha
          sua={r.suaLinha}
          total={r.total}
          renderizar={i => renderizar({ ...i, atual: true })}
          semPosicao={c => `A linha ${c} não entra neste ranking: sem nota oficial ou com menos de ${r.diasMinimos} dias de dado nas últimas 4 semanas.`}
        />
      </div>
      <label className="mvr-filtro">
        <input type="checkbox" checked={incluirPoucos} onChange={e => aoMudarPoucos(e.target.checked)} />
        <span>Incluir linhas com poucos dados</span>
      </label>
      <ComoFunciona>
        <p>{fonteDaQualidade(r.trimestre)}</p>
        <p>
          Entre {numero(r.total)} linhas.{' '}
          {incluirPoucos
            ? `Mostrando também linhas com menos de ${r.diasMinimos} dias de dado nas últimas 4 semanas: a nota é a oficial, mas a linha pode ter rodado pouco.`
            : `Entram só linhas com pelo menos ${r.diasMinimos} dias de dado nas últimas 4 semanas, como nos rankings da página inicial.${
                r.deixadasDeFora > 0 ? ` ${numero(r.deixadasDeFora)} linhas com nota ficaram de fora.` : ''
              }`}
        </p>
        {empate && (
          <p>
            {numero(empate.quantidade)} linhas têm a nota {empate.valorTexto}: aparecem as {numero(empate.mostradas)} de maior quilometragem planejada.
          </p>
        )}
      </ComoFunciona>
    </>
  );
}

function PainelEspera({ dados, ordem, aoMudarOrdem, ...resto }) {
  const r = useMemo(() => montarRankingEspera(dados, { ordem, linhaAtual: resto.linhaAtual }), [dados, ordem, resto.linhaAtual]);
  const quantas = r.itens.length;
  const renderizar = i => (
    <Item
      key={i.codigo}
      posicao={i.posicao}
      codigo={i.codigo}
      nome={i.nome}
      apoio={apoioDoItem(i.consorcio, resto.porLinha.get(i.codigo))}
      cores={resto.cores}
      aoAbrir={resto.aoAbrir}
      valor={<ValorEspera item={i} />}
      detalhes={<Sentidos sentidos={i.sentidos} />}
      atual={i.atual}
    />
  );
  return (
    <>
      <Alternancia rotulo="Como ordenar" opcoes={ORDENS} valor={ordem} aoMudar={aoMudarOrdem} />
      <p className="mvr-rotulo">Espera média (manhã)</p>
      <div className="mvr-bloco" key={`e-${ordem}`}>
        <p className="mvr-resumo">
          {quantas > 0
            ? ordem === 'mais-espera'
              ? `As ${quantas} linhas com mais espera que o programado:`
              : `As ${quantas} linhas mais regulares (menor desvio do programado):`
            : ''}
        </p>
        <Lista
          itens={r.itens}
          vazio="Sem dado no período: nenhuma linha tem a amostra mínima de intervalos."
          renderizar={renderizar}
        />
        <SuaLinha
          sua={r.suaLinha}
          total={r.total}
          renderizar={i => renderizar({ ...i, atual: true })}
          semPosicao={c => `A linha ${c} não entra neste ranking: não tem a amostra mínima de intervalos no período.`}
        />
      </div>
      <ComoFunciona>
        <p>
          Tempo entre um ônibus e o seguinte, registrado pelo GPS, comparado ao programado.
          {r.horario && r.periodoTexto ? ` Dias úteis, saídas das ${r.horario}, ${r.periodoTexto}.` : ''}
        </p>
        {ordem === 'mais-regulares' && (
          <p>Mais regulares: menor desvio médio entre o intervalo registrado e o programado, somando os sentidos para cima e para baixo (ida com menos espera e volta com mais não se anulam).</p>
        )}
        {quantas > 0 && (
          <p>
            Medido na saída do ônibus: no meio do caminho, a espera pode ser diferente. Entram só linhas com pelo menos {numero(r.intervalosMinimos)} intervalos
            por sentido e programadas com até {numero(r.planejadoMaximoMin)} minutos entre ônibus. Entre {numero(r.total)} linhas com dado.
            {r.semDado > 0 ? ` ${numero(r.semDado)} linhas ficam sem dado no período.` : ''}
          </p>
        )}
      </ComoFunciona>
    </>
  );
}

// --- componente ------------------------------------------------------------------------------------------

export default function RankingsMapa({ onVoltar, onAbrirLinha, coresLinhas = null, vivo = null, linhaAtual = null }) {
  const [situacao, setSituacao] = useState('carregando'); // carregando | erro | pronto
  const [dados, setDados] = useState(null);
  const [aba, setAba] = useState('qualidade');
  const [lado, setLado] = useState('piores');
  const [incluirPoucos, setIncluirPoucos] = useState(false);
  const [ordem, setOrdem] = useState('mais-espera');
  const [tentativa, setTentativa] = useState(0);
  const botoes = useRef([]);
  const id = useId();

  useEffect(() => {
    let vivoAinda = true;
    setSituacao('carregando');
    carregarLinhas()
      .then(d => {
        if (!vivoAinda) return;
        setDados(d);
        setSituacao('pronto');
      })
      .catch(() => vivoAinda && setSituacao('erro'));
    return () => {
      vivoAinda = false;
    };
  }, [tentativa]);

  const porLinha = useMemo(() => veiculosPorLinha(vivo), [vivo]);

  const aoTeclarNaAba = (e, i) => {
    const destino = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: ABAS.length - 1 }[e.key];
    if (destino === undefined) return;
    e.preventDefault();
    const novo = (destino + ABAS.length) % ABAS.length;
    setAba(ABAS[novo].id);
    botoes.current[novo]?.focus();
  };

  const comum = { dados, porLinha, cores: coresLinhas, aoAbrir: onAbrirLinha, linhaAtual };

  return (
    <section className="mvr" aria-labelledby={`${id}-titulo`}>
      <div className="mvr-topo">
        <button type="button" className="mv-voltar" onClick={onVoltar} aria-label="Voltar ao Menu">
          <Icone icone={ArrowLeft01Icon} tamanho={20} forca={1.8} />
        </button>
        <h2 className="mvr-titulo" id={`${id}-titulo`}>
          Rankings
        </h2>
      </div>

      <div className="mvr-abas" role="tablist" aria-label="Tipo de ranking">
        {ABAS.map((a, i) => (
          <button
            key={a.id}
            ref={el => (botoes.current[i] = el)}
            type="button"
            role="tab"
            id={`${id}-aba-${a.id}`}
            aria-selected={aba === a.id}
            aria-controls={`${id}-painel-${a.id}`}
            tabIndex={aba === a.id ? 0 : -1}
            onClick={() => setAba(a.id)}
            onKeyDown={e => aoTeclarNaAba(e, i)}
          >
            {a.rotulo}
          </button>
        ))}
      </div>

      {ABAS.map(a => (
        <div key={a.id} className="mvr-painel" role="tabpanel" id={`${id}-painel-${a.id}`} aria-labelledby={`${id}-aba-${a.id}`} hidden={aba !== a.id}>
          {aba === a.id && situacao === 'carregando' && (
            <p className="mvr-estado" role="status">
              Carregando os rankings…
            </p>
          )}
          {aba === a.id && situacao === 'erro' && (
            <div className="mvr-estado mvr-estado--erro" role="alert">
              <p>Não foi possível carregar os rankings agora.</p>
              <button type="button" className="mvr-botao" onClick={() => setTentativa(t => t + 1)}>
                Tentar de novo
              </button>
            </div>
          )}
          {aba === a.id && situacao === 'pronto' && (a.id === 'qualidade' ? (
            <PainelQualidade {...comum} lado={lado} aoMudarLado={setLado} incluirPoucos={incluirPoucos} aoMudarPoucos={setIncluirPoucos} />
          ) : (
            <PainelEspera {...comum} ordem={ordem} aoMudarOrdem={setOrdem} />
          ))}
        </div>
      ))}

      <a className="mvr-rodape" href="/rankings/">
        <span>Ver análise completa no Painel</span>
        <Icone icone={ArrowUpRight01Icon} tamanho={15} forca={2} />
      </a>
    </section>
  );
}

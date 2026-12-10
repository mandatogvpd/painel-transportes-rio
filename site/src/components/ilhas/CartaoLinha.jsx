// Cartão da linha selecionada (painel do mapa): visor LED com número e destino, abas de sentido, relato colaborativo, linha do tempo do
// trajeto com os ônibus ao vivo, horários, "como costuma ser", bairros, cor no mapa e "Cobrar melhoria". Direto e sem rodapé burocrático:
// as explicações de método ficam recolhidas no ⓘ. Só fatos medidos (nunca minutos de espera inventados).
import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Alert02Icon, ArrowLeft01Icon, InformationCircleIcon, Link01Icon, StarIcon, WhatsappIcon } from '@hugeicons/core-free-icons';
import { TIPOS_DIA, minutosRio, numero, partidasPlanejadasAgora, pct, periodoBR, tipoDeDiaRio, trimestreBR } from '../../lib/landing-comum.js';
import { TARIFA_MUNICIPAL, reais } from '../../lib/mapa-tarifas.js';
import { ehExecutivo, seloDeAr } from '../../lib/mapa-lista-linhas.js';
import { nivelDoIqt } from '../../lib/mapa-iqt.js';
import { comoCostumaSer, horariosDaLinha, prepararSentido, saidasPorHora, textoEspera } from '../../lib/mapa-linha.js';
import { linkWhatsApp } from '../../lib/mapa-compartilhar.js';
import { textoDeCobranca, LINK_1746 } from '../../lib/mapa-cobrar.js';
import { rotuloDoVeiculo } from '../../lib/mapa-pilula.js';
import { contarDaLinha, textoIdade } from '../../lib/mapa-vivo.js';
import { trajetoComSeta } from '../../lib/mapa-menu-telas.js';
import LetreiroLed from './LetreiroLed.jsx';
import RelatoLinha from './RelatoLinha.jsx';
import LinhaDoTempo from './LinhaDoTempo.jsx';
import BotaoSino from './BotaoSino.jsx';
import SeloAr from './SeloAr.jsx';
import '../../styles/mapa-rodada3.css';

const AvisosDaLinha = lazy(() => import('./AvisosDaLinha.jsx'));

const Icone = ({ icone, tamanho = 18 }) => <HugeiconsIcon icon={icone} size={tamanho} strokeWidth={1.8} aria-hidden="true" />;

// Paleta da "Cor no seu mapa" (só afeta o traçado da linha neste aparelho).
export const CORES_DO_TRACADO = [
  ['#e5322d', 'Vermelho'],
  ['#f28c00', 'Laranja'],
  ['#1b9a47', 'Verde'],
  ['#1b6fd0', 'Azul'],
  ['#8e44ad', 'Roxo'],
  ['#e91e8c', 'Rosa'],
  ['#ffda00', 'Amarelo'],
];

let promessaBairros = null;
const carregarBairrosDasLinhas = () => {
  promessaBairros ??= fetch('/dados/mapa/bairros-linhas.json').then((r) => (r.ok ? r.json() : null)).then((d) => d?.bairros ?? {}).catch(() => ({}));
  return promessaBairros;
};
let promessaBrt = null;
const carregarHorariosBrt = () => {
  promessaBrt ??= fetch('/dados/vivo/brt.json').then((r) => (r.ok ? r.json() : null)).then((d) => new Map((d?.linhas ?? []).map((l) => [l.codigo, l.horario]))).catch(() => new Map());
  return promessaBrt;
};

export default function CartaoLinha({
  linha,
  modo,
  nomeLinha,
  cores,
  dadosLinha,
  estadoLinha,
  sentido,
  onSentido,
  vivo,
  deslocamentoS,
  agoraApi,
  periodos,
  calendario,
  agora,
  favorita,
  onFavorita,
  onVoltar,
  isolar,
  onIsolar,
  linkLinha,
  onCompartilhar,
  copiado,
  bairros,
  onAbrirBairros,
  onBairro,
  corPessoal,
  onCor,
  sinoAtivo,
  onSino,
  pontoSelecionado,
  onPontoLinha,
}) {
  const cartao = dadosLinha?.cartao;
  const rotulo = rotuloDoVeiculo(linha, modo);
  const sentidos = dadosLinha?.sentidos ?? [];
  const sentidoEf = sentido ?? sentidos[0]?.id ?? null;
  const destinoEf = sentidos.find((s) => s.id === sentidoEf)?.destino ?? '';
  // Sem sentido escolhido, o cartão assume o primeiro (a aba, a contagem e a linha do tempo falam do mesmo sentido que o mapa destaca).
  useEffect(() => {
    if (sentido == null && sentidos.length) onSentido(sentidos[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dadosLinha, sentido]);
  const [relatos, setRelatos] = useState(null);
  const [dia, setDia] = useState(() => tipoDeDiaRio(agora));
  const [cobrando, setCobrando] = useState(false);
  const [copiouTexto, setCopiouTexto] = useState(false);
  const [horarioBrt, setHorarioBrt] = useState(null);
  const [porBairro, setPorBairro] = useState(null);

  useEffect(() => {
    let ativo = true;
    if (modo === 'brt') carregarHorariosBrt().then((m) => ativo && setHorarioBrt(m.get(linha) ?? null));
    else setHorarioBrt(null);
    carregarBairrosDasLinhas().then((d) => ativo && setPorBairro(d));
    onAbrirBairros?.();
    return () => {
      ativo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linha, modo]);

  // Ônibus deste sentido (e do traçado pronto) para a linha do tempo.
  const sentidoPronto = useMemo(() => (dadosLinha && sentidoEf != null ? prepararSentido(dadosLinha, sentidoEf) : null), [dadosLinha, sentidoEf]);
  const veiculosDoSentido = useMemo(() => {
    const i = vivo?.linhas?.indexOf(linha) ?? -1;
    if (i < 0) return [];
    return vivo.v.filter((x) => x[0] === i && x[1] === sentidoEf).map((x) => ({ lat: x[2], lon: x[3], idade: x[5] + deslocamentoS, ordem: x[6] }));
  }, [vivo, linha, sentidoEf, deslocamentoS]);
  const resumo = vivo ? contarDaLinha(vivo, linha) : null;
  const noSentido = resumo ? (sentidoEf === 0 || sentidoEf === 1 ? resumo[sentidoEf] : resumo.total) : null;

  const horarios = useMemo(() => horariosDaLinha(cartao, horarioBrt), [cartao, horarioBrt]);
  const costuma = useMemo(() => comoCostumaSer(cartao, dia), [cartao, dia]);
  const saidasAgora = useMemo(() => {
    const f = partidasPlanejadasAgora(cartao?.planejado, tipoDeDiaRio(agora), minutosRio(agora));
    return f ? Object.values(f).reduce((t, x) => t + x.partidas, 0) : null;
  }, [cartao, agora]);

  const bairrosDaLinha = useMemo(() => {
    if (!porBairro || !bairros?.length) return [];
    return bairros.filter((b) => porBairro[b.id]?.l?.includes(linha)).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [porBairro, bairros, linha]);
  const [todosBairros, setTodosBairros] = useState(false);
  const bairrosMostrados = todosBairros ? bairrosDaLinha : bairrosDaLinha.slice(0, 10);

  const cobranca = useMemo(() => textoDeCobranca({ linha, nome: nomeLinha, cartao, relatos, link: linkLinha }), [linha, nomeLinha, cartao, relatos, linkLinha]);
  const copiarCobranca = async () => {
    try {
      await navigator.clipboard.writeText(cobranca.texto);
      setCopiouTexto(true);
      window.setTimeout(() => setCopiouTexto(false), 2500);
    } catch {
      /* sem acesso à área de transferência: o texto continua visível para copiar à mão */
    }
  };

  // Letreiro: o número fica parado; o resto alterna (destino, trajeto completo, tarifa, ar) e rola se for maior que o visor.
  const destinoLed = destinoEf || nomeLinha.split(' - ').pop() || '';
  const textosVisor = [destinoLed, nomeLinha.replace(' ↔ ', ' - '), ehExecutivo(linha) ? null : `Tarifa ${reais(TARIFA_MUNICIPAL)}`, cartao?.ar && seloDeAr(cartao.ar.pct_com_ar) ? `Com ar ${Math.round(cartao.ar.pct_com_ar * 100)}%` : null].filter((t, i, l) => t && l.indexOf(t) === i);
  const colunasVisor = 104;
  const corLinha = corPessoal ?? (cores?.[linha] ? `#${cores[linha]}` : null);
  const nota = cartao?.nota ? nivelDoIqt(cartao.nota.nota) : null;
  const rotuloDia = TIPOS_DIA.find((t) => t.chave === dia)?.rotulo;
  const grafico = useMemo(() => saidasPorHora(cartao?.planejado, dia, sentidoEf === 1 ? 'volta' : 'ida'), [cartao, dia, sentidoEf]);
  const horaAgora = Math.floor(minutosRio(agora) / 60);

  return (
    <div className="mvl-cartao mv-linha">
      <div className="mvl-topo">
        <button type="button" className="mv-voltar" onClick={onVoltar} aria-label="Voltar ao início">
          <Icone icone={ArrowLeft01Icon} />
        </button>
        <h1 className="mvl-topo__titulo">
          <span className="visualmente-oculto">Linha {linha}{destinoEf ? `, rumo a ${destinoEf}` : ''}</span>
        </h1>
        <div className="mvl-topo__acoes">
          <button type="button" className="mv-fechar mv-estrela" aria-pressed={favorita} aria-label={favorita ? `Tirar a linha ${linha} das suas linhas` : `Guardar a linha ${linha} nas suas linhas`} onClick={onFavorita}>
            <Icone icone={StarIcon} />
          </button>
          <BotaoSino ativo={sinoAtivo} linha={linha} onClick={onSino} />
        </div>
      </div>
      <div className="mvl-visor" data-cor-linha={cores?.[linha] ?? ''}>
        <LetreiroLed fixo={rotulo} textos={textosVisor} colunas={colunasVisor} rotulo={`Linha ${linha}${destinoEf ? `, rumo a ${destinoEf}` : ''}`} />
      </div>
      <div className="mvl-subtitulo">
        <p>{trajetoComSeta(nomeLinha).replace(' ↔ ', ' - ')}{cartao?.consorcio ? ` · ${cartao.consorcio}` : ''}</p>
        <details className="mvl-info">
          <summary aria-label="Sobre os números desta linha"><Icone icone={InformationCircleIcon} tamanho={16} /></summary>
          <div className="mvl-info__corpo">
            {resumo && resumo.total > 0 && <p>{numero(resumo[0])} na ida, {numero(resumo[1])} na volta{resumo.sem ? `, ${numero(resumo.sem)} sem sentido` : ''}.</p>}
            {agoraApi?.situacao === 'ok' && <p>{numero(agoraApi.total)} {agoraApi.total === 1 ? 'ônibus mandou' : 'ônibus mandaram'} sinal de GPS nos últimos {agoraApi.janela_minutos} minutos (inclui ônibus que o mapa não consegue ligar a uma viagem).</p>}
            {resumo?.total === 0 && vivo && <p>Nenhum ônibus desta linha no mapa agora.</p>}
            <p>GPS ligado não quer dizer que há passageiros. A posição dos ônibus vem do GPS da Prefeitura, com cerca de 1 minuto de atraso, e o painel não estima minutos de espera: a distância é medida pelo traçado oficial (GTFS).</p>
            {saidasAgora != null && <p>Saídas previstas na faixa horária de agora: {numero(saidasAgora)}.</p>}
            {cartao?.nota && <p>Nota (IQT) do {trimestreBR(cartao.nota.trimestre)}.</p>}
            {cartao?.ar && periodos?.ar && <p>Ar-condicionado: viagens {periodoBR(periodos.ar)}.</p>}
            <p>Horários: do GTFS quando ele traz; senão, do quadro oficial de saídas previstas. Feriado segue o quadro de domingo.</p>
          </div>
        </details>
      </div>

      {vivo && estadoLinha !== 'carregando' && (
        <Suspense fallback={null}>
          <AvisosDaLinha linha={linha} nomeLinha={nomeLinha} bairros={bairrosDaLinha} vivo={vivo} dadosLinha={dadosLinha} agora={agora} calendario={calendario} />
        </Suspense>
      )}

      {estadoLinha === 'carregando' && <p className="mv-nota">Carregando a linha…</p>}
      {estadoLinha === 'sem_tracado' && (
        <p className="mv-aviso">
          <Icone icone={Alert02Icon} />
          <span>Sem traçado no cadastro oficial (GTFS) desta linha. Os ônibus dela, se houver, aparecem no mapa.</span>
        </p>
      )}

      {sentidos.length > 0 && (
        <div className="mvl-abas" role="group" aria-label="Sentido">
          {sentidos.map((s) => (
            <button key={s.id} type="button" aria-pressed={sentidoEf === s.id} onClick={() => onSentido(s.id)}>
              → {s.destino || (s.id === 0 ? 'Ida' : 'Volta')}
            </button>
          ))}
        </div>
      )}

      <p className="mvl-vivo" role="status">
        <span className="mvl-vivo__ponto" aria-hidden="true" />
        {vivo ? (
          <>
            <strong>{numero(noSentido ?? 0)}</strong> {noSentido === 1 ? 'ônibus neste sentido' : 'ônibus neste sentido'} · Atualizado há {textoIdade(deslocamentoS)}
          </>
        ) : (
          'Carregando os ônibus…'
        )}
      </p>

      <RelatoLinha linha={linha} rotuloLinha={rotulo} onDados={setRelatos} />

      <LinhaDoTempo cor={corLinha} sentido={sentidoPronto} veiculos={veiculosDoSentido} selecionado={pontoSelecionado?.nome} onPonto={(p, ordem) => onPontoLinha({ nome: p.nome, ordem: ordem + 1, sentido: sentidoEf, id: p.id, lat: p.lat, lon: p.lon })} />

      {horarios.itens.length > 0 && (
        <section className="mvl-bloco" aria-label="Horários">
          <h3>Horários</h3>
          <dl className="mvl-horarios">
            {horarios.itens.map((h) => (
              <div key={h.chave}>
                <dt>{h.rotulo}</dt>
                <dd>{h.texto}</dd>
              </div>
            ))}
          </dl>
          <small className="mvl-bloco__nota">{horarios.fonte === 'gtfs' ? 'Primeira e última saída, do GTFS.' : 'Faixa das saídas previstas no quadro oficial.'}</small>
        </section>
      )}

      <section className="mvl-bloco" aria-label="Como costuma ser">
        <h3>Como costuma ser</h3>
        <div className="mvl-abas mvl-abas--dia" role="group" aria-label="Tipo de dia">
          {TIPOS_DIA.map((t) => (
            <button key={t.chave} type="button" aria-pressed={dia === t.chave} onClick={() => setDia(t.chave)}>
              {t.rotulo}
            </button>
          ))}
        </div>
        {costuma.espera ? (
          <ul className="mvl-espera">
            {costuma.espera.map((e) => (
              <li key={e.sentido}><strong>{e.sentido === 'ida' ? 'Ida' : 'Volta'}</strong> {textoEspera(e)}</li>
            ))}
          </ul>
        ) : (
          dia === 'dia_util' && cartao && <p className="mv-nota">Sem medição de espera para esta linha no período.</p>
        )}
        {grafico && (
          <figure className="mvl-grafico">
            <div className="mvl-grafico__barras" role="img" aria-label={`Saídas previstas por hora, ${rotuloDia}, ${sentidoEf === 1 ? 'volta' : 'ida'}. ${grafico.horas.map((h) => `${h.hora} h: ${numero(Math.round(h.valor * 10) / 10)}`).join('; ')}`}>
              {grafico.horas.map((h) => (
                <span key={h.hora} className={h.hora === horaAgora && dia === tipoDeDiaRio(agora) ? 'mvl-grafico__agora' : undefined} style={{ '--altura': `${Math.max(6, Math.round((h.valor / grafico.max) * 100))}%` }} title={`${h.hora} h: ${numero(Math.round(h.valor * 10) / 10)} saídas por hora`} />
              ))}
            </div>
            <div className="mvl-grafico__eixo" aria-hidden="true">
              <span>{grafico.horas[0].hora} h</span>
              <span>{grafico.horas[Math.floor(grafico.horas.length / 2)].hora} h</span>
              <span>{grafico.horas[grafico.horas.length - 1].hora} h</span>
            </div>
            <figcaption>Saídas previstas por hora (média de cada faixa do quadro oficial){dia === tipoDeDiaRio(agora) ? '. Hora de agora em destaque' : ''}.</figcaption>
          </figure>
        )}
        {costuma.faixas.length > 0 ? (
          <details className="mvl-faixas">
            <summary>Saídas previstas por faixa · {rotuloDia}</summary>
            <ul>
              {costuma.faixas.map((f) => (
                <li key={`${f.sentido}${f.inicio}`}>
                  <span>{f.sentido === 'ida' ? 'Ida' : f.sentido === 'volta' ? 'Volta' : 'Circular'} · {f.inicio} às {f.fim}</span>
                  <strong>{numero(f.partidas)} {f.partidas === 1 ? 'saída' : 'saídas'}</strong>
                </li>
              ))}
            </ul>
          </details>
        ) : (
          cartao && <p className="mv-nota">{rotuloDia}: sem saídas previstas no quadro oficial.</p>
        )}
        {(cartao?.nota || cartao?.ar) ? (
          <dl className="mv-qualidade__blocos mvl-qualidade">
            {cartao.nota && (
              <div>
                <dt>Nota (IQT)</dt>
                <dd>
                  <strong className="mv-iqt" data-nivel={nota?.nivel}>{numero(cartao.nota.nota, 2)}</strong>
                  <span>{nota?.texto ?? ''} · de 0 a 1</span>
                </dd>
              </div>
            )}
            {cartao.ar && (
              <div>
                <dt>Ar-condicionado</dt>
                <dd>
                  <strong>{pct(cartao.ar.pct_com_ar)}</strong>
                  <span>das viagens <SeloAr ar={cartao.ar.pct_com_ar} /></span>
                </dd>
              </div>
            )}
          </dl>
        ) : (
          !cartao && <p className="mv-nota">Sem dados de qualidade desta linha no painel.</p>
        )}
      </section>

      {bairrosDaLinha.length > 0 && (
        <section className="mvl-bloco" aria-label="Bairros por onde passa">
          <h3>Bairros por onde passa</h3>
          <p className="mvl-bairros">
            {bairrosMostrados.map((b, i) => (
              <span key={b.id}>
                <button type="button" onClick={() => onBairro(b)}>{b.nome}</button>
                {i < bairrosMostrados.length - 1 ? ', ' : ''}
              </span>
            ))}
            {!todosBairros && bairrosDaLinha.length > 10 && (
              <>{' '}<button type="button" className="mvl-bairros__mais" onClick={() => setTodosBairros(true)}>e mais {bairrosDaLinha.length - 10}</button></>
            )}
          </p>
        </section>
      )}

      <section className="mvl-bloco" aria-label="Cor no seu mapa">
        <h3>Cor no seu mapa</h3>
        <div className="mvl-cores" role="group" aria-label="Cor do traçado desta linha">
          {CORES_DO_TRACADO.map(([hex, nome]) => (
            <button key={hex} type="button" className="mvl-cor" style={{ background: hex }} aria-pressed={corPessoal === hex} aria-label={`${nome}${corPessoal === hex ? ' (escolhida, toque para voltar à cor padrão)' : ''}`} onClick={() => onCor(corPessoal === hex ? null : hex)} />
          ))}
        </div>
        <small className="mvl-bloco__nota">Só muda o traçado desta linha, neste aparelho.</small>
      </section>

      <button type="button" className="mv-botao mv-botao--claro mv-isolar" aria-pressed={isolar} onClick={onIsolar}>
        {isolar ? 'Mostrar os outros ônibus, esmaecidos' : 'Isolar esta linha'}
      </button>

      <div className="mv-acoes">
        <a className="mv-botao" href={`/linha/${encodeURIComponent(linha)}/`}>Ver o cartão completo</a>
        <a className="mv-botao mv-botao--claro mv-whatsapp" href={linkWhatsApp(`Linha ${linha}${nomeLinha ? `, ${nomeLinha}` : ''}: acompanhe ao vivo no mapa.\n${linkLinha}`)} target="_blank" rel="noopener noreferrer">
          <Icone icone={WhatsappIcon} tamanho={16} /> WhatsApp
        </a>
        <button type="button" className="mv-botao mv-botao--claro" onClick={onCompartilhar}>
          <Icone icone={Link01Icon} tamanho={16} /> {copiado ? 'Link copiado' : 'Compartilhar'}
        </button>
      </div>

      <button type="button" className="mvl-cobrar" aria-expanded={cobrando} onClick={() => setCobrando((c) => !c)}>
        Cobrar melhoria desta linha
      </button>
      {cobrando && (
        <div className="mvl-cobrar__painel">
          <p className="mvl-cobrar__texto">{cobranca.texto}</p>
          <div className="mv-acoes">
            <a className="mv-botao mv-botao--claro mv-whatsapp" href={linkWhatsApp(cobranca.texto)} target="_blank" rel="noopener noreferrer"><Icone icone={WhatsappIcon} tamanho={16} /> Enviar no WhatsApp</a>
            <button type="button" className="mv-botao mv-botao--claro" onClick={copiarCobranca}>{copiouTexto ? 'Texto copiado' : 'Copiar texto'}</button>
            <a className="mv-botao mv-botao--claro" href={LINK_1746} target="_blank" rel="noopener noreferrer">Abrir o 1746</a>
          </div>
          <small className="mvl-bloco__nota">O texto usa só dados oficiais e relatos da última hora. Para registrar no 1746, informe a linha, o horário e o que aconteceu.</small>
        </div>
      )}
    </div>
  );
}

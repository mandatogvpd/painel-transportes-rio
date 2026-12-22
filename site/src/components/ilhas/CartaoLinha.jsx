// Cartão da linha selecionada (painel do mapa): visor LED com número e destino, abas de sentido, relato colaborativo, linha do tempo do
// trajeto com os ônibus ao vivo, horários, "como costuma ser", bairros, cor no mapa e "Cobrar melhoria". Direto e sem rodapé burocrático:
// as explicações de método ficam recolhidas no ⓘ. Ordem desde o polimento da Rodada C (19/12/2026): topo, ritmo (Previsto × real),
// avisos, ponto + linha do tempo, qualidade e dados, linhas parecidas, Participação (relato + Denuncie aqui!), cor e ações.
// Fatos medidos; estimativas só com rótulo ("Previsto × real", "a X min daqui", decisão de 17/12/2026).
import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Alert02Icon, ArrowLeft01Icon, Bus01Icon, InformationCircleIcon, Link01Icon, StarIcon, WhatsappIcon } from '@hugeicons/core-free-icons';
import { ROTULO_PREVISTO, textoIntervalo } from '../../lib/mapa-previsto.js';
import { TIPOS_DIA, minutosRio, numero, partidasPlanejadasAgora, pct, periodoBR, tipoDeDiaRio, trimestreBR } from '../../lib/landing-comum.js';
import { TARIFA_MUNICIPAL, reais } from '../../lib/mapa-tarifas.js';
import { ehExecutivo, seloDeAr } from '../../lib/mapa-lista-linhas.js';
import { nivelDoIqt } from '../../lib/mapa-iqt.js';
import { TOLERANCIA_RITMO, comoCostumaSer, horariosDaLinha, intervaloCurto, placarNoGps, prepararSentido, realRegistradoAgora, saidasPorHora, textoEspera, textoHistoricoDaFaixa, textoRitmo } from '../../lib/mapa-linha.js';
import { linkWhatsApp } from '../../lib/mapa-compartilhar.js';
import { textoDeCobranca, LINK_1746 } from '../../lib/mapa-cobrar.js';
import { rotuloDoVeiculo } from '../../lib/mapa-pilula.js';
import { contarDaLinha, textoIdade } from '../../lib/mapa-vivo.js';
import { trajetoComSeta } from '../../lib/mapa-menu-telas.js';
import { motivoDaParecida } from '../../lib/linhas-parecidas.js';
import { detectarComboio } from '../../lib/mapa-comboio.js';
import { EXIBIR_LOTACAO } from '../../lib/mapa-lotacao.js';
import LetreiroLed from './LetreiroLed.jsx';
import RelatoLinha from './RelatoLinha.jsx';
import LinhaDoTempo from './LinhaDoTempo.jsx';
import BotaoSino from './BotaoSino.jsx';
import SeloAr from './SeloAr.jsx';
import '../../styles/mapa-rodada3.css';

const semAcento = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/**
 * "Digito a linha, depois o ponto dela" (Rodada B, 18/12/2026): campo que filtra as paradas do sentido aberto pelo nome. Ao
 * escolher, o mapa centraliza no ponto e mostra os ônibus desta linha que ainda vão passar ali (com a estimativa rotulada).
 */
function EscolherPontoDaLinha({ sentido, sentidoId, onEscolher }) {
  const [texto, setTexto] = useState('');
  const q = semAcento(texto.trim());
  const achados = useMemo(() => {
    if (!sentido || q.length < 2) return [];
    const lista = sentido.pontos.map((p, i) => ({ p, ordem: i + 1 })).filter(({ p }) => semAcento(p.nome).includes(q));
    return [...lista.filter(({ p }) => semAcento(p.nome).startsWith(q)), ...lista.filter(({ p }) => !semAcento(p.nome).startsWith(q))].slice(0, 6);
  }, [sentido, q]);
  if (!sentido?.pontos?.length) return null;
  return (
    <div className="mvl-ponto-busca">
      <label className="mvl-ponto-busca__campo">
        <span>Qual é o seu ponto nesta linha?</span>
        <input type="search" value={texto} placeholder={`Nome do ponto (${sentido.pontos.length} paradas)`} autoComplete="off" onChange={(ev) => setTexto(ev.target.value)} />
      </label>
      {achados.length > 0 && (
        <ul className="mvl-ponto-busca__lista" aria-label="Pontos desta linha">
          {achados.map(({ p, ordem }) => (
            <li key={`${p.id}-${ordem}`}>
              <button
                type="button"
                onClick={() => {
                  setTexto('');
                  onEscolher({ nome: p.nome, ordem, sentido: sentidoId, id: p.id, lat: p.lat, lon: p.lon });
                }}
              >
                <strong>{p.nome}</strong>
                <span>parada {ordem}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {q.length >= 2 && achados.length === 0 && <small className="mvl-bloco__nota">Nenhuma parada com esse nome neste sentido. Troque o sentido acima ou tente outra parte do nome.</small>}
    </div>
  );
}

const AvisosDaLinha = lazy(() => import('./AvisosDaLinha.jsx'));
// Lotação (Rodada C): gancho desligado. Sem PUBLIC_EXIBIR_LOTACAO=1 no build, o componente nem é baixado.
const LotacaoLinha = EXIBIR_LOTACAO ? lazy(() => import('./LotacaoLinha.jsx')) : null;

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

// Linhas parecidas (Rodada B, 18/12/2026): até 5 linhas que dividem pontos, trajeto ou terminal com esta, contadas no build
// (scripts/gerar-linhas-parecidas.mjs). O arquivo (~50 KB, ~10 KB comprimido) só baixa quando um cartão de linha abre.
let promessaParecidas = null;
const carregarParecidas = () =>
  (promessaParecidas ??= fetch('/dados/mapa/parecidas.json')
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => d?.linhas ?? {})
    .catch(() => {
      promessaParecidas = null;
      return {};
    }));

function Parecidas({ linha, nomeDe, onAbrir }) {
  const [todas, setTodas] = useState(null);
  useEffect(() => {
    let vivo = true;
    carregarParecidas().then((d) => vivo && setTodas(d));
    return () => {
      vivo = false;
    };
  }, []);
  const lista = (todas?.[linha] ?? []).slice(0, 5);
  if (!lista.length || !onAbrir) return null;
  return (
    <section className="mvl-bloco mvl-parecidas" aria-label="Linhas parecidas">
      <h3>Linhas parecidas</h3>
      <ul>
        {lista.map((p) => (
          <li key={p[0]}>
            <button type="button" onClick={() => onAbrir(p[0])}>
              <strong>{p[0]}</strong>
              <span className="mvl-parecidas__nome">{nomeDe?.(p[0]) ?? ''}</span>
              <small>{motivoDaParecida(p)}</small>
            </button>
          </li>
        ))}
      </ul>
      <small className="mvl-bloco__nota">Pontos, trajeto e terminais em comum, pelo cadastro oficial (GTFS).</small>
    </section>
  );
}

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
  onAbrirLinha,
  nomeDe,
  onPontoLinha,
  previsto = null,
  previstosLigados = false,
  onPrevistos,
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
  // Detector de comboio ao vivo (Rodada C): ônibus deste sentido colados no traçado, com o programado de agora. Critério em lib/mapa-comboio.js.
  const comboio = useMemo(() => detectarComboio({ sentido: sentidoPronto, veiculos: veiculosDoSentido, previsto }), [sentidoPronto, veiculosDoSentido, previsto]);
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
  const real = useMemo(() => realRegistradoAgora(cartao, sentidoEf, tipoDeDiaRio(agora), horaAgora), [cartao, sentidoEf, agora, horaAgora]);
  const noGps = vivo ? placarNoGps(noSentido ?? 0, previsto?.previstos ?? null) : null;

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
            <p>GPS ligado não quer dizer que há passageiros. A posição dos ônibus vem do GPS da Prefeitura, com cerca de 1 minuto de atraso, e a distância é medida pelo traçado oficial (GTFS). Os "ônibus previstos" do bloco Previsto × real são estimativa pelo quadro oficial, sempre rotulada.</p>
            {saidasAgora != null && <p>Saídas previstas na faixa horária de agora: {numero(saidasAgora)}.</p>}
            {cartao?.nota && <p>Nota (IQT) do {trimestreBR(cartao.nota.trimestre)}.</p>}
            {cartao?.ar && periodos?.ar && <p>Ar-condicionado: viagens {periodoBR(periodos.ar)}.</p>}
            <p>Horários: do GTFS quando ele traz; senão, do quadro oficial de saídas previstas. Feriado segue o quadro de domingo.</p>
          </div>
        </details>
      </div>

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

      {/* Faixa de status (ajuste de 19/12/2026): a frase inteira numa linha, com o número dentro dela, e a idade do retrato embaixo,
          em texto secundário; "há 37 s" nunca quebra no meio. */}
      <p className="mvl-vivo" role="status">
        <span className="mvl-vivo__ponto" aria-hidden="true" />
        {vivo ? (
          <span className="mvl-vivo__texto">
            <strong>{numero(noSentido ?? 0)} ônibus com sinal neste sentido</strong>
            <small>
              Atualizado <span className="mvl-vivo__idade">há {textoIdade(deslocamentoS)}</span>
            </small>
          </span>
        ) : (
          <span className="mvl-vivo__texto">Carregando os ônibus…</span>
        )}
      </p>

      {/* Ritmo da linha (ajuste de 19/12/2026): placar sempre útil, Previsto agora (quadro oficial) × No GPS agora (ônibus com sinal neste
          sentido). O histórico de dias úteis da faixa entra numa linha curta abaixo, SÓ quando existe (dia útil, 6h–12h ou 15h–18h, com
          medição); fora disso não há aviso de "sem medição" aqui (o histórico continua em "Como costuma ser"). Nada estimado no GPS. */}
      <section className="mvl-bloco mvl-ritmo" aria-label="Ritmo da linha: previsto e no GPS agora">
        <h3>Ritmo da linha</h3>
        <dl className="mvl-ritmo__placar">
          <div className="mvl-ritmo__coluna">
            <dt>Previsto agora</dt>
            {previsto ? (
              <>
                <dd className="mvl-ritmo__valor">{intervaloCurto(previsto.intervaloMin)}</dd>
                <dd className="mvl-ritmo__sub">
                  {previsto.duracaoMin ? <>Viagem prevista: <span className="mvl-ritmo__hora">{numero(previsto.duracaoMin)} min</span></> : 'Sem tempo de viagem no GTFS'}
                </dd>
              </>
            ) : (
              <dd className="mvl-ritmo__valor mvl-ritmo__valor--vazio">{vivo ? 'Sem quadro agora' : 'Carregando…'}</dd>
            )}
          </div>
          <div className="mvl-ritmo__coluna">
            <dt>No GPS agora</dt>
            {noGps ? (
              <>
                <dd className="mvl-ritmo__valor">{noGps.valor}</dd>
                <dd className="mvl-ritmo__sub">
                  {noGps.sub}
                  {previsto?.previstos ? <> · <span className="mvl-ritmo__hora">{previsto.faixa.inicio} às {previsto.faixa.fim}</span></> : null}
                </dd>
              </>
            ) : (
              <dd className="mvl-ritmo__valor mvl-ritmo__valor--vazio">Carregando…</dd>
            )}
          </div>
        </dl>
        {real && (
          <p className="mvl-ritmo__historico">
            {textoHistoricoDaFaixa(real)}{' '}
            <span className="mvl-ritmo__selo" data-ritmo={Math.abs(real.diferenca) <= TOLERANCIA_RITMO ? 'ok' : real.diferenca > 0 ? 'lento' : 'rapido'}>
              {textoRitmo(real.diferenca)}
            </span>
          </p>
        )}
        <button type="button" role="switch" aria-checked={previstosLigados} className="mv-interruptor mvl-previsto__chave mvl-ritmo__chave" disabled={!previsto?.previstos} onClick={() => onPrevistos?.(!previstosLigados)}>
          <Icone icone={Bus01Icon} tamanho={18} />
          <span className="mv-interruptor__texto">
            <strong>Mostrar onde deveriam estar no mapa (estimativa)</strong>
          </span>
          <span className="mv-interruptor__chave" aria-hidden="true" />
        </button>
        {previstosLigados && previsto?.previstos ? (
          <p className="mvl-previsto__legenda">
            <span className="mvl-previsto__icone" aria-hidden="true" />
            <span>{ROTULO_PREVISTO}. Os ônibus cheios são os do GPS.</span>
          </p>
        ) : null}
        <details className="mvl-ritmo__como">
          <summary>Como calculamos</summary>
          {previsto && (
            <p>
              <strong>Previsto:</strong>{' '}
              {previsto.fonte === 'quadro'
                ? `quadro oficial de saídas, faixa das ${previsto.faixa.inicio} às ${previsto.faixa.fim} (${numero(previsto.partidas)} ${previsto.partidas === 1 ? 'saída' : 'saídas'} neste sentido).`
                : `intervalo do GTFS da Prefeitura, faixa das ${previsto.faixa.inicio} às ${previsto.faixa.fim}.`}
              {previsto.duracaoMin ? ` Viagem de cerca de ${numero(previsto.duracaoMin)} min (GTFS). "Previstos" é estimativa: média de ônibus rodando ao mesmo tempo neste sentido.` : ' Sem duração de viagem no GTFS: não dá para estimar os ônibus previstos.'}
            </p>
          )}
          <p>
            <strong>No GPS agora:</strong> ônibus desta linha que mandaram sinal de GPS neste sentido nos últimos 5 minutos (GPS da
            Prefeitura). É contagem, não estimativa; os "previstos" ao lado são estimativa do quadro.
          </p>
          <p>
            <strong>Histórico da faixa</strong> (só em dia útil, das 6h às 12h e das 15h às 18h): mediana do tempo entre um ônibus e outro
            medida no GPS{periodos?.intervalo ? `, ${periodoBR(periodos.intervalo)}` : ''}. "No ritmo" = até {numero(TOLERANCIA_RITMO * 100)}% de diferença do
            programado da mesma faixa. Nas outras horas, o histórico de dias úteis fica em "Como costuma ser".
          </p>
        </details>
      </section>

      {vivo && estadoLinha !== 'carregando' && (
        <Suspense fallback={null}>
          <AvisosDaLinha linha={linha} nomeLinha={nomeLinha} bairros={bairrosDaLinha} vivo={vivo} dadosLinha={dadosLinha} agora={agora} calendario={calendario} comboio={comboio} />
        </Suspense>
      )}

      <EscolherPontoDaLinha sentido={sentidoPronto} sentidoId={sentidoEf} onEscolher={onPontoLinha} />
      <LinhaDoTempo cor={corLinha} sentido={sentidoPronto} veiculos={veiculosDoSentido} selecionado={pontoSelecionado?.nome} onPonto={(p, ordem) => onPontoLinha({ nome: p.nome, ordem: ordem + 1, sentido: sentidoEf, id: p.id, lat: p.lat, lon: p.lon })} />

      <h2 className="mvl-secao">Qualidade e dados da linha</h2>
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
          <ul className="mvl-espera" aria-label="Pico da manhã, 6h às 8h59">
            {costuma.espera.map((e) => (
              <li key={e.sentido}><strong>{e.sentido === 'ida' ? 'Ida' : 'Volta'}</strong> {textoEspera(e)}{costuma.esperaPosPico ? ' (6h às 9h)' : ''}</li>
            ))}
          </ul>
        ) : (
          dia === 'dia_util' && cartao && <p className="mv-nota">Sem medição de espera para esta linha no período.</p>
        )}
        {costuma.esperaPosPico && (
          <ul className="mvl-espera" aria-label="Pós-pico, 9h às 11h59">
            {costuma.esperaPosPico.map((e) => (
              <li key={e.sentido}><strong>{e.sentido === 'ida' ? 'Ida' : 'Volta'}</strong> {textoEspera(e)} (9h às 12h)</li>
            ))}
          </ul>
        )}
        {dia === 'dia_util' && cartao?.comboio?.recorrente && (
          <p className="mv-nota mvl-comboio-historico">
            Indício recorrente de comboio na saída: em {numero(cartao.comboio.faixas_com_indicio)} de {numero(cartao.comboio.faixas_avaliadas)} períodos de pico, os ônibus saíram agrupados.
          </p>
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

      <Parecidas linha={linha} nomeDe={nomeDe} onAbrir={onAbrirLinha} />

      {/* Participação (polimento da Rodada C): "Como tá a XXX?" + "Denuncie aqui!" num bloco só, depois de "Linhas parecidas" e
          antes de "Cor no seu mapa". "Cobrar melhoria" fica junto, porque também é ação de quem usa a linha. */}
      <RelatoLinha linha={linha} rotuloLinha={rotulo} nomeLinha={nomeLinha} ponto={pontoSelecionado?.nome ?? ''} onDados={setRelatos}>
        {LotacaoLinha && (
          <Suspense fallback={null}>
            <LotacaoLinha linha={linha} relatos={relatos} agora={agora} />
          </Suspense>
        )}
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
      </RelatoLinha>

      <section className="mvl-bloco" aria-label="Cor no seu mapa">
        <h3>Cor no seu mapa</h3>
        <div className="mvl-cores" role="group" aria-label="Cor do traçado desta linha">
          {CORES_DO_TRACADO.map(([hex, nome]) => (
            <button key={hex} type="button" className="mvl-cor" style={{ background: hex }} aria-pressed={corPessoal === hex} aria-label={`${nome}${corPessoal === hex ? ' (escolhida, toque para voltar à cor padrão)' : ''}`} onClick={() => onCor(corPessoal === hex ? null : hex)} />
          ))}
        </div>
        <small className="mvl-bloco__nota">Só muda o traçado desta linha, neste aparelho.</small>
        <button type="button" className="mv-botao mv-botao--claro mv-isolar" aria-pressed={isolar} onClick={onIsolar}>
          {isolar ? 'Mostrar os outros ônibus, esmaecidos' : 'Isolar esta linha'}
        </button>
      </section>

      <div className="mv-acoes mvl-acoes-finais">
        <a className="mv-botao" href={`/linha/${encodeURIComponent(linha)}/`}>Ver o cartão completo</a>
        <button type="button" className="mv-botao mv-botao--claro" onClick={onCompartilhar}>
          <Icone icone={Link01Icon} tamanho={16} /> {copiado ? 'Link copiado' : 'Compartilhar'}
        </button>
        <a className="mv-botao mv-botao--claro mv-whatsapp" href={linkWhatsApp(`Linha ${linha}${nomeLinha ? `, ${nomeLinha}` : ''}: acompanhe ao vivo no mapa.\n${linkLinha}`)} target="_blank" rel="noopener noreferrer">
          <Icone icone={WhatsappIcon} tamanho={16} /> WhatsApp
        </a>
      </div>
    </div>
  );
}

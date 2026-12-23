// Mapa ao vivo dos ônibus e do BRT do Rio. Ilha React carregada só na página do mapa ("/mapa/";
// client:only), para a biblioteca de mapa não pesar nas outras páginas.
//
// Posições: /api/vivo (camada de cache sobre o GTFS-RT da Prefeitura; o navegador nunca chama a
// Prefeitura direto). Traçados, pontos e cartão de qualidade: /dados/vivo/linhas/<código>.json,
// gerados no build (pipeline/src/painel/mapa.py). A localização da pessoa nunca sai do aparelho.
// Plano: docs/PLANO-MAPA-AO-VIVO.md.
import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import 'maplibre-gl/dist/maplibre-gl.css';
// O mapa é criado fora do React, assim que o MapLibre chega (lib/mapa-boot.js, chamado no HTML); a ilha o adota.
import { adotarMapaBoot, encerrarMapaBoot, trocarTemaDoMapa } from '../../lib/mapa-boot.js';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  Alert02Icon,
  ArrowDown01Icon,
  ArrowLeft01Icon,
  ArrowRight01Icon,
  ArrowUp01Icon,
  Bus01Icon,
  Cancel01Icon,
  Link01Icon,
  Location01Icon,
  MapsLocation01Icon,
  Menu01Icon,
  Navigation03Icon,
  ArrowRight01Icon as SetaDireitaIcon,
  WhatsappIcon,
  RefreshIcon,
  Search01Icon,
  StarIcon,
} from '@hugeicons/core-free-icons';
import { useTemaEscuro } from '../rb/temaPagina.js';
import {
  horaRio,
  minutosRio,
  numero,
  partidasPlanejadasAgora,
  tipoDeDiaRio,
} from '../../lib/landing-comum.js';
import {
  SINAL_ANTIGO_S,
  avisoDoFeed,
  contarDaLinha,
  decodificarPolilinha,
  lerEstacaoDoEndereco,
  lerEstadoDoEndereco,
  limitesDe,
  montarBusca,
  pontosGeoJson,
  textoIdade,
  tracadosGeoJson,
  veiculosGeoJson,
} from '../../lib/mapa-vivo.js';
import { LIMITE_PONTO_PERTO_M, alternarFavorita, alternarPontoFavorito, ehNavegadorInterno, lerFavoritas, lerLugares, lerPontosFavoritos, pontoMaisPerto, salvarLugar, textoDistancia, textoErroLocalizacao, textoPontos } from '../../lib/mapa-pontos.js';
import { buscarPontos } from '../../lib/mapa-busca-pontos.js';
import { carregarVelocidadeTipica, chegadasNoPontoDaLinha, textoMinutos } from '../../lib/mapa-estimativa.js';
import { criarBuscadorEnderecos, deveBuscarRemoto, normalizarTermo } from '../../lib/mapa-endereco.js';
import { carregarLogradouros, sugerirLogradouros } from '../../lib/mapa-endereco-local.js';
import { carregarListaDeLinhas } from '../../lib/mapa-lista-dados.js';
import { NOMES_DO_MODO, NOMES_DO_VEICULO, avisoDoModo, buscarNoMapa, juntarLinhasDaBusca, rotuloDaLinha, camadasDaSelecao, camadasNaTela, camadasPadrao, linhaIsolada, mudarFoco, indexarBairros, indexarEstacoes, trilhosLigados, veiculosLigados } from '../../lib/mapa-camadas.js';
import { estabilizarRetrato, pontoNoTracado, prepararMemoria } from '../../lib/mapa-movimento.js';
import { prepararSentido } from '../../lib/mapa-linha.js';
import { previstoAgora, previstosGeoJson } from '../../lib/mapa-previsto.js';
import { clustersGeoJson, pedidoDaTela, pedidoServe, totaisDoRetrato } from '../../lib/mapa-carga.js';
import { ZOOM_INICIAL } from '../../lib/mapa-estilo-base.js';
import { DURACAO_CAMERA_MS, criarRastreioGps, passoDoRastreio, proximoModoGps } from '../../lib/mapa-gps.js';
import { PEDIDO_LENTO_MS, PEDIDO_MUITO_LENTO_MS, decidirVoltaDaAba } from '../../lib/mapa-aba.js';
import { tracadoPreparado } from '../../lib/mapa-tracados.js';
import { FOLGA_TOQUE_PX, caixaEmVolta, chaveDeFeicao, destaqueGeoJson, escolherAlvo, folgaDoEvento } from '../../lib/mapa-toque.js';
import { estiloDoDistintivo, corDaLinha, numeroDaLinhaVlt, rotuloDoVeiculo } from '../../lib/mapa-pilula.js';
import { MAX_CELULAS, ZOOM_PONTOS_MIN, carregarCelula, celulasDaCaixa, chaveDeCelulas, pontosDasCelulas } from '../../lib/mapa-pontos-vista.js';
import { estiloDoTracadoEscolhido } from '../../lib/mapa-tracado.js';
import { criarGravadorDeFontes } from '../../lib/mapa-fontes.js';
import { escreverAnimada, fonteAnimada, instalarFonteAnimada } from './mapa-fonte-animada.js';
import { abrirCartaoDaBarca } from './mapa-barcas.js';
import { INTERVALO_BARCAS_MS, barcasGeoJson } from '../../lib/mapa-barcas.js';
import { CORES, ZOOM_MAXIMO, aplicarEstiloOnibus, aplicarMapa3d, aplicarOnibusRealista, atualizarOnibus3d, instalarCamadas } from './mapa-estilo.js';
import { aplicarRadarNoMapa, realcarRadar } from './radar-nativo.js';
import { marcarRadar } from '../../lib/mapa-radar.js';
import { marcarBoasVindasVistas, precisaDeBoasVindas } from '../../lib/mapa-boasvindas.js';
import { useRadar } from './useRadar.js';
import '../../styles/mapa-radar.css';
import '../../styles/mapa-dicas.css';
import { animacaoDosOnibus } from '../../lib/mapa-animacao.js';
import { aparelhoFraco, definirTemaDaPagina, guardarOpcoes, lerOpcoes, temaDaBarra } from '../../lib/mapa-opcoes.js';
import { acharVeiculo } from '../../lib/mapa-seguir.js';

import { criarImagem } from './mapa-imagens.js';
import { alternarAlerta, chaveDoAlerta, conferirProximidade, ehAlertaDoPonto, guardarAlertas, linhasDoAlerta, guardarSom, lerAlertas, lerSom, liberarAudio, notificar, pedirNotificacao, textoDoAviso, tocarAviso } from '../../lib/mapa-sino.js';
// A folha do sino e dos cartões fica com o mapa (prioridade da abertura), mesmo com o componente do sino carregado sob demanda.
import '../../styles/mapa-rodada3.css';
import { criarMarcadorLocalizacao } from './MarcadorLocalizacao.js';
import { LINHAS_VLT, sentidoDoVlt, trajetoDoVlt } from '../../lib/mapa-vlt.js';
import BarraLugares from './BarraLugares.jsx';
import ControlesMapa from './ControlesMapa.jsx';

// O "perto de mim" (e o h3-js) só são baixados quando a pessoa abre esse bloco.
const PertoDeMim = lazy(() => import('./PertoDeMim.jsx'));
const MenuRapido = lazy(() => import('./MenuRapido.jsx'));
const Movimento = lazy(() => import('./Movimento.jsx'));
const CartaoOnibus = lazy(() => import('./CartaoOnibus.jsx'));
const CartaoLinha = lazy(() => import('./CartaoLinha.jsx'));
const BoasVindas = lazy(() => import('./BoasVindas.jsx'));
const RadarMapa = lazy(() => import('./RadarMapa.jsx'));
const RankingsMapa = lazy(() => import('./RankingsMapa.jsx'));
const AvisosTransito = lazy(() => import('./AvisosTransito.jsx'));
// Faixa dos alertas de chegada: só existe quando há um sino ligado ou um aviso na tela.
const AvisosSino = lazy(() => import('./AvisosSino.jsx'));


/**
 * Pedido de /api/vivo disparado no <head> (scripts/mapa-cabecalho.js): usado uma vez só, só se saiu há menos de 20 s e só se é o
 * mesmo pedido que a tela precisa agora (Etapa 5: na abertura, os clusters do zoom da cidade).
 */
const RETRATO_DO_CABECALHO_MAX_MS = 20_000;
function retratoDoCabecalho(url) {
  const inicial = typeof window !== 'undefined' ? window.__vivoInicial : null;
  if (!inicial) return null;
  window.__vivoInicial = undefined;
  if ((inicial.url ?? '/api/vivo') !== url) return null;
  return Date.now() - inicial.em <= RETRATO_DO_CABECALHO_MAX_MS ? inicial.retrato : null;
}
const INTERVALO_MS = 12_000; // a borda guarda a leitura por 10 s: um leitor nunca fica mais de ~22 s atrás do GPS
const ESPERA_ERRO_MAX = 4;
const semMovimento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const telaPequena = () => matchMedia('(max-width: 760px)').matches;
const normalizar = (t) =>
  t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Fluidez (Etapa 2, 18/12/2026): cada fonte só recebe setData quando o dado DELA mudou (lib/mapa-fontes.js). Um retrato novo
// com o mapa parado toca só os veículos: v-cidade (agrupada), v-anim (tela + 15%) e v-dest (destaque).
const gravador = criarGravadorDeFontes();
const VAZIO = { type: 'FeatureCollection', features: [] };
let veiculosDesenhados = [];
let veiculosDaLinha = VAZIO;
const fontesComLinhaVazia = new WeakSet(); // fonte v-linha que já está vazia (a troca de tema cria outra)
const opacidadeDoCluster = new WeakMap(); // camada v-cluster -> esmaecida? (a camada nasce de novo na troca de tema)

/**
 * `fimDaAnimacao`: o movimento suave acabou (ou parou) e devolve os veículos às posições lidas. Só as fontes que ele animava
 * são regravadas (v-anim ou v-linha); a agrupada não muda, porque ela nunca é animada.
 */
function usarEstadoNoMapa(map, e, { fimDaAnimacao = false } = {}) {
  const modos = veiculosLigados(e.camadas);
  const chaveModos = [...modos].join();
  const chaveFavs = e.favoritas?.join(',') ?? '';
  // Linha escolhida: o foco dela (por padrão só o traçado; a pessoa religa o que quiser nas Camadas). As escolhas guardadas em
  // `camadas` e `opcoes` não mudam e voltam inteiras ao fechar (camadasDaSelecao, lib/mapa-camadas.js).
  const selecao = camadasDaSelecao(e.camadas, e.linha, e.foco, e.opcoes);
  const trilhos = selecao.trilhos;
  gravador.gravar(map, 'tril', [e.trilhos, trilhos.join()], () => (e.trilhos ? { type: 'FeatureCollection', features: [...e.trilhos.linhas.features, ...e.trilhos.estacoes.features].filter((f) => trilhos.includes(f.properties.modo)) } : VAZIO));
  // Com uma linha escolhida, os veículos das outras linhas aparecem esmaecidos só nos modos religados no foco (Ônibus, BRT, VLT).
  // Sem linha escolhida, "Só as minhas linhas" deixa só os ônibus das linhas com ★.
  const outrosModos = selecao.outrosVeiculos;
  const esmaecer = Boolean(e.linha) && outrosModos.size > 0;
  const radarNosVeiculos = Boolean(e.radar?.ligado && e.radar.aba === 'linhas' && !e.linha);
  const depsVeiculos = [e.vivo, e.linha, e.sentido, Math.round(e.deslocamentoS ?? 0), chaveModos, outrosModos ? [...outrosModos].join() : '', e.cores, chaveFavs, Boolean(e.opcoes.soMinhas), esmaecer, radarNosVeiculos ? e.radar : null];
  // As três fontes de veículos mudam juntas: monta as feições uma vez só (e só se algo delas mudou).
  const mudaram = ['v-cidade', 'v-linha', 'v-anim'].map((id) => gravador.mudou(map, id, depsVeiculos)).some(Boolean);
  if (mudaram) {
    const filtro = e.linha ? { linha: e.linha, sentido: e.sentido, deslocamentoS: e.deslocamentoS, cores: e.cores, favoritas: e.favoritas } : { deslocamentoS: e.deslocamentoS, modos, cores: e.cores, favoritas: e.favoritas };
    // Etapa 5: no zoom de cidade o retrato traz clusters do servidor (bolhas com o total da célula) e só os veículos da linha.
    const clusters = Boolean(e.vivo?.clusters);
    let veiculos = clusters && !e.linha ? clustersGeoJson(e.vivo, modos) : veiculosGeoJson(e.vivo, filtro);
    if (e.opcoes.soMinhas && !e.linha) veiculos = { ...veiculos, features: veiculos.features.filter((f) => e.favoritas.includes(f.properties.linha)) };
    let outros = VAZIO;
    if (esmaecer) {
      const todos = clusters ? clustersGeoJson(e.vivo, outrosModos) : veiculosGeoJson(e.vivo, { deslocamentoS: e.deslocamentoS, modos: outrosModos, cores: e.cores, favoritas: e.favoritas });
      outros = { type: 'FeatureCollection', features: todos.features.filter((f) => f.properties.linha !== e.linha).map((f) => ({ ...f, properties: { ...f.properties, esm: 1 } })) };
    }
    // Radar ligado (sem linha escolhida): as demais linhas esmaecem e as críticas ganham ponto pulsante (radar-nativo.js, no canvas).
    if (radarNosVeiculos) veiculos = { ...veiculos, features: marcarRadar(veiculos.features, e.radar) };
    const agrupada = e.linha ? outros : veiculos;
    map.getSource('v-cidade')?.setData(agrupada);
    // A fonte animada leva as mesmas feições (só as da tela + 15%); enquanto o movimento suave anima, quem escreve é ele.
    fonteAnimada.base = clusters ? agrupada.features.filter((f) => !f.properties.srv) : agrupada.features;
    if (!(animacaoDosOnibus.ativa && !e.linha)) escreverAnimada(map, { forcarPilulas: true });
    // Com uma linha escolhida, a fonte dela é do movimento suave enquanto ele anima (ver lib/mapa-animacao.js).
    // Sem linha escolhida a fonte da linha fica vazia: só grava o vazio uma vez (não a cada retrato).
    const linhaAntes = veiculosDaLinha;
    veiculosDaLinha = e.linha ? veiculos : VAZIO;
    if (!(animacaoDosOnibus.ativa && e.linha) && (e.linha || linhaAntes !== VAZIO || !fontesComLinhaVazia.has(map.getSource('v-linha')))) {
      map.getSource('v-linha')?.setData(veiculosDaLinha);
      if (!e.linha && map.getSource('v-linha')) fontesComLinhaVazia.add(map.getSource('v-linha'));
    }
    if (e.linha && map.getSource('v-linha')) fontesComLinhaVazia.delete(map.getSource('v-linha'));
    veiculosDesenhados = e.linha ? [...veiculos.features, ...outros.features] : veiculos.features;
  } else if (fimDaAnimacao) {
    fonteAnimada.posicao = null;
    if (e.linha) map.getSource('v-linha')?.setData(veiculosDaLinha);
    else escreverAnimada(map, { forcarPilulas: true });
  }
  const camadaCluster = map.getLayer('v-cluster');
  if (camadaCluster && opacidadeDoCluster.get(camadaCluster) !== esmaecer) {
    opacidadeDoCluster.set(camadaCluster, esmaecer);
    const f = esmaecer ? 0.35 : 1;
    map.setPaintProperty('v-cluster', 'circle-opacity', f);
    map.setPaintProperty('v-cluster', 'circle-stroke-opacity', f);
    map.setPaintProperty('v-cluster-n', 'text-opacity', f);
  }
  gravador.gravar(map, 'cong', [], () => VAZIO);
  const itensRadar = !e.linha ? e.radarItens : [];
  if (gravador.mudou(map, 'radar', [itensRadar?.length ? itensRadar : null, semMovimento()])) aplicarRadarNoMapa(map, itensRadar, { semMovimento: semMovimento() });
  gravador.gravar(map, 'trac', [e.dadosLinha, e.sentido, e.corTracado, e.contornoTracado], () => (e.dadosLinha ? tracadosGeoJson(e.dadosLinha, e.sentido, e.corTracado, e.contornoTracado) : VAZIO));
  // O objeto favTracados é refeito a cada retrato (as cores vêm do retrato): compara pelo conteúdo (linha, cor e tamanho do traçado).
  const chaveFavTracados = e.opcoes.tracadoMinhas ? (e.favTracados?.features ?? []).map((f) => `${f.properties.linha}|${f.properties.cor}|${f.geometry.coordinates.length}`).join() : '';
  const favNoMapa = e.linha ? selecao.tracadosFavoritos : Boolean(e.opcoes.tracadoMinhas);
  gravador.gravar(map, 'trac-fav', [favNoMapa, favNoMapa ? chaveFavTracados : ''], () => (favNoMapa ? e.favTracados : VAZIO));
  const corPontos = e.corTracado ?? (e.cores?.[e.linha] ? `#${e.cores[e.linha]}` : '');
  gravador.gravar(map, 'pts', [e.dadosLinha, Boolean(e.camadas.pontos), e.sentido, corPontos], () => (e.dadosLinha && e.camadas.pontos ? pontosGeoJson(e.dadosLinha, e.sentido, corPontos) : VAZIO));
  gravador.gravar(map, 'frente', [e.frente], () => e.frente ?? VAZIO);
  gravador.gravar(map, 'pts-todos', [Boolean(e.linha), Boolean(e.camadas.pontos), e.pontosVista], () => (!e.linha && e.camadas.pontos && e.pontosVista ? e.pontosVista : VAZIO));
  gravador.gravar(map, 'perto', [e.perto], () => e.perto ?? VAZIO);
  // Barcas ao vivo (AIS): só com a camada das Barcas ligada; sem sinal, a fonte fica vazia e o tracejado segue sozinho.
  const barcasNoMapa = selecao.barcasAoVivo ? e.barcas : null;
  gravador.gravar(map, 'barcas-vivo', [barcasNoMapa], () => barcasGeoJson(barcasNoMapa));
  gravador.gravar(map, 'bairro', [e.bairro], () => (e.bairro ? { type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: e.bairro.poligonos.map((anel) => [anel]) } } : VAZIO));
  return veiculosDesenhados; // as posições desenhadas (para o anel de destaque)
}

function Icone({ icone, tamanho = 18 }) {
  return <HugeiconsIcon icon={icone} size={tamanho} strokeWidth={1.8} aria-hidden="true" />;
}

// Busca do mapa: linha, bairro, estação e, desde a Rodada B (18/12/2026), ponto de ônibus (índice baixado na 1ª digitação) e
// endereço (ruas dos pontos, no aparelho; com número ou "Rua…", também /api/enderecos, com pausa de 240 ms, um pedido por vez e
// cache da sessão; o 429 do limite por IP só esvazia a lista, sem erro).
const semAcentoBusca = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

function Busca({ indice, bairros, estacoes, pontosBusca, logradouros, onEscolher, onBairro, onEstacao, onPonto, onEndereco, aoDigitar }) {
  const [texto, setTexto] = useState('');
  const [remotos, setRemotos] = useState([]);
  const buscador = useMemo(() => criarBuscadorEnderecos(), []);
  useEffect(() => {
    const t = texto.trim();
    if (!deveBuscarRemoto(t)) {
      buscador.cancelar();
      setRemotos([]);
      return undefined;
    }
    buscador.pedir(t, { aoResultado: (lista) => setRemotos(lista.slice(0, 4)), aoErro: () => setRemotos([]) });
    return () => buscador.cancelar();
  }, [texto, buscador]);
  const r = useMemo(() => buscarNoMapa(texto, { linhas: indice ?? [], bairros: bairros ?? [], estacoes: estacoes ?? [] }), [texto, indice, bairros, estacoes]);
  const pontos = useMemo(() => buscarPontos(pontosBusca, texto, 5), [pontosBusca, texto]);
  // Endereços sem repetir: nem o mesmo nome duas vezes, nem o nome de um ponto que já está na lista de pontos.
  const enderecos = useMemo(() => {
    const vistos = new Set(pontos.map((p) => normalizarTermo(p.nome)));
    const saida = [];
    for (const x of [...remotos, ...sugerirLogradouros(texto, logradouros ?? [], 4)]) {
      const k = normalizarTermo(x.nome);
      if (vistos.has(k)) continue;
      vistos.add(k);
      saida.push(x);
    }
    return saida.slice(0, 4);
  }, [remotos, logradouros, texto, pontos]);
  const total = r.linhas.length + r.bairros.length + r.estacoes.length + pontos.length + enderecos.length;
  const limpar = () => {
    setTexto('');
    setRemotos([]);
  };
  return (
    <div className="mv-busca">
      <label className="mv-busca__campo">
        <Icone icone={Search01Icon} />
        <span className="visualmente-oculto">Buscar linha, bairro, estação, ponto de ônibus ou endereço</span>
        <input
          type="search"
          value={texto}
          placeholder="Linha, ponto ou endereço"
          autoComplete="off"
          onChange={(ev) => {
            setTexto(ev.target.value);
            aoDigitar?.();
          }}
        />
      </label>
      {total > 0 && (
        <ul className="mv-busca__lista">
          {r.linhas.map(([codigo, nome, , tipo]) => (
            <li key={`l${codigo}`}>
              <button type="button" onClick={() => { limpar(); onEscolher(codigo); }}>
                <strong>{codigo}</strong>
                <span>{rotuloDaLinha(tipo)} · {nome}</span>
              </button>
            </li>
          ))}
          {r.bairros.map((b) => (
            <li key={`b${b.id}`}>
              <button type="button" onClick={() => { limpar(); onBairro(b); }}>
                <strong>{b.nome}</strong>
                <span>Bairro{b.regiao ? ` · ${b.regiao}` : ''}</span>
              </button>
            </li>
          ))}
          {r.estacoes.map((e, k) => (
            <li key={`e${k}${e.nome}`}>
              <button type="button" onClick={() => { limpar(); onEstacao(e); }}>
                <strong>{e.nome}</strong>
                <span>Estação · {NOMES_DO_MODO[e.modo]}</span>
              </button>
            </li>
          ))}
          {pontos.map((p) => (
            <li key={`p${p.id}`}>
              <button type="button" onClick={() => { limpar(); onPonto(p); }}>
                <strong>{p.nome}</strong>
                <span>Ponto de ônibus{p.bairro ? ` · ${p.bairro}` : ''}</span>
              </button>
            </li>
          ))}
          {enderecos.map((x, k) => (
            <li key={`x${k}${x.nome}`}>
              <button type="button" onClick={() => { limpar(); onEndereco(x); }}>
                <strong>{x.nome}</strong>
                <span>Endereço{x.detalhe ? ` · ${x.detalhe}` : ''}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {texto.trim() && indice && total === 0 && <p className="mv-nota">Nada encontrado. Tente o número da linha, o nome do ponto, o bairro ou a rua com número.</p>}
    </div>
  );
}

function CodigoDoVeiculo({ ordem }) {
  if (!ordem) return null;
  return (
    <details className="mv-codigo">
      <summary>
        Código <strong>{ordem}</strong> <span>· o que é isso?</span>
      </summary>
      <small>É o código que o GPS da Prefeitura informa e pode não ser o número pintado na lateral. Para reclamar deste ônibus, informe a linha, o horário e este código.</small>
    </details>
  );
}

/** Botão de voltar um nível (Ônibus → Linha → Início). O "X" só limpa; quem sobe de nível é este. */
function Voltar({ onClick, rotulo = 'Voltar' }) {
  return (
    <button type="button" className="mv-voltar" onClick={onClick} aria-label={rotulo}>
      <Icone icone={ArrowLeft01Icon} />
    </button>
  );
}

/**
 * Estado do sinal numa linha só, que abre para o detalhe. Sem problema: "2.797 ônibus agora · 15:34".
 * Com aviso do feed ou erro: a mesma linha em tom de atenção, sem roubar espaço do mapa.
 */
function EstadoDoSinal({ vivo, aviso, erro, aoTentar, soAviso, contagem, retorno }) {
  if (retorno === 'atualizando') {
    return (
      <p className="mv-status mv-status--atualizando" role="status">
        <span className="mv-status__ponto" aria-hidden="true" />
        <span>Atualizando...</span>
      </p>
    );
  }
  if (retorno === 'lento') {
    return (
      <p className="mv-status mv-status--aviso" role="alert">
        <Icone icone={Alert02Icon} tamanho={16} />
        <span>O sinal ao vivo está demorando. Os ônibus podem estar desatualizados.</span>
        <button type="button" onClick={aoTentar}>
          <Icone icone={RefreshIcon} tamanho={14} /> Atualizar agora
        </button>
      </p>
    );
  }
  if (!vivo && !erro) return soAviso ? null : <p className="mv-status mv-status--vazio">Carregando os ônibus…</p>;
  if (erro) {
    return (
      <p className="mv-status mv-status--aviso" role="alert">
        <Icone icone={Alert02Icon} tamanho={16} />
        <span>Sem dado ao vivo agora. Tentando de novo.</span>
        <button type="button" onClick={aoTentar}>
          <Icone icone={RefreshIcon} tamanho={14} /> Atualizar agora
        </button>
      </p>
    );
  }
  if (soAviso && !aviso) return null;
  return (
    <details className={`mv-status${aviso ? ' mv-status--aviso' : ''}`}>
      <summary>
        {aviso ? <Icone icone={Alert02Icon} tamanho={16} /> : <span className="mv-status__ponto" aria-hidden="true" />}
        <span>
          {aviso ? `Sinal de há ${textoIdade(aviso.idadeS)}` : <><strong>{numero(contagem ? (contagem.onibus ?? 0) + (contagem.brt ?? 0) : vivo.total)}</strong> ônibus agora</>}
          <span className="mv-status__hora"> · {horaRio(vivo.gerado_em)}</span>
        </span>
        <Icone icone={ArrowDown01Icon} tamanho={16} />
      </summary>
      <div className="mv-status__detalhe">
        {aviso && <p>{aviso.texto}</p>}
        <ul className="mv-status__nums" aria-label="Veículos com sinal por modal">
          <li><strong>{numero(contagem?.onibus ?? 0)}</strong> ônibus</li>
          <li><strong>{numero(contagem?.brt ?? 0)}</strong> BRT</li>
          <li><strong>{numero(contagem?.vlt ?? 0)}</strong> VLT</li>
          <li><strong>{numero(vivo.n_linhas ?? vivo.linhas.length)}</strong> linhas</li>
        </ul>
        <p className="mv-status__fonte">GPS da Prefeitura · sinal dos últimos {Math.round(vivo.janela_segundos / 60)} min</p>
        <details className="mv-status__sobre">
          <summary>Sobre os dados</summary>
          <p>Retrato das {horaRio(vivo.gerado_em)} (horário do Rio). O sinal chega com cerca de 1 minuto de atraso.</p>
          {vivo.sem_correspondencia > 0 && (
            <p>{numero(vivo.sem_correspondencia)} veículos mandaram sinal de linhas que o painel ainda não liga ao traçado (cadastro da Prefeitura desatualizado) e não aparecem no mapa.</p>
          )}
          <p>Metrô, trem e barcas aparecem só com o traçado e as estações: as concessionárias não abrem a posição ao vivo deles.</p>
        </details>
      </div>
    </details>
  );
}

/** Distintivo (pílula) do número da linha, na cor do modal. */
function Distintivo({ codigo, modo = 'onibus', cores }) {
  return (
    <span className="mv-badge" style={estiloDoDistintivo(corDaLinha(codigo, modo, cores))}>
      {rotuloDoVeiculo(codigo, modo)}
    </span>
  );
}

export default function MapaVivo() {
  const escuro = useTemaEscuro();
  const conteiner = useRef(null);
  const corpoRef = useRef(null);
  const mapaRef = useRef(null);
  const temaAplicado = useRef(null);
  const estado = useRef({});
  const escolhaRef = useRef(null); // quem quer o próximo toque no mapa (escolher lugar) registra aqui
  const cliquePontoRef = useRef(null);
  const abrirPontoRef = useRef(null);
  const [linhaDoRanking, setLinhaDoRanking] = useState(null);
  const estacaoPendente = useRef(null); // ?estacao= da landing, até as estações carregarem
  const escolherEstacaoRef = useRef(null);
  const abrirLinhaRef = useRef(null);
  const pedidoLinha = useRef(0);
  const memoriaVeiculos = useRef(new Map()); // última leitura aceita de cada veículo (nunca volta no tempo)
  const destaqueRef = useRef({ selecionado: null, sobMouse: null });
  const ultimasFeicoes = useRef([]);
  const todasFeicoes = useRef([]); // todos os veículos desenhados (nas posições lidas)
  // Compositor do Realista (pente-fino de 18/12/2026, ônibus 3D piscando): os blocos 3D seguem SEMPRE as últimas posições que as
  // fontes 2D receberam — a animada (v-anim, cidade e esmaecidos) e, com linha escolhida, a da linha (v-linha) — e são regravados
  // uma vez por ciclo (microtarefa). Antes, três escritores discordavam: o quadro da animação (posição intermediária), o retrato
  // novo (posição lida) e o fim do arraste; os blocos pulavam para trás e para a frente a cada retrato e sumiam na área nova ao
  // arrastar.
  const tresD = useRef({ anim: [], linha: [], pendente: false });
  const rolagem = useRef(0);

  const [vivo, setVivo] = useState(null);
  const [erroVivo, setErroVivo] = useState(null);
  const [retornoAba, setRetornoAba] = useState(null);
  const [indice, setIndice] = useState(null); // linhas do painel (é a lista do Radar)
  const [listaDoMapa, setListaDoMapa] = useState(null); // todas as linhas com traçado, com o BRT
  const linhasDaBusca = useMemo(() => (indice || listaDoMapa ? juntarLinhasDaBusca(indice, listaDoMapa) : null), [indice, listaDoMapa]);
  const [linha, setLinha] = useState(null);
  const [sentido, setSentido] = useState(null);
  const [dadosLinha, setDadosLinha] = useState(null);
  const [estadoLinha, setEstadoLinha] = useState('nenhuma'); // nenhuma | carregando | ok | sem_tracado
  const [agoraApi, setAgoraApi] = useState(null);
  const [veiculo, setVeiculo] = useState(null);
  const [periodos, setPeriodos] = useState(null);
  // Calendário de feriados lido no build (SMTR): sem ele, o alerta de frota não dispara.
  const calendarioFrota = useMemo(() => (periodos?.frota ? { dias_especiais: periodos.frota.dias_especiais, ate: periodos.frota.calendario_ate } : null), [periodos]);
  // Gaveta do celular em três alturas: 'baixa' (só a alça), 'meia' (padrão) e 'alta'. No computador o painel
  // é flutuante e não usa isto.
  const [nivel, setNivel] = useState('meia');
  const [pequena, setPequena] = useState(() => telaPequena());
  const [pontoLinha, setPontoLinha] = useState(null); // parada tocada no traçado da linha: { nome, ordem, sentido }
  const [mapaPronto, setMapaPronto] = useState(false);
  const [anuncio, setAnuncio] = useState('');
  const [copiado, setCopiado] = useState(false);
  const [ponto, setPonto] = useState(null); // { id, cel }
  const [pertoAberto, setPertoAberto] = useState(false);
  const [pertoGeo, setPertoGeo] = useState(null);
  // O ponto tocado no traçado da linha ganha o mesmo marcador amarelo do ponto escolhido em "Perto de mim".
  const pertoNoMapa = useMemo(() => {
    if (!linha || pontoLinha?.lat == null) return pertoGeo;
    const outras = (pertoGeo?.features ?? []).filter((f) => f.properties.tipo !== 'sel');
    return { type: 'FeatureCollection', features: [...outras, { type: 'Feature', geometry: { type: 'Point', coordinates: [pontoLinha.lon, pontoLinha.lat] }, properties: { tipo: 'sel', nome: pontoLinha.nome } }] };
  }, [pertoGeo, pontoLinha, linha]);
  const [favoritas, setFavoritas] = useState([]);
  const [pontosFavoritos, setPontosFavoritos] = useState([]); // [{ id, cel, nome }], só no aparelho
  const [toNoPonto, setToNoPonto] = useState({ estado: 'livre', texto: '' }); // botão "Tô no ponto!"
  const [avisarTodasAoAbrir, setAvisarTodasAoAbrir] = useState(null); // id do ponto que abre já com o aviso de todas as linhas
  const [agora, setAgora] = useState(() => Date.now());
  const [camadas, setCamadas] = useState(camadasPadrao);
  const [barcas, setBarcas] = useState(null); // resposta de /api/barcas (sinal AIS); null = desligada ou sem sinal
  const [trilhos, setTrilhos] = useState(null);
  const [trilhoSel, setTrilhoSel] = useState(null);
  const [bairros, setBairros] = useState(null); // índice local dos bairros, baixado quando a pessoa digita
  const [pontosBusca, setPontosBusca] = useState(null); // índice de pontos pelo nome (Rodada B), idem
  const [logradouros, setLogradouros] = useState(null); // ruas dos pontos de ônibus, idem
  const [bairroSel, setBairroSel] = useState(null);
  const [origemInicial, setOrigemInicial] = useState(null);
  const aoLugarRef = useRef(null);
  const [lugares, setLugares] = useState({ casa: null, trabalho: null });
  const [escolhendoLugar, setEscolhendoLugar] = useState(null); // 'casa' | 'trabalho' | null
  const [geo, setGeo] = useState({ estado: 'ocioso', texto: '' });
  const [menuAberto, setMenuAberto] = useState(false);
  const [opcoes, setOpcoes] = useState(() => lerOpcoes());
  const [temaEscolha, setTemaEscolha] = useState(() => temaDaBarra());
  const [seguindo, setSeguindo] = useState(false);
  const [frente, setFrente] = useState(null); // trecho à frente do ônibus selecionado + próximos pontos (GeoJSON)
  // Foco da linha aberta: o que a pessoa religou nas Camadas com a linha aberta ({ linha, valores }); some ao fechar (lib/mapa-camadas.js).
  const [foco, setFoco] = useState(null);
  // "Mostrar ônibus previstos (estimativa)" do cartão da linha: desligado por padrão e a cada linha aberta.
  const [previstosLigados, setPrevistosLigados] = useState(false);
  const [tracosFav, setTracosFav] = useState({});
  const tracosPedidos = useRef(new Set());
  const ultimaPosSeguida = useRef(null);
  const [coresLinhas, setCoresLinhas] = useState(null); // código da linha -> "rrggbb" (cor oficial do GTFS)
  const [coresPessoais, setCoresPessoais] = useState({}); // linha -> "#rrggbb" escolhida pela pessoa para o traçado (só neste aparelho)
  const [alertas, setAlertas] = useState(() => lerAlertas()); // sinos ligados (aviso de chegada perto)
  const [avisosSino, setAvisosSino] = useState([]);
  const [somLigado, setSomLigado] = useState(() => lerSom());
  const [permissaoNotif, setPermissaoNotif] = useState(() => (typeof Notification === 'undefined' ? 'indisponivel' : Notification.permission));
  const memoriaSino = useRef(new Map());
  const sinoRef = useRef({ alertas: [], somLigado: true });
  const pontosVistaRef = useRef(null); // todos os pontos de ônibus da tela (zoom >= 15), direto na fonte do mapa
  const [painelFechado, setPainelFechado] = useState(false); // desktop: painel recolhido para a esquerda
  const maplibreRef = useRef(null);
  const bootRef = useRef(null); // o mapa criado fora do React (lib/mapa-boot.js)
  const marcadorRef = useRef(null);
  // GPS contínuo (lib/mapa-gps.js): desligado | acompanhando | livre
  const [modoGps, setModoGps] = useState('desligado');
  const modoGpsRef = useRef('desligado');
  const rastreioRef = useRef(null);
  const posGpsRef = useRef(null); // última posição lida { lat, lon, precisao }
  const refRastreio = useRef({ camera: null, busca: null }); // onde a câmera e a busca de pontos foram atualizadas pela última vez
  const painelFechadoRef = useRef(false);
  painelFechadoRef.current = painelFechado;
  const [boasVindas, setBoasVindas] = useState(() => precisaDeBoasVindas()); // primeira visita: abre a apresentação
  const [rankingsAberto, setRankingsAberto] = useState(false);
  const [radarLigado, setRadarLigado] = useState(false);
  const [radarAba, setRadarAba] = useState('lento'); // 'lento' (retenções, com pontos no mapa) ou 'linhas' (linhas com demora, ônibus em destaque)
  // Camadas e dados que não aparecem na primeira tela (trilhos, prédios 3D, Barcas, índice da busca, avisos de trânsito):
  // só depois que os ônibus foram desenhados, para não disputarem rede e processador com eles na abertura.
  const [secundariasLiberadas, setSecundariasLiberadas] = useState(false);
  const secundariasRef = useRef(false);
  secundariasRef.current = secundariasLiberadas;
  const [querIndice, setQuerIndice] = useState(false); // a pessoa começou a digitar na busca: o índice das linhas vem já
  const [radarSel, setRadarSel] = useState(null); // retenção escolhida (no mapa ou na lista): { lat, lon }
  const selecionarRadarRef = useRef(null);
  const seguirRef = useRef(null); // { linha, ordem } do ônibus que a câmera acompanha quadro a quadro
  const entrandoNoSeguir = useRef(false); // a câmera ainda está indo até o ônibus: não travar nela ainda
  const realistaRef = useRef(false);

  // Só muda quando chega retrato novo ou a cada 15 s (não a cada renderização): quem depende disto
  // (o "perto de mim") não refaz as contas sem necessidade.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const deslocamentoS = useMemo(() => (vivo ? Math.max(0, (Date.now() - Date.parse(vivo.gerado_em)) / 1000) : 0), [vivo, agora]);
  // Traçado permanente das linhas com ★ ("Traçado das minhas linhas"): cada linha na sua cor.
  const modosDoVivo = vivo?.modos;
  const linhasDoVivo = vivo?.linhas;
  const favTracados = useMemo(
    () => ({
      type: 'FeatureCollection',
      features: favoritas.flatMap((c) => {
        const d = tracosFav[c];
        if (!d?.sentidos) return [];
        const cor = corDaLinha(c, modosDoVivo?.[linhasDoVivo?.indexOf(c)] ?? 'onibus', coresLinhas);
        return d.sentidos.map((s) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: decodificarPolilinha(s.tracado) }, properties: { linha: c, cor } }));
      }),
    }),
    [favoritas, tracosFav, modosDoVivo, linhasDoVivo, coresLinhas],
  );
  const radar = useRadar({ ligado: radarLigado, vivo, indice, agora, calendario: calendarioFrota });
  const radarEstado = useMemo(() => ({ ligado: radarLigado, aba: radarAba, codigos: radar.codigosCriticos, retencoes: radar.retencoes }), [radarLigado, radarAba, radar.codigosCriticos, radar.retencoes]);
  selecionarRadarRef.current = setRadarSel;
  // A retenção escolhida acompanha o trecho entre um retrato e outro: vale a mais próxima, até 350 m do ponto guardado.
  const radarSelIdx = useMemo(() => {
    if (!radarSel) return -1;
    let melhor = -1;
    let dmin = 350;
    radar.retencoes.forEach((r, i) => {
      const d = Math.hypot((r.lat - radarSel.lat) * 110540, (r.lon - radarSel.lon) * 102600);
      if (d < dmin) {
        dmin = d;
        melhor = i;
      }
    });
    return melhor;
  }, [radarSel, radar.retencoes]);
  // Pontos do Radar no mapa: UM por retenção real da lista (todas, sem teto), desenhados no canvas. As linhas com demora não têm
  // um lugar só, então não ganham ponto: seus ônibus ficam em destaque e as demais linhas esmaecem (marcarRadar).
  const radarItens = useMemo(() => {
    if (!radarLigado || radarAba !== 'lento') return [];
    return radar.retencoes.map((r, i) => ({
      id: `r${i}`,
      tipo: 'retencao',
      lat: r.lat,
      lon: r.lon,
      texto: String(r.veiculos),
      sel: i === radarSelIdx,
      titulo: `${r.veiculos} ônibus quase parados`,
    }));
  }, [radarLigado, radarAba, radar.retencoes, radarSelIdx]);
  const realistaEfetivo = opcoes.realista && !aparelhoFraco() && !semMovimento();
  realistaRef.current = realistaEfetivo;
  // Cor pessoal do traçado: vale sempre que for viva; se some no fundo, ganha o contorno forte e mais grosso (lib/mapa-tracado.js).
  const estiloTracado = linha ? estiloDoTracadoEscolhido(coresPessoais[linha], escuro ? 'escuro' : 'claro') : null;
  estado.current = { barcas, vivo, linha, sentido, dadosLinha, deslocamentoS, perto: pertoNoMapa, camadas, trilhos, bairro: bairroSel, cores: coresLinhas, pontosVista: pontosVistaRef.current, opcoes, favoritas, foco, favTracados, radar: radarEstado, radarItens, corTracado: estiloTracado?.nucleo ?? null, contornoTracado: estiloTracado?.reforcado ? estiloTracado.contorno : null, frente };

  // --- anéis de destaque (veículo selecionado e veículo sob o mouse) -------------------------------
  // `animado` = quadro do movimento suave (posições intermediárias): é nele que a câmera acompanha o ônibus seguido.
  const refazer3d = useCallback(() => {
    const t = tresD.current;
    if (t.pendente) return;
    t.pendente = true;
    queueMicrotask(() => {
      t.pendente = false;
      const map = mapaRef.current;
      if (!map || !realistaRef.current) return;
      atualizarOnibus3d(map, estado.current.linha ? [...t.linha, ...t.anim] : t.anim, temaAplicado.current);
    });
  }, []);
  useEffect(() => {
    fonteAnimada.aoEscrever = (_map, escritas) => {
      tresD.current.anim = escritas;
      refazer3d();
    };
    return () => {
      fonteAnimada.aoEscrever = null;
    };
  }, [refazer3d]);
  const destacar = useCallback((features, animado = false) => {
    const map = mapaRef.current;
    const novas = Boolean(features) && features !== ultimasFeicoes.current;
    if (features) ultimasFeicoes.current = features;
    // Só regrava o destaque se ele mudou de verdade (um retrato sem novidade para o selecionado não toca a fonte).
    const fonteDestaque = map?.getSource('v-dest');
    if (fonteDestaque) {
      const dados = destaqueGeoJson(ultimasFeicoes.current, destaqueRef.current);
      const texto = JSON.stringify(dados);
      if (ultimoDestaque.current.fonte !== fonteDestaque || ultimoDestaque.current.texto !== texto) {
        ultimoDestaque.current = { fonte: fonteDestaque, texto };
        fonteDestaque.setData(dados);
      }
    }
    // Com linha escolhida, os ônibus dela vêm daqui (quadro da animação ou retrato). Retrato novo com a animação rodando não mexe:
    // o próximo quadro já traz a posição certa (a lida pularia para a frente e voltaria). Os esmaecidos vêm da v-anim (aoEscrever).
    if (novas && estado.current.linha && (animado || !animacaoDosOnibus.ativa)) {
      tresD.current.linha = features.filter((f) => f.properties?.esm !== 1);
      refazer3d();
    }
    const alvo = seguirRef.current;
    if (map && alvo && animado && features && !entrandoNoSeguir.current) {
      const f = features.find((x) => x.properties.linha === alvo.linha && x.properties.ordem === alvo.ordem);
      if (f) map.jumpTo({ center: f.geometry.coordinates });
    }
  }, []);
  const ultimoDestaque = useRef({ fonte: null, texto: '' });
  const aplicarNoMapa = useCallback((opcoesDoDesenho) => {
    const map = mapaRef.current;
    if (!map) return;
    todasFeicoes.current = usarEstadoNoMapa(map, estado.current, opcoesDoDesenho?.fimDaAnimacao ? { fimDaAnimacao: true } : undefined);
    destacar(todasFeicoes.current);
  }, [destacar]);

  // --- posições ao vivo -------------------------------------------------------------------------
  // Com o intervalo curto (12 s) dois pedidos podem se cruzar (ciclo + volta à aba): a resposta de um pedido mais antigo
  // que já foi superado por uma resposta aplicada nunca sobrescreve a mais nova.
  const pedidoVivo = useRef({ ultimo: 0, aplicado: 0 });
  const ultimoRetratoEm = useRef(0); // quando o último retrato foi aplicado (hora do aparelho)
  // Etapa 5 (lib/mapa-carga.js): o pedido segue a tela (clusters no zoom de cidade, caixa no de rua) e vira o retrato inteiro quando
  // alguma parte do mapa precisa da cidade toda. `necessidade` é atualizada a cada renderização; `ultimoPedido` é o que está na tela.
  const necessidade = useRef({ linha: null, tudo: false });
  const ultimoPedido = useRef(null);
  const pedidoAgora = useCallback(() => {
    const map = mapaRef.current;
    let tela = { zoom: ZOOM_INICIAL, limites: null };
    if (map) {
      const b = map.getBounds();
      tela = { zoom: map.getZoom(), limites: [[b.getWest(), b.getSouth()], [b.getEast(), b.getNorth()]] };
    }
    const { linha: l, tudo } = necessidade.current;
    return { ...pedidoDaTela({ tela, linha: l, tudo }), linha: l, tela };
  }, []);
  necessidade.current = {
    linha: linha ?? veiculo?.linha ?? null,
    tudo: Boolean(radarLigado || alertas.length > 0 || rankingsAberto || menuAberto || pertoAberto || opcoes.soMinhas),
  };
  const emVoo = useRef(null); // url do pedido que está saindo agora (não repete o mesmo enquanto ele não volta)
  const buscarVivo = useCallback(async () => {
    const numero = ++pedidoVivo.current.ultimo;
    const pedido = pedidoAgora();
    emVoo.current = pedido.url;
    try {
      // Abertura: o retrato que o <head> já pediu (scripts/mapa-cabecalho.js), em paralelo ao JavaScript do mapa. Se ele falhou,
      // é velho demais ou não é o pedido desta tela, segue o pedido normal. O ciclo de 12 s pede com no-store: o navegador guarda a
      // resposta por alguns segundos e um ciclo de 12 s cairia nessa janela e leria o retrato anterior.
      const inicial = retratoDoCabecalho(pedido.url);
      let corpo = inicial ? await inicial : null;
      if (!corpo) {
        const r = await fetch(pedido.url, { cache: 'no-store', headers: { Accept: 'application/json' } });
        const tipo = r.headers.get('Content-Type') ?? '';
        if (!tipo.includes('json')) throw new Error(`HTTP ${r.status}`);
        corpo = await r.json();
      }
      if (corpo.situacao !== 'ok') throw new Error(corpo.mensagem || corpo.situacao);
      if (numero < pedidoVivo.current.aplicado) return true; // chegou depois de um pedido mais novo: descarta
      pedidoVivo.current.aplicado = numero;
      ultimoPedido.current = pedido;
      // Na abertura e depois de uma pausa longa a memória recomeça das leituras anteriores REAIS que o próprio retrato traz (ant):
      // os ônibus já deslizam entre duas posições oficiais, sem esperar o segundo retrato e sem apagar nada da tela.
      const agoraMs = Date.now();
      prepararMemoria(memoriaVeiculos.current, corpo, tracadoPreparado, { pausaLonga: ultimoRetratoEm.current > 0 && agoraMs - ultimoRetratoEm.current > 30_000 });
      ultimoRetratoEm.current = agoraMs;
      // O retrato chega "estabilizado": veículo nunca volta no tempo nem no traçado (ver mapa-movimento.js).
      setVivo(estabilizarRetrato(memoriaVeiculos.current, corpo, tracadoPreparado));
      setErroVivo(null);
      return true;
    } catch (e) {
      setErroVivo(e.message || 'erro');
      return false;
    } finally {
      if (emVoo.current === pedido.url) emVoo.current = null;
    }
  }, [pedidoAgora]);

  // A tela mudou (arrastou, deu zoom) ou mudou o que o mapa precisa (abriu linha, Radar, sino...): pede na hora se o retrato da
  // tela não serve mais; senão espera o ciclo de 12 s.
  const chaveNecessidade = `${necessidade.current.linha}|${necessidade.current.tudo}`;
  useEffect(() => {
    const map = mapaRef.current;
    if (!mapaPronto || !map) return undefined;
    let adiar = 0;
    const conferir = () => {
      window.clearTimeout(adiar);
      adiar = window.setTimeout(() => {
        const novo = pedidoAgora();
        if (emVoo.current === novo.url || pedidoServe(ultimoPedido.current, novo, novo.tela)) return;
        buscarVivo();
      }, 250);
    };
    conferir();
    map.on('moveend', conferir);
    return () => {
      window.clearTimeout(adiar);
      map.off('moveend', conferir);
    };
  }, [mapaPronto, chaveNecessidade, pedidoAgora, buscarVivo]);

  // Barcas ao vivo (sinal AIS): consulta /api/barcas a cada 30 s, só com a camada ligada e a aba visível. Resposta desligada
  // (sem coletor ou sem chave) ou erro = nenhuma barca no mapa, só o tracejado (fallback silencioso).
  useEffect(() => {
    if (!mapaPronto || !secundariasLiberadas || !camadas.barcas) return undefined;
    let vivoAinda = true;
    const buscar = async () => {
      if (document.hidden) return;
      try {
        const r = await fetch('/api/barcas', { headers: { Accept: 'application/json' } });
        const corpo = r.ok ? await r.json() : null;
        if (vivoAinda) setBarcas(corpo?.ativo ? corpo : null);
      } catch {
        if (vivoAinda) setBarcas(null);
      }
    };
    buscar();
    const relogio = window.setInterval(buscar, INTERVALO_BARCAS_MS);
    document.addEventListener('visibilitychange', buscar);
    return () => {
      vivoAinda = false;
      window.clearInterval(relogio);
      document.removeEventListener('visibilitychange', buscar);
    };
  }, [mapaPronto, secundariasLiberadas, camadas.barcas]);

  // Tracejado das Barcas em movimento calmo (só com a camada ligada, aba visível e sem "reduzir movimento").
  // O módulo da animação só baixa quando ela vai rodar (depois que os ônibus aparecem).
  useEffect(() => {
    if (!mapaPronto || !secundariasLiberadas || !camadas.barcas) return undefined;
    let ativo = true;
    let parar = null;
    import('./animar-barcas.js').then(({ animarBarcas }) => {
      if (ativo) parar = animarBarcas(mapaRef.current, { ligada: true });
    });
    return () => {
      ativo = false;
      parar?.();
    };
  }, [mapaPronto, secundariasLiberadas, camadas.barcas, opcoes, escuro]);

  // Dicas próprias (tooltip na identidade do Gabinete) no lugar do balão nativo do navegador.
  // (módulo à parte: só faz diferença com o mouse em cima de algo, não precisa estar no JavaScript da abertura)
  useEffect(() => {
    let ativo = true;
    let desfazer = null;
    import('../../lib/mapa-dicas.js').then(({ instalarDicas }) => {
      if (ativo) desfazer = instalarDicas(document.body);
    });
    return () => {
      ativo = false;
      desfazer?.();
    };
  }, []);

  useEffect(() => {
    let parar = false;
    let falhas = 0;
    let relogio;
    const ciclo = async () => {
      if (parar) return;
      if (!document.hidden) {
        const ok = await buscarVivo();
        falhas = ok ? 0 : Math.min(falhas + 1, ESPERA_ERRO_MAX);
      }
      relogio = window.setTimeout(ciclo, INTERVALO_MS * 2 ** falhas / (falhas ? 2 : 1));
    };
    ciclo();
    // Volta à aba (regras em lib/mapa-aba.js): só o visibilitychange conta (nada de "focus", que dispara a cada clique fora
    // e dentro da janela). Fora por menos de 15 s, ou com a última leitura de menos de 12 s: não faz nada (sem pedido, sem
    // aviso). Numa ausência longa o pedido é SILENCIOSO: a tela segue como está e, quando o retrato chega (já com ant → atual),
    // os ônibus deslizam direto. "Atualizando..." só aparece se o sinal na tela já passa de 60 s ou se o pedido demora mais
    // de 4 s; "demorando" com o botão, se passar de 10 s ou falhar. "online" (voltou a internet) e "pageshow" vindo do cache
    // de páginas do navegador valem como volta, pela idade da leitura.
    let saiuEm = document.hidden ? Date.now() : null;
    let limiteLento;
    let limiteMuito;
    const voltou = async (ev) => {
      if (document.hidden) {
        saiuEm ??= Date.now();
        return;
      }
      if (ev?.type === 'pageshow' && !ev.persisted) return;
      const agoraMs = Date.now();
      const idadeLeituraMs = ultimoRetratoEm.current ? agoraMs - ultimoRetratoEm.current : Infinity;
      const ausenteMs = saiuEm != null ? agoraMs - saiuEm : ev?.type === 'online' || ev?.type === 'pageshow' ? idadeLeituraMs : null;
      saiuEm = null;
      const { buscar, avisarJa } = decidirVoltaDaAba({ ausenteMs, idadeLeituraMs });
      if (!buscar) return;
      window.clearTimeout(limiteLento);
      window.clearTimeout(limiteMuito);
      if (avisarJa) setRetornoAba('atualizando');
      else limiteLento = window.setTimeout(() => setRetornoAba((r) => r ?? 'atualizando'), PEDIDO_LENTO_MS);
      limiteMuito = window.setTimeout(() => setRetornoAba((r) => (r === 'atualizando' ? 'lento' : r)), PEDIDO_MUITO_LENTO_MS);
      const ok = await buscarVivo();
      window.clearTimeout(limiteLento);
      window.clearTimeout(limiteMuito);
      setRetornoAba(ok ? null : 'lento');
    };
    document.addEventListener('visibilitychange', voltou);
    window.addEventListener('pageshow', voltou);
    window.addEventListener('online', voltou);
    return () => {
      parar = true;
      window.clearTimeout(relogio);
      window.clearTimeout(limiteLento);
      window.clearTimeout(limiteMuito);
      window.removeEventListener('pageshow', voltou);
      window.removeEventListener('online', voltou);
      document.removeEventListener('visibilitychange', voltou);
    };
  }, [buscarVivo]);

  useEffect(() => {
    setFavoritas(lerFavoritas());
    setPontosFavoritos(lerPontosFavoritos());
    setLugares(lerLugares());
  }, []);
  useEffect(() => {
    const t = window.setInterval(() => setAgora(Date.now()), 15_000);
    return () => window.clearInterval(t);
  }, []);

  // A barra lateral NUNCA perde a posição da rolagem numa atualização em segundo plano: o painel não
  // é remontado e, por garantia, se a rolagem voltar ao topo sozinha logo após um retrato novo, ela é
  // devolvida (o evento `scroll` registra o que a própria pessoa fez, então rolar até o topo vale).
  const aoRolar = useCallback((ev) => {
    rolagem.current = ev.currentTarget.scrollTop;
  }, []);
  useLayoutEffect(() => {
    const c = corpoRef.current;
    if (c && rolagem.current > 0 && c.scrollTop === 0) c.scrollTop = rolagem.current;
  }, [vivo, agora]);

  // Trocou de tela dentro do painel (Menu, linha, ônibus, ponto, trilho): a rolagem volta ao topo, para o título
  // e o começo da tela nova aparecerem sempre. Atualização em segundo plano não passa por aqui (chaves estáveis).
  const irAoTopo = useCallback(() => {
    rolagem.current = 0;
    const c = corpoRef.current;
    if (c) c.scrollTop = 0;
    window.requestAnimationFrame(() => {
      if (corpoRef.current) corpoRef.current.scrollTop = 0;
    });
  }, []);
  const chaveDaTela = `${menuAberto ? 'menu' : ''}|${linha ?? ''}|${veiculo ? `${veiculo.linha}:${veiculo.ordem}` : ''}|${ponto?.id ?? ''}|${pertoAberto ? 'perto' : ''}|${trilhoSel?.id ?? trilhoSel ?? ''}|${bairroSel?.nome ?? ''}`;
  useLayoutEffect(() => {
    irAoTopo();
  }, [chaveDaTela, irAoTopo]);

  // Cores oficiais das linhas (route_color do GTFS da SMTR, ~10 KB): sem elas, a cor padrão do modal.
  // Já pedidas no <head> (src/scripts/mapa-cabecalho.js), junto com o retrato: os ônibus pintam na cor certa no primeiro quadro.
  useEffect(() => {
    const doCabecalho = window.__coresIniciais;
    window.__coresIniciais = undefined;
    const pedir = () => fetch('/dados/vivo/cores.json').then((r) => (r.ok ? r.json() : null));
    (doCabecalho ? doCabecalho.then((d) => d ?? pedir()) : pedir())
      .then((d) => d?.cores && setCoresLinhas(d.cores))
      .catch(() => {});
  }, []);

  // Libera as camadas secundárias no primeiro momento livre depois que os ônibus foram desenhados (ou 4 s depois do mapa
  // pronto, se o retrato não vier).
  useEffect(() => {
    if (secundariasLiberadas || !mapaPronto) return undefined;
    const liberar = () => setSecundariasLiberadas(true);
    if (!vivo && !erroVivo) {
      const t = window.setTimeout(liberar, 4000);
      return () => window.clearTimeout(t);
    }
    let ocioso = 0;
    const quadro = requestAnimationFrame(() => {
      ocioso = 'requestIdleCallback' in window ? window.requestIdleCallback(liberar, { timeout: 1500 }) : window.setTimeout(liberar, 300);
    });
    return () => {
      cancelAnimationFrame(quadro);
      if (ocioso) ('cancelIdleCallback' in window ? window.cancelIdleCallback(ocioso) : window.clearTimeout(ocioso));
    };
  }, [secundariasLiberadas, mapaPronto, vivo, erroVivo]);

  // --- sino: aviso de proximidade ----------------------------------------------------------------
  sinoRef.current = { alertas, somLigado };
  const mostrarAviso = useCallback((texto) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setAvisosSino((v) => [...v, { id, texto }].slice(-3));
    window.setTimeout(() => setAvisosSino((v) => v.filter((a) => a.id !== id)), 25_000);
    return id;
  }, []);
  // Liga/desliga o sino de uma linha num lugar. O AudioContext é liberado já no clique (gesto do usuário), senão o navegador bloqueia o som depois.
  const alternarSino = useCallback(
    (novo) => {
      liberarAudio();
      const ligando = !sinoRef.current.alertas.some((a) => chaveDoAlerta(a) === chaveDoAlerta(novo));
      setAlertas((l) => {
        const n = alternarAlerta(l, novo);
        guardarAlertas(n);
        return n;
      });
      if (ligando) {
        pedirNotificacao().then(setPermissaoNotif); // sem travar: se negar, o aviso na tela e o som continuam
        mostrarAviso(
          ehAlertaDoPonto(novo)
            ? `Aviso ligado: ${linhasDoAlerta(novo) === 1 ? 'a linha' : `as ${linhasDoAlerta(novo)} linhas`} de ${novo.alvoNome ?? 'este ponto'} ${linhasDoAlerta(novo) === 1 ? 'vai' : 'vão'} avisar quando chegar perto. Cada ônibus avisa uma vez.`
            : `Aviso ligado: a linha ${novo.linha} vai avisar quando chegar perto${novo.alvoNome ? ` de ${novo.alvoNome}` : ''}.`,
        );
      }
    },
    [mostrarAviso],
  );
  const cancelarSino = useCallback((a) => {
    setAlertas((l) => {
      const n = l.filter((x) => chaveDoAlerta(x) !== chaveDoAlerta(a));
      guardarAlertas(n);
      return n;
    });
  }, []);
  useEffect(() => {
    if (!vivo) return;
    const { alertas: lista, somLigado: som } = sinoRef.current;
    const achados = conferirProximidade(vivo, lista, memoriaSino.current);
    if (!achados.length) return;
    for (const a of achados) {
      const texto = textoDoAviso(a.alerta, a.metros, a.linha);
      mostrarAviso(texto);
      notificar('Ônibus chegando perto', texto, `sino-${a.linha}-${a.ordem}`);
    }
    if (som) tocarAviso();
  }, [vivo, mostrarAviso]);
  const mudarSom = useCallback(() => {
    liberarAudio();
    setSomLigado((s) => {
      guardarSom(!s);
      return !s;
    });
  }, []);
  const testarSom = useCallback(() => {
    liberarAudio();
    tocarAviso();
  }, []);
  // Cor do traçado escolhida pela pessoa (por linha, só no aparelho).
  const corDaLinhaAberta = linha ? coresPessoais[linha] ?? null : null;
  useEffect(() => {
    if (!linha || coresPessoais[linha] !== undefined) return;
    let c = null;
    try {
      c = localStorage.getItem(`mapa-cor-linha:${linha}`);
    } catch {
      /* sem armazenamento */
    }
    setCoresPessoais((o) => ({ ...o, [linha]: c && /^#[0-9a-f]{6}$/i.test(c) ? c : null }));
  }, [linha, coresPessoais]);
  const escolherCor = useCallback(
    (cor) => {
      if (!linha) return;
      try {
        if (cor) localStorage.setItem(`mapa-cor-linha:${linha}`, cor);
        else localStorage.removeItem(`mapa-cor-linha:${linha}`);
      } catch {
        /* sem armazenamento */
      }
      setCoresPessoais((o) => ({ ...o, [linha]: cor }));
    },
    [linha],
  );

  // --- lista de linhas (busca) -------------------------------------------------------------------
  // Na abertura, só depois dos ônibus; já, se a pessoa digita na busca, abre uma linha ou liga o Radar.
  const precisaIndice = secundariasLiberadas || querIndice || Boolean(linha) || radarLigado;
  useEffect(() => {
    if (!precisaIndice || indice) return;
    carregarListaDeLinhas().then((d) => setListaDoMapa(d.lista));
    fetch('/dados/landing/indice.json')
      .then((r) => r.json())
      .then((d) => {
        const c = d.colunas;
        setIndice(d.linhas.map((l) => [l[c.indexOf('codigo')], l[c.indexOf('nome')], l[c.indexOf('consorcio')]]));
      })
      .catch(() => setIndice([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [precisaIndice]);

  // --- linha escolhida --------------------------------------------------------------------------
  const abrirLinha = useCallback(async (codigo, sentidoInicial = null) => {
    // O VLT não tem arquivo de traçado do GTFS (o dele está em trilhos.json): abre o cartão do VLT e
    // não pede /dados/vivo/linhas/<código>.json, que daria 404.
    if (/^VLT/i.test(codigo)) {
      pedidoLinha.current += 1;
      setLinha(null);
      setSentido(null);
      setDadosLinha(null);
      setAgoraApi(null);
      setVeiculo(null);
      setEstadoLinha('nenhuma');
      setPonto(null);
      setBairroSel(null);
      setTrilhoSel({ modo: 'vlt', nome: 'VLT Carioca', estacao: false, geral: true });
      setNivel((n) => (n === 'baixa' ? 'meia' : n));
      return;
    }
    const pedido = ++pedidoLinha.current;
    setRankingsAberto(false);
    setLinha(codigo);
    setSentido(sentidoInicial);
    setPonto(null);
    setVeiculo(null);
    setDadosLinha(null);
    setAgoraApi(null);
    setEstadoLinha('carregando');
    setNivel((n) => (n === 'baixa' ? 'meia' : n));
    setPontoLinha(null);
    setTrilhoSel(null);
    setBairroSel(null);
    try {
      const r = await fetch(`/dados/vivo/linhas/${encodeURIComponent(codigo)}.json`);
      if (!r.ok) throw new Error('sem traçado');
      const dados = await r.json();
      if (pedido !== pedidoLinha.current) return;
      setDadosLinha(dados);
      setEstadoLinha('ok');
    } catch {
      if (pedido === pedidoLinha.current) setEstadoLinha('sem_tracado');
    }
    // "GPS ligado": quantos veículos mandaram sinal na API centralizada (mesma camada do cartão da linha).
    try {
      const r = await fetch(`/api/agora?linha=${encodeURIComponent(codigo)}`, { headers: { Accept: 'application/json' } });
      const corpo = await r.json();
      if (pedido === pedidoLinha.current) setAgoraApi(corpo);
    } catch {
      /* sem o "GPS ligado" o cartão segue com o resto */
    }
  }, []);

  abrirLinhaRef.current = abrirLinha;

  const fechar = useCallback(() => {
    pedidoLinha.current += 1;
    setLinha(null);
    setSentido(null);
    setDadosLinha(null);
    setAgoraApi(null);
    setVeiculo(null);
    setEstadoLinha('nenhuma');
    setFoco(null);
    setPrevistosLigados(false);
  }, []);

  // --- "perto de mim": origem (Casa, Trabalho, localização) escolhida no alto do painel ----------
  const pararRastreio = useCallback(() => {
    rastreioRef.current?.parar();
    rastreioRef.current = null;
    posGpsRef.current = null;
    refRastreio.current = { camera: null, busca: null };
    modoGpsRef.current = 'desligado';
    setModoGps('desligado');
  }, []);
  useEffect(() => () => rastreioRef.current?.parar(), []); // ao sair do mapa o watchPosition é desligado
  const mudarModoGps = useCallback((evento) => {
    const novo = proximoModoGps(modoGpsRef.current, evento);
    modoGpsRef.current = novo;
    setModoGps(novo);
    return novo;
  }, []);
  const usarOrigem = useCallback(
    (o) => {
      if (o.fonte !== 'gps') pararRastreio(); // escolher Casa, Trabalho, bairro ou outro lugar desliga o GPS
      fechar();
      setPonto(null);
      setBairroSel(null);
      setGeo({ estado: 'ocioso', texto: '' });
      setOrigemInicial({ ...o, em: Date.now() });
      setPertoAberto(true);
    },
    [fechar, pararRastreio],
  );
  // A cada posição do GPS: ponto azul e halo em tempo real; câmera só se andou mais que ~12 m (e só no modo "acompanhando");
  // pontos em volta e distâncias a pé só se andou mais que ~45 m.
  const aoPosicaoGps = useCallback(
    (pos, primeira) => {
      posGpsRef.current = pos;
      if (modoGpsRef.current === 'desligado') return;
      if (primeira) {
        refRastreio.current = { camera: pos, busca: pos };
        usarOrigem({ lat: pos.lat, lon: pos.lon, fonte: 'gps', precisao: pos.precisao });
        return;
      }
      marcadorRef.current?.atualizar({ lat: pos.lat, lon: pos.lon, precisao: pos.precisao, fonte: 'gps' });
      const passo = passoDoRastreio({ modo: modoGpsRef.current, ref: refRastreio.current, pos });
      const map = mapaRef.current;
      if (passo.camera && map && !seguirRef.current) {
        refRastreio.current.camera = pos;
        map.easeTo({ center: [pos.lon, pos.lat], duration: semMovimento() ? 0 : DURACAO_CAMERA_MS, easing: (x) => 1 - (1 - x) ** 2 });
      }
      if (passo.busca) {
        refRastreio.current.busca = pos;
        setOrigemInicial({ lat: pos.lat, lon: pos.lon, fonte: 'gps', precisao: pos.precisao, em: Date.now(), silencioso: true });
      }
    },
    [usarOrigem],
  );
  const pedirLocalizacao = useCallback(() => {
    const interno = ehNavegadorInterno(navigator.userAgent);
    if (!navigator.geolocation) {
      setGeo({ estado: 'indisponivel', texto: textoErroLocalizacao(0, interno) });
      setPertoAberto(true);
      return;
    }
    // watchPosition: o ponto azul acompanha a pessoa andando (lib/mapa-gps.js). Um watch por vez; desliga ao limpar.
    pararRastreio();
    setGeo({ estado: 'pedindo', texto: 'Procurando a sua localização…' });
    modoGpsRef.current = 'acompanhando';
    setModoGps('acompanhando');
    const rastreio = criarRastreioGps({
      geolocation: navigator.geolocation,
      documento: document,
      aoPosicao: aoPosicaoGps,
      aoErro: (erro, primeira) => {
        if (primeira) {
          pararRastreio();
          setGeo({ estado: 'erro', texto: textoErroLocalizacao(erro.code, interno && erro.code === 1) });
          setPertoAberto(true); // mostra "Escolher outro lugar no mapa"
        } else if (erro.code === 1) {
          pararRastreio(); // permissão retirada no meio do caminho
        } // timeout ou sinal fraco depois da primeira leitura: segue com a última posição, sem avisar
      },
    });
    rastreioRef.current = rastreio;
    rastreio.iniciar();
  }, [pararRastreio, aoPosicaoGps]);
  // Sai de "perto de mim": tira o marcador e os pontos em volta e devolve o painel à tela inicial.
  const limparLocalizacao = useCallback(() => {
    pararRastreio();
    escolhaRef.current = null;
    setEscolhendoLugar(null);
    setPertoAberto(false);
    setOrigemInicial(null);
    setPertoGeo(null);
    setPonto(null);
    setGeo({ estado: 'ocioso', texto: '' });
  }, [pararRastreio]);
  // Botão de GPS da régua: desligado → acompanhando; livre → centraliza e volta a acompanhar; acompanhando → desliga.
  const aoBotaoGps = useCallback(() => {
    const modo = modoGpsRef.current;
    if (modo === 'acompanhando') {
      limparLocalizacao();
      return;
    }
    if (modo === 'livre') {
      mudarModoGps('toque');
      const p = posGpsRef.current;
      const map = mapaRef.current;
      if (p && map) {
        refRastreio.current.camera = p;
        map.easeTo({ center: [p.lon, p.lat], zoom: Math.max(map.getZoom(), 15.5), padding: margemDoMapa(), duration: semMovimento() ? 0 : 700 });
      }
      return;
    }
    pedirLocalizacao();
  }, [limparLocalizacao, mudarModoGps, pedirLocalizacao]);
  // Arrastar o mapa solta a câmera, mas o ponto azul continua andando (modo "livre").
  useEffect(() => {
    const map = mapaRef.current;
    if (modoGps !== 'acompanhando' || !map || !mapaPronto) return undefined;
    const soltar = (ev) => ev.originalEvent && mudarModoGps('arrastou');
    map.on('dragstart', soltar);
    return () => map.off('dragstart', soltar);
  }, [modoGps, mapaPronto, mudarModoGps]);
  const abrirPonto = useCallback((p) => {
    setPonto({ id: p.id, cel: p.cel });
    setPertoAberto(true);
    setPainelFechado(false);
    setNivel((n) => (n === 'baixa' ? 'meia' : n));
  }, []);
  abrirPontoRef.current = abrirPonto;
  const favoritarPonto = useCallback((p) => setPontosFavoritos(alternarPontoFavorito(p)), []);
  const avisouTodas = useCallback(() => setAvisarTodasAoAbrir(null), []);

  // "Tô no ponto!" (Rodada B): um toque usa o GPS uma vez, acha o ponto de ônibus mais perto (até 600 m), abre o cartão dele e
  // já liga o aviso de todas as linhas que passam ali. A posição fica no aparelho: só as células H3 em volta são baixadas.
  const irAoPonto = useCallback(() => {
    liberarAudio(); // dentro do toque: o som do aviso fica liberado
    const interno = ehNavegadorInterno(navigator.userAgent);
    if (!navigator.geolocation) {
      setToNoPonto({ estado: 'erro', texto: textoErroLocalizacao(0, interno) });
      return;
    }
    setToNoPonto({ estado: 'pedindo', texto: 'Procurando o ponto mais perto de você…' });
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude: lat, longitude: lon } = pos.coords;
          const { gridDisk, latLngToCell } = await import('h3-js');
          const celulas = await Promise.all(gridDisk(latLngToCell(lat, lon, 8), 1).map((c) => carregarCelula(c)));
          const pontos = [];
          for (const c of celulas) if (c) for (const [id, nome, plat, plon] of c.pontos) pontos.push({ id, nome, lat: plat, lon: plon, cel: c.celula });
          const achado = pontoMaisPerto(pontos, lat, lon, LIMITE_PONTO_PERTO_M);
          if (!achado) {
            setToNoPonto({ estado: 'erro', texto: `Nenhum ponto de ônibus a menos de ${textoDistancia(LIMITE_PONTO_PERTO_M)} de você, no cadastro da Prefeitura (GTFS). Escolha um ponto no mapa.` });
            return;
          }
          setToNoPonto({ estado: 'livre', texto: '' });
          setAvisarTodasAoAbrir(achado.id);
          abrirPonto(achado);
        } catch {
          setToNoPonto({ estado: 'erro', texto: 'Não foi possível carregar os pontos em volta agora. Tente de novo em instantes.' });
        }
      },
      (erro) => setToNoPonto({ estado: 'erro', texto: textoErroLocalizacao(erro?.code ?? 0, interno) }),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 },
    );
  }, [abrirPonto]);
  const usarLugar = useCallback(
    (nome) => {
      // Segundo toque no mesmo botão: desseleciona e fecha o campo de busca.
      if (origemInicial?.fonte === nome || escolhendoLugar === nome) {
        limparLocalizacao();
        return;
      }
      if (lugares[nome]) {
        usarOrigem({ ...lugares[nome], fonte: nome });
        return;
      }
      // Ainda não definido: o próximo toque no mapa define e já usa.
      setEscolhendoLugar(nome);
      escolhaRef.current = (lat, lon) => {
        setLugares(salvarLugar(nome, { lat, lon }));
        setEscolhendoLugar(null);
        usarOrigem({ lat, lon, fonte: nome });
      };
    },
    [lugares, usarOrigem, origemInicial, escolhendoLugar, limparLocalizacao],
  );
  // Esquecer Casa/Trabalho: apaga do estado, do aparelho (localStorage) e do mapa.
  const esquecerLugar = useCallback(
    (nome) => {
      setLugares(salvarLugar(nome, null));
      limparLocalizacao();
    },
    [limparLocalizacao],
  );
  // Menu do marcador de Casa/Trabalho no mapa: esquecer ou trocar o endereço.
  aoLugarRef.current = (nome, acao, novo) => {
    if (acao === 'esquecer') esquecerLugar(nome);
    else if (acao === 'mover' && novo) {
      setLugares(salvarLugar(nome, { lat: novo.lat, lon: novo.lon }));
      usarOrigem({ lat: novo.lat, lon: novo.lon, fonte: nome });
    } else {
      limparLocalizacao();
      setEscolhendoLugar(nome);
      escolhaRef.current = (lat, lon) => {
        setLugares(salvarLugar(nome, { lat, lon }));
        setEscolhendoLugar(null);
        usarOrigem({ lat, lon, fonte: nome });
      };
    }
  };
  const cancelarEscolhaLugar = useCallback(() => {
    escolhaRef.current = null;
    setEscolhendoLugar(null);
  }, []);

  // Estado inicial vindo do endereço, e o botão "voltar" do navegador.
  useEffect(() => {
    const dar = () => {
      const { linha: l, sentido: s, ponto: p } = lerEstadoDoEndereco(location.search);
      estacaoPendente.current = l || p ? null : lerEstacaoDoEndereco(location.search);
      if (l) abrirLinha(l, s);
      else {
        fechar();
        setPonto(p);
        if (p) setPertoAberto(true);
      }
    };
    dar();
    window.addEventListener('popstate', dar);
    return () => window.removeEventListener('popstate', dar);
  }, [abrirLinha, fechar]);

  useEffect(() => {
    if (!mapaPronto) return;
    const alvo = `${location.pathname}${montarBusca({ linha, sentido, ponto })}`;
    if (alvo !== `${location.pathname}${location.search}`) history.pushState(null, '', alvo);
  }, [linha, sentido, ponto, mapaPronto]);

  useEffect(() => {
    if (!secundariasLiberadas) return;
    fetch('/dados/vivo/rotas.json')
      .then((r) => r.json())
      .then((d) => setPeriodos(d.periodos ?? null))
      .catch(() => {});
  }, [secundariasLiberadas]);

  // --- mapa -------------------------------------------------------------------------------------
  // O mapa nasce FORA do React (lib/mapa-boot.js, chamado no HTML), assim que o MapLibre chega, com o estilo pronto de
  // /api/estilo (ou a cópia do aparelho). Aqui a ilha só o adota: move o <div> do mapa para dentro dela e liga cliques,
  // camadas e ônibus. Se o estilo já carregou antes da adoção, as camadas entram na hora.
  useEffect(() => {
    let cancelado = false;
    let limpar = null;
    const boot = adotarMapaBoot(conteiner.current);
    bootRef.current = boot;
    boot.pronto.then(() => {
      if (cancelado || !boot.mapa) return;
      maplibreRef.current = boot.maplibre;
      limpar = iniciarMapa(boot);
    });
    return () => {
      cancelado = true;
      limpar?.();
      encerrarMapaBoot(boot);
      bootRef.current = null;
    };
    function iniciarMapa(boot) {
      const maplibregl = boot.maplibre;
      temaAplicado.current = boot.tema;
      const map = boot.mapa;
      // Pílulas, setas e pontos são desenhados sob demanda, pelo nome (mapa-imagens.js).
      map.setMissingStyleImageResolver((id) => {
        if (map.hasImage(id)) return;
        const imagem = criarImagem(id);
        if (imagem) map.addImage(id, imagem.data, imagem.opcoes);
      });
      mapaRef.current = map;
      // Gancho para os testes de navegador (tests-e2e/): devolve o mapa só enquanto ele tem estilo (antes de carregar e depois de
      // remove(), map.style é nulo e consultas como querySourceFeatures falham).
      Object.defineProperty(conteiner.current, '__mapa', { configurable: true, get: () => (map.style ? map : undefined) });
      map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: 'Dados: SMTR/Prefeitura do Rio (CC BY 4.0)' }), 'bottom-right');

      // A atribuição começa fechada (só o "i"): o texto inteiro abre ao tocar e não cobre o mapa.
      const atribuicao = conteiner.current.querySelector('.maplibregl-ctrl-attrib');
      atribuicao?.removeAttribute('open');
      atribuicao?.classList.remove('maplibregl-compact-show');
      const aoCarregarEstilo = () => {
        instalarCamadas(map, CORES[temaAplicado.current], { detalhado: estado.current.opcoes.detalhado });
        instalarFonteAnimada(map);
        // Prédios em 3D: na abertura só depois que os ônibus aparecem (efeito do "mapa3d", com secundariasLiberadas);
        // numa troca de tema, já.
        if (estado.current.opcoes.mapa3d && secundariasRef.current) aplicarMapa3d(map, CORES[temaAplicado.current], true, { semMovimento: semMovimento(), aparelhoFraco: aparelhoFraco() });
        aplicarOnibusRealista(map, CORES[temaAplicado.current], realistaRef.current, estado.current.opcoes.detalhado);
        aplicarNoMapa();
        setMapaPronto(true);
      };
      map.on('style.load', aoCarregarEstilo);
      if (boot.estiloCarregado) aoCarregarEstilo();

      // --- clique e passar o mouse: UMA escolha de alvo para tudo -------------------------------
      // Caixa de folga em volta do ponteiro (14 a 18 px) e prioridade Veículo > Agrupamento >
      // Ponto/Estação > Trilho > Mapa (mapa-toque.js). Funciona com ônibus pequenos e em movimento.
      const CAMADAS_ALVO = ['radar-nucleo', 'v-linha', 'v-linha-rotulo', 'v-cidade', 'v-anim', 'v-rotulo', 'barcas-vivo', 'v-cluster', 'perto-pts', 'pts-todos', 'pts', 'cong-l', 'tril-e', 'term-miolo', 'term-aro', 'term-halo', 'tril-l', 'tril-l-trem'];
      const dedoGrosso = () => matchMedia('(pointer: coarse)').matches;
      const acharAlvo = (pontoNaTela, original) => {
        const camadasAlvo = CAMADAS_ALVO.filter((id) => map.getLayer(id));
        if (!camadasAlvo.length) return null;
        const folga = Math.max(folgaDoEvento(original), dedoGrosso() ? FOLGA_TOQUE_PX : 0);
        const achadas = map.queryRenderedFeatures(caixaEmVolta(pontoNaTela, folga), { layers: camadasAlvo });
        return escolherAlvo(achadas, pontoNaTela, (c) => map.project(c));
      };
      const mudarSobMouse = (alvo) => {
        const veic = alvo?.tipo === 'veiculo' ? alvo.feature : null;
        const chave = veic ? chaveDeFeicao(veic.properties) : null;
        const antes = destaqueRef.current.sobMouse;
        if (!antes && !veic) return;
        if (antes && veic && antes.chave === chave && chave) return;
        destaqueRef.current.sobMouse = veic ? { chave, coordenadas: veic.geometry.coordinates, props: veic.properties } : null;
        destacar();
      };
      let quadro = 0;
      let ultimo = null;
      let radarSobMouse = null; // id da feição do Radar sob o ponteiro (ela cresce um pouco)
      map.on('mousemove', (ev) => {
        ultimo = ev;
        if (quadro) return;
        quadro = requestAnimationFrame(() => {
          quadro = 0;
          const e = ultimo;
          if (escolhaRef.current) {
            map.getCanvas().style.cursor = 'crosshair';
            return;
          }
          const alvo = acharAlvo(e.point, e.originalEvent);
          map.getCanvas().style.cursor = alvo ? 'pointer' : '';
          radarSobMouse = realcarRadar(map, radarSobMouse, alvo?.tipo === 'radar' ? alvo.feature.id ?? null : null);
          mudarSobMouse(alvo);
        });
      });
      map.getCanvas().addEventListener('mouseleave', () => {
        map.getCanvas().style.cursor = '';
        radarSobMouse = realcarRadar(map, radarSobMouse, null);
        mudarSobMouse(null);
      });
      map.on('click', async (ev) => {
        // Modo "escolher no mapa": o próximo toque define o lugar (e não abre outra coisa).
        if (escolhaRef.current) {
          const escolher = escolhaRef.current;
          escolhaRef.current = null;
          map.getCanvas().style.cursor = '';
          escolher(ev.lngLat.lat, ev.lngLat.lng);
          return;
        }
        const alvo = acharAlvo(ev.point, ev.originalEvent);
        if (!alvo) return;
        const f = alvo.feature;
        const p = f.properties;
        if (alvo.tipo === 'radar') {
          // Retenção: seleciona o item na lista do Radar (que rola até ele) e aproxima o mapa.
          selecionarRadarRef.current?.({ lat: Number(p.lat), lon: Number(p.lon) });
          map.easeTo({ center: f.geometry.coordinates, zoom: Math.max(map.getZoom(), 16), padding: margemDoMapa(), animate: !semMovimento() });
        } else if (alvo.tipo === 'veiculo') {
          setVeiculo({ linha: p.linha, modo: p.modo, sentido: Number(p.sentido), idade: Number(p.idade), ordem: p.ordem || '', em: Date.now(), coordenadas: f.geometry.coordinates, props: p });
          setNivel((n) => (n === 'baixa' ? 'meia' : n));
        } else if (alvo.tipo === 'barca') {
          abrirCartaoDaBarca(maplibregl, map, f, estado.current.barcas?.aviso ?? 'Sinal aberto de rádio marítimo (AIS) · não fornecido pelo Estado');
        } else if (alvo.tipo === 'cluster') {
          // Célula dos clusters do servidor que ficou sozinha (sem cluster_id): aproxima dois níveis.
          const zoom = p.cluster_id != null ? (await map.getSource('v-cidade').getClusterExpansionZoom(p.cluster_id)) + 0.5 : map.getZoom() + 2;
          map.easeTo({ center: f.geometry.coordinates, zoom, animate: !semMovimento() });
        } else if (alvo.tipo === 'ponto') {
          if (f.layer.id === 'perto-pts' || f.layer.id === 'pts-todos') abrirPontoRef.current?.(p);
          else if (f.layer.id === 'tril-e' || f.layer.id.startsWith('term-')) setTrilhoSel({ modo: p.modo, nome: p.nome, estacao: true });
          else setPontoLinha({ nome: p.nome, ordem: Number(p.ordem), sentido: Number(p.sentido), lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0] });
        } else if (alvo.tipo === 'trajeto') {
          abrirLinhaRef.current?.(p.linha, Number.isInteger(Number(p.sentido)) ? Number(p.sentido) : null);
        } else if (alvo.tipo === 'trilho') {
          setTrilhoSel({ modo: p.modo, nome: p.nome, estacao: false });
        }
      });
      // Os blocos 3D acompanham a câmera pela fonte animada: ela é reescrita ao arrastar (a cada 250 ms) e ao parar
      // (instalarFonteAnimada), e cada escrita dela refaz o 3D com o tamanho do zoom de agora (compositor tresD).
      // O mapa em si é removido em encerrarMapaBoot (saída da ilha).
      return () => {
        mapaRef.current = null;
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Veículo selecionado: anel de destaque e cartão no topo do painel (visível, sem rolar).
  useEffect(() => {
    destaqueRef.current.selecionado = veiculo ? { chave: chaveDeFeicao(veiculo), coordenadas: veiculo.coordenadas, props: veiculo.props } : null;
    destacar();
    if (veiculo) corpoRef.current?.scrollTo({ top: 0 });
  }, [veiculo, destacar]);

  // Movimento suave entre duas leituras, pelo traçado (zoom 13+, só o que está na tela): módulo
  // carregado depois da primeira pintura do mapa (ver <Movimento> na saída).
  const redesenharEstado = useCallback(() => aplicarNoMapa({ fimDaAnimacao: true }), [aplicarNoMapa]);

  // Troca de tema: o estilo inteiro é trocado e as camadas voltam no "style.load".
  useEffect(() => {
    const map = mapaRef.current;
    // O hook começa em "claro" e só depois lê o tema real: o valor certo vem direto do <html>.
    const tema = document.documentElement.dataset.theme === 'dark' ? 'escuro' : 'claro';
    if (!map || temaAplicado.current === tema) return;
    temaAplicado.current = tema;
    // Estilo pronto do outro tema (aparelho -> /api/estilo -> OpenFreeMap direto); as camadas voltam no "style.load".
    trocarTemaDoMapa(bootRef.current ?? window.__mapaBoot, map, tema);
  }, [escuro]);

  // Tema: o botão da barra do topo e o "Tema" das Camadas falam do mesmo valor (localStorage "painel-tema").
  useEffect(() => {
    setTemaEscolha(temaDaBarra());
  }, [escuro]);
  const escolherTema = useCallback((t) => {
    definirTemaDaPagina(t);
    setTemaEscolha(t);
  }, []);
  const mudarOpcao = useCallback((chave, valor) => {
    setOpcoes((o) => {
      const novo = { ...o, [chave]: valor };
      guardarOpcoes(novo);
      return novo;
    });
  }, []);
  // Camadas com uma linha aberta: os chips e o "Traçado das minhas linhas" mexem no foco dela (as escolhas guardadas não mudam e
  // voltam ao fechar). Sem linha, e no "Todos os pontos", mexem nas escolhas.
  const mudarCamada = useCallback((id, ligada) => {
    if (linha && id !== 'pontos') setFoco((f) => mudarFoco(f, linha, { [id]: ligada }));
    else setCamadas((c) => ({ ...c, [id]: ligada }));
  }, [linha]);
  const mudarOpcaoNaTela = useCallback((chave, valor) => {
    if (linha && chave === 'tracadoMinhas') setFoco((f) => mudarFoco(f, linha, { tracadoMinhas: valor }));
    else mudarOpcao(chave, valor);
  }, [linha, mudarOpcao]);
  // Ônibus: Simples | Pílula | Realista. O Realista liga também o mapa 3D (câmera inclinada e prédios em volume).
  const mudarOnibus = useCallback((modo) => {
    setOpcoes((o) => {
      const novo = { ...o, realista: modo === 'realista', detalhado: modo !== 'simples', ...(modo === 'realista' ? { mapa3d: true } : {}) };
      guardarOpcoes(novo);
      return novo;
    });
  }, []);

  // Ônibus simples ou detalhado, e mapa 2D ou 3D (prédios só em aparelho que aguenta e sem "reduzir movimento").
  useEffect(() => {
    const map = mapaRef.current;
    if (!map || !mapaPronto) return;
    aplicarEstiloOnibus(map, CORES[temaAplicado.current], opcoes.detalhado);
    aplicarOnibusRealista(map, CORES[temaAplicado.current], realistaEfetivo, opcoes.detalhado);
    if (realistaEfetivo) {
      tresD.current.anim = escreverAnimada(map, { forcarPilulas: true });
      refazer3d();
    }
  }, [opcoes.detalhado, realistaEfetivo, mapaPronto, refazer3d]);
  useEffect(() => {
    const map = mapaRef.current;
    if (map && mapaPronto && secundariasLiberadas) aplicarMapa3d(map, CORES[temaAplicado.current], opcoes.mapa3d, { semMovimento: semMovimento(), aparelhoFraco: aparelhoFraco() });
  }, [opcoes.mapa3d, mapaPronto, secundariasLiberadas]);

  // Ônibus previstos (estimativa, lib/mapa-previsto.js): só com a linha aberta e o interruptor ligado. A posição depende só do
  // relógio: é recalculada a cada 1 s (avança suave pelo traçado) ou a cada 30 s com "reduzir movimento", e para com a aba oculta.
  const sentidoDoCartao = sentido ?? dadosLinha?.sentidos?.[0]?.id ?? null;
  const previstoDaLinha = useMemo(() => (linha && dadosLinha ? previstoAgora(dadosLinha, sentidoDoCartao, agora) : null), [linha, dadosLinha, sentidoDoCartao, agora]);
  useEffect(() => {
    const fonte = () => mapaRef.current?.getSource('v-prev');
    if (!mapaPronto) return undefined;
    const pronto = previstosLigados && linha && dadosLinha && sentidoDoCartao != null ? prepararSentido(dadosLinha, sentidoDoCartao) : null;
    if (!pronto) {
      fonte()?.setData(VAZIO);
      return undefined;
    }
    const desenhar = () => {
      if (document.hidden) return;
      const t = Date.now();
      fonte()?.setData(previstosGeoJson(previstoAgora(dadosLinha, sentidoDoCartao, t), pronto.tracado, t, pontoNoTracado));
    };
    desenhar();
    const relogio = setInterval(desenhar, semMovimento() ? 30_000 : 1000);
    document.addEventListener('visibilitychange', desenhar);
    return () => {
      clearInterval(relogio);
      document.removeEventListener('visibilitychange', desenhar);
      fonte()?.setData(VAZIO);
    };
  }, [mapaPronto, previstosLigados, linha, dadosLinha, sentidoDoCartao, escuro]);

  // Traçado das linhas com ★: baixa cada arquivo uma vez, só se a opção estiver ligada (nas escolhas ou no foco da linha aberta).
  const tela = camadasNaTela(camadas, opcoes, linha, foco);
  const tracadoMinhasNaTela = tela.opcoes.tracadoMinhas;
  useEffect(() => {
    if (!tracadoMinhasNaTela) return;
    for (const c of favoritas) {
      if (/^VLT/i.test(c) || tracosPedidos.current.has(c)) continue;
      tracosPedidos.current.add(c);
      fetch(`/dados/vivo/linhas/${encodeURIComponent(c)}.json`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => d && setTracosFav((t) => ({ ...t, [c]: d })))
        .catch(() => {});
    }
  }, [tracadoMinhasNaTela, favoritas]);

  // "Seguir este ônibus": a câmera acompanha o veículo a cada retrato novo e solta se a pessoa arrastar o mapa.
  useEffect(() => {
    if (!veiculo) setSeguindo(false);
  }, [veiculo]);
  // Liga/desliga a trava da câmera: a partir daqui cada quadro do movimento suave leva o centro do mapa junto com o ônibus
  // (ver `destacar`). Primeiro a câmera vai até ele (e aproxima, se estiver longe); depois trava.
  useEffect(() => {
    const map = mapaRef.current;
    if (!seguindo || !veiculo || !map) {
      seguirRef.current = null;
      entrandoNoSeguir.current = false;
      return undefined;
    }
    seguirRef.current = veiculo.ordem ? { linha: veiculo.linha, ordem: veiculo.ordem } : null; // sem código do veículo, só a leitura nova leva a câmera
    const alvo = (vivo && acharVeiculo(vivo, { linha: veiculo.linha, ordem: veiculo.ordem }, veiculo.coordenadas)) || null;
    const centro = alvo ? [alvo.lon, alvo.lat] : veiculo.coordenadas;
    entrandoNoSeguir.current = true;
    const liberar = () => {
      entrandoNoSeguir.current = false;
    };
    map.once('moveend', liberar);
    const reserva = window.setTimeout(liberar, 2000); // se por algum motivo o fim do movimento não vier, a câmera trava mesmo assim
    map.easeTo({ center: centro, zoom: Math.max(map.getZoom(), 15.5), padding: margemDoMapa(), duration: semMovimento() ? 0 : 700 });
    return () => {
      window.clearTimeout(reserva);
      map.off('moveend', liberar);
      seguirRef.current = null;
      entrandoNoSeguir.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seguindo]);
  useEffect(() => {
    const map = mapaRef.current;
    if (!seguindo || !map || !mapaPronto) return undefined;
    const soltar = (ev) => ev.originalEvent && setSeguindo(false);
    map.on('dragstart', soltar);
    return () => map.off('dragstart', soltar);
  }, [seguindo, mapaPronto]);
  useEffect(() => {
    const map = mapaRef.current;
    if (!seguindo) {
      ultimaPosSeguida.current = null;
      return;
    }
    if (!map || !vivo || !veiculo) return;
    const alvo = acharVeiculo(vivo, { linha: veiculo.linha, ordem: veiculo.ordem }, ultimaPosSeguida.current ?? veiculo.coordenadas);
    if (!alvo) return;
    ultimaPosSeguida.current = [alvo.lon, alvo.lat];
    // Sem movimento suave rodando (zoom longe, "reduzir movimento" ou ônibus parado) a câmera segue a leitura nova; com ele, quem leva a
    // câmera é cada quadro da animação (destacar), e este movimento é interrompido por eles.
    if (!entrandoNoSeguir.current) map.easeTo({ center: [alvo.lon, alvo.lat], padding: margemDoMapa(), duration: semMovimento() ? 0 : 1200 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vivo, seguindo]);

  // Dados novos (posições, linha, sentido) vão para o mapa.
  useEffect(() => {
    // Sem `isStyleLoaded()`: ele fica falso enquanto os tiles carregam e os dados se perderiam.
    // usarEstadoNoMapa ignora fontes que ainda não existem (troca de tema em andamento).
    if (mapaRef.current && mapaPronto) aplicarNoMapa();
  }, [vivo, barcas, linha, sentido, dadosLinha, pertoNoMapa, mapaPronto, camadas, trilhos, bairroSel, coresLinhas, opcoes, favoritas, foco, favTracados, radarEstado, radarItens, coresPessoais, frente, aplicarNoMapa]);

  // Todos os pontos de ônibus da tela, em zoom próximo (>= 15): baixa só as células H3 que cobrem a tela, depois de
  // o mapa parar de mexer. A camada "Pontos de ônibus" liga e desliga. Com uma linha escolhida valem só os pontos dela.
  useEffect(() => {
    const map = mapaRef.current;
    if (!map || !mapaPronto) return undefined;
    let temporizador = 0;
    let pedido = 0;
    let chaveAtual = null; // células da tela já desenhadas: se nenhuma célula nova entrou, nada é refeito
    const colocar = (dados) => {
      if (!dados) chaveAtual = null;
      pontosVistaRef.current = dados;
      map.getSource('pts-todos')?.setData(dados ?? { type: 'FeatureCollection', features: [] });
    };
    const atualizar = async () => {
      const meu = ++pedido;
      if (!camadas.pontos || linha || map.getZoom() < ZOOM_PONTOS_MIN) {
        if (pontosVistaRef.current) colocar(null);
        return;
      }
      const b = map.getBounds();
      const celulas = await celulasDaCaixa({ oeste: b.getWest(), sul: b.getSouth(), leste: b.getEast(), norte: b.getNorth() });
      if (meu !== pedido || celulas.length > MAX_CELULAS) return;
      const chave = chaveDeCelulas(celulas);
      if (chave === chaveAtual) return; // arrastou ou deu zoom dentro das mesmas células: nenhum arquivo novo, nenhum setData
      const dados = await pontosDasCelulas(celulas);
      if (meu === pedido) {
        chaveAtual = chave;
        colocar(dados);
      }
    };
    const agendar = () => {
      window.clearTimeout(temporizador);
      temporizador = window.setTimeout(atualizar, 250);
    };
    map.on('moveend', agendar);
    agendar();
    return () => {
      pedido += 1;
      window.clearTimeout(temporizador);
      map.off('moveend', agendar);
    };
  }, [mapaPronto, camadas.pontos, linha]);

  // "Minha localização": marcador próprio (ponto azul com borda branca, halo de precisão e pulso), sempre por cima.
  const eu = useMemo(() => pertoGeo?.features.find((f) => f.properties.tipo === 'eu') ?? null, [pertoGeo]);
  useEffect(() => {
    const map = mapaRef.current;
    const ml = maplibreRef.current;
    if (!map || !ml || !mapaPronto) return;
    if (!eu) {
      marcadorRef.current?.remover();
      marcadorRef.current = null;
      return;
    }
    const [lon, lat] = eu.geometry.coordinates;
    // Com o GPS contínuo ligado, a posição do ponto azul é sempre a última lida (a origem dos pontos em volta só muda a cada ~45 m).
    const gps = eu.properties.fonte === 'gps' && modoGpsRef.current !== 'desligado' ? posGpsRef.current : null;
    const dados = { lat: gps?.lat ?? lat, lon: gps?.lon ?? lon, precisao: gps?.precisao ?? eu.properties.precisao, fonte: eu.properties.fonte };
    if (marcadorRef.current) marcadorRef.current.atualizar(dados);
    else marcadorRef.current = criarMarcadorLocalizacao(ml, map, dados, (nome, acao, novo) => aoLugarRef.current?.(nome, acao, novo));
  }, [eu, mapaPronto]);
  useEffect(() => () => marcadorRef.current?.remover(), []);

  // Traçado e estações do metrô, trem, VLT e barcas: só baixam depois que os ônibus aparecem (~14 KB).
  useEffect(() => {
    if (!mapaPronto || !secundariasLiberadas || trilhos) return;
    let vivo = true;
    fetch('/dados/vivo/trilhos.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => vivo && d && setTrilhos(d))
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [mapaPronto, secundariasLiberadas, trilhos]);

  // Depois que os ônibus aparecem, adianta o "perto de mim" (h3-js) para o primeiro toque ser rápido.
  useEffect(() => {
    if (!mapaPronto || !secundariasLiberadas) return undefined;
    // Só com o aparelho ocioso e fora de conexão lenta / economia de dados / pouca memória: ali o bloco baixa quando a pessoa abre.
    const rede = navigator.connection;
    const poupar = Boolean(rede && (rede.saveData || /^(slow-2g|2g|3g)$/.test(rede.effectiveType ?? '') || (rede.rtt ?? 0) >= 400)) || (navigator.deviceMemory !== undefined && navigator.deviceMemory <= 2);
    if (poupar) return undefined;
    const carregar = () => import('./PertoDeMim.jsx');
    if ('requestIdleCallback' in window) {
      const id = window.requestIdleCallback(carregar, { timeout: 8000 });
      return () => window.cancelIdleCallback(id);
    }
    const t = window.setTimeout(carregar, 4000);
    return () => window.clearTimeout(t);
  }, [mapaPronto, secundariasLiberadas]);

  // Margem do enquadramento: deixa o painel (desktop) ou a gaveta (celular) fora da área útil.
  const margemDoMapa = () => {
    const pequena = telaPequena();
    return { top: 70, bottom: pequena ? Math.round(innerHeight * 0.45) : 50, left: pequena ? 30 : painelFechadoRef.current ? 90 : 440, right: pequena ? 30 : 90 };
  };

  // Ao carregar uma linha, enquadra o traçado (ou, sem traçado, os ônibus dela).
  useEffect(() => {
    const map = mapaRef.current;
    if (!map || !mapaPronto || !linha) return;
    let pontos = [];
    if (dadosLinha) pontos = dadosLinha.sentidos.flatMap((s) => decodificarPolilinha(s.tracado));
    else if (estadoLinha === 'sem_tracado' && vivo) pontos = veiculosGeoJson(vivo, { linha }).features.map((f) => f.geometry.coordinates);
    const caixa = limitesDe(pontos);
    if (!caixa) return;
    map.fitBounds(caixa, { padding: margemDoMapa(), maxZoom: 16, animate: !semMovimento() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dadosLinha, estadoLinha, mapaPronto, linha]);

  const estacoesBusca = useMemo(() => (trilhos ? indexarEstacoes(trilhos) : []), [trilhos]);
  // ?estacao=<nome> (vindo da busca da landing): assim que as estações chegam, centraliza nela, uma vez.
  useEffect(() => {
    const nome = estacaoPendente.current;
    if (!nome || !estacoesBusca.length || !mapaPronto) return;
    const chave = semAcentoBusca(nome);
    const e = estacoesBusca.find((x) => semAcentoBusca(x.nome) === chave);
    estacaoPendente.current = null;
    if (e) escolherEstacaoRef.current?.(e);
  }, [estacoesBusca, mapaPronto]);
  const carregarBairros = useCallback(() => {
    setQuerIndice(true);
    if (!pontosBusca) {
      setPontosBusca({ pontos: [] }); // marca "carregando"
      fetch('/dados/vivo/pontos-busca.json')
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => setPontosBusca(d?.pontos ? d : null))
        .catch(() => setPontosBusca(null));
      carregarLogradouros().then(setLogradouros);
    }
    if (bairros) return;
    setBairros([]); // marca "carregando" para não pedir de novo
    fetch('/dados/mapa/bairros.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setBairros(indexarBairros(d)))
      .catch(() => setBairros(null));
  }, [bairros, pontosBusca]);
  const escolherEndereco = (x) => usarOrigem({ lat: x.lat, lon: x.lon, fonte: 'mapa', nome: x.nome });
  const escolherBairro = (b) => {
    setRankingsAberto(false);
    setBairroSel(b);
    setTrilhoSel(null);
    const map = mapaRef.current;
    if (!map) return;
    map.fitBounds([[b.caixa[0], b.caixa[1]], [b.caixa[2], b.caixa[3]]], { padding: margemDoMapa(), maxZoom: 15.5, animate: !semMovimento() });
  };
  // Modo (onibus | brt | vlt) de uma linha pelo retrato ao vivo; sem sinal agora, o BRT não se distingue (cai em ônibus).
  const modoDaLinha = (codigo) => vivo?.modos?.[vivo.linhas.indexOf(codigo)] ?? (/^VLT/i.test(codigo) ? 'vlt' : 'onibus');
  const voarPara = useCallback((lat, lon, zoom) => {
    const map = mapaRef.current;
    if (!map) return;
    map.easeTo({ center: [lon, lat], zoom, padding: margemDoMapa(), animate: !semMovimento() });
  }, []);
  // Ponto escolhido na linha (pela linha do tempo ou pelo campo "Qual é o seu ponto"): centraliza nele e lista os ônibus da
  // linha que ainda vão passar ali (Rodada B).
  useEffect(() => {
    if (pontoLinha?.lat != null) voarPara(pontoLinha.lat, pontoLinha.lon, 16);
    // Velocidade típica da cidade (última fonte do "a X min daqui"): só baixa quando há ponto escolhido. Vale a partir do retrato seguinte.
    if (pontoLinha) carregarVelocidadeTipica();
  }, [pontoLinha, voarPara]);
  const chegadasPontoLinha = useMemo(
    () => (pontoLinha && linha && dadosLinha && Number.isInteger(pontoLinha.sentido) ? chegadasNoPontoDaLinha({ dadosLinha, sentidoId: pontoLinha.sentido, ordemPonto: pontoLinha.ordem, linha, vivo, deslocamentoS }) : null),
    [pontoLinha, linha, dadosLinha, vivo, deslocamentoS],
  );
  const escolherEstacao = (e) => {
    setRankingsAberto(false);
    setBairroSel(null);
    setTrilhoSel({ modo: e.modo, nome: e.nome, estacao: true });
    voarPara(e.centro[1], e.centro[0], 15);
  };
  escolherEstacaoRef.current = escolherEstacao;

  // --- textos do cartão -------------------------------------------------------------------------
  const resumoLinha = linha && vivo ? contarDaLinha(vivo, linha) : null;
  const veiculosDaLinhaModo = (linha && vivo ? vivo.modos?.[vivo.linhas.indexOf(linha)] : null) ?? 'onibus';
  const nomeLinha = dadosLinha?.nome ?? linhasDaBusca?.find(([c]) => c === linha)?.[1] ?? '';
  const destinoDe = (id) => dadosLinha?.sentidos.find((s) => s.id === id)?.destino;

  useEffect(() => {
    // Anúncio para leitor de tela só ao escolher a linha (não a cada atualização de 30 s).
    if (estadoLinha === 'ok' || estadoLinha === 'sem_tracado') {
      setAnuncio(`Linha ${linha} selecionada${nomeLinha ? `: ${nomeLinha}` : ''}.`);
    } else if (estadoLinha === 'nenhuma') setAnuncio('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estadoLinha, linha]);

  const compartilhar = async () => {
    const endereco = `${location.origin}${location.pathname}${montarBusca({ linha, sentido, ponto })}`;
    try {
      if (navigator.share) await navigator.share({ title: `Linha ${linha} ao vivo`, url: endereco });
      else {
        await navigator.clipboard.writeText(endereco);
        setCopiado(true);
        window.setTimeout(() => setCopiado(false), 2500);
      }
    } catch {
      /* a pessoa cancelou o compartilhamento */
    }
  };

  // Sino do cartão da linha: se há um ponto escolhido na linha do tempo, avisa para ele; senão, usa a sua localização (já ligada ou pedida agora).
  const sinoDaLinha = () => {
    if (alertas.some((a) => a.linha === linha)) {
      liberarAudio();
      setAlertas((l) => {
        const n = l.filter((a) => a.linha !== linha);
        guardarAlertas(n);
        return n;
      });
      return;
    }
    const com = (alvo) => alternarSino({ linha, sentido: Number.isInteger(sentido) ? sentido : null, ...alvo });
    if (pontoLinha?.lat != null) {
      com({ alvoId: `${linha}:${pontoLinha.ordem}:${pontoLinha.sentido}`, alvoNome: pontoLinha.nome, lat: pontoLinha.lat, lon: pontoLinha.lon, sentido: Number.isInteger(pontoLinha.sentido) ? pontoLinha.sentido : null });
      return;
    }
    liberarAudio();
    const aviso = () => mostrarAviso('Para avisar, toque num ponto da linha do tempo ou permita a sua localização e toque no sino de novo.');
    const [lon, lat] = eu?.geometry.coordinates ?? [];
    if (Number.isFinite(lat)) {
      com({ alvoNome: 'você', lat, lon });
      return;
    }
    if (!navigator.geolocation) {
      aviso();
      return;
    }
    navigator.geolocation.getCurrentPosition((pos) => com({ alvoNome: 'você', lat: pos.coords.latitude, lon: pos.coords.longitude }), aviso, { timeout: 10_000, maximumAge: 60_000 });
  };
  // "Como chegar": centraliza no destino e lista as linhas e estações mais perto (mesmo fluxo do "perto de mim").
  const escolherDestino = (d) => {
    setMenuAberto(false);
    usarOrigem({ lat: d.lat, lon: d.lon, fonte: 'destino', nome: d.nome });
  };
  const linkDaLinha = `${location.origin}${location.pathname}${montarBusca({ linha, sentido, ponto })}`;
  const avisoFeed = avisoDoFeed(vivo, agora);
  const ehFavorita = linha ? favoritas.includes(linha) : false;
  const idadeVeiculo = veiculo ? veiculo.idade + (Date.now() - veiculo.em) / 1000 : 0;
  const contagem = useMemo(() => (vivo ? totaisDoRetrato(vivo) : undefined), [vivo]);

  // Tela pequena: acompanha a largura (a gaveta e o cartão do ônibus mudam de lugar).
  useEffect(() => {
    const m = matchMedia('(max-width: 760px)');
    const ler = () => setPequena(m.matches);
    ler();
    m.addEventListener('change', ler);
    return () => m.removeEventListener('change', ler);
  }, []);

  // Saídas previstas na faixa horária de agora (soma dos sentidos), do quadro oficial da linha.
  const saidasAgora = useMemo(() => {
    if (!linha) return null;
    const f = partidasPlanejadasAgora(dadosLinha?.cartao?.planejado, tipoDeDiaRio(agora), minutosRio(agora));
    return f ? Object.values(f).reduce((t, x) => t + x.partidas, 0) : null;
  }, [linha, dadosLinha, agora]);

  // Alça da gaveta: toque alterna; arrastar para cima ou para baixo muda a altura.
  // Ao arrastar para baixo a gaveta acompanha o dedo (translate3d, sem transição); ao soltar, a transição do CSS
  // (280 a 300 ms, cubic-bezier(0.22, 1, 0.36, 1)) leva a gaveta ao nível certo. Um gesto rápido também vale (velocidade).
  const arrasto = useRef(null);
  const painelRef = useRef(null);
  const subirGaveta = () => setNivel((n) => (n === 'baixa' ? 'meia' : 'alta'));
  const descerGaveta = () => setNivel((n) => (n === 'alta' ? 'meia' : 'baixa'));
  const soltarGaveta = () => {
    const el = painelRef.current;
    if (!el) return;
    el.style.transition = '';
    el.style.transform = '';
  };
  const alcaDown = (ev) => {
    arrasto.current = { y: ev.clientY, t: performance.now(), moveu: false };
    ev.currentTarget.setPointerCapture?.(ev.pointerId);
  };
  const alcaMove = (ev) => {
    const a = arrasto.current;
    if (!a || a.y == null) return;
    const d = ev.clientY - a.y;
    const el = painelRef.current;
    if (el && d > 0 && nivel !== 'baixa') {
      el.style.transition = 'none';
      el.style.transform = `translate3d(0, ${Math.round(d)}px, 0)`;
    }
  };
  const alcaCancelar = () => {
    arrasto.current = null;
    soltarGaveta();
  };
  const alcaUp = (ev) => {
    const a = arrasto.current;
    arrasto.current = null;
    soltarGaveta();
    if (!a || a.y == null) return;
    const d = ev.clientY - a.y;
    const velocidade = Math.abs(d) / Math.max(1, performance.now() - a.t); // px por ms
    if (Math.abs(d) > 28 || (Math.abs(d) > 12 && velocidade > 0.5)) {
      if (d < 0) subirGaveta();
      else descerGaveta();
      arrasto.current = { moveu: true };
      window.setTimeout(() => { arrasto.current = null; }, 0);
    }
  };
  const alcaClique = () => {
    if (arrasto.current?.moveu) return;
    setNivel((n) => (n === 'meia' ? 'alta' : n === 'alta' ? 'meia' : 'meia'));
  };

  const voltarDoVeiculo = () => setVeiculo(null);
  const ehVlt = veiculo?.modo === 'vlt';
  const numeroVlt = ehVlt ? numeroDaLinhaVlt(veiculo.linha) : null;
  const destinoVlt = ehVlt && trilhos ? sentidoDoVlt(numeroVlt, { lat: veiculo.coordenadas[1], lon: veiculo.coordenadas[0], rumo: Number(veiculo.props?.rumo) }, trilhos) : null;
  const abrirVlt = () => {
    setVeiculo(null);
    setTrilhoSel({ modo: 'vlt', nome: 'VLT Carioca', estacao: false, geral: true });
  };

  const cartaoVlt = veiculo && (
    <section className="mv-veiculo" aria-label={`${NOMES_DO_VEICULO[veiculo.modo] ?? 'Ônibus'} selecionado`}>
      <div className="mv-veiculo__topo">
        <Voltar onClick={voltarDoVeiculo} rotulo={veiculo.linha === linha ? `Voltar para a linha ${linha}` : 'Fechar o cartão do veículo'} />
        <Distintivo codigo={veiculo.linha} modo={veiculo.modo} cores={coresLinhas} />
        <strong>
          {NOMES_DO_VEICULO[veiculo.modo] ?? 'Ônibus'}
          <span className="mv-veiculo__sentido">
            {veiculo.sentido === 0 ? ' · ida' : veiculo.sentido === 1 ? ' · volta' : ''}
          </span>
        </strong>
        <button
          type="button"
          className="mv-fechar mv-estrela mv-estrela--veiculo"
          aria-pressed={favoritas.includes(veiculo.linha)}
          aria-label={favoritas.includes(veiculo.linha) ? `Tirar a linha ${veiculo.linha} das suas linhas` : `Guardar a linha ${veiculo.linha} nas suas linhas`}
          title={favoritas.includes(veiculo.linha) ? 'Tirar das suas linhas' : 'Guardar nas suas linhas'}
          onClick={() => setFavoritas(alternarFavorita(veiculo.linha))}
        >
          <Icone icone={StarIcon} />
        </button>
      </div>
      {ehVlt && destinoVlt && (
        <p className="mv-veiculo__linha"><strong>→ {destinoVlt}</strong> · {trajetoDoVlt(numeroVlt)}</p>
      )}
      <p className="mv-veiculo__linha">
        {veiculo.linha === linha && destinoDe(veiculo.sentido) ? `Rumo a ${destinoDe(veiculo.sentido)} · ` : ''}
        sinal de há {textoIdade(idadeVeiculo)}
      </p>
      <CodigoDoVeiculo ordem={veiculo.ordem} />
      <button type="button" className="mv-botao mv-botao--claro" aria-pressed={seguindo} onClick={() => setSeguindo((s) => !s)}>
        <Icone icone={Navigation03Icon} tamanho={16} /> {seguindo ? 'Seguindo (toque para parar)' : 'Seguir este ônibus'}
      </button>
      {!ehVlt && veiculo.linha !== linha && (
        <button type="button" className="mv-botao mv-botao--claro" onClick={() => abrirLinha(veiculo.linha, Number.isInteger(veiculo.sentido) && veiculo.sentido >= 0 ? veiculo.sentido : null)}>
          Isolar esta linha
        </button>
      )}
      {ehVlt ? (
        <button type="button" className="mv-botao" onClick={abrirVlt}>
          Ver as linhas do VLT
        </button>
      ) : (
        veiculo.linha !== linha && (
          <button type="button" className="mv-botao" onClick={() => abrirLinha(veiculo.linha, Number.isInteger(veiculo.sentido) && veiculo.sentido >= 0 ? veiculo.sentido : null)}>
            Ver a linha {veiculo.linha}
          </button>
        )
      )}
    </section>
  );

  const estacoesVlt = trilhos?.estacoes.features.filter((f) => f.properties.modo === 'vlt').length ?? 0;

  const irAoPontoDoOnibus = (p) => {
    const l = veiculo.linha;
    const ficha = { nome: p.nome, ordem: p.ordem, sentido: p.sentido, id: p.id, lat: p.lat, lon: p.lon };
    if (l === linha) {
      setVeiculo(null);
      setPontoLinha(ficha);
    } else abrirLinha(l, Number.isInteger(p.sentido) ? p.sentido : null).then(() => setPontoLinha(ficha));
  };
  const cartaoVeiculo =
    veiculo && !ehVlt ? (
      <Suspense fallback={<p className="mv-nota">Carregando o ônibus…</p>}>
        <CartaoOnibus
          veiculo={veiculo}
          linhaAberta={linha}
          dadosLinhaAberta={dadosLinha}
          cores={coresLinhas}
          vivo={vivo}
          seguindo={seguindo}
          onSeguir={() => setSeguindo((s) => !s)}
          favorita={favoritas.includes(veiculo.linha)}
          onFavorita={() => setFavoritas(alternarFavorita(veiculo.linha))}
          onVoltar={voltarDoVeiculo}
          rotuloVoltar={veiculo.linha === linha ? `Voltar para a linha ${linha}` : 'Fechar o cartão do veículo'}
          onVerLinha={() => (veiculo.linha === linha ? voltarDoVeiculo() : abrirLinha(veiculo.linha, Number.isInteger(veiculo.sentido) && veiculo.sentido >= 0 ? veiculo.sentido : null))}
          onPonto={irAoPontoDoOnibus}
          onFrente={setFrente}
          corPessoal={coresPessoais[veiculo.linha] ?? null}
        />
      </Suspense>
    ) : (
      cartaoVlt
    );

  // Radar de atrasos e lentidão: liga/desliga (ao ligar, fecha a linha aberta e mostra o resumo no painel).
  const alternarRadar = () => {
    if (!radarLigado) {
      fechar();
      setMenuAberto(false);
      setRankingsAberto(false);
      setPainelFechado(false);
      setNivel((n) => (n === 'baixa' ? 'meia' : n));
    }
    setRadarLigado(!radarLigado);
    setRadarSel(null);
    setRadarAba('lento');
  };
  const fecharBoasVindas = useCallback(() => {
    marcarBoasVindasVistas();
    setBoasVindas(false);
  }, []);
  const painelOculto = pequena && Boolean(veiculo) && ehVlt; // celular: o VLT usa a faixa; ônibus e BRT usam o cartão na gaveta
  const classePainel = `mv-painel${nivel === 'baixa' ? ' mv-painel--recolhido' : ''}${nivel === 'alta' ? ' mv-painel--alta' : ''}${painelOculto ? ' mv-painel--oculto' : ''}${painelFechado && !pequena ? ' mv-painel--fechado' : ''}`;
  const gpsAtivo = modoGps !== 'desligado' && pertoAberto && origemInicial?.fonte === 'gps';
  return (
    <div className="mv">
      <div ref={conteiner} className="mv__mapa" role="application" aria-label="Mapa ao vivo dos ônibus do Rio" />
      {mapaPronto && (
        <Suspense fallback={null}>
          <Movimento mapaRef={mapaRef} estado={estado} vivo={vivo} mapaPronto={mapaPronto} semMovimento={semMovimento} redesenhar={redesenharEstado} destacar={destacar} />
        </Suspense>
      )}

      <ControlesMapa
        mapaRef={mapaRef}
        mapaPronto={mapaPronto}
        camadas={tela.camadas}
        onMudarCamada={mudarCamada}
        contagem={contagem}
        tema={escuro ? 'escuro' : 'claro'}
        onGps={aoBotaoGps}
        gpsAtivo={gpsAtivo && modoGps === 'acompanhando'}
        gpsModo={gpsAtivo ? modoGps : 'desligado'}
        pedindoGps={geo.estado === 'pedindo'}
        opcoes={tela.opcoes}
        onOpcao={mudarOpcaoNaTela}
        temaEscolha={temaEscolha}
        onTema={escolherTema}
        nFavoritas={favoritas.length}
        radar={radarLigado}
        onRadar={alternarRadar}
        onOnibus={mudarOnibus}
        realistaDisponivel={!aparelhoFraco() && !semMovimento()}
        linhaAberta={linha}
      />
      {(alertas.length > 0 || avisosSino.length > 0) && (
        <Suspense fallback={null}>
          <AvisosSino alertas={alertas} avisos={avisosSino} somLigado={somLigado} permissao={permissaoNotif} onCancelar={cancelarSino} onSom={mudarSom} onTestar={testarSom} onDispensar={(id) => setAvisosSino((v) => v.filter((a) => a.id !== id))} />
        </Suspense>
      )}
      {seguindo && veiculo && (
        <div className="mv-seguindo" role="status">
          <span className="mv-seguindo__ponto" aria-hidden="true" />
          <span>Seguindo <strong>{rotuloDoVeiculo(veiculo.linha, veiculo.modo)}</strong></span>
          <button type="button" onClick={() => setSeguindo(false)}>Parar</button>
        </div>
      )}
      {boasVindas && (
        <Suspense fallback={null}>
          <BoasVindas
            aberto={boasVindas}
            onFechar={fecharBoasVindas}
            onPedirLocalizacao={pedirLocalizacao}
            geo={geo}
            localizacaoAtiva={gpsAtivo}
            busca={{ indice: linhasDaBusca, bairros, estacoes: estacoesBusca, aoDigitar: carregarBairros }}
            aoEscolherLinha={(c) => { fecharBoasVindas(); abrirLinha(c); }}
            aoEscolherBairro={(b) => { fecharBoasVindas(); escolherBairro(b); }}
            aoEscolherEstacao={(e) => { fecharBoasVindas(); escolherEstacao(e); }}
          />
        </Suspense>
      )}

      {pequena && veiculo && ehVlt && <div className="mv-veiculo-faixa">{cartaoVeiculo}</div>}

      {!pequena && (
        <button
          type="button"
          className={`mv-aba${painelFechado ? ' mv-aba--aberta' : ''}`}
          aria-expanded={!painelFechado}
          aria-controls="mv-painel"
          aria-label={painelFechado ? 'Abrir painel' : 'Recolher o painel e ver o mapa inteiro'}
          title={painelFechado ? 'Abrir painel' : 'Recolher o painel'}
          onClick={() => setPainelFechado((f) => !f)}
        >
          <Icone icone={painelFechado ? SetaDireitaIcon : ArrowLeft01Icon} tamanho={18} />
        </button>
      )}

      <section id="mv-painel" ref={painelRef} className={classePainel} aria-label="Painel do mapa" inert={painelFechado && !pequena}>
        <button
          type="button"
          className="mv-painel__alternar"
          aria-expanded={nivel !== 'baixa'}
          onPointerDown={alcaDown}
          onPointerMove={alcaMove}
          onPointerUp={alcaUp}
          onPointerCancel={alcaCancelar}
          onClick={alcaClique}
        >
          <span className="mv-painel__alca" aria-hidden="true" />
          <Icone icone={nivel === 'alta' ? ArrowDown01Icon : ArrowUp01Icon} tamanho={16} />
          {nivel === 'baixa' ? 'Abrir painel' : nivel === 'alta' ? 'Mostrar mais mapa' : 'Mostrar mais painel'}
        </button>

        <div className="mv-painel__corpo" ref={corpoRef} onScroll={aoRolar}>
          <p className="visualmente-oculto" role="status" aria-live="polite">{anuncio}</p>
          <header className="mv-cabeca">
            <div className="mv-cabeca__linha">
              <Busca indice={linhasDaBusca} bairros={bairros} estacoes={estacoesBusca} pontosBusca={pontosBusca} logradouros={logradouros} onEscolher={abrirLinha} onBairro={escolherBairro} onEstacao={escolherEstacao} onPonto={abrirPonto} onEndereco={escolherEndereco} aoDigitar={carregarBairros} />
              <button type="button" className="mv-menu-botao" aria-expanded={menuAberto} aria-controls="mv-menu-rapido" onClick={() => setMenuAberto((m) => !m)}>
                <Icone icone={Menu01Icon} tamanho={20} />
                <span>Menu</span>
              </button>
            </div>
            <BarraLugares
              lugares={lugares}
              geo={geo}
              escolhendo={escolhendoLugar}
              origemFonte={origemInicial?.fonte ?? null}
              onLugar={usarLugar}
              onCancelarEscolha={cancelarEscolhaLugar}
              bairros={bairros}
              estacoes={estacoesBusca}
              onEndereco={(lat, lon) => escolhaRef.current?.(lat, lon)}
              onDigitar={carregarBairros}
            />
          </header>

          {menuAberto && (
            <div id="mv-menu-rapido">
              <Suspense fallback={<p className="mv-nota">Carregando…</p>}>
                <MenuRapido
                  onTela={irAoTopo}
                  onFechar={() => setMenuAberto(false)}
                  onBuscarLinha={() => {
                    setMenuAberto(false);
                    window.setTimeout(() => document.querySelector('.mv-busca input')?.focus(), 60);
                  }}
                  bairros={bairros}
                  aoAbrirBairros={carregarBairros}
                  coresLinhas={coresLinhas}
                  modoDe={modoDaLinha}
                  estacoes={estacoesBusca}
                  vivo={vivo}
                  onFocarBairro={escolherBairro}
                  onLimparBairro={() => setBairroSel(null)}
                  onAbrirLinha={abrirLinha}
                  onVoarPara={voarPara}
                  onEstacao={escolherEstacao}
                  onEscolherDestino={escolherDestino}
                  onApresentacao={() => {
                    setMenuAberto(false);
                    setBoasVindas(true);
                  }}
                  onRankings={() => {
                    setMenuAberto(false);
                    setLinhaDoRanking(linha); // a linha aberta vira a "sua linha" do ranking (11ª linha)
                    fechar();
                    setRankingsAberto(true);
                  }}
                />
              </Suspense>
            </div>
          )}

          {rankingsAberto && !menuAberto && (
            <Suspense fallback={<p className="mv-nota">Carregando os rankings…</p>}>
              <RankingsMapa onVoltar={() => { setRankingsAberto(false); setMenuAberto(true); }} onAbrirLinha={abrirLinha} coresLinhas={coresLinhas} vivo={vivo} linhaAtual={linhaDoRanking} />
            </Suspense>
          )}

          {!menuAberto && !rankingsAberto && (
            <>
          {(!pequena || !ehVlt) && cartaoVeiculo}

          {trilhoSel && (
            <div className="mv-trilho" role="status">
              <div className="mv-trilho__topo">
                <Voltar onClick={() => setTrilhoSel(null)} rotulo="Voltar" />
                <strong>{trilhoSel.nome}</strong>
              </div>
              <p>
                <span className="mv-trilho__modo">{NOMES_DO_MODO[trilhoSel.modo]}</span>
                {trilhoSel.geral ? '' : trilhoSel.estacao ? ' · estação' : ' · traçado'}
              </p>
              {trilhoSel.modo === 'vlt' ? (
                <>
                  <div className="mv-bloco">
                    <p className="mv-numero">
                      <strong>{contagem ? numero(contagem.vlt) : '…'}</strong>
                      <span>trens com sinal agora</span>
                    </p>
                  </div>
                  <ul className="mvl-vlt-lista" aria-label="Linhas do VLT">
                    {Object.values(LINHAS_VLT).map((l) => (
                      <li key={l.numero}>
                        <span className="mvl-vlt-cor" style={{ background: l.cor }} aria-hidden="true" />
                        <span>
                          <strong>VLT {l.nome} · {l.corNome}</strong>
                          <small>{trajetoDoVlt(l.numero)}{l.semTracado ? ' · sem traçado próprio na base oficial' : ''}</small>
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="mv-nota">
                    {estacoesVlt > 0 ? `${numero(estacoesVlt)} estações no traçado oficial. ` : ''}O VLT aparece ao vivo no mapa e não entra na nota (IQT) dos ônibus.
                  </p>
                </>
              ) : (
                <p className="mv-nota">{avisoDoModo(trilhoSel.modo)}</p>
              )}
            </div>
          )}

          {pontoLinha && linha && (
            <div className="mv-trilho" role="status">
              <div className="mv-trilho__topo">
                <Voltar onClick={() => setPontoLinha(null)} rotulo={`Voltar para a linha ${linha}`} />
                <strong>{pontoLinha.nome}</strong>
              </div>
              <p>
                <Distintivo codigo={linha} modo={veiculosDaLinhaModo} cores={coresLinhas} /> <span className="mv-trilho__modo">Ponto de ônibus</span>
                {Number.isFinite(pontoLinha.ordem) ? ` · parada ${numero(pontoLinha.ordem)} da ${pontoLinha.sentido === 0 ? 'ida' : 'volta'}` : ''}
              </p>
              {chegadasPontoLinha && (
                <div className="mvl-chegadas">
                  <h3>Chegando a este ponto</h3>
                  {chegadasPontoLinha.length > 0 ? (
                    <ul>
                      {chegadasPontoLinha.slice(0, 3).map((c, k) => (
                        <li key={`${c.ordem || k}`}>
                          <strong>{textoDistancia(c.metros)}</strong> · {textoPontos(c.pontosAteAqui)}
                          {c.min != null && <span className="mvl-chegadas__min"> · {textoMinutos(c.min)}</span>}
                          <small>sinal de há {textoIdade(c.idade)}{c.ordem ? ` · veículo ${c.ordem}` : ''}</small>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mv-nota">Nenhum ônibus da linha {linha} a caminho deste ponto no mapa agora.</p>
                  )}
                </div>
              )}
              {pontoLinha.lat != null && (
                <button type="button" className="mv-botao mv-botao--claro" aria-pressed={alertas.some((a) => a.alvoId === `${linha}:${pontoLinha.ordem}:${pontoLinha.sentido}`)} onClick={() => alternarSino({ linha, sentido: Number.isInteger(pontoLinha.sentido) ? pontoLinha.sentido : null, alvoId: `${linha}:${pontoLinha.ordem}:${pontoLinha.sentido}`, alvoNome: pontoLinha.nome, lat: pontoLinha.lat, lon: pontoLinha.lon })}>
                  Avisar quando a linha {linha} chegar perto deste ponto
                </button>
              )}
            </div>
          )}

          {bairroSel && !linha && (
            <div className="mv-trilho" role="status">
              <div className="mv-trilho__topo">
                <Voltar onClick={() => setBairroSel(null)} rotulo="Tirar o contorno do bairro" />
                <strong>{bairroSel.nome}</strong>
              </div>
              {bairroSel.regiao && <p className="mv-nota">{bairroSel.regiao}</p>}
              <button type="button" className="mv-botao" onClick={() => usarOrigem({ lat: bairroSel.centro[1], lon: bairroSel.centro[0], fonte: 'bairro' })}>
                <Icone icone={Location01Icon} tamanho={16} /> Ônibus e pontos aqui
              </button>
            </div>
          )}

          <EstadoDoSinal vivo={vivo} aviso={avisoFeed} erro={erroVivo} aoTentar={() => { setRetornoAba(null); buscarVivo(); }} retorno={retornoAba} soAviso={Boolean(linha)} contagem={contagem} />

              {radarLigado && !linha && (
            <Suspense fallback={<p className="mv-nota">Carregando o Radar…</p>}>
              <RadarMapa radar={radar} aba={radarAba} onAba={(a) => { setRadarAba(a); setRadarSel(null); }} selecionada={radarSelIdx} onSelecionar={(r) => setRadarSel({ lat: r.lat, lon: r.lon })} vivo={vivo} nomeDaLinha={(c) => indice?.find(([x]) => x === c)?.[1] ?? ''} coresLinhas={coresLinhas} onAbrirLinha={abrirLinha} onVoarPara={voarPara} onFechar={alternarRadar} />
            </Suspense>
          )}

          {!linha && !radarLigado && secundariasLiberadas && (
            <Suspense fallback={null}>
              <AvisosTransito />
            </Suspense>
          )}

          {!linha && (
            <>
              <h2 className="visualmente-oculto">Ônibus ao vivo no Rio</h2>
              {!ponto && (
                <div className="mv-tonoponto">
                  <button type="button" className="mv-tonoponto__botao" onClick={irAoPonto} disabled={toNoPonto.estado === 'pedindo'} aria-describedby="mv-tonoponto-nota">
                    <Icone icone={MapsLocation01Icon} tamanho={22} />
                    <span>
                      <strong>Tô no ponto!</strong>
                      <small id="mv-tonoponto-nota">{toNoPonto.estado === 'pedindo' ? toNoPonto.texto : 'Acha o ponto mais perto e avisa quando os ônibus chegarem'}</small>
                    </span>
                  </button>
                  {toNoPonto.estado === 'erro' && (
                    <p className="mv-aviso" role="status">
                      <Icone icone={Alert02Icon} />
                      <span>{toNoPonto.texto}</span>
                    </p>
                  )}
                </div>
              )}
              {pertoAberto ? (
                <Suspense fallback={<p className="mv-nota">Carregando os pontos…</p>}>
                  <PertoDeMim
                    vivo={vivo}
                    deslocamentoS={deslocamentoS}
                    ponto={ponto}
                    aoPonto={setPonto}
                    aoMapa={setPertoGeo}
                    voarPara={voarPara}
                    escolhaRef={escolhaRef}
                    cliquePontoRef={cliquePontoRef}
                    aoAbrirLinha={abrirLinha}
                    origemInicial={origemInicial}
                    lugares={lugares}
                    setLugares={setLugares}
                    onLimpar={limparLocalizacao}
                    onEsquecer={esquecerLugar}
                    aoOrigemManual={pararRastreio}
                    coresLinhas={coresLinhas}
                    estacoes={estacoesBusca}
                    alertas={alertas}
                    onSino={alternarSino}
                    pontosFavoritos={pontosFavoritos}
                    onFavoritarPonto={favoritarPonto}
                    avisarTodasAoAbrir={avisarTodasAoAbrir}
                    aoAvisarTodas={avisouTodas}
                  />
                </Suspense>
              ) : (
                <button type="button" className="mv-perto-card" onClick={pedirLocalizacao} disabled={geo.estado === 'pedindo'}>
                  <span className="mv-perto-card__icone" aria-hidden="true">
                    <Icone icone={Bus01Icon} tamanho={22} />
                  </span>
                  <span className="mv-perto-card__texto">
                    <strong>Chegando perto de você</strong>
                    <small>{geo.estado === 'pedindo' ? 'Procurando a sua localização…' : 'Ver os ônibus a caminho dos pontos em volta'}</small>
                  </span>
                  <Icone icone={ArrowRight01Icon} tamanho={18} />
                </button>
              )}

              {/* Com o Radar ligado a janela fica só com o Radar: as linhas favoritas ficam no painel principal (11/12/2026). */}
              {!radarLigado && (
                <div className={`mv-favoritas${favoritas.length > 0 ? ' mv-favoritas--lista' : ''}`} aria-label="Suas linhas">
                  {favoritas.length > 0 ? (
                    <>
                      <p className="mv-favoritas__titulo"><Icone icone={StarIcon} tamanho={14} /> Suas linhas</p>
                      {favoritas.map((c) => {
                        const modoDela = vivo?.modos?.[vivo.linhas.indexOf(c)] ?? (/^VLT/i.test(c) ? 'vlt' : 'onibus');
                        const nomeDela = linhasDaBusca?.find(([x]) => x === c)?.[1] ?? '';
                        return (
                          <button key={c} type="button" className="mv-favorita" onClick={() => abrirLinha(c)} aria-label={`Linha ${c}${nomeDela ? `: ${nomeDela}` : ''}`}>
                            <Distintivo codigo={c} modo={modoDela} cores={coresLinhas} />
                            <span className="mv-favorita__nome">{nomeDela}</span>
                          </button>
                        );
                      })}
                    </>
                  ) : (
                    <span className="mv-dica">Toque na ★ de uma linha para guardá-la aqui.</span>
                  )}
                </div>
              )}
              {!radarLigado && (
                <div className={`mv-favoritas mv-favoritas--pontos${pontosFavoritos.length > 0 ? ' mv-favoritas--lista' : ''}`} aria-label="Seus pontos">
                  {pontosFavoritos.length > 0 ? (
                    <>
                      <p className="mv-favoritas__titulo"><Icone icone={StarIcon} tamanho={14} /> Seus pontos</p>
                      {pontosFavoritos.map((p) => (
                        <button key={p.id} type="button" className={`mv-favorita mv-favorita--ponto${ponto?.id === p.id ? ' mv-favorita--ativa' : ''}`} onClick={() => abrirPonto(p)} aria-label={`Ponto ${p.nome}: ver os ônibus a caminho`}>
                          <span className="mv-favorita__icone" aria-hidden="true"><Icone icone={Location01Icon} tamanho={16} /></span>
                          <span className="mv-favorita__nome">{p.nome}</span>
                        </button>
                      ))}
                    </>
                  ) : (
                    <span className="mv-dica">Toque na ★ de um ponto de ônibus para guardá-lo aqui.</span>
                  )}
                </div>
              )}
            </>
          )}

          {linha && (
            <Suspense fallback={<p className="mv-nota">Carregando a linha…</p>}>
              <CartaoLinha
                linha={linha}
                modo={veiculosDaLinhaModo}
                nomeLinha={nomeLinha}
                cores={coresLinhas}
                dadosLinha={dadosLinha}
                estadoLinha={estadoLinha}
                sentido={sentido}
                onSentido={setSentido}
                vivo={vivo}
                deslocamentoS={deslocamentoS}
                agoraApi={agoraApi}
                periodos={periodos}
                calendario={calendarioFrota}
                agora={agora}
                favorita={ehFavorita}
                onFavorita={() => setFavoritas(alternarFavorita(linha))}
                onVoltar={fechar}
                isolar={linhaIsolada(foco, linha)}
                onIsolar={() => {
                  const religar = linhaIsolada(foco, linha);
                  setFoco((f) => mudarFoco(f, linha, { onibus: religar, brt: religar, vlt: religar }));
                }}
                linkLinha={linkDaLinha}
                onCompartilhar={compartilhar}
                copiado={copiado}
                bairros={bairros}
                onAbrirBairros={carregarBairros}
                onBairro={(b) => {
                  fechar();
                  escolherBairro(b);
                }}
                corPessoal={corDaLinhaAberta}
                onCor={escolherCor}
                sinoAtivo={alertas.some((a) => a.linha === linha)}
                onSino={sinoDaLinha}
                pontoSelecionado={pontoLinha}
                onPontoLinha={setPontoLinha}
                onAbrirLinha={(c) => abrirLinha(c, null)}
                nomeDe={(c) => linhasDaBusca?.find(([x]) => x === c)?.[1] ?? ''}
                previsto={previstoDaLinha}
                previstosLigados={previstosLigados}
                onPrevistos={setPrevistosLigados}
              />
            </Suspense>
          )}

            </>
          )}

        </div>
      </section>
    </div>
  );
}

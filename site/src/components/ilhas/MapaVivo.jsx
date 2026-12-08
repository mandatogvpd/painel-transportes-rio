// Mapa ao vivo dos ônibus e do BRT do Rio. Ilha React carregada só em /mapa/ (client:only), para a
// biblioteca de mapa não pesar nas outras páginas.
//
// Posições: /api/vivo (camada de cache sobre o GTFS-RT da Prefeitura; o navegador nunca chama a
// Prefeitura direto). Traçados, pontos e cartão de qualidade: /dados/vivo/linhas/<código>.json,
// gerados no build (pipeline/src/painel/mapa.py). A localização da pessoa nunca sai do aparelho.
// Plano: docs/PLANO-MAPA-AO-VIVO.md.
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
// O MapLibre 6 carrega o processamento dos tiles num arquivo separado (worker) que o Vite não copia
// sozinho para o build; sem isto aparece "Worker failed to load" e o mapa fica em branco.
import urlDoWorker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  Alert02Icon,
  ArrowDown01Icon,
  ArrowUp01Icon,
  Cancel01Icon,
  GpsSignal01Icon,
  Link01Icon,
  Location01Icon,
  RefreshIcon,
  Search01Icon,
  StarIcon,
} from '@hugeicons/core-free-icons';
import { useTemaEscuro } from '../rb/temaPagina.js';
import {
  TIPOS_DIA,
  horaRio,
  minutosRio,
  numero,
  partidasPlanejadasAgora,
  pct,
  tipoDeDiaRio,
  trimestreBR,
} from '../../lib/landing-comum.js';
import {
  SINAL_ANTIGO_S,
  avisoDoFeed,
  contarDaLinha,
  decodificarPolilinha,
  lerEstadoDoEndereco,
  limitesDe,
  montarBusca,
  pontosGeoJson,
  textoIdade,
  tracadosGeoJson,
  veiculosGeoJson,
} from '../../lib/mapa-vivo.js';
import { alternarFavorita, lerFavoritas } from '../../lib/mapa-pontos.js';
import { COR_DO_MODO, NOMES_DO_MODO, buscarNoMapa, camadasPadrao, contarPorModo, indexarBairros, indexarEstacoes, trilhosLigados, veiculosLigados } from '../../lib/mapa-camadas.js';
import CamadasMapa from './CamadasMapa.jsx';
import { useMovimentoSuave } from './useMovimentoSuave.js';
import { alertasDaLinha, tracadosPreparados } from '../../lib/mapa-alertas.js';

// O "perto de mim" (e o h3-js) só são baixados quando a pessoa abre esse bloco.
const PertoDeMim = lazy(() => import('./PertoDeMim.jsx'));
const DadosAoVivo = lazy(() => import('./DadosAoVivo.jsx'));

maplibregl.setWorkerUrl(urlDoWorker);

const ESTILOS = {
  claro: 'https://tiles.openfreemap.org/styles/positron',
  escuro: 'https://tiles.openfreemap.org/styles/dark',
};
// Cores do mapa por tema. Azul e marinho da identidade; no escuro, azul-claro e amarelo (o amarelo
// só sobre fundo escuro, como no resto do site). O ciano não é usado em texto.
const CORES = {
  claro: { modos: COR_DO_MODO.claro, trilhoContorno: '#0e2c4f', seta: '#005a91', destaque: '#0e2c4f', contorno: '#ffffff', tracado: '#005a91', aro: '#ffffff' },
  escuro: { modos: COR_DO_MODO.escuro, trilhoContorno: '#ffffff', seta: '#9ecbf7', destaque: '#ffda00', contorno: '#0f1724', tracado: '#9ecbf7', aro: '#0f1724' },
};
const CENTRO_RIO = [-43.2, -22.92];
const LIMITES_RIO = [
  [-44.3, -23.3],
  [-42.7, -22.45],
];
const INTERVALO_MS = 30_000;
const ESPERA_ERRO_MAX = 4;
const FONTE_MAPA = ['Noto Sans Regular'];

const semMovimento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const telaPequena = () => matchMedia('(max-width: 760px)').matches;
const normalizar = (t) =>
  t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Ícone do ônibus: círculo com a ponta apontando para o norte (o mapa gira pelo rumo). */
function criarSeta(cor, contorno) {
  const tam = 48;
  const tela = document.createElement('canvas');
  tela.width = tam;
  tela.height = tam;
  const g = tela.getContext('2d');
  g.translate(tam / 2, tam / 2);
  g.lineJoin = 'round';
  g.lineWidth = 3;
  g.strokeStyle = contorno;
  g.fillStyle = cor;
  g.beginPath();
  g.moveTo(0, -22);
  g.lineTo(9, -10);
  g.lineTo(-9, -10);
  g.closePath();
  g.stroke();
  g.fill();
  g.beginPath();
  g.arc(0, 0, 14, 0, Math.PI * 2);
  g.stroke();
  g.fill();
  g.fillStyle = contorno;
  g.beginPath(); // pequeno "chevron" no centro
  g.moveTo(0, -7);
  g.lineTo(6, 5);
  g.lineTo(0, 2);
  g.lineTo(-6, 5);
  g.closePath();
  g.fill();
  return g.getImageData(0, 0, tam, tam);
}

function instalarCamadas(map, cores) {
  // Idempotente: o "style.load" pode vir mais de uma vez quando o tema troca depressa.
  if (map.getSource('v-cidade')) return;
  for (const nome of ['seta', 'seta-destaque', 'seta-vlt']) if (map.hasImage(nome)) map.removeImage(nome);
  map.addImage('seta', criarSeta(cores.seta, cores.contorno), { pixelRatio: 2 });
  map.addImage('seta-destaque', criarSeta(cores.destaque, cores.contorno), { pixelRatio: 2 });
  map.addImage('seta-vlt', criarSeta(cores.modos.vlt, cores.contorno), { pixelRatio: 2 });
  const vazio = { type: 'FeatureCollection', features: [] };
  map.addSource('v-cidade', { type: 'geojson', data: vazio, cluster: true, clusterMaxZoom: 12, clusterRadius: 44 });
  map.addSource('v-linha', { type: 'geojson', data: vazio });
  map.addSource('trac', { type: 'geojson', data: vazio });
  map.addSource('pts', { type: 'geojson', data: vazio });
  map.addSource('perto', { type: 'geojson', data: vazio });
  map.addSource('tril', { type: 'geojson', data: vazio });
  map.addSource('bairro', { type: 'geojson', data: vazio });
  map.addLayer({ id: 'bairro-fundo', type: 'fill', source: 'bairro', paint: { 'fill-color': cores.tracado, 'fill-opacity': 0.08 } });
  map.addLayer({ id: 'bairro-borda', type: 'line', source: 'bairro', paint: { 'line-color': cores.tracado, 'line-width': 2.5, 'line-dasharray': [1.5, 1.5] } });
  const corDoModo = ['match', ['get', 'modo'], 'metro', cores.modos.metro, 'trem', cores.modos.trem, 'vlt', cores.modos.vlt, cores.modos.barcas];
  // Metrô e VLT em traço cheio, trem tracejado: o modo não depende só da cor.
  map.addLayer({ id: 'tril-l', type: 'line', source: 'tril', filter: ['all', ['==', ['geometry-type'], 'LineString'], ['!=', ['get', 'modo'], 'trem']], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': corDoModo, 'line-width': ['match', ['get', 'modo'], 'vlt', 3, 4], 'line-opacity': 0.9 } });
  map.addLayer({ id: 'tril-l-trem', type: 'line', source: 'tril', filter: ['all', ['==', ['geometry-type'], 'LineString'], ['==', ['get', 'modo'], 'trem']], layout: { 'line-join': 'round' }, paint: { 'line-color': corDoModo, 'line-width': 3.5, 'line-dasharray': [3, 2], 'line-opacity': 0.9 } });
  map.addLayer({ id: 'tril-e', type: 'circle', source: 'tril', minzoom: 10.5, filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10.5, 3.5, 16, 7], 'circle-color': corDoModo, 'circle-stroke-color': cores.trilhoContorno, 'circle-stroke-width': 1.5 } });
  map.addLayer({ id: 'tril-e-nome', type: 'symbol', source: 'tril', minzoom: 13.5, filter: ['==', ['geometry-type'], 'Point'], layout: { 'text-field': ['get', 'nome'], 'text-font': FONTE_MAPA, 'text-size': 12, 'text-offset': [0, 1.2], 'text-anchor': 'top', 'text-max-width': 9 }, paint: { 'text-color': cores.tracado, 'text-halo-color': cores.aro, 'text-halo-width': 1.5 } });

  map.addLayer({
    id: 'trac-contorno',
    type: 'line',
    source: 'trac',
    filter: ['==', ['get', 'selecionado'], 1],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': cores.aro, 'line-width': 8, 'line-opacity': 0.9 },
  });
  map.addLayer({
    id: 'trac-outro',
    type: 'line',
    source: 'trac',
    filter: ['==', ['get', 'selecionado'], 0],
    layout: { 'line-join': 'round' },
    paint: { 'line-color': cores.tracado, 'line-width': 3, 'line-opacity': 0.4, 'line-dasharray': [2, 2] },
  });
  map.addLayer({
    id: 'trac-sel',
    type: 'line',
    source: 'trac',
    filter: ['==', ['get', 'selecionado'], 1],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': cores.tracado, 'line-width': 4.5 },
  });
  map.addLayer({
    id: 'pts',
    type: 'circle',
    source: 'pts',
    minzoom: 12.5,
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 12.5, 3, 16, 6],
      'circle-color': cores.aro,
      'circle-stroke-color': cores.tracado,
      'circle-stroke-width': 2,
    },
  });
  map.addLayer({
    id: 'pts-nome',
    type: 'symbol',
    source: 'pts',
    minzoom: 15,
    layout: { 'text-field': ['get', 'nome'], 'text-font': FONTE_MAPA, 'text-size': 12, 'text-offset': [0, 1.2], 'text-anchor': 'top', 'text-max-width': 9 },
    paint: { 'text-color': cores.tracado, 'text-halo-color': cores.aro, 'text-halo-width': 1.5 },
  });
  map.addLayer({
    id: 'perto-pts',
    type: 'circle',
    source: 'perto',
    paint: {
      'circle-radius': ['match', ['get', 'tipo'], 'eu', 8, 'sel', 11, 7],
      'circle-color': ['match', ['get', 'tipo'], 'eu', cores.destaque, 'sel', cores.destaque, cores.aro],
      'circle-stroke-color': ['match', ['get', 'tipo'], 'eu', cores.aro, 'sel', cores.aro, cores.destaque],
      'circle-stroke-width': 3,
    },
  });
  map.addLayer({
    id: 'perto-nome',
    type: 'symbol',
    source: 'perto',
    filter: ['!=', ['get', 'tipo'], 'eu'],
    minzoom: 14,
    layout: { 'text-field': ['get', 'nome'], 'text-font': FONTE_MAPA, 'text-size': 12, 'text-offset': [0, 1.4], 'text-anchor': 'top', 'text-max-width': 9 },
    paint: { 'text-color': cores.tracado, 'text-halo-color': cores.aro, 'text-halo-width': 1.5 },
  });
  map.addLayer({
    id: 'v-cluster',
    type: 'circle',
    source: 'v-cidade',
    filter: ['has', 'point_count'],
    paint: {
      'circle-color': cores.seta,
      'circle-stroke-color': cores.contorno,
      'circle-stroke-width': 2,
      'circle-radius': ['step', ['get', 'point_count'], 15, 50, 19, 200, 24],
    },
  });
  map.addLayer({
    id: 'v-cluster-n',
    type: 'symbol',
    source: 'v-cidade',
    filter: ['has', 'point_count'],
    layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': FONTE_MAPA, 'text-size': 12, 'text-allow-overlap': true },
    paint: { 'text-color': cores.contorno },
  });
  const seta = (imagem) => ({
    'icon-image': imagem,
    'icon-rotate': ['get', 'rumo'],
    'icon-rotation-alignment': 'map',
    'icon-allow-overlap': true,
    'icon-size': ['interpolate', ['linear'], ['zoom'], 9, 0.5, 13, 0.7, 16, 1],
  });
  const opacidade = ['case', ['>', ['get', 'idade'], SINAL_ANTIGO_S], 0.45, 1];
  map.addLayer({
    id: 'v-cidade',
    type: 'symbol',
    source: 'v-cidade',
    filter: ['!', ['has', 'point_count']],
    layout: seta(['match', ['get', 'modo'], 'vlt', 'seta-vlt', 'seta']),
    paint: { 'icon-opacity': opacidade },
  });
  map.addLayer({
    id: 'v-linha',
    type: 'symbol',
    source: 'v-linha',
    layout: { ...seta('seta-destaque'), 'icon-size': ['interpolate', ['linear'], ['zoom'], 9, 0.7, 13, 0.9, 16, 1.15] },
    paint: { 'icon-opacity': opacidade },
  });
}

function usarEstadoNoMapa(map, e) {
  const fonte = (id) => map.getSource(id);
  const modos = veiculosLigados(e.camadas);
  const filtro = e.linha ? { linha: e.linha, sentido: e.sentido, deslocamentoS: e.deslocamentoS, modos } : { deslocamentoS: e.deslocamentoS, modos };
  const vazio = { type: 'FeatureCollection', features: [] };
  const trilhos = trilhosLigados(e.camadas);
  fonte('tril')?.setData(e.trilhos ? { type: 'FeatureCollection', features: [...e.trilhos.linhas.features, ...e.trilhos.estacoes.features].filter((f) => trilhos.includes(f.properties.modo)) } : vazio);
  // Com uma linha escolhida, só os ônibus dela aparecem (os outros saem do mapa).
  fonte('v-cidade')?.setData(e.linha ? { type: 'FeatureCollection', features: [] } : veiculosGeoJson(e.vivo, filtro));
  fonte('v-linha')?.setData(e.linha ? veiculosGeoJson(e.vivo, filtro) : { type: 'FeatureCollection', features: [] });
  fonte('trac')?.setData(e.dadosLinha ? tracadosGeoJson(e.dadosLinha, e.sentido) : { type: 'FeatureCollection', features: [] });
  fonte('pts')?.setData(e.dadosLinha && e.camadas.pontos ? pontosGeoJson(e.dadosLinha, e.sentido) : { type: 'FeatureCollection', features: [] });
  fonte('perto')?.setData(e.perto ?? { type: 'FeatureCollection', features: [] });
  fonte('bairro')?.setData(e.bairro ? { type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: e.bairro.poligonos.map((anel) => [anel]) } } : vazio);
}

function Icone({ icone, tamanho = 18 }) {
  return <HugeiconsIcon icon={icone} size={tamanho} strokeWidth={1.8} aria-hidden="true" />;
}

function Busca({ indice, bairros, estacoes, onEscolher, onBairro, onEstacao, aoDigitar }) {
  const [texto, setTexto] = useState('');
  const r = useMemo(() => buscarNoMapa(texto, { linhas: indice ?? [], bairros: bairros ?? [], estacoes: estacoes ?? [] }), [texto, indice, bairros, estacoes]);
  const total = r.linhas.length + r.bairros.length + r.estacoes.length;
  const limpar = () => setTexto('');
  return (
    <div className="mv-busca">
      <label className="mv-busca__campo">
        <Icone icone={Search01Icon} />
        <span className="visualmente-oculto">Buscar linha, bairro ou estação</span>
        <input
          type="search"
          value={texto}
          placeholder="Linha, bairro ou estação"
          autoComplete="off"
          onChange={(ev) => {
            setTexto(ev.target.value);
            aoDigitar?.();
          }}
        />
      </label>
      {total > 0 && (
        <ul className="mv-busca__lista">
          {r.linhas.map(([codigo, nome]) => (
            <li key={`l${codigo}`}>
              <button type="button" onClick={() => { limpar(); onEscolher(codigo); }}>
                <strong>{codigo}</strong>
                <span>Linha · {nome}</span>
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
        </ul>
      )}
      {texto.trim() && indice && total === 0 && <p className="mv-nota">Nenhuma linha, bairro ou estação encontrada.</p>}
    </div>
  );
}

function Qualidade({ cartao, periodos }) {
  const [agora, setAgora] = useState(null);
  useEffect(() => {
    const ms = Date.now(); // só no navegador: o build não sabe que horas a pessoa abre a página
    const tipo = tipoDeDiaRio(ms);
    setAgora({ tipo, faixas: partidasPlanejadasAgora(cartao?.planejado, tipo, minutosRio(ms)) });
  }, [cartao]);
  if (!cartao) {
    return <p className="mv-nota">Sem dados de qualidade desta linha no painel.</p>;
  }
  const rotuloDia = agora && TIPOS_DIA.find((t) => t.chave === agora.tipo)?.rotulo.toLowerCase();
  return (
    <dl className="mv-qualidade">
      {cartao.nota && (
        <div>
          <dt>Nota da Prefeitura (IQT)</dt>
          <dd>
            <strong>{numero(cartao.nota.nota, 2)}</strong> <span>de 0 a 1 · {trimestreBR(cartao.nota.trimestre)}</span>
          </dd>
        </div>
      )}
      {cartao.ar && (
        <div>
          <dt>Viagens com ar-condicionado</dt>
          <dd>
            <strong>{pct(cartao.ar.pct_com_ar)}</strong>
            {periodos?.ar && <span> · {periodos.ar.inicio.slice(8)}/{periodos.ar.inicio.slice(5, 7)} a {periodos.ar.fim.slice(8)}/{periodos.ar.fim.slice(5, 7)}</span>}
          </dd>
        </div>
      )}
      {cartao.intervalo && (cartao.intervalo.ida || cartao.intervalo.volta) && (
        <div>
          <dt>Tempo entre ônibus (manhã)</dt>
          <dd>
            {['ida', 'volta']
              .filter((s) => cartao.intervalo[s])
              .map((s) => (
                <span key={s} className="mv-par">
                  {s === 'ida' ? 'Ida' : 'Volta'}: <strong>{numero(cartao.intervalo[s].registrado_min, 1)} min</strong> registrado, {numero(cartao.intervalo[s].planejado_min, 1)} min planejado
                </span>
              ))}
          </dd>
        </div>
      )}
      {agora?.faixas && (
        <div>
          <dt>Saídas programadas agora ({rotuloDia})</dt>
          <dd>
            {Object.entries(agora.faixas).map(([sentido, f]) => (
              <span key={sentido} className="mv-par">
                {sentido === 'ida' ? 'Ida' : sentido === 'volta' ? 'Volta' : 'Circular'}: <strong>{numero(f.partidas)}</strong> ({f.inicio} às {f.fim})
              </span>
            ))}
          </dd>
        </div>
      )}
    </dl>
  );
}

function CodigoDoVeiculo({ ordem }) {
  if (!ordem) return null;
  return (
    <span className="mv-codigo">
      Código do veículo: <strong>{ordem}</strong>
      <small>É o código que o GPS da Prefeitura informa e pode não ser o número pintado na lateral. Para registrar reclamação no 1746, informe a linha, o horário e este código.</small>
    </span>
  );
}

export default function MapaVivo() {
  const escuro = useTemaEscuro();
  const conteiner = useRef(null);
  const mapaRef = useRef(null);
  const temaAplicado = useRef(null);
  const estado = useRef({});
  const escolhaRef = useRef(null); // o "perto de mim" registra aqui o que fazer com o próximo toque no mapa
  const cliquePontoRef = useRef(null);
  const pedidoLinha = useRef(0);

  const [vivo, setVivo] = useState(null);
  const [erroVivo, setErroVivo] = useState(null);
  const [indice, setIndice] = useState(null);
  const [linha, setLinha] = useState(null);
  const [sentido, setSentido] = useState(null);
  const [dadosLinha, setDadosLinha] = useState(null);
  const [estadoLinha, setEstadoLinha] = useState('nenhuma'); // nenhuma | carregando | ok | sem_tracado
  const [agoraApi, setAgoraApi] = useState(null);
  const [veiculo, setVeiculo] = useState(null);
  const [periodos, setPeriodos] = useState(null);
  const [recolhido, setRecolhido] = useState(false);
  const [mapaPronto, setMapaPronto] = useState(false);
  const [anuncio, setAnuncio] = useState('');
  const [copiado, setCopiado] = useState(false);
  const [ponto, setPonto] = useState(null); // { id, cel }
  const [pertoAberto, setPertoAberto] = useState(false);
  const [pertoGeo, setPertoGeo] = useState(null);
  const [favoritas, setFavoritas] = useState([]);
  const [agora, setAgora] = useState(() => Date.now());
  const [camadas, setCamadas] = useState(camadasPadrao);
  const [trilhos, setTrilhos] = useState(null);
  const [trilhoSel, setTrilhoSel] = useState(null);
  const [bairros, setBairros] = useState(null); // índice local dos bairros, baixado quando a pessoa digita
  const [bairroSel, setBairroSel] = useState(null);
  const [origemInicial, setOrigemInicial] = useState(null);
  const [dadosAbertos, setDadosAbertos] = useState(false);

  const deslocamentoS = vivo ? Math.max(0, (Date.now() - Date.parse(vivo.gerado_em)) / 1000) : 0;
  estado.current = { vivo, linha, sentido, dadosLinha, deslocamentoS, perto: pertoGeo, camadas, trilhos, bairro: bairroSel };

  // --- posições ao vivo -------------------------------------------------------------------------
  const buscarVivo = useCallback(async () => {
    try {
      const r = await fetch('/api/vivo', { headers: { Accept: 'application/json' } });
      const tipo = r.headers.get('Content-Type') ?? '';
      if (!tipo.includes('json')) throw new Error(`HTTP ${r.status}`);
      const corpo = await r.json();
      if (corpo.situacao !== 'ok') throw new Error(corpo.mensagem || corpo.situacao);
      setVivo(corpo);
      setErroVivo(null);
      return true;
    } catch (e) {
      setErroVivo(e.message || 'erro');
      return false;
    }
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
    // Ao voltar para a aba, atualiza na hora (a aba escondida não consulta).
    const voltou = () => !document.hidden && buscarVivo();
    document.addEventListener('visibilitychange', voltou);
    return () => {
      parar = true;
      window.clearTimeout(relogio);
      document.removeEventListener('visibilitychange', voltou);
    };
  }, [buscarVivo]);

  useEffect(() => setFavoritas(lerFavoritas()), []);
  useEffect(() => {
    const t = window.setInterval(() => setAgora(Date.now()), 15_000);
    return () => window.clearInterval(t);
  }, []);

  // --- lista de linhas (busca) -------------------------------------------------------------------
  useEffect(() => {
    fetch('/dados/landing/indice.json')
      .then((r) => r.json())
      .then((d) => {
        const c = d.colunas;
        setIndice(d.linhas.map((l) => [l[c.indexOf('codigo')], l[c.indexOf('nome')], l[c.indexOf('consorcio')]]));
      })
      .catch(() => setIndice([]));
  }, []);

  // --- linha escolhida --------------------------------------------------------------------------
  const abrirLinha = useCallback(async (codigo, sentidoInicial = null) => {
    const pedido = ++pedidoLinha.current;
    setLinha(codigo);
    setSentido(sentidoInicial);
    setPonto(null);
    setVeiculo(null);
    setDadosLinha(null);
    setAgoraApi(null);
    setEstadoLinha('carregando');
    setRecolhido(false);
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

  const fechar = useCallback(() => {
    pedidoLinha.current += 1;
    setLinha(null);
    setSentido(null);
    setDadosLinha(null);
    setAgoraApi(null);
    setVeiculo(null);
    setEstadoLinha('nenhuma');
  }, []);

  // Estado inicial vindo do endereço, e o botão "voltar" do navegador.
  useEffect(() => {
    const dar = () => {
      const { linha: l, sentido: s, ponto: p } = lerEstadoDoEndereco(location.search);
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
    fetch('/dados/vivo/rotas.json')
      .then((r) => r.json())
      .then((d) => setPeriodos(d.periodos ?? null))
      .catch(() => {});
  }, []);

  // --- mapa -------------------------------------------------------------------------------------
  useEffect(() => {
    const tema = document.documentElement.dataset.theme === 'dark' ? 'escuro' : 'claro';
    temaAplicado.current = tema;
    const map = new maplibregl.Map({
      container: conteiner.current,
      style: ESTILOS[tema],
      center: CENTRO_RIO,
      zoom: 10.8,
      minZoom: 9.5,
      maxZoom: 18,
      maxBounds: LIMITES_RIO,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
    });
    mapaRef.current = map;
    map.touchZoomRotate.disableRotation();
    map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: 'Dados: SMTR/Prefeitura do Rio (CC BY 4.0)' }), 'bottom-right');
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');

    map.on('style.load', () => {
      instalarCamadas(map, CORES[temaAplicado.current]);
      usarEstadoNoMapa(map, estado.current);
      setMapaPronto(true);
    });
    map.on('click', 'v-cluster', async (ev) => {
      const f = ev.features[0];
      const zoom = await map.getSource('v-cidade').getClusterExpansionZoom(f.properties.cluster_id);
      map.easeTo({ center: f.geometry.coordinates, zoom: zoom + 0.5, animate: !semMovimento() });
    });
    const clicouVeiculo = (ev) => {
      const p = ev.features[0].properties;
      setVeiculo({ linha: p.linha, sentido: Number(p.sentido), idade: Number(p.idade), ordem: p.ordem || '', em: Date.now() });
    };
    const clicouTrilho = (estacao) => (ev) => {
      if (escolhaRef.current) return;
      const p = ev.features[0].properties;
      setTrilhoSel({ modo: p.modo, nome: p.nome, estacao });
    };
    map.on('click', 'tril-e', clicouTrilho(true));
    map.on('click', 'tril-l', clicouTrilho(false));
    map.on('click', 'tril-l-trem', clicouTrilho(false));
    map.on('click', 'v-cidade', clicouVeiculo);
    map.on('click', 'v-linha', clicouVeiculo);
    map.on('click', 'perto-pts', (ev) => {
      const p = ev.features[0].properties;
      if (p.tipo !== 'eu') cliquePontoRef.current?.(p);
    });
    // Modo "escolher no mapa": o próximo toque define o lugar (e não abre outra coisa).
    map.on('click', (ev) => {
      if (!escolhaRef.current) return;
      const escolher = escolhaRef.current;
      escolhaRef.current = null;
      escolher(ev.lngLat.lat, ev.lngLat.lng);
    });
    map.on('click', 'pts', (ev) => {
      const p = ev.features[0].properties;
      const conteudo = document.createElement('div');
      const nome = document.createElement('strong');
      nome.textContent = p.nome; // textContent: nome de ponto nunca vira HTML
      conteudo.append(nome);
      new maplibregl.Popup({ closeButton: true, offset: 10 }).setLngLat(ev.features[0].geometry.coordinates).setDOMContent(conteudo).addTo(map);
    });
    for (const id of ['v-cluster', 'v-cidade', 'v-linha', 'pts', 'perto-pts', 'tril-e', 'tril-l', 'tril-l-trem']) {
      map.on('mouseenter', id, () => (map.getCanvas().style.cursor = 'pointer'));
      map.on('mouseleave', id, () => (map.getCanvas().style.cursor = ''));
    }
    return () => {
      map.remove();
      mapaRef.current = null;
    };
  }, []);

  // Movimento suave entre duas leituras, pelo traçado (zoom 13+, só o que está na tela).
  useMovimentoSuave({
    mapaRef,
    estado,
    vivo,
    mapaPronto,
    semMovimento,
    redesenhar: () => {
      const map = mapaRef.current;
      if (map) usarEstadoNoMapa(map, estado.current);
    },
  });

  // Troca de tema: o estilo inteiro é trocado e as camadas voltam no "style.load".
  useEffect(() => {
    const map = mapaRef.current;
    // O hook começa em "claro" e só depois lê o tema real: o valor certo vem direto do <html>.
    const tema = document.documentElement.dataset.theme === 'dark' ? 'escuro' : 'claro';
    if (!map || temaAplicado.current === tema) return;
    temaAplicado.current = tema;
    map.setStyle(ESTILOS[tema]);
  }, [escuro]);

  // Dados novos (posições, linha, sentido) vão para o mapa.
  useEffect(() => {
    const map = mapaRef.current;
    // Sem `isStyleLoaded()`: ele fica falso enquanto os tiles carregam e os dados se perderiam.
    // usarEstadoNoMapa ignora fontes que ainda não existem (troca de tema em andamento).
    if (map && mapaPronto) usarEstadoNoMapa(map, estado.current);
  }, [vivo, linha, sentido, dadosLinha, pertoGeo, mapaPronto, camadas, trilhos, bairroSel]);

  // Traçado e estações do metrô, trem, VLT e barcas: só baixam depois do mapa pronto (~11 KB).
  useEffect(() => {
    if (!mapaPronto || trilhos) return;
    let vivo = true;
    fetch('/dados/vivo/trilhos.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => vivo && d && setTrilhos(d))
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [mapaPronto, trilhos]);

  // Ao carregar uma linha, enquadra o traçado (ou, sem traçado, os ônibus dela).
  useEffect(() => {
    const map = mapaRef.current;
    if (!map || !mapaPronto || !linha) return;
    let pontos = [];
    if (dadosLinha) pontos = dadosLinha.sentidos.flatMap((s) => decodificarPolilinha(s.tracado));
    else if (estadoLinha === 'sem_tracado' && vivo) pontos = veiculosGeoJson(vivo, { linha }).features.map((f) => f.geometry.coordinates);
    const caixa = limitesDe(pontos);
    if (!caixa) return;
    const pequena = telaPequena();
    map.fitBounds(caixa, {
      padding: { top: 70, bottom: pequena ? Math.round(innerHeight * 0.45) : 50, left: pequena ? 30 : 420, right: 60 },
      maxZoom: 16,
      animate: !semMovimento(),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dadosLinha, estadoLinha, mapaPronto, linha]);

  const estacoesBusca = useMemo(() => (trilhos ? indexarEstacoes(trilhos) : []), [trilhos]);
  const carregarBairros = useCallback(() => {
    if (bairros) return;
    setBairros([]); // marca "carregando" para não pedir de novo
    fetch('/dados/mapa/bairros.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setBairros(indexarBairros(d)))
      .catch(() => setBairros(null));
  }, [bairros]);
  const escolherBairro = (b) => {
    setBairroSel(b);
    setTrilhoSel(null);
    const map = mapaRef.current;
    if (!map) return;
    const pequena = telaPequena();
    map.fitBounds([[b.caixa[0], b.caixa[1]], [b.caixa[2], b.caixa[3]]], {
      padding: { top: 70, bottom: pequena ? Math.round(innerHeight * 0.45) : 50, left: pequena ? 30 : 420, right: 60 },
      maxZoom: 15.5,
      animate: !semMovimento(),
    });
  };
  const escolherEstacao = (e) => {
    setBairroSel(null);
    setTrilhoSel({ modo: e.modo, nome: e.nome, estacao: true });
    voarPara(e.centro[1], e.centro[0], 15);
  };
  const voarPara = useCallback((lat, lon, zoom) => {
    const map = mapaRef.current;
    if (!map) return;
    const pequena = telaPequena();
    map.easeTo({
      center: [lon, lat],
      zoom,
      padding: { top: 70, bottom: pequena ? Math.round(innerHeight * 0.45) : 50, left: pequena ? 30 : 420, right: 60 },
      animate: !semMovimento(),
    });
  }, []);

  // --- textos do cartão -------------------------------------------------------------------------
  const resumoLinha = linha && vivo ? contarDaLinha(vivo, linha) : null;
  const nomeLinha = dadosLinha?.nome ?? indice?.find(([c]) => c === linha)?.[1] ?? '';
  const alertas = useMemo(() => {
    if (!linha || !vivo || estadoLinha === 'carregando') return [];
    const i = vivo.linhas.indexOf(linha);
    const veiculos = vivo.v.filter((x) => x[0] === i).map((x) => ({ sentido: x[1], lat: x[2], lon: x[3] }));
    const faixas = partidasPlanejadasAgora(dadosLinha?.cartao?.planejado, tipoDeDiaRio(agora), minutosRio(agora));
    return alertasDaLinha({ veiculos, tracados: tracadosPreparados(dadosLinha), faixas });
  }, [linha, vivo, dadosLinha, estadoLinha, agora]);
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

  const avisoFeed = avisoDoFeed(vivo, agora);
  const ehFavorita = linha ? favoritas.includes(linha) : false;
  const idadeVeiculo = veiculo ? veiculo.idade + (Date.now() - veiculo.em) / 1000 : 0;

  return (
    <div className="mv">
      <div ref={conteiner} className="mv__mapa" role="application" aria-label="Mapa ao vivo dos ônibus do Rio" />

      {avisoFeed && (
        <p className={`mv-faixa mv-faixa--${avisoFeed.tipo}`} role="status">
          <Icone icone={Alert02Icon} />
          <span>{avisoFeed.texto}</span>
        </p>
      )}

      <section className={`mv-painel${recolhido ? ' mv-painel--recolhido' : ''}`} aria-label="Painel do mapa">
        <button
          type="button"
          className="mv-painel__alternar"
          aria-expanded={!recolhido}
          onClick={() => setRecolhido((r) => !r)}
        >
          <Icone icone={recolhido ? ArrowUp01Icon : ArrowDown01Icon} />
          {recolhido ? 'Abrir painel' : 'Recolher painel'}
        </button>

        <div className="mv-painel__corpo">
          <p className="visualmente-oculto" role="status" aria-live="polite">{anuncio}</p>
          <Busca
            indice={indice}
            bairros={bairros}
            estacoes={estacoesBusca}
            onEscolher={abrirLinha}
            onBairro={escolherBairro}
            onEstacao={escolherEstacao}
            aoDigitar={carregarBairros}
          />
          <CamadasMapa
            camadas={camadas}
            onMudar={(id, ligada) => setCamadas((c) => ({ ...c, [id]: ligada }))}
            contagem={vivo ? { ...contarPorModo(vivo) } : undefined}
            tema={escuro ? 'escuro' : 'claro'}
            selecionado={trilhoSel}
            onFecharSelecionado={() => setTrilhoSel(null)}
          />
          {bairroSel && !linha && (
            <div className="mv-trilho" role="status">
              <div className="mv-trilho__topo">
                <strong>{bairroSel.nome}</strong>
                <button type="button" className="mv-fechar" onClick={() => setBairroSel(null)} aria-label="Tirar o contorno do bairro">
                  <Icone icone={Cancel01Icon} />
                </button>
              </div>
              <p>Bairro{bairroSel.regiao ? ` · ${bairroSel.regiao}` : ''}. O contorno é o limite oficial da Prefeitura.</p>
              <button
                type="button"
                className="mv-botao"
                onClick={() => {
                  setOrigemInicial({ lat: bairroSel.centro[1], lon: bairroSel.centro[0], fonte: 'bairro', em: Date.now() });
                  setPertoAberto(true);
                }}
              >
                <Icone icone={Location01Icon} tamanho={16} /> Ônibus e pontos perto do centro do bairro
              </button>
            </div>
          )}

          {erroVivo && (
            <p className="mv-aviso" role="alert">
              <Icone icone={Alert02Icon} />
              <span>Sem dado ao vivo agora: o GPS da Prefeitura não respondeu. O mapa tenta de novo sozinho.</span>
              <button type="button" onClick={buscarVivo}>
                <Icone icone={RefreshIcon} tamanho={15} /> Tentar agora
              </button>
            </p>
          )}

          {!linha && (
            <div className="mv-resumo">
              <h1 className="mv-titulo">Ônibus ao vivo</h1>
              {vivo && !ponto ? (
                <>
                  <p className="mv-numero">
                    <strong>{numero(vivo.total)}</strong>
                    <span>ônibus e BRTs com sinal nos últimos {Math.round(vivo.janela_segundos / 60)} minutos, em {numero(vivo.linhas.length)} linhas</span>
                  </p>
                  <p className="mv-fonte">
                    <Icone icone={GpsSignal01Icon} tamanho={15} />
                    <span>
                      Retrato das {horaRio(vivo.gerado_em)} (horário do Rio) · GPS da Prefeitura. O sinal chega com cerca de 1 minuto de atraso.
                    </span>
                  </p>
                  {vivo.sem_correspondencia > 0 && (
                    <p className="mv-nota">
                      {numero(vivo.sem_correspondencia)} veículos mandaram sinal de linhas que o painel ainda não consegue ligar ao traçado (o cadastro de linhas da Prefeitura está desatualizado) e não aparecem no mapa.
                    </p>
                  )}
                </>
              ) : (
                !erroVivo && !vivo && <p className="mv-nota">Carregando os ônibus…</p>
              )}
              {favoritas.length > 0 && (
                <div className="mv-favoritas">
                  <span>Suas linhas:</span>
                  {favoritas.map((c) => (
                    <button key={c} type="button" onClick={() => abrirLinha(c)}>{c}</button>
                  ))}
                </div>
              )}
              {pertoAberto ? (
                <Suspense fallback={<p className="mv-nota">Carregando…</p>}>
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
                  />
                </Suspense>
              ) : (
                <button type="button" className="mv-botao" onClick={() => setPertoAberto(true)}>
                  <Icone icone={Location01Icon} tamanho={16} /> Ônibus chegando perto de você
                </button>
              )}
              {vivo && (
                <div className="mv-dados-bloco">
                  <button type="button" className="mv-botao mv-botao--claro" aria-expanded={dadosAbertos} onClick={() => setDadosAbertos((d) => !d)}>
                    {dadosAbertos ? 'Esconder os dados' : 'Ver dados'}
                  </button>
                  {dadosAbertos && (
                    <Suspense fallback={<p className="mv-nota">Carregando…</p>}>
                      <DadosAoVivo vivo={vivo} onAbrirLinha={abrirLinha} />
                    </Suspense>
                  )}
                </div>
              )}
              <p className="mv-nota">Busque uma linha, um bairro ou uma estação, ou toque num ônibus. Metrô, trem e barcas aparecem só com o traçado e as estações: as concessionárias não abrem a posição ao vivo deles.</p>
            </div>
          )}

          {linha && (
            <div className="mv-linha">
              <div className="mv-linha__topo">
                <div>
                  <h1 className="mv-titulo">
                    Linha {linha}
                  </h1>
                  <p className="mv-linha__nome">{nomeLinha}{dadosLinha?.cartao?.consorcio ? ` · ${dadosLinha.cartao.consorcio}` : ''}</p>
                </div>
                <button
                  type="button"
                  className="mv-fechar mv-estrela"
                  aria-pressed={ehFavorita}
                  aria-label={ehFavorita ? `Tirar a linha ${linha} das suas linhas` : `Guardar a linha ${linha} nas suas linhas`}
                  onClick={() => setFavoritas(alternarFavorita(linha))}
                >
                  <Icone icone={StarIcon} />
                </button>
                <button type="button" className="mv-fechar" onClick={fechar} aria-label="Fechar a linha">
                  <Icone icone={Cancel01Icon} />
                </button>
              </div>

              {estadoLinha === 'carregando' && <p className="mv-nota">Carregando a linha…</p>}
              {estadoLinha === 'sem_tracado' && (
                <p className="mv-aviso">
                  <Icone icone={Alert02Icon} />
                  <span>Esta linha não tem traçado no cadastro oficial (GTFS) da Prefeitura. Os ônibus dela, se houver, aparecem no mapa.</span>
                </p>
              )}

              {dadosLinha && dadosLinha.sentidos.length > 0 && (
                <div className="mv-sentidos" role="group" aria-label="Sentido">
                  <button type="button" aria-pressed={sentido === null} onClick={() => setSentido(null)}>Os dois</button>
                  {dadosLinha.sentidos.map((s) => (
                    <button key={s.id} type="button" aria-pressed={sentido === s.id} onClick={() => setSentido(s.id)}>
                      {s.id === 0 ? 'Ida' : 'Volta'}{s.destino ? ` · ${s.destino}` : ''}
                    </button>
                  ))}
                </div>
              )}

              <div className="mv-agora">
                <p className="mv-numero">
                  <strong>{vivo ? numero(resumoLinha?.total ?? 0) : '…'}</strong>
                  <span>ônibus no mapa agora{resumoLinha && resumoLinha.total > 0 ? ` (${numero(resumoLinha[0])} na ida, ${numero(resumoLinha[1])} na volta${resumoLinha.sem ? `, ${numero(resumoLinha.sem)} sem sentido` : ''})` : ''}</span>
                </p>
                {agoraApi?.situacao === 'ok' && (
                  <p className="mv-nota">
                    {numero(agoraApi.total)} {agoraApi.total === 1 ? 'ônibus mandou' : 'ônibus mandaram'} sinal de GPS nos últimos {agoraApi.janela_minutos} minutos (inclui ônibus que o mapa não consegue ligar a uma viagem).
                  </p>
                )}
                {agoraApi && agoraApi.situacao !== 'ok' && agoraApi.mensagem && <p className="mv-nota">{agoraApi.mensagem}</p>}
                {resumoLinha?.total === 0 && vivo && !agoraApi && <p className="mv-nota">Nenhum ônibus desta linha no mapa agora.</p>}
                <p className="mv-nota">GPS ligado não quer dizer que há passageiros.</p>
              </div>

              {alertas.length > 0 && (
                <ul className="mv-alertas" aria-label="Alertas desta linha">
                  {alertas.map((a) => (
                    <li key={a.id} className="mv-alerta">
                      <Icone icone={Alert02Icon} />
                      <span>
                        <strong>{a.tipo === 'vao' ? 'Trecho sem ônibus' : 'Sem sinal'}</strong>
                        {a.texto}
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              {veiculo && veiculo.linha === linha && (
                <div className="mv-veiculo">
                  <strong>Ônibus selecionado</strong>
                  <span>
                    {veiculo.sentido === 0 ? 'Ida' : veiculo.sentido === 1 ? 'Volta' : 'Sentido não informado'}
                    {destinoDe(veiculo.sentido) ? ` · rumo a ${destinoDe(veiculo.sentido)}` : ''}
                  </span>
                  <span>Sinal de há {textoIdade(idadeVeiculo)}</span>
                  <CodigoDoVeiculo ordem={veiculo.ordem} />
                </div>
              )}

              <h2 className="mv-subtitulo">Qualidade da linha</h2>
              <Qualidade cartao={dadosLinha?.cartao} periodos={periodos} />

              <div className="mv-acoes">
                <a className="mv-botao" href={`/linha/${encodeURIComponent(linha)}/`}>Ver o cartão completo</a>
                <button type="button" className="mv-botao mv-botao--claro" onClick={compartilhar}>
                  <Icone icone={Link01Icon} tamanho={16} /> {copiado ? 'Link copiado' : 'Compartilhar'}
                </button>
              </div>
            </div>
          )}

          {veiculo && veiculo.linha !== linha && (
            <div className="mv-veiculo">
              <strong>Ônibus da linha {veiculo.linha}</strong>
              <span>Sinal de há {textoIdade(idadeVeiculo)}</span>
              <CodigoDoVeiculo ordem={veiculo.ordem} />
              <button type="button" className="mv-botao" onClick={() => abrirLinha(veiculo.linha, Number.isInteger(veiculo.sentido) && veiculo.sentido >= 0 ? veiculo.sentido : null)}>
                Ver a linha {veiculo.linha}
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

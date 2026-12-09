// Mapa ao vivo dos ônibus e do BRT do Rio. Ilha React carregada só em /mapa/ (client:only), para a
// biblioteca de mapa não pesar nas outras páginas.
//
// Posições: /api/vivo (camada de cache sobre o GTFS-RT da Prefeitura; o navegador nunca chama a
// Prefeitura direto). Traçados, pontos e cartão de qualidade: /dados/vivo/linhas/<código>.json,
// gerados no build (pipeline/src/painel/mapa.py). A localização da pessoa nunca sai do aparelho.
// Plano: docs/PLANO-MAPA-AO-VIVO.md.
import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
  horaRio,
  numero,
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
import { alternarFavorita, ehNavegadorInterno, lerFavoritas, lerLugares, salvarLugar, textoErroLocalizacao } from '../../lib/mapa-pontos.js';
import { NOMES_DO_MODO, NOMES_DO_VEICULO, avisoDoModo, buscarNoMapa, camadasPadrao, contarPorModo, indexarBairros, indexarEstacoes, trilhosLigados, veiculosLigados } from '../../lib/mapa-camadas.js';
import { estabilizarRetrato } from '../../lib/mapa-movimento.js';
import { tracadoPreparado } from '../../lib/mapa-tracados.js';
import { FOLGA_TOQUE_PX, caixaEmVolta, chaveDeFeicao, destaqueGeoJson, escolherAlvo, folgaDoEvento } from '../../lib/mapa-toque.js';
import { CORES, instalarCamadas } from './mapa-estilo.js';
import BarraLugares from './BarraLugares.jsx';
import ControlesMapa from './ControlesMapa.jsx';

// O "perto de mim" (e o h3-js) só são baixados quando a pessoa abre esse bloco.
const PertoDeMim = lazy(() => import('./PertoDeMim.jsx'));
const DadosAoVivo = lazy(() => import('./DadosAoVivo.jsx'));
const Movimento = lazy(() => import('./Movimento.jsx'));
const AlertasDaLinha = lazy(() => import('./AlertasDaLinha.jsx'));
const Qualidade = lazy(() => import('./QualidadeDaLinha.jsx'));


const ESTILOS = {
  claro: 'https://tiles.openfreemap.org/styles/positron',
  escuro: 'https://tiles.openfreemap.org/styles/dark',
};
const CENTRO_RIO = [-43.2, -22.92];
const LIMITES_RIO = [
  [-44.3, -23.3],
  [-42.7, -22.45],
];
const INTERVALO_MS = 30_000;
const ESPERA_ERRO_MAX = 4;
const semMovimento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const telaPequena = () => matchMedia('(max-width: 760px)').matches;
const normalizar = (t) =>
  t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function usarEstadoNoMapa(map, e) {
  const fonte = (id) => map.getSource(id);
  const modos = veiculosLigados(e.camadas);
  const filtro = e.linha ? { linha: e.linha, sentido: e.sentido, deslocamentoS: e.deslocamentoS, modos } : { deslocamentoS: e.deslocamentoS, modos };
  const vazio = { type: 'FeatureCollection', features: [] };
  const trilhos = trilhosLigados(e.camadas);
  fonte('tril')?.setData(e.trilhos ? { type: 'FeatureCollection', features: [...e.trilhos.linhas.features, ...e.trilhos.estacoes.features].filter((f) => trilhos.includes(f.properties.modo)) } : vazio);
  // Com uma linha escolhida, só os ônibus dela aparecem (os outros saem do mapa).
  const veiculos = veiculosGeoJson(e.vivo, filtro);
  fonte('v-cidade')?.setData(e.linha ? vazio : veiculos);
  fonte('v-linha')?.setData(e.linha ? veiculos : vazio);
  fonte('trac')?.setData(e.dadosLinha ? tracadosGeoJson(e.dadosLinha, e.sentido) : { type: 'FeatureCollection', features: [] });
  fonte('pts')?.setData(e.dadosLinha && e.camadas.pontos ? pontosGeoJson(e.dadosLinha, e.sentido) : { type: 'FeatureCollection', features: [] });
  fonte('perto')?.setData(e.perto ?? { type: 'FeatureCollection', features: [] });
  fonte('bairro')?.setData(e.bairro ? { type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: e.bairro.poligonos.map((anel) => [anel]) } } : vazio);
  return veiculos.features; // as posições desenhadas (para o anel de destaque)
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

function CodigoDoVeiculo({ ordem }) {
  if (!ordem) return null;
  return (
    <span className="mv-codigo">
      Código do veículo: <strong>{ordem}</strong>
      <small>É o código que o GPS da Prefeitura informa e pode não ser o número pintado na lateral. Para registrar reclamação no 1746, informe a linha, o horário e este código.</small>
    </span>
  );
}


/** Distintivo (pílula) do número da linha, na cor do modal. */
function Distintivo({ codigo, modo = 'onibus' }) {
  return <span className={`mv-badge mv-badge--${modo}`}>{codigo}</span>;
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
  const pedidoLinha = useRef(0);
  const memoriaVeiculos = useRef(new Map()); // última leitura aceita de cada veículo (nunca volta no tempo)
  const destaqueRef = useRef({ selecionado: null, sobMouse: null });
  const ultimasFeicoes = useRef([]);
  const rolagem = useRef(0);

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
  // Calendário de feriados lido no build (SMTR): sem ele, o alerta de frota não dispara.
  const calendarioFrota = useMemo(() => (periodos?.frota ? { dias_especiais: periodos.frota.dias_especiais, ate: periodos.frota.calendario_ate } : null), [periodos]);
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
  const [lugares, setLugares] = useState({ casa: null, trabalho: null });
  const [escolhendoLugar, setEscolhendoLugar] = useState(null); // 'casa' | 'trabalho' | null
  const [geo, setGeo] = useState({ estado: 'ocioso', texto: '' });
  const [dadosAbertos, setDadosAbertos] = useState(false);

  // Só muda quando chega retrato novo ou a cada 15 s (não a cada renderização): quem depende disto
  // (o "perto de mim") não refaz as contas sem necessidade.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const deslocamentoS = useMemo(() => (vivo ? Math.max(0, (Date.now() - Date.parse(vivo.gerado_em)) / 1000) : 0), [vivo, agora]);
  estado.current = { vivo, linha, sentido, dadosLinha, deslocamentoS, perto: pertoGeo, camadas, trilhos, bairro: bairroSel };

  // --- anéis de destaque (veículo selecionado e veículo sob o mouse) -------------------------------
  const destacar = useCallback((features) => {
    if (features) ultimasFeicoes.current = features;
    mapaRef.current?.getSource('v-dest')?.setData(destaqueGeoJson(ultimasFeicoes.current, destaqueRef.current));
  }, []);
  const aplicarNoMapa = useCallback(() => {
    const map = mapaRef.current;
    if (!map) return;
    destacar(usarEstadoNoMapa(map, estado.current));
  }, [destacar]);

  // --- posições ao vivo -------------------------------------------------------------------------
  const buscarVivo = useCallback(async () => {
    try {
      const r = await fetch('/api/vivo', { headers: { Accept: 'application/json' } });
      const tipo = r.headers.get('Content-Type') ?? '';
      if (!tipo.includes('json')) throw new Error(`HTTP ${r.status}`);
      const corpo = await r.json();
      if (corpo.situacao !== 'ok') throw new Error(corpo.mensagem || corpo.situacao);
      // O retrato chega "estabilizado": veículo nunca volta no tempo nem no traçado (ver mapa-movimento.js).
      setVivo(estabilizarRetrato(memoriaVeiculos.current, corpo, tracadoPreparado));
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

  useEffect(() => {
    setFavoritas(lerFavoritas());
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

  // --- "perto de mim": origem (Casa, Trabalho, localização) escolhida no alto do painel ----------
  const usarOrigem = useCallback(
    (o) => {
      fechar();
      setPonto(null);
      setBairroSel(null);
      setGeo({ estado: 'ocioso', texto: '' });
      setOrigemInicial({ ...o, em: Date.now() });
      setPertoAberto(true);
    },
    [fechar],
  );
  const pedirLocalizacao = useCallback(() => {
    const interno = ehNavegadorInterno(navigator.userAgent);
    if (!navigator.geolocation) {
      setGeo({ estado: 'indisponivel', texto: textoErroLocalizacao(0, interno) });
      setPertoAberto(true);
      return;
    }
    setGeo({ estado: 'pedindo', texto: 'Procurando a sua localização…' });
    navigator.geolocation.getCurrentPosition(
      (pos) => usarOrigem({ lat: pos.coords.latitude, lon: pos.coords.longitude, fonte: 'gps' }),
      (erro) => {
        setGeo({ estado: 'erro', texto: textoErroLocalizacao(erro.code, interno && erro.code === 1) });
        setPertoAberto(true); // mostra "Escolher outro lugar no mapa"
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 },
    );
  }, [usarOrigem]);
  const usarLugar = useCallback(
    (nome) => {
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
    [lugares, usarOrigem],
  );
  const cancelarEscolhaLugar = useCallback(() => {
    escolhaRef.current = null;
    setEscolhendoLugar(null);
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
  // O MapLibre (cerca de 1 MB) é baixado em um arquivo à parte, logo depois do primeiro desenho da
  // página (busca, camadas e painel já aparecem): o JS inicial de /mapa/ fica abaixo de 300 KB gzip.
  useEffect(() => {
    let cancelado = false;
    let limpar = null;
    import('maplibre-gl').then((maplibregl) => {
      if (cancelado) return;
      maplibregl.setWorkerUrl(urlDoWorker);
      limpar = iniciarMapa(maplibregl);
    });
    return () => {
      cancelado = true;
      limpar?.();
    };
    function iniciarMapa(maplibregl) {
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
        pitchWithRotate: false,
      });
      mapaRef.current = map;
      conteiner.current.__mapa = map; // gancho para os testes de navegador (tests-e2e/)
      map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: 'Dados: SMTR/Prefeitura do Rio (CC BY 4.0)' }), 'bottom-right');

      map.on('style.load', () => {
        instalarCamadas(map, CORES[temaAplicado.current]);
        aplicarNoMapa();
        setMapaPronto(true);
      });

      // --- clique e passar o mouse: UMA escolha de alvo para tudo -------------------------------
      // Caixa de folga em volta do ponteiro (14 a 18 px) e prioridade Veículo > Agrupamento >
      // Ponto/Estação > Trilho > Mapa (mapa-toque.js). Funciona com ônibus pequenos e em movimento.
      const CAMADAS_ALVO = ['v-linha', 'v-linha-rotulo', 'v-cidade', 'v-rotulo', 'v-cluster', 'perto-pts', 'pts', 'tril-e', 'tril-l', 'tril-l-trem'];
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
        destaqueRef.current.sobMouse = veic ? { chave, coordenadas: veic.geometry.coordinates } : null;
        destacar();
      };
      let quadro = 0;
      let ultimo = null;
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
          mudarSobMouse(alvo);
        });
      });
      map.getCanvas().addEventListener('mouseleave', () => {
        map.getCanvas().style.cursor = '';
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
        if (alvo.tipo === 'veiculo') {
          setVeiculo({ linha: p.linha, modo: p.modo, sentido: Number(p.sentido), idade: Number(p.idade), ordem: p.ordem || '', em: Date.now(), coordenadas: f.geometry.coordinates });
          setRecolhido(false);
        } else if (alvo.tipo === 'cluster') {
          const zoom = await map.getSource('v-cidade').getClusterExpansionZoom(p.cluster_id);
          map.easeTo({ center: f.geometry.coordinates, zoom: zoom + 0.5, animate: !semMovimento() });
        } else if (alvo.tipo === 'ponto') {
          if (f.layer.id === 'perto-pts') cliquePontoRef.current?.(p);
          else if (f.layer.id === 'tril-e') setTrilhoSel({ modo: p.modo, nome: p.nome, estacao: true });
          else {
            const conteudo = document.createElement('div');
            const nome = document.createElement('strong');
            nome.textContent = p.nome; // textContent: nome de ponto nunca vira HTML
            conteudo.append(nome);
            new maplibregl.Popup({ closeButton: true, offset: 10 }).setLngLat(f.geometry.coordinates).setDOMContent(conteudo).addTo(map);
          }
        } else if (alvo.tipo === 'trilho') {
          setTrilhoSel({ modo: p.modo, nome: p.nome, estacao: false });
        }
      });
      return () => {
        map.remove();
        mapaRef.current = null;
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Veículo selecionado: anel de destaque e cartão no topo do painel (visível, sem rolar).
  useEffect(() => {
    destaqueRef.current.selecionado = veiculo ? { chave: chaveDeFeicao(veiculo), coordenadas: veiculo.coordenadas } : null;
    destacar();
    if (veiculo) corpoRef.current?.scrollTo({ top: 0 });
  }, [veiculo, destacar]);

  // Movimento suave entre duas leituras, pelo traçado (zoom 13+, só o que está na tela): módulo
  // carregado depois da primeira pintura do mapa (ver <Movimento> na saída).
  const redesenharEstado = aplicarNoMapa;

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
    // Sem `isStyleLoaded()`: ele fica falso enquanto os tiles carregam e os dados se perderiam.
    // usarEstadoNoMapa ignora fontes que ainda não existem (troca de tema em andamento).
    if (mapaRef.current && mapaPronto) aplicarNoMapa();
  }, [vivo, linha, sentido, dadosLinha, pertoGeo, mapaPronto, camadas, trilhos, bairroSel, aplicarNoMapa]);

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

  // Depois que o mapa está pronto, adianta o "perto de mim" (h3-js) para o primeiro toque ser rápido.
  useEffect(() => {
    if (!mapaPronto) return undefined;
    const t = window.setTimeout(() => import('./PertoDeMim.jsx'), 1500);
    return () => window.clearTimeout(t);
  }, [mapaPronto]);

  // Margem do enquadramento: deixa o painel (desktop) ou a gaveta (celular) fora da área útil.
  const margemDoMapa = () => {
    const pequena = telaPequena();
    return { top: 70, bottom: pequena ? Math.round(innerHeight * 0.45) : 50, left: pequena ? 30 : 440, right: pequena ? 30 : 90 };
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
    map.fitBounds([[b.caixa[0], b.caixa[1]], [b.caixa[2], b.caixa[3]]], { padding: margemDoMapa(), maxZoom: 15.5, animate: !semMovimento() });
  };
  const voarPara = useCallback((lat, lon, zoom) => {
    const map = mapaRef.current;
    if (!map) return;
    map.easeTo({ center: [lon, lat], zoom, padding: margemDoMapa(), animate: !semMovimento() });
  }, []);
  const escolherEstacao = (e) => {
    setBairroSel(null);
    setTrilhoSel({ modo: e.modo, nome: e.nome, estacao: true });
    voarPara(e.centro[1], e.centro[0], 15);
  };

  // --- textos do cartão -------------------------------------------------------------------------
  const resumoLinha = linha && vivo ? contarDaLinha(vivo, linha) : null;
  const nomeLinha = dadosLinha?.nome ?? indice?.find(([c]) => c === linha)?.[1] ?? '';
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
  const contagem = useMemo(() => (vivo ? { ...contarPorModo(vivo) } : undefined), [vivo]);

  const cartaoVeiculo = veiculo && (
    <section className="mv-veiculo" aria-label="Ônibus selecionado">
      <div className="mv-veiculo__topo">
        <Distintivo codigo={veiculo.linha} modo={veiculo.modo} />
        <strong>{NOMES_DO_VEICULO[veiculo.modo] ?? 'Ônibus'} da linha {veiculo.linha}</strong>
        <button type="button" className="mv-fechar" onClick={() => setVeiculo(null)} aria-label="Fechar o cartão do veículo">
          <Icone icone={Cancel01Icon} />
        </button>
      </div>
      <span>
        {veiculo.sentido === 0 ? 'Ida' : veiculo.sentido === 1 ? 'Volta' : 'Sentido não informado'}
        {veiculo.linha === linha && destinoDe(veiculo.sentido) ? ` · rumo a ${destinoDe(veiculo.sentido)}` : ''}
      </span>
      <span>Sinal de há {textoIdade(idadeVeiculo)}</span>
      <CodigoDoVeiculo ordem={veiculo.ordem} />
      {veiculo.linha !== linha && (
        <button type="button" className="mv-botao" onClick={() => abrirLinha(veiculo.linha, Number.isInteger(veiculo.sentido) && veiculo.sentido >= 0 ? veiculo.sentido : null)}>
          Ver a linha {veiculo.linha}
        </button>
      )}
    </section>
  );

  return (
    <div className="mv">
      <div ref={conteiner} className="mv__mapa" role="application" aria-label="Mapa ao vivo dos ônibus do Rio" />
      {mapaPronto && (
        <Suspense fallback={null}>
          <Movimento mapaRef={mapaRef} estado={estado} vivo={vivo} mapaPronto={mapaPronto} semMovimento={semMovimento} redesenhar={redesenharEstado} destacar={destacar} />
        </Suspense>
      )}

      {avisoFeed && (
        <p className={`mv-faixa mv-faixa--${avisoFeed.tipo}`} role="status">
          <Icone icone={Alert02Icon} />
          <span>{avisoFeed.texto}</span>
        </p>
      )}

      <ControlesMapa
        mapaRef={mapaRef}
        mapaPronto={mapaPronto}
        camadas={camadas}
        onMudarCamada={(id, ligada) => setCamadas((c) => ({ ...c, [id]: ligada }))}
        contagem={contagem}
        tema={escuro ? 'escuro' : 'claro'}
        onGps={pedirLocalizacao}
        pedindoGps={geo.estado === 'pedindo'}
      />

      <section className={`mv-painel${recolhido ? ' mv-painel--recolhido' : ''}`} aria-label="Painel do mapa">
        <button type="button" className="mv-painel__alternar" aria-expanded={!recolhido} onClick={() => setRecolhido((r) => !r)}>
          <Icone icone={recolhido ? ArrowUp01Icon : ArrowDown01Icon} />
          {recolhido ? 'Abrir painel' : 'Recolher painel'}
        </button>

        <div className="mv-painel__corpo" ref={corpoRef} onScroll={aoRolar}>
          <p className="visualmente-oculto" role="status" aria-live="polite">{anuncio}</p>
          <header className="mv-cabeca">
            <Busca indice={indice} bairros={bairros} estacoes={estacoesBusca} onEscolher={abrirLinha} onBairro={escolherBairro} onEstacao={escolherEstacao} aoDigitar={carregarBairros} />
            <BarraLugares
              lugares={lugares}
              geo={geo}
              escolhendo={escolhendoLugar}
              origemFonte={origemInicial?.fonte ?? null}
              onGps={pedirLocalizacao}
              onLugar={usarLugar}
              onCancelarEscolha={cancelarEscolhaLugar}
            />
          </header>

          {cartaoVeiculo}

          {trilhoSel && (
            <div className="mv-trilho" role="status">
              <div className="mv-trilho__topo">
                <strong>{trilhoSel.nome}</strong>
                <button type="button" className="mv-fechar" onClick={() => setTrilhoSel(null)} aria-label="Fechar">
                  <Icone icone={Cancel01Icon} />
                </button>
              </div>
              <p>
                <span className="mv-trilho__modo">{NOMES_DO_MODO[trilhoSel.modo]}</span>
                {trilhoSel.estacao ? ' · estação' : ' · traçado'}
              </p>
              <p>{avisoDoModo(trilhoSel.modo)}</p>
            </div>
          )}

          {bairroSel && !linha && (
            <div className="mv-trilho" role="status">
              <div className="mv-trilho__topo">
                <strong>{bairroSel.nome}</strong>
                <button type="button" className="mv-fechar" onClick={() => setBairroSel(null)} aria-label="Tirar o contorno do bairro">
                  <Icone icone={Cancel01Icon} />
                </button>
              </div>
              <p>Bairro{bairroSel.regiao ? ` · ${bairroSel.regiao}` : ''}. O contorno é o limite oficial da Prefeitura.</p>
              <button type="button" className="mv-botao" onClick={() => usarOrigem({ lat: bairroSel.centro[1], lon: bairroSel.centro[0], fonte: 'bairro' })}>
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
            <>
              {/* "Chegando perto de você" vem primeiro: os pontos próximos ficam acima da dobra. */}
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
                  />
                </Suspense>
              ) : (
                <section className="mv-perto" aria-labelledby="mv-perto-titulo">
                  <h2 id="mv-perto-titulo" className="mv-subtitulo">Chegando perto de você</h2>
                  <p className="mv-nota">Toque em Casa, Trabalho ou Perto de mim, acima, para ver os pontos de ônibus em volta e os ônibus a caminho.</p>
                </section>
              )}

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
                      <span>Retrato das {horaRio(vivo.gerado_em)} (horário do Rio) · GPS da Prefeitura. O sinal chega com cerca de 1 minuto de atraso.</span>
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
            </>
          )}

          {linha && (
            <div className="mv-linha">
              <div className="mv-linha__topo">
                <div>
                  <h1 className="mv-titulo">Linha {linha}</h1>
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

              {vivo && estadoLinha !== 'carregando' && (
                <Suspense fallback={null}>
                  <AlertasDaLinha linha={linha} vivo={vivo} dadosLinha={dadosLinha} agora={agora} calendario={calendarioFrota} />
                </Suspense>
              )}

              <h2 className="mv-subtitulo">Qualidade da linha</h2>
              <Suspense fallback={null}><Qualidade cartao={dadosLinha?.cartao} periodos={periodos} /></Suspense>

              <div className="mv-acoes">
                <a className="mv-botao" href={`/linha/${encodeURIComponent(linha)}/`}>Ver o cartão completo</a>
                <button type="button" className="mv-botao mv-botao--claro" onClick={compartilhar}>
                  <Icone icone={Link01Icon} tamanho={16} /> {copiado ? 'Link copiado' : 'Compartilhar'}
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

// Camadas do mapa ao vivo (MapLibre). Separado do MapaVivo.jsx para o componente ficar legível.
//
// Hierarquia visual (de trás para a frente): bairro < trilhos (sutis) < traçado da linha < pontos de
// ônibus (selos pequenos e uniformes) < "perto de mim" < agrupamentos < VEÍCULOS ao vivo < destaque.
// Veículo = (1) um ponto na cor oficial da linha, sempre desenhado e sempre achado por queryRenderedFeatures
// (é o que sobra, clicável, quando uma pílula some por colisão); (2) até o zoom 14,5, uma seta de rumo miúda
// encostada no ponto; (3) do zoom 14,5 em diante, a pílula (selo colorido + número da linha) com a seta de rumo
// encostada na borda dela. As imagens (pílula, seta, ponto) são desenhadas sob demanda, pelo nome
// (mapa-imagens.js, via setMissingStyleImageResolver). Com uma linha escolhida (v-linha) nenhuma pílula some por colisão. O destaque do
// veículo sob o mouse ou selecionado é a própria pílula redesenhada com contorno e sombra (sem círculo atrás).
import { COR_DO_MODO, COR_DO_VEICULO } from '../../lib/mapa-camadas.js';
import { COR_DAS_BARCAS, COR_DO_TRILHO } from '../../lib/trilhos-id.js';
import { COR_DO_VLT, D_MAX, D_MIN } from '../../lib/mapa-pilula.js';
import { SINAL_ANTIGO_S } from '../../lib/mapa-vivo.js';
import { instalarTerminais } from '../../lib/mapa-terminais.js';
import { ZOOM_3D_MINIMO, onibus3dGeoJson } from '../../lib/mapa-onibus3d.js';
import { instalarCamadasRadar } from './radar-nativo.js';
import { TRACADO_ESCOLHIDO } from '../../lib/mapa-tracado.js';
import { COR_DO_PREVISTO } from '../../lib/mapa-previsto.js';
import { instalarCamadasBarcas } from './mapa-barcas.js';

export const FONTE_MAPA = ['Noto Sans Regular'];
export const FONTE_NEGRITO = ['Noto Sans Bold'];

// Placa do ponto de ônibus: azul ciano das placas oficiais, calibrado (#00bce8 → #008db3) para o ônibus BRANCO dentro dela ter
// contraste ≥ 3:1 (3,9:1) nos dois temas; o ciano puro daria só 2,3:1 com ícone branco.
export const COR_PLACA_PONTO = '#008db3';

export const COR_RADAR = { retencao: '#e5322d', critico: '#ff9f0a' };

// Ponto de ônibus escolhido, por tema. Claro: anel marinho #0E2C4F com miolo amarelo #FFDA00 e aro branco (anel 13:1 sobre o
// fundo do mapa). Escuro: anel amarelo #FFDA00 com miolo marinho e aro escuro (anel 13:1 sobre #07101E). Halo translúcido.
export const PONTO_ESCOLHIDO = {
  claro: { anel: '#0e2c4f', miolo: '#ffda00', aro: '#ffffff', halo: 'rgba(0, 90, 145, 0.22)' },
  escuro: { anel: '#ffda00', miolo: '#0e2c4f', aro: '#07101e', halo: 'rgba(255, 218, 0, 0.24)' },
};

// Cores do mapa por tema. O escuro é azul-marinho profundo (o estilo base é tingido em mapa-tema-escuro.js).
export const CORES = {
  claro: {
    tema: 'claro',
    modos: COR_DO_MODO.claro,
    veiculo: COR_DO_VEICULO.claro,
    trilhoContorno: '#0e2c4f',
    tracado: '#005a91',
    destaque: '#0e2c4f',
    contorno: '#ffffff',
    aro: '#ffffff',
    neutro: '#5f6e80',
    ponto: COR_PLACA_PONTO,
    pontoContorno: '#ffffff',
    barcas: COR_DAS_BARCAS.claro,
    clusterFundo: '#0e2c4f',
    clusterTexto: '#ffffff',
    clusterBorda: '#ffffff',
    // escala de densidade dos agrupamentos (do marinho ao azul vivo): pares contagem, cor
    // [menos denso, mais denso]: azul claro e azul profundo (texto branco ≥ 4,5:1 nos dois)
    clusterEscala: ['#1f6fb3', '#0a2342'],
    clusterSombra: 'rgba(14,44,79,0.45)',
    congContorno: '#0e2c4f',
  },
  escuro: {
    tema: 'escuro',
    modos: COR_DO_MODO.escuro,
    veiculo: COR_DO_VEICULO.escuro,
    trilhoContorno: '#07101e',
    tracado: '#9ecbf7',
    destaque: '#ffda00',
    contorno: '#0b1628',
    aro: '#0b1628',
    neutro: '#9fb1c8',
    ponto: COR_PLACA_PONTO,
    pontoContorno: '#0b1628',
    barcas: COR_DAS_BARCAS.escuro,
    clusterFundo: '#0e1d33',
    clusterTexto: '#ffffff', // branco puro (decisão de 11/12/2026): 5,7:1 no azul mais claro da escala e mais de 14:1 no mais fundo
    clusterBorda: '#35507a',
    clusterEscala: ['#2a68ad', '#0d1f3a'],
    clusterSombra: 'rgba(0,0,0,0.6)',
    congContorno: '#07101e',
  },
};

// `esm` = 1 marca o veículo de outra linha esmaecido (linha escolhida sem "isolar").
const opacidade = ['case', ['==', ['get', 'esm'], 1], 0.28, ['>', ['get', 'idade'], SINAL_ANTIGO_S], 0.55, 1];
// Até este zoom os veículos viram números (agrupamentos); daqui para cima cada ônibus aparece sozinho. Baixado de 13 para 12 e
// com raio menor (11/12/2026): os ônibus individuais ficam visíveis por mais um nível ao afastar o mapa, antes de virarem bolhas.
export const ZOOM_AGRUPAR = 12;
export const RAIO_AGRUPAR = 40;
// Fluidez (Etapa 1, 18/12/2026): abaixo deste zoom os ônibus vêm da fonte agrupada `v-cidade` (só muda a cada retrato); daqui
// para cima vêm da fonte animada `v-anim` (sem agrupamento, só a tela + 15%; ver mapa-fonte-animada.js). Nunca as duas juntas.
export const ZOOM_ANIMADA = ZOOM_AGRUPAR + 1;
// Zoom máximo do mapa: o OpenFreeMap só tem tiles até o 14; de 14 a 19,5 o MapLibre amplia o desenho vetorial (sem borrar).
// Zoom máximo do mapa: mesmo valor do boot (lib/mapa-estilo-base.js), que cria o mapa antes do React.
export { ZOOM_MAXIMO } from '../../lib/mapa-estilo-base.js';
export const ZOOM_PILULA = 14.5; // daqui em diante o veículo vira pílula + seta presa
export const ZOOM_PONTOS = 15; // daqui em diante aparecem todos os pontos de ônibus da tela
// pares zoom, valor (o ponto fica miúdo: de perto ele só aparece por baixo da pílula ou quando ela some)
const RAIO = [9, 2.8, 12, 4.2, 14, 5.4, 16, 5.4, 18, 6];

// Seta presa à pílula: a distância (px) ao centro vem pronta em `d` (lib/mapa-pilula.js); como o
// `icon-offset` não aceita número calculado, cada valor inteiro tem a sua entrada.
const OFFSETS_SETA = ['match', ['get', 'd']];
for (let d = D_MIN; d <= D_MAX; d += 1) OFFSETS_SETA.push(d, ['literal', [0, -d]]);
OFFSETS_SETA.push(['literal', [0, -D_MIN]]);

// No celular (< 768 px) as pílulas e as setas ficam 12% menores: cabem mais números legíveis antes de a colisão do MapLibre esconder
// as linhas (11/12/2026). O `icon-offset` da seta é multiplicado pelo `icon-size`, então a seta continua presa à borda da pílula.
const FATOR_CELULAR = 0.88;
const ehCelular = () => typeof matchMedia === 'function' && matchMedia('(max-width: 767px)').matches;
export const fatorDoCelular = () => (ehCelular() ? FATOR_CELULAR : 1);
const ESCALAS_BASE = { 'v-rotulo': 1, 'v-linha-rotulo': 1.1, 'v-seta-g': 1, 'v-linha-seta-g': 1.1, 'v-dest-sel-pil': 1.06, 'v-dest-sel-seta': 1.06, 'v-dest-hover-pil': 1.06, 'v-dest-hover-seta': 1.06 };
function reescalarParaOCelular(map) {
  const f = fatorDoCelular();
  for (const [id, base] of Object.entries(ESCALAS_BASE)) if (map.getLayer(id)) map.setLayoutProperty(id, 'icon-size', base * f);
}

const imagemPilula = (tema, variante, simples = false) => ['concat', `pil|${tema}|${simples ? 'x' : ''}${variante}|`, ['get', 'modo'], '|', ['get', 'cor'], '|', ['get', 'rot']];
const imagemSeta = (tema) => ['concat', `seta|${tema}|`, ['get', 'cor']];
const FILTRO_PILULA = ['==', ['get', 'pill'], 1];

// `ids` troca os nomes das camadas (a fonte animada herda `v-seta-g` e `v-rotulo`, que só existem de perto); `ate` limita o zoom
// máximo (a fonte agrupada some onde a animada começa); `soComPilula` mostra a pílula só de quem ganhou `pill: 1` (escolha em JS).
function camadasDeVeiculos(prefixo, fonte, cores, { maior, filtro, rotuloDesde, sobrepor, simples, ids = {}, ate, desde, soComPilula }) {
  const base = prefixo === 'v-cidade' ? 'v' : prefixo;
  const escala = (maior ? 1.1 : 1) * fatorDoCelular();
  const faixa = { ...(desde ? { minzoom: desde } : {}), ...(ate ? { maxzoom: ate } : {}) };
  const camadas = [];
  camadas.push({
    id: ids.ponto ?? prefixo,
    type: 'circle',
    source: fonte,
    ...faixa,
    ...(filtro ? { filter: filtro } : {}),
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], ...RAIO.map((v, i) => (i % 2 === 1 ? v * (maior ? 1.15 : 1) : v))],
      'circle-color': ['get', 'cor'],
      'circle-stroke-color': cores.contorno,
      'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 9, 1, 14, 1.6, 16, 2],
      'circle-opacity': opacidade,
      'circle-stroke-opacity': opacidade,
    },
  });
  // Seta miúda encostada no ponto (zoom de cidade e de região).
  camadas.push({
    id: ids.seta ?? `${base}-seta`,
    type: 'symbol',
    source: fonte,
    minzoom: Math.max(11, desde ?? 0),
    maxzoom: Math.min(rotuloDesde, ate ?? 24),
    ...(filtro ? { filter: filtro } : {}),
    layout: {
      'icon-image': imagemSeta(cores.tema),
      'icon-rotate': ['get', 'rumo'],
      'icon-rotation-alignment': 'map',
      'icon-offset': ['literal', [0, -9]],
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
    },
    paint: { 'icon-opacity': opacidade },
  });
  // De perto só a fonte animada desenha (a agrupada termina antes da pílula).
  if (ate && ate <= rotuloDesde) return camadas;
  // Seta encostada na borda da pílula (abaixo dela).
  camadas.push({
    id: ids.setaG ?? `${base}-seta-g`,
    type: 'symbol',
    source: fonte,
    minzoom: rotuloDesde,
    ...(filtro ? { filter: filtro } : {}),
    layout: {
      visibility: simples ? 'none' : 'visible',
      'icon-image': imagemSeta(cores.tema),
      'icon-rotate': ['get', 'rumo'],
      'icon-rotation-alignment': 'map',
      'icon-offset': OFFSETS_SETA,
      'icon-size': escala,
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
    },
    paint: { 'icon-opacity': opacidade },
  });
  // A pílula: uma imagem só (selo na cor da linha + número).
  const filtroPilula = soComPilula ? FILTRO_PILULA : filtro;
  camadas.push({
    id: ids.rotulo ?? `${base}-rotulo`,
    type: 'symbol',
    source: fonte,
    minzoom: rotuloDesde,
    ...(filtroPilula ? { filter: filtroPilula } : {}),
    layout: {
      'icon-image': imagemPilula(cores.tema, '', simples),
      'icon-size': escala,
      // Folga de colisão menor (era 2 px) e escala levemente menor no celular: cabem mais números legíveis ao mesmo tempo.
      'icon-padding': 0,
      // Na fonte animada a colisão sai do MapLibre: quem mostra pílula já vem escolhido (`pill`), então nada colide a cada quadro.
      'icon-allow-overlap': Boolean(sobrepor || soComPilula),
      'icon-ignore-placement': Boolean(sobrepor || soComPilula),
      'symbol-sort-key': ['get', 'ps'],
    },
    paint: { 'icon-opacity': opacidade },
  });
  return camadas;
}

/**
 * Cor dos agrupamentos pela densidade relativa: o menos denso na tela fica no azul mais claro e o mais denso no
 * azul mais profundo. Recalcula quando o mapa para de mexer (idle), só se a faixa mudou.
 */
function instalarEscalaClusters(map, cores) {
  map.__mvCoresCluster = cores;
  map.__mvFaixaCluster = null;
  if (map.__mvEscalaClusters) return;
  map.__mvEscalaClusters = true;
  const ajustar = () => {
    const c = map.__mvCoresCluster;
    if (!c || !map.getLayer('v-cluster')) return;
    let min = Infinity;
    let max = -Infinity;
    for (const f of map.queryRenderedFeatures({ layers: ['v-cluster'] })) {
      const n = f.properties.n ?? f.properties.point_count;
      if (n < min) min = n;
      if (n > max) max = n;
    }
    if (!Number.isFinite(min)) return;
    const chave = `${c.tema}:${min}:${max}`;
    if (map.__mvFaixaCluster === chave) return;
    map.__mvFaixaCluster = chave;
    const [claro, fundo] = c.clusterEscala;
    const cor = max > min ? ['interpolate', ['linear'], ['coalesce', ['get', 'n'], ['get', 'point_count']], min, claro, max, fundo] : fundo;
    map.setPaintProperty('v-cluster', 'circle-color', cor);
  };
  // Só o "idle" não basta: com o tracejado das Barcas animado o mapa nunca fica ocioso, então também reajusta depois de mover e de novos dados.
  let adiar = 0;
  const agendar = () => {
    clearTimeout(adiar);
    adiar = setTimeout(ajustar, 250);
  };
  map.on('idle', ajustar);
  map.on('moveend', agendar);
  map.on('sourcedata', (e) => e.sourceId === 'v-cidade' && agendar());
  map.on('styledata', () => { map.__mvFaixaCluster = null; });
}

/** Ícone do ônibus previsto (anel tracejado e oco, miolo translúcido), desenhado no canvas uma vez por tema. */
function desenharIconePrevisto(map, tema) {
  const id = `previsto|${tema}`;
  if (map.hasImage?.(id) || typeof document === 'undefined') return;
  const c = COR_DO_PREVISTO[tema];
  const escala = 2;
  const lado = 26 * escala;
  const tela = document.createElement('canvas');
  tela.width = lado;
  tela.height = lado;
  const g = tela.getContext('2d');
  if (!g) return;
  const meio = lado / 2;
  const raio = 9.5 * escala;
  g.beginPath();
  g.arc(meio, meio, raio, 0, Math.PI * 2);
  g.fillStyle = c.miolo;
  g.fill();
  g.lineWidth = 5 * escala;
  g.strokeStyle = c.halo;
  g.stroke();
  g.setLineDash([3.2 * escala, 2.4 * escala]);
  g.lineWidth = 2.2 * escala;
  g.strokeStyle = c.anel;
  g.stroke();
  g.setLineDash([]);
  g.beginPath();
  g.arc(meio, meio, 2.6 * escala, 0, Math.PI * 2);
  g.fillStyle = c.anel;
  g.fill();
  map.addImage(id, g.getImageData(0, 0, lado, lado), { pixelRatio: escala });
}

/** Instala imagens, fontes e camadas. Idempotente: o "style.load" pode vir mais de uma vez. */
export function instalarCamadas(map, cores, opcoes = {}) {
  if (map.getSource('v-cidade')) return;
  const simples = opcoes.detalhado === false;
  const vazio = { type: 'FeatureCollection', features: [] };
  // `n` (Etapa 5): cada ponto vale 1 veículo, ou o total da célula quando vem dos clusters do servidor (/api/vivo/clusters, `srv`).
  map.addSource('v-cidade', { type: 'geojson', data: vazio, cluster: true, clusterMaxZoom: ZOOM_AGRUPAR, clusterRadius: RAIO_AGRUPAR, clusterProperties: { n: ['+', ['coalesce', ['get', 'n'], 1]] } });
  // Fonte animada (sem agrupamento): só os veículos da tela + 15%, reescrita pelo movimento suave (mapa-fonte-animada.js).
  map.addSource('v-anim', { type: 'geojson', data: vazio });
  for (const id of ['v-linha', 'v-dest', 'trac', 'v-prev', 'frente', 'trac-fav', 'pts', 'pts-todos', 'perto', 'tril', 'bairro', 'bus3d', 'radar', 'cong']) map.addSource(id, { type: 'geojson', data: vazio });

  map.addLayer({ id: 'bairro-fundo', type: 'fill', source: 'bairro', paint: { 'fill-color': cores.tracado, 'fill-opacity': 0.08 } });
  map.addLayer({ id: 'bairro-borda', type: 'line', source: 'bairro', paint: { 'line-color': cores.tracado, 'line-width': 2.5, 'line-dasharray': [1.5, 1.5] } });

  // Trilhos nas cores reais e vivas de cada linha (metrô) e ramal (trem), com um fio de contorno que dá nitidez no
  // claro e no escuro. Barcas: sempre tracejadas em azul vivo (travessia na água, sem posição ao vivo). VLT: as cores do nome.
  const corDoModo = ['match', ['get', 'modo'], 'metro', cores.modos.metro, 'trem', cores.modos.trem, 'vlt', cores.modos.vlt, cores.barcas];
  const porLinha = ['match', ['get', 'linha'], ...Object.entries(COR_DO_TRILHO).flat(), 'vlt-1', COR_DO_VLT[1], 'vlt-2', COR_DO_VLT[2], 'vlt-3', COR_DO_VLT[3], corDoModo];
  const larguraTrilho = ['interpolate', ['linear'], ['zoom'], 9, 2, 12, 3, 14, 3.8, 16, 4.6, 18, 5.4];
  const larguraContorno = ['interpolate', ['linear'], ['zoom'], 9, 4, 12, 5.2, 14, 6.2, 16, 7.2, 18, 8];
  const soLinhas = (...extra) => ['all', ['==', ['geometry-type'], 'LineString'], ...extra];
  map.addLayer({ id: 'tril-contorno', type: 'line', source: 'tril', filter: soLinhas(['!=', ['get', 'modo'], 'barcas']), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': cores.aro, 'line-width': larguraContorno, 'line-opacity': 0.85 } });
  map.addLayer({ id: 'tril-l', type: 'line', source: 'tril', filter: soLinhas(['!=', ['get', 'modo'], 'trem'], ['!=', ['get', 'modo'], 'barcas']), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': porLinha, 'line-width': larguraTrilho, 'line-opacity': 1 } });
  map.addLayer({ id: 'tril-l-trem', type: 'line', source: 'tril', filter: soLinhas(['==', ['get', 'modo'], 'trem']), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': porLinha, 'line-width': larguraTrilho, 'line-opacity': 1 } });
  map.addLayer({ id: 'tril-l-barcas', type: 'line', source: 'tril', filter: soLinhas(['==', ['get', 'modo'], 'barcas']), layout: { 'line-join': 'round' }, paint: { 'line-color': cores.barcas, 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 2.4, 14, 3.6, 18, 5], 'line-dasharray': [2.2, 1.8], 'line-opacity': 1 } });
  map.addLayer({ id: 'tril-e', type: 'circle', source: 'tril', minzoom: 11, filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 2.5, 16, 5], 'circle-color': cores.aro, 'circle-stroke-color': corDoModo, 'circle-stroke-width': 2, 'circle-opacity': 1, 'circle-stroke-opacity': 1 } });
  map.addLayer({ id: 'tril-e-nome', type: 'symbol', source: 'tril', minzoom: 13.5, filter: ['==', ['geometry-type'], 'Point'], layout: { 'text-field': ['get', 'nome'], 'text-font': FONTE_MAPA, 'text-size': 11.5, 'text-offset': [0, 1.1], 'text-anchor': 'top', 'text-max-width': 9 }, paint: { 'text-color': cores.neutro, 'text-halo-color': cores.aro, 'text-halo-width': 1.5 } });

  // Barcas ao vivo (sinal AIS): por cima do tracejado; vazia enquanto /api/barcas não estiver ligada (mapa-barcas.js).
  instalarCamadasBarcas(map, cores, { fonteDoTexto: FONTE_MAPA });

  // Traçado permanente das linhas favoritas ("Traçado das minhas linhas"), na cor de cada linha, por baixo do traçado escolhido.
  map.addLayer({ id: 'trac-fav-contorno', type: 'line', source: 'trac-fav', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': cores.aro, 'line-width': 6, 'line-opacity': 0.8 } });
  map.addLayer({ id: 'trac-fav', type: 'line', source: 'trac-fav', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'cor'], 'line-width': 3.2, 'line-opacity': 0.95 } });

  // Traçado da linha escolhida (18/12/2026): cor viva e inequívoca, com contorno espesso e um brilho ciano por baixo, para não se
  // perder no mapa-base. Claro: núcleo #005A91, contorno branco. Escuro: núcleo ciano #00BCE8, contorno marinho #0E2C4F.
  // A cor do núcleo vem pronta em `cor` (lib/mapa-tracado.js: a cor pessoal se for viva; senão a do tema). Quando a cor pessoal some no
  // fundo (laranja e amarelo no claro), `contorno` traz o contorno forte (marinho no claro, branco no escuro).
  // Ajuste de 19/12/2026 (laranja e amarelo pareciam um risco grosso): o contorno forte virou um fio fino, só 1,5 px de cada lado
  // do núcleo (antes eram 3,5 a 4,25 px), e com cor pessoal o brilho é da própria cor, mais estreito e fraco (antes, o brilho ciano
  // largo do tema somava mais uma faixa em volta). A leitura vem do fio marinho (3:1 ou mais com a cor e com o fundo).
  const tracado = TRACADO_ESCOLHIDO[cores.tema];
  const larguraNucleo = ['interpolate', ['linear'], ['zoom'], 10, 4, 13, 5.5, 16, 7];
  const comForte = ['!=', ['get', 'contorno'], ''];
  const comCor = ['!=', ['get', 'cor'], ''];
  const larguraContornoTrac = ['interpolate', ['linear'], ['zoom'], 10, ['case', comForte, 7, 8], 13, ['case', comForte, 8.5, 10], 16, ['case', comForte, 10, 12.5]];
  const larguraBrilho = ['interpolate', ['linear'], ['zoom'], 10, ['case', comCor, 10, 14], 13, ['case', comCor, 13, 18], 16, ['case', comCor, 17, 24]];
  const soEscolhido = ['==', ['get', 'selecionado'], 1];
  map.addLayer({ id: 'trac-brilho', type: 'line', source: 'trac', filter: soEscolhido, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['case', comCor, ['get', 'cor'], tracado.brilho], 'line-width': larguraBrilho, 'line-blur': ['case', comCor, 4, 6], 'line-opacity': ['case', comCor, cores.tema === 'escuro' ? 0.3 : 0.22, cores.tema === 'escuro' ? 0.45 : 0.35] } });
  map.addLayer({ id: 'trac-contorno', type: 'line', source: 'trac', filter: soEscolhido, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['case', ['!=', ['get', 'contorno'], ''], ['get', 'contorno'], tracado.contorno], 'line-width': larguraContornoTrac, 'line-opacity': 1 } });
  map.addLayer({ id: 'trac-outro', type: 'line', source: 'trac', filter: ['==', ['get', 'selecionado'], 0], layout: { 'line-join': 'round' }, paint: { 'line-color': cores.tracado, 'line-width': 3, 'line-opacity': 0.4, 'line-dasharray': [2, 2] } });
  map.addLayer({ id: 'trac-sel', type: 'line', source: 'trac', filter: soEscolhido, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['case', ['!=', ['get', 'cor'], ''], ['get', 'cor'], tracado.nucleo], 'line-width': larguraNucleo } });
  // Setas pequenas ao longo do traçado escolhido: mostram para que lado o ônibus anda naquela rua (a ordem do traçado é a do percurso).
  map.addLayer({ id: 'trac-setas', type: 'symbol', source: 'trac', minzoom: 11.5, filter: ['==', ['get', 'selecionado'], 1], layout: { 'symbol-placement': 'line', 'symbol-spacing': 70, 'icon-image': `tseta|${cores.tema}|`, 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-size': ['interpolate', ['linear'], ['zoom'], 11.5, 0.7, 16, 1] } });

  // Ônibus previstos (estimativa pelo quadro oficial, lib/mapa-previsto.js): anel tracejado e oco, por cima do traçado e por baixo
  // dos ônibus reais do GPS; rótulo "previsto" de perto. Só tem dado com a linha aberta e o interruptor ligado no cartão.
  desenharIconePrevisto(map, cores.tema);
  const prev = COR_DO_PREVISTO[cores.tema];
  map.addLayer({ id: 'v-prev', type: 'symbol', source: 'v-prev', layout: { 'icon-image': `previsto|${cores.tema}`, 'icon-size': ['interpolate', ['linear'], ['zoom'], 10, 0.85, 14, 1.25, 17, 1.45], 'icon-allow-overlap': true, 'icon-ignore-placement': true } });
  map.addLayer({ id: 'v-prev-rotulo', type: 'symbol', source: 'v-prev', minzoom: 14, layout: { 'text-field': 'previsto', 'text-font': FONTE_MAPA, 'text-size': 11, 'text-offset': [0, 1.6], 'text-anchor': 'top', 'text-allow-overlap': false }, paint: { 'text-color': prev.texto, 'text-halo-color': prev.halo, 'text-halo-width': 2 } });

  // Ônibus selecionado: o trecho à frente dele aceso na cor da linha e os próximos pontos com nome.
  map.addLayer({ id: 'frente-contorno', type: 'line', source: 'frente', filter: ['==', ['geometry-type'], 'LineString'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': cores.aro, 'line-width': 10, 'line-opacity': 0.9 } });
  map.addLayer({ id: 'frente-linha', type: 'line', source: 'frente', filter: ['==', ['geometry-type'], 'LineString'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['case', ['!=', ['get', 'cor'], ''], ['get', 'cor'], cores.tracado], 'line-width': 6 } });
  map.addLayer({ id: 'frente-pontos', type: 'circle', source: 'frente', minzoom: 11, filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 6, 'circle-color': ['case', ['!=', ['get', 'cor'], ''], ['get', 'cor'], cores.tracado], 'circle-stroke-color': cores.aro, 'circle-stroke-width': 2.5 } });
  map.addLayer({ id: 'frente-nomes', type: 'symbol', source: 'frente', minzoom: 12.5, filter: ['==', ['geometry-type'], 'Point'], layout: { 'text-field': ['get', 'nome'], 'text-font': FONTE_MAPA, 'text-size': 12.5, 'text-offset': [0, 1.1], 'text-anchor': 'top', 'text-max-width': 9, 'text-allow-overlap': true }, paint: { 'text-color': cores.neutro, 'text-halo-color': cores.aro, 'text-halo-width': 2 } });

  // Pontos de ônibus: azul ciano das placas oficiais, com fio branco (claro) ou marinho (escuro) (contorno fino); só ganham nome bem de perto.
  map.addLayer({ id: 'pts', type: 'circle', source: 'pts', minzoom: 12.5, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 12.5, 2.4, 16, 4.4, 18, 5.4], 'circle-color': ['case', ['!=', ['get', 'cor'], ''], ['get', 'cor'], cores.ponto], 'circle-stroke-color': cores.pontoContorno, 'circle-stroke-width': 1.2, 'circle-opacity': 1, 'circle-stroke-opacity': 1 } });
  map.addLayer({ id: 'pts-nome', type: 'symbol', source: 'pts', minzoom: 16, layout: { 'text-field': ['get', 'nome'], 'text-font': FONTE_MAPA, 'text-size': 11, 'text-offset': [0, 1], 'text-anchor': 'top', 'text-max-width': 9 }, paint: { 'text-color': cores.neutro, 'text-halo-color': cores.aro, 'text-halo-width': 1.5 } });

  // Todos os pontos de ônibus da tela (zoom >= ZOOM_PONTOS, carregados por célula H3): selo pequeno e uniforme.
  map.addLayer({ id: 'pts-todos', type: 'symbol', source: 'pts-todos', minzoom: ZOOM_PONTOS, layout: { 'icon-image': `ponto|${cores.tema}`, 'icon-size': ['interpolate', ['linear'], ['zoom'], 15, 0.78, 17, 1], 'icon-allow-overlap': true, 'icon-ignore-placement': true } });
  map.addLayer({ id: 'pts-todos-nome', type: 'symbol', source: 'pts-todos', minzoom: 17, layout: { 'text-field': ['get', 'nome'], 'text-font': FONTE_MAPA, 'text-size': 11, 'text-offset': [0, 1.1], 'text-anchor': 'top', 'text-max-width': 9 }, paint: { 'text-color': cores.neutro, 'text-halo-color': cores.aro, 'text-halo-width': 1.5 } });

  // "Perto de você": a pessoa, os pontos em volta e o ponto escolhido.
  // A pessoa ("minha localização") NÃO é desenhada aqui: é um marcador HTML (MarcadorLocalizacao), sempre por cima.
  // Caminho a pé até o ponto escolhido: linha pontilhada discreta, por baixo dos pontos.
  map.addLayer({
    id: 'perto-caminho',
    type: 'line',
    source: 'perto',
    filter: ['==', ['get', 'tipo'], 'caminho'],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': cores.destaque, 'line-width': 3, 'line-opacity': 0.85, 'line-dasharray': [0.4, 2] },
  });
  map.addLayer({
    id: 'perto-pts',
    type: 'circle',
    source: 'perto',
    // O ponto escolhido ('sel') tem desenho próprio, por cima das pílulas: ver PONTO_ESCOLHIDO, no fim de instalarCamadas.
    filter: ['==', ['get', 'tipo'], 'ponto'],
    paint: {
      'circle-radius': 6,
      'circle-color': cores.aro,
      'circle-stroke-color': cores.neutro,
      'circle-stroke-width': 2,
    },
  });
  map.addLayer({ id: 'perto-nome', type: 'symbol', source: 'perto', filter: ['all', ['!=', ['get', 'tipo'], 'eu'], ['!=', ['get', 'tipo'], 'caminho']], minzoom: 14, layout: { 'text-field': ['get', 'nome'], 'text-font': FONTE_MAPA, 'text-size': 12, 'text-offset': [0, 1.4], 'text-anchor': 'top', 'text-max-width': 9 }, paint: { 'text-color': cores.neutro, 'text-halo-color': cores.aro, 'text-halo-width': 1.5 } });

  // Agrupamentos (zoom baixo): um único círculo limpo (sem halo, anel nem sombra). A cor vai do azul claro ao azul
  // profundo conforme a densidade RELATIVA dos agrupamentos que estão na tela (ver ajustarEscalaClusters).
  // Acima de 1.000 veículos o número aparece em português ("1,2 mil"), nunca "k".
  const nCluster = ['coalesce', ['get', 'n'], ['get', 'point_count'], 1];
  const tamanhoCluster = ['interpolate', ['linear'], nCluster, 2, 13, 10, 15.5, 50, 19, 200, 24, 1000, 30];
  // Bolha: grupo do MapLibre ou célula dos clusters do servidor que ficou sozinha na tela.
  const soCluster = ['any', ['has', 'point_count'], ['has', 'srv']];
  const textoCluster = ['case', ['>=', nCluster, 1000], ['concat', ['number-format', ['/', nCluster, 1000], { 'min-fraction-digits': 0, 'max-fraction-digits': 1, locale: 'pt-BR' }], ' mil'], ['to-string', nCluster]];
  map.addLayer({ id: 'v-cluster', type: 'circle', source: 'v-cidade', filter: soCluster, paint: { 'circle-color': cores.clusterEscala[1], 'circle-stroke-color': cores.clusterBorda, 'circle-stroke-width': 1.5, 'circle-radius': tamanhoCluster } });
  map.addLayer({ id: 'v-cluster-n', type: 'symbol', source: 'v-cidade', filter: soCluster, layout: { 'text-field': textoCluster, 'text-font': FONTE_NEGRITO, 'text-size': ['interpolate', ['linear'], nCluster, 2, 11.5, 200, 13, 1000, 14], 'text-allow-overlap': true }, paint: { 'text-color': cores.clusterTexto } });
  instalarEscalaClusters(map, cores);

  // Radar de atrasos e lentidão: as linhas críticas e os trechos com retenção são pontos pulsantes desenhados no canvas (ver
  // radar-nativo.js, instalado no fim); aqui ficam os "trajetos congestionados"
  // (modo do Radar): só os trechos com retenção ou atraso medido, em vermelho, laranja e amarelo, com contorno para ler em qualquer fundo.
  map.addLayer({ id: 'cong-contorno', type: 'line', source: 'cong', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': cores.congContorno, 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 4.5, 14, 8, 17, 11], 'line-opacity': 0.6 } });
  map.addLayer({ id: 'cong-l', type: 'line', source: 'cong', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'cor'], 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 2.4, 14, 5, 17, 7.5], 'line-opacity': 1 } });

  // Ônibus em 3D (modo "Realista"): blocos com volume, na cor da linha, por cima dos prédios e por baixo das pílulas.
  map.addLayer({ id: 'bus3d', type: 'fill-extrusion', source: 'bus3d', minzoom: ZOOM_3D_MINIMO - 0.2, paint: { 'fill-extrusion-color': ['get', 'c'], 'fill-extrusion-base': ['get', 'b'], 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-opacity': 1, 'fill-extrusion-vertical-gradient': true } });

  // Veículos ao vivo (por cima de tudo, menos dos anéis).
  // Longe: a fonte agrupada (só pontos e setas miúdas, até ZOOM_ANIMADA). Perto: a fonte animada, com as pílulas escolhidas em JS.
  for (const c of camadasDeVeiculos('v-cidade', 'v-cidade', cores, { filtro: ['all', ['!', ['has', 'point_count']], ['!', ['has', 'srv']]], rotuloDesde: ZOOM_PILULA, simples, ate: ZOOM_ANIMADA })) map.addLayer(c);
  for (const c of camadasDeVeiculos('v-anim', 'v-anim', cores, { rotuloDesde: ZOOM_PILULA, simples, desde: ZOOM_ANIMADA, soComPilula: true, ids: { ponto: 'v-anim', seta: 'v-anim-seta', setaG: 'v-seta-g', rotulo: 'v-rotulo' } })) map.addLayer(c);
  for (const c of camadasDeVeiculos('v-linha', 'v-linha', cores, { maior: true, rotuloDesde: 12, sobrepor: true, simples })) map.addLayer(c);

  // Destaque (veículo selecionado e veículo sob o mouse): a própria pílula, redesenhada com contorno nítido,
  // sombra suave e 6% maior, por cima das outras (sem círculo atrás). Abaixo do zoom 12, onde só se vê o ponto,
  // um aro fino em volta dele.
  const destaque = (id, tipo, variante) => {
    map.addLayer({ id: `${id}-seta`, type: 'symbol', source: 'v-dest', minzoom: 12, filter: ['==', ['get', 'tipo'], tipo], layout: { visibility: simples ? 'none' : 'visible', 'icon-image': imagemSeta(cores.tema), 'icon-rotate': ['get', 'rumo'], 'icon-rotation-alignment': 'map', 'icon-offset': OFFSETS_SETA, 'icon-size': 1.06 * fatorDoCelular(), 'icon-allow-overlap': true, 'icon-ignore-placement': true } });
    map.addLayer({ id: `${id}-pil`, type: 'symbol', source: 'v-dest', minzoom: 12, filter: ['==', ['get', 'tipo'], tipo], layout: { 'icon-image': imagemPilula(cores.tema, variante, simples), 'icon-size': 1.06 * fatorDoCelular(), 'icon-allow-overlap': true, 'icon-ignore-placement': true } });
  };
  destaque('v-dest-sel', 'sel', 's');
  destaque('v-dest-hover', 'hover', 'h');
  for (const [id, tipo, largura] of [['v-dest-sel', 'sel', 2.5], ['v-dest-hover', 'hover', 2]]) {
    map.addLayer({ id, type: 'circle', source: 'v-dest', maxzoom: 12, filter: ['==', ['get', 'tipo'], tipo], paint: { 'circle-radius': 9, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': cores.destaque, 'circle-stroke-width': largura } });
  }
  // Ponto de ônibus escolhido (Rodada B, 18/12/2026): halo + disco + anel grosso + miolo, POR CIMA das pílulas dos ônibus (não
  // some atrás delas). É um alvo redondo, bem diferente da bolinha azul "você está aqui" (marcador HTML com halo azul).
  const sel = PONTO_ESCOLHIDO[cores.tema] ?? PONTO_ESCOLHIDO.claro;
  const soSel = ['==', ['get', 'tipo'], 'sel'];
  map.addLayer({ id: 'perto-sel-halo', type: 'circle', source: 'perto', filter: soSel, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 16, 17, 26], 'circle-color': sel.halo, 'circle-blur': 0.35 } });
  map.addLayer({ id: 'perto-sel', type: 'circle', source: 'perto', filter: soSel, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 8, 17, 11], 'circle-color': sel.miolo, 'circle-stroke-color': sel.anel, 'circle-stroke-width': 4 } });
  map.addLayer({ id: 'perto-sel-aro', type: 'circle', source: 'perto', filter: soSel, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 13, 17, 16], 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': sel.aro, 'circle-stroke-width': 2 } });
  // Pontas das linhas de metrô e trem (Uruguai, Pavuna, Central do Brasil, Japeri…): marcador próprio, acima das estações comuns.
  instalarTerminais(map, cores);
  // Radar de atrasos e lentidão: pontos desenhados no canvas (radar-nativo.js), por cima de tudo; os dados chegam por aplicarRadarNoMapa.
  instalarCamadasRadar(map, FONTE_NEGRITO);
  if (!map.__mvEscalaCelular && typeof matchMedia === 'function') {
    map.__mvEscalaCelular = true;
    matchMedia('(max-width: 767px)').addEventListener('change', () => reescalarParaOCelular(map));
  }
}

/** Liga ou desliga o jeito "simples" (pílula só com a cor e o número, sem ícone nem seta presa) sem refazer o mapa. */
export function aplicarEstiloOnibus(map, cores, detalhado) {
  const simples = !detalhado;
  const troca = (id, variante) => map.getLayer(id) && map.setLayoutProperty(id, 'icon-image', imagemPilula(cores.tema, variante, simples));
  troca('v-rotulo', '');
  troca('v-linha-rotulo', '');
  troca('v-dest-sel-pil', 's');
  troca('v-dest-hover-pil', 'h');
  for (const id of ['v-seta-g', 'v-linha-seta-g', 'v-dest-sel-seta', 'v-dest-hover-seta']) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', simples ? 'none' : 'visible');
  }
}

/**
 * Mapa em 3D: inclinação suave e, quando o aparelho aguenta, prédios em volume (camada `building` do OpenFreeMap).
 * Com "reduzir movimento" a inclinação é imediata e sem prédios; em aparelho fraco só inclina. Devolve true se pôs prédios.
 */
export function aplicarMapa3d(map, cores, ligado, { semMovimento = false, aparelhoFraco = false } = {}) {
  if (map.getLayer('predios-3d')) map.removeLayer('predios-3d');
  map.easeTo({ pitch: ligado ? 45 : 0, duration: semMovimento ? 0 : 600 });
  if (!ligado || semMovimento || aparelhoFraco) return false;
  const base = map.getStyle().layers.find((l) => l['source-layer'] === 'building');
  if (!base) return false;
  map.addLayer(
    {
      id: 'predios-3d',
      type: 'fill-extrusion',
      source: base.source,
      'source-layer': 'building',
      minzoom: 14.5,
      paint: {
        'fill-extrusion-color': cores.tema === 'escuro' ? '#223a61' : '#d6dde8',
        'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 8],
        'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
        'fill-extrusion-opacity': 0.72,
      },
    },
    map.getLayer('bairro-fundo') ? 'bairro-fundo' : undefined,
  );
  return true;
}

// --- modo "Realista" (ônibus em 3D) ----------------------------------------------------------------
const DESLOCAMENTO_DA_PILULA_3D = ['interpolate', ['linear'], ['zoom'], ZOOM_3D_MINIMO - 0.2, ['literal', [0, 0]], ZOOM_3D_MINIMO + 0.2, ['literal', [0, -24]]];

/**
 * Liga ou desliga o jeito "Realista": o ônibus vira bloco 3D (camada `bus3d`) e a pílula do número passa a flutuar
 * logo acima dele, sem seta presa; o ponto de baixo some de perto. Desligado, tudo volta ao jeito pílula (ou simples).
 * No Realista todas as pílulas aparecem (sem o filtro `pill`), para o código da linha estar sempre ao alcance do clique.
 */
export function aplicarOnibusRealista(map, cores, realista, detalhado) {
  const pilulas = ['v-rotulo', 'v-linha-rotulo', 'v-dest-sel-pil', 'v-dest-hover-pil'];
  for (const id of pilulas) {
    if (!map.getLayer(id)) continue;
    map.setLayoutProperty(id, 'icon-offset', realista ? DESLOCAMENTO_DA_PILULA_3D : ['literal', [0, 0]]);
    // No Realista todas as pílulas aparecem (flutuam sobre o 3D, sempre ao alcance do clique); fora dele, só as escolhidas em JS.
    if (id === 'v-rotulo') map.setFilter(id, realista ? null : FILTRO_PILULA);
  }
  for (const id of ['v-seta-g', 'v-linha-seta-g', 'v-dest-sel-seta', 'v-dest-hover-seta']) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', realista || !detalhado ? 'none' : 'visible');
  }
  // O ponto colorido fica só até o zoom em que o bloco 3D aparece.
  if (map.getLayer('v-anim')) map.setLayerZoomRange('v-anim', ZOOM_ANIMADA, realista ? ZOOM_3D_MINIMO : 24);
  if (map.getLayer('v-linha')) map.setLayerZoomRange('v-linha', 0, realista ? ZOOM_3D_MINIMO : 24);
  if (map.getSource('bus3d') && !realista) map.getSource('bus3d').setData({ type: 'FeatureCollection', features: [] });
}

/**
 * Redesenha os blocos 3D a partir dos veículos desenhados agora. Quem chama é o compositor do Realista (MapaVivo.jsx), sempre
 * com as MESMAS posições que as fontes 2D acabaram de receber (v-anim e, com linha escolhida, v-linha).
 */
export function atualizarOnibus3d(map, features, tema) {
  const fonte = map.getSource('bus3d');
  if (!fonte) return;
  // Só os veículos da tela e uma margem de 25% de cada lado (a cidade tem milhares e o limite de blocos pegaria os primeiros da
  // lista, não os de perto). A margem cobre o arraste até a próxima escrita (no máximo 250 ms depois), sem área nova vazia.
  const b = map.getBounds();
  const fx = (b.getEast() - b.getWest()) * 0.25;
  const fy = (b.getNorth() - b.getSouth()) * 0.25;
  const visiveis = (features ?? []).filter((f) => {
    const [lon, lat] = f.geometry.coordinates;
    return lon > b.getWest() - fx && lon < b.getEast() + fx && lat > b.getSouth() - fy && lat < b.getNorth() + fy;
  });
  fonte.setData(onibus3dGeoJson(visiveis, { zoom: map.getZoom(), tema, limite: 500 }));
}

// Camadas e ícones do mapa ao vivo (MapLibre). Separado do MapaVivo.jsx para o componente ficar legível.
//
// Hierarquia visual (de trás para a frente): bairro < trilhos (sutis) < traçado da linha < pontos de
// ônibus (neutros, discretos) < "perto de mim" < agrupamentos < VEÍCULOS ao vivo < anéis de destaque.
// Veículo = (1) um ponto colorido por modal, sempre desenhado e sempre achado por queryRenderedFeatures
// (é o que sobra, clicável, quando uma pílula some por colisão); (2) até o zoom 14,5, uma seta de rumo
// miúda em volta do ponto; (3) do zoom 14,5 em diante, UMA peça só: a pílula com o número da linha e a
// seta de rumo presa à borda dela (a seta gira em volta do centro e o raio dela acompanha o tamanho do
// número, então a ponta sempre aparece colada na pílula). Com uma linha escolhida (v-linha) nenhuma
// pílula some por colisão.
import { COR_DO_MODO, COR_DO_VEICULO } from '../../lib/mapa-camadas.js';
import { SINAL_ANTIGO_S } from '../../lib/mapa-vivo.js';

export const FONTE_MAPA = ['Noto Sans Regular'];
export const FONTE_NEGRITO = ['Noto Sans Bold'];

// Cores do mapa por tema. No escuro o halo dos veículos é escuro e o preenchimento claro.
export const CORES = {
  claro: {
    modos: COR_DO_MODO.claro,
    veiculo: COR_DO_VEICULO.claro,
    trilhoContorno: '#0e2c4f',
    tracado: '#005a91',
    destaque: '#0e2c4f',
    contorno: '#ffffff',
    aro: '#ffffff',
    neutro: '#5f6e80',
    clusterFundo: '#0e2c4f',
    clusterTexto: '#ffffff',
  },
  escuro: {
    modos: COR_DO_MODO.escuro,
    veiculo: COR_DO_VEICULO.escuro,
    trilhoContorno: '#0f1724',
    tracado: '#9ecbf7',
    destaque: '#ffda00',
    contorno: '#0b1320',
    aro: '#0f1724',
    neutro: '#a3b4c8',
    clusterFundo: '#8ec5ff',
    clusterTexto: '#08182b',
  },
};

const MODOS_VEICULO = ['onibus', 'brt', 'vlt'];
const porModo = (obter, padrao) => ['match', ['get', 'modo'], 'brt', obter('brt'), 'vlt', obter('vlt'), padrao ?? obter('onibus')];

/** Seta de rumo: triângulo longe do centro de uma imagem quadrada (gira em torno do centro, atrás da pílula). */
function criarSeta(cor, contorno) {
  const tam = 128;
  const tela = document.createElement('canvas');
  tela.width = tam;
  tela.height = tam;
  const g = tela.getContext('2d');
  g.translate(tam / 2, tam / 2);
  g.lineJoin = 'round';
  g.lineWidth = 5;
  g.strokeStyle = contorno;
  g.fillStyle = cor;
  g.beginPath();
  g.moveTo(0, -62);
  g.lineTo(15, -30);
  g.lineTo(-15, -30);
  g.closePath();
  g.stroke();
  g.fill();
  return g.getImageData(0, 0, tam, tam);
}

/** Pílula (esticável) do número da linha: cantos redondos fixos, meio estica com o texto. */
function criarPilula(fundo, contorno) {
  const w = 60;
  const h = 40;
  const tela = document.createElement('canvas');
  tela.width = w;
  tela.height = h;
  const g = tela.getContext('2d');
  const r = h / 2 - 2;
  g.beginPath();
  g.roundRect(2, 2, w - 4, h - 4, r);
  g.fillStyle = fundo;
  g.fill();
  g.lineWidth = 3;
  g.strokeStyle = contorno;
  g.stroke();
  return { dados: g.getImageData(0, 0, w, h), opcoes: { pixelRatio: 2, stretchX: [[22, 38]], stretchY: [[16, 24]], content: [18, 6, 42, 34] } };
}

const opacidade = ['case', ['>', ['get', 'idade'], SINAL_ANTIGO_S], 0.55, 1];
const ampliar = (zoomEPx, fator) => zoomEPx.map((v, i) => (i % 2 === 1 ? v * fator : v));
export const ZOOM_AGRUPAR = 13; // até aqui os veículos viram números; individuais só abaixo de espaço real
export const ZOOM_PILULA = 14.5; // daqui em diante o veículo vira pílula + seta presa
// pares zoom, valor (o ponto fica miúdo: de perto ele só aparece por baixo da pílula ou quando ela some)
const RAIO = [9, 2.8, 12, 4.2, 14, 5.4, 16, 5.4, 18, 6];
const SETA = [11, 0.2, 12, 0.26, 14.5, 0.4]; // imagem grande: este tamanho dá a seta miúda de antes
// Tamanho da seta presa à pílula: o raio de giro cresce com o número de caracteres da linha.
const SETA_PRESA = ['+', 0.42, ['*', 0.14, ['min', 8, ['length', ['to-string', ['get', 'linha']]]]]];
const TEXTO = [14.5, 11.5, 17, 13];

function camadasDeVeiculos(prefixo, fonte, cores, { maior, filtro, rotuloDesde, sobrepor }) {
  const f = maior ? 1.15 : 1;
  const interpolar = (pares) => ['interpolate', ['linear'], ['zoom'], ...ampliar(pares, f)];
  const base = prefixo === 'v-cidade' ? 'v' : prefixo;
  const camadas = [];
  camadas.push({
    id: prefixo,
    type: 'circle',
    source: fonte,
    ...(filtro ? { filter: filtro } : {}),
    paint: {
      'circle-radius': interpolar(RAIO),
      'circle-color': porModo((m) => cores.veiculo[m].fundo),
      'circle-stroke-color': porModo((m) => cores.veiculo[m].contorno ?? cores.contorno),
      'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 9, 1, 14, 1.6, 16, 2],
      'circle-opacity': opacidade,
      'circle-stroke-opacity': opacidade,
    },
  });
  // Seta miúda em volta do ponto (zoom de cidade e de região).
  camadas.push({
    id: `${base}-seta`,
    type: 'symbol',
    source: fonte,
    minzoom: 11,
    maxzoom: rotuloDesde,
    ...(filtro ? { filter: filtro } : {}),
    layout: {
      'icon-image': porModo((m) => `seta-${m}`),
      'icon-rotate': ['get', 'rumo'],
      'icon-rotation-alignment': 'map',
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
      'icon-size': ['interpolate', ['linear'], ['zoom'], ...ampliar(SETA, f)],
    },
    paint: { 'icon-opacity': opacidade },
  });
  // Seta presa à pílula (atrás dela).
  camadas.push({
    id: `${base}-seta-g`,
    type: 'symbol',
    source: fonte,
    minzoom: rotuloDesde,
    ...(filtro ? { filter: filtro } : {}),
    layout: {
      'icon-image': porModo((m) => `seta-${m}`),
      'icon-rotate': ['get', 'rumo'],
      'icon-rotation-alignment': 'map',
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
      'icon-size': maior ? ['*', SETA_PRESA, 1.1] : SETA_PRESA,
    },
    paint: { 'icon-opacity': opacidade },
  });
  camadas.push({
    id: `${base}-rotulo`,
    type: 'symbol',
    source: fonte,
    minzoom: rotuloDesde,
    ...(filtro ? { filter: filtro } : {}),
    layout: {
      'text-field': ['to-string', ['get', 'linha']],
      'text-font': FONTE_NEGRITO,
      'text-size': ['interpolate', ['linear'], ['zoom'], ...ampliar(TEXTO, f)],
      'text-anchor': 'center',
      'text-padding': 1,
      'icon-image': porModo((m) => `pilula-${m}`),
      'icon-text-fit': 'both',
      'text-allow-overlap': Boolean(sobrepor),
      'icon-allow-overlap': Boolean(sobrepor),
      'icon-ignore-placement': Boolean(sobrepor),
      'symbol-sort-key': ['get', 'idade'],
    },
    paint: {
      'text-color': porModo((m) => cores.veiculo[m].texto),
      'text-opacity': opacidade,
      'icon-opacity': opacidade,
    },
  });
  return camadas;
}

/** Instala imagens, fontes e camadas. Idempotente: o "style.load" pode vir mais de uma vez. */
export function instalarCamadas(map, cores) {
  if (map.getSource('v-cidade')) return;
  for (const m of MODOS_VEICULO) {
    for (const nome of [`seta-${m}`, `pilula-${m}`]) if (map.hasImage(nome)) map.removeImage(nome);
    const contorno = cores.veiculo[m].contorno ?? cores.contorno;
    map.addImage(`seta-${m}`, criarSeta(cores.veiculo[m].fundo, contorno), { pixelRatio: 2 });
    const p = criarPilula(cores.veiculo[m].fundo, contorno);
    map.addImage(`pilula-${m}`, p.dados, p.opcoes);
  }
  const vazio = { type: 'FeatureCollection', features: [] };
  map.addSource('v-cidade', { type: 'geojson', data: vazio, cluster: true, clusterMaxZoom: ZOOM_AGRUPAR, clusterRadius: 52 });
  for (const id of ['v-linha', 'v-dest', 'trac', 'pts', 'perto', 'tril', 'bairro']) map.addSource(id, { type: 'geojson', data: vazio });

  map.addLayer({ id: 'bairro-fundo', type: 'fill', source: 'bairro', paint: { 'fill-color': cores.tracado, 'fill-opacity': 0.08 } });
  map.addLayer({ id: 'bairro-borda', type: 'line', source: 'bairro', paint: { 'line-color': cores.tracado, 'line-width': 2.5, 'line-dasharray': [1.5, 1.5] } });

  // Trilhos: finos e sutis, para o fundo; a espessura cresce devagar com o zoom e nunca passa de 3 px.
  const corDoModo = ['match', ['get', 'modo'], 'metro', cores.modos.metro, 'trem', cores.modos.trem, 'vlt', cores.modos.vlt, cores.modos.barcas];
  const larguraTrilho = ['interpolate', ['linear'], ['zoom'], 9, 1, 12, 1.6, 14, 2.2, 16, 2.8, 18, 3];
  map.addLayer({ id: 'tril-l', type: 'line', source: 'tril', filter: ['all', ['==', ['geometry-type'], 'LineString'], ['!=', ['get', 'modo'], 'trem']], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': corDoModo, 'line-width': larguraTrilho, 'line-opacity': 0.62 } });
  map.addLayer({ id: 'tril-l-trem', type: 'line', source: 'tril', filter: ['all', ['==', ['geometry-type'], 'LineString'], ['==', ['get', 'modo'], 'trem']], layout: { 'line-join': 'round' }, paint: { 'line-color': corDoModo, 'line-width': larguraTrilho, 'line-dasharray': [3, 2], 'line-opacity': 0.62 } });
  map.addLayer({ id: 'tril-e', type: 'circle', source: 'tril', minzoom: 11, filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 2.5, 16, 5], 'circle-color': corDoModo, 'circle-stroke-color': cores.trilhoContorno, 'circle-stroke-width': 1.2, 'circle-opacity': 0.9, 'circle-stroke-opacity': 0.7 } });
  map.addLayer({ id: 'tril-e-nome', type: 'symbol', source: 'tril', minzoom: 13.5, filter: ['==', ['geometry-type'], 'Point'], layout: { 'text-field': ['get', 'nome'], 'text-font': FONTE_MAPA, 'text-size': 11.5, 'text-offset': [0, 1.1], 'text-anchor': 'top', 'text-max-width': 9 }, paint: { 'text-color': cores.neutro, 'text-halo-color': cores.aro, 'text-halo-width': 1.5 } });

  // Traçado da linha escolhida.
  map.addLayer({ id: 'trac-contorno', type: 'line', source: 'trac', filter: ['==', ['get', 'selecionado'], 1], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': cores.aro, 'line-width': 8, 'line-opacity': 0.9 } });
  map.addLayer({ id: 'trac-outro', type: 'line', source: 'trac', filter: ['==', ['get', 'selecionado'], 0], layout: { 'line-join': 'round' }, paint: { 'line-color': cores.tracado, 'line-width': 3, 'line-opacity': 0.4, 'line-dasharray': [2, 2] } });
  map.addLayer({ id: 'trac-sel', type: 'line', source: 'trac', filter: ['==', ['get', 'selecionado'], 1], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': cores.tracado, 'line-width': 4.5 } });

  // Pontos de ônibus: neutros e miúdos (contorno fino); só ganham nome bem de perto.
  map.addLayer({ id: 'pts', type: 'circle', source: 'pts', minzoom: 12.5, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 12.5, 2, 16, 3.6, 18, 4.5], 'circle-color': cores.aro, 'circle-stroke-color': cores.neutro, 'circle-stroke-width': 1, 'circle-opacity': 0.92, 'circle-stroke-opacity': 0.85 } });
  map.addLayer({ id: 'pts-nome', type: 'symbol', source: 'pts', minzoom: 16, layout: { 'text-field': ['get', 'nome'], 'text-font': FONTE_MAPA, 'text-size': 11, 'text-offset': [0, 1], 'text-anchor': 'top', 'text-max-width': 9 }, paint: { 'text-color': cores.neutro, 'text-halo-color': cores.aro, 'text-halo-width': 1.5 } });

  // "Perto de você": a pessoa, os pontos em volta e o ponto escolhido.
  map.addLayer({
    id: 'perto-pts',
    type: 'circle',
    source: 'perto',
    paint: {
      'circle-radius': ['match', ['get', 'tipo'], 'eu', 8, 'sel', 11, 6],
      'circle-color': ['match', ['get', 'tipo'], 'eu', cores.destaque, 'sel', cores.destaque, cores.aro],
      'circle-stroke-color': ['match', ['get', 'tipo'], 'eu', cores.aro, 'sel', cores.aro, cores.neutro],
      'circle-stroke-width': ['match', ['get', 'tipo'], 'ponto', 2, 3],
    },
  });
  map.addLayer({ id: 'perto-nome', type: 'symbol', source: 'perto', filter: ['!=', ['get', 'tipo'], 'eu'], minzoom: 14, layout: { 'text-field': ['get', 'nome'], 'text-font': FONTE_MAPA, 'text-size': 12, 'text-offset': [0, 1.4], 'text-anchor': 'top', 'text-max-width': 9 }, paint: { 'text-color': cores.neutro, 'text-halo-color': cores.aro, 'text-halo-width': 1.5 } });

  // Agrupamentos (zoom baixo): um número num círculo, sem cor de modal.
  map.addLayer({ id: 'v-cluster', type: 'circle', source: 'v-cidade', filter: ['has', 'point_count'], paint: { 'circle-color': cores.clusterFundo, 'circle-stroke-color': cores.contorno, 'circle-stroke-width': 2, 'circle-radius': ['step', ['get', 'point_count'], 15, 50, 19, 200, 24] } });
  map.addLayer({ id: 'v-cluster-n', type: 'symbol', source: 'v-cidade', filter: ['has', 'point_count'], layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': FONTE_NEGRITO, 'text-size': 12, 'text-allow-overlap': true }, paint: { 'text-color': cores.clusterTexto } });

  // Veículos ao vivo (por cima de tudo, menos dos anéis).
  for (const c of camadasDeVeiculos('v-cidade', 'v-cidade', cores, { filtro: ['!', ['has', 'point_count']], rotuloDesde: ZOOM_PILULA })) map.addLayer(c);
  for (const c of camadasDeVeiculos('v-linha', 'v-linha', cores, { maior: true, rotuloDesde: 12, sobrepor: true })) map.addLayer(c);

  // Anéis: veículo selecionado e veículo sob o mouse.
  const raioAnel = ['interpolate', ['linear'], ['zoom'], 9, 7, 14, 11, 14.5, 19, 16, 21, 18, 23];
  map.addLayer({ id: 'v-dest-sel', type: 'circle', source: 'v-dest', filter: ['==', ['get', 'tipo'], 'sel'], paint: { 'circle-radius': raioAnel, 'circle-color': cores.destaque, 'circle-opacity': 0.16, 'circle-stroke-color': cores.destaque, 'circle-stroke-width': 3 } });
  map.addLayer({ id: 'v-dest-hover', type: 'circle', source: 'v-dest', filter: ['==', ['get', 'tipo'], 'hover'], paint: { 'circle-radius': raioAnel, 'circle-color': cores.destaque, 'circle-opacity': 0.1, 'circle-stroke-color': cores.destaque, 'circle-stroke-width': 2.5, 'circle-stroke-opacity': 0.95 } });
}

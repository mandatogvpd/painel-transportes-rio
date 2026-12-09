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
import { COR_DO_VLT, D_MAX, D_MIN } from '../../lib/mapa-pilula.js';
import { SINAL_ANTIGO_S } from '../../lib/mapa-vivo.js';

export const FONTE_MAPA = ['Noto Sans Regular'];
export const FONTE_NEGRITO = ['Noto Sans Bold'];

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
    clusterFundo: '#0e2c4f',
    clusterTexto: '#ffffff',
    clusterBorda: '#ffffff',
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
    clusterFundo: '#0e1d33',
    clusterTexto: '#ffda00',
    clusterBorda: '#35507a',
  },
};

const opacidade = ['case', ['>', ['get', 'idade'], SINAL_ANTIGO_S], 0.55, 1];
export const ZOOM_AGRUPAR = 13; // até aqui os veículos viram números; individuais só abaixo de espaço real
export const ZOOM_PILULA = 14.5; // daqui em diante o veículo vira pílula + seta presa
export const ZOOM_PONTOS = 15; // daqui em diante aparecem todos os pontos de ônibus da tela
// pares zoom, valor (o ponto fica miúdo: de perto ele só aparece por baixo da pílula ou quando ela some)
const RAIO = [9, 2.8, 12, 4.2, 14, 5.4, 16, 5.4, 18, 6];

// Seta presa à pílula: a distância (px) ao centro vem pronta em `d` (lib/mapa-pilula.js); como o
// `icon-offset` não aceita número calculado, cada valor inteiro tem a sua entrada.
const OFFSETS_SETA = ['match', ['get', 'd']];
for (let d = D_MIN; d <= D_MAX; d += 1) OFFSETS_SETA.push(d, ['literal', [0, -d]]);
OFFSETS_SETA.push(['literal', [0, -D_MIN]]);

const imagemPilula = (tema, variante) => ['concat', `pil|${tema}|${variante}|`, ['get', 'modo'], '|', ['get', 'cor'], '|', ['get', 'rot']];
const imagemSeta = (tema) => ['concat', `seta|${tema}|`, ['get', 'cor']];

function camadasDeVeiculos(prefixo, fonte, cores, { maior, filtro, rotuloDesde, sobrepor }) {
  const base = prefixo === 'v-cidade' ? 'v' : prefixo;
  const escala = maior ? 1.1 : 1;
  const camadas = [];
  camadas.push({
    id: prefixo,
    type: 'circle',
    source: fonte,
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
    id: `${base}-seta`,
    type: 'symbol',
    source: fonte,
    minzoom: 11,
    maxzoom: rotuloDesde,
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
  // Seta encostada na borda da pílula (abaixo dela).
  camadas.push({
    id: `${base}-seta-g`,
    type: 'symbol',
    source: fonte,
    minzoom: rotuloDesde,
    ...(filtro ? { filter: filtro } : {}),
    layout: {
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
  camadas.push({
    id: `${base}-rotulo`,
    type: 'symbol',
    source: fonte,
    minzoom: rotuloDesde,
    ...(filtro ? { filter: filtro } : {}),
    layout: {
      'icon-image': imagemPilula(cores.tema, ''),
      'icon-size': escala,
      'icon-padding': 2,
      'icon-allow-overlap': Boolean(sobrepor),
      'icon-ignore-placement': Boolean(sobrepor),
      'symbol-sort-key': ['get', 'idade'],
    },
    paint: { 'icon-opacity': opacidade },
  });
  return camadas;
}

/** Instala imagens, fontes e camadas. Idempotente: o "style.load" pode vir mais de uma vez. */
export function instalarCamadas(map, cores) {
  if (map.getSource('v-cidade')) return;
  const vazio = { type: 'FeatureCollection', features: [] };
  map.addSource('v-cidade', { type: 'geojson', data: vazio, cluster: true, clusterMaxZoom: ZOOM_AGRUPAR, clusterRadius: 52 });
  for (const id of ['v-linha', 'v-dest', 'trac', 'pts', 'pts-todos', 'perto', 'tril', 'bairro']) map.addSource(id, { type: 'geojson', data: vazio });

  map.addLayer({ id: 'bairro-fundo', type: 'fill', source: 'bairro', paint: { 'fill-color': cores.tracado, 'fill-opacity': 0.08 } });
  map.addLayer({ id: 'bairro-borda', type: 'line', source: 'bairro', paint: { 'line-color': cores.tracado, 'line-width': 2.5, 'line-dasharray': [1.5, 1.5] } });

  // Trilhos: finos e sutis, para o fundo; a espessura cresce devagar com o zoom e nunca passa de 3 px.
  const corDoModo = ['match', ['get', 'modo'], 'metro', cores.modos.metro, 'trem', cores.modos.trem, 'vlt', cores.modos.vlt, cores.modos.barcas];
  // VLT: cada linha na cor que a Prefeitura dá no nome (Azul, Verde, Amarela), a mesma da pílula do trem.
  const corDoTrilho = ['match', ['get', 'codigo'], 'VLT Linha 1', COR_DO_VLT[1], 'VLT Linha 2', COR_DO_VLT[2], 'VLT Linha 3', COR_DO_VLT[3], corDoModo];
  const larguraTrilho = ['interpolate', ['linear'], ['zoom'], 9, 1, 12, 1.6, 14, 2.2, 16, 2.8, 18, 3];
  map.addLayer({ id: 'tril-l', type: 'line', source: 'tril', filter: ['all', ['==', ['geometry-type'], 'LineString'], ['!=', ['get', 'modo'], 'trem']], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': corDoTrilho, 'line-width': larguraTrilho, 'line-opacity': 0.62 } });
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

  // Todos os pontos de ônibus da tela (zoom >= ZOOM_PONTOS, carregados por célula H3): selo pequeno e uniforme.
  map.addLayer({ id: 'pts-todos', type: 'symbol', source: 'pts-todos', minzoom: ZOOM_PONTOS, layout: { 'icon-image': `ponto|${cores.tema}`, 'icon-size': ['interpolate', ['linear'], ['zoom'], 15, 0.78, 17, 1], 'icon-allow-overlap': true, 'icon-ignore-placement': true } });
  map.addLayer({ id: 'pts-todos-nome', type: 'symbol', source: 'pts-todos', minzoom: 17, layout: { 'text-field': ['get', 'nome'], 'text-font': FONTE_MAPA, 'text-size': 11, 'text-offset': [0, 1.1], 'text-anchor': 'top', 'text-max-width': 9 }, paint: { 'text-color': cores.neutro, 'text-halo-color': cores.aro, 'text-halo-width': 1.5 } });

  // "Perto de você": a pessoa, os pontos em volta e o ponto escolhido.
  // A pessoa ("minha localização") NÃO é desenhada aqui: é um marcador HTML (MarcadorLocalizacao), sempre por cima.
  map.addLayer({
    id: 'perto-pts',
    type: 'circle',
    source: 'perto',
    filter: ['!=', ['get', 'tipo'], 'eu'],
    paint: {
      'circle-radius': ['match', ['get', 'tipo'], 'sel', 11, 6],
      'circle-color': ['match', ['get', 'tipo'], 'sel', cores.destaque, cores.aro],
      'circle-stroke-color': ['match', ['get', 'tipo'], 'sel', cores.aro, cores.neutro],
      'circle-stroke-width': ['match', ['get', 'tipo'], 'ponto', 2, 3],
    },
  });
  map.addLayer({ id: 'perto-nome', type: 'symbol', source: 'perto', filter: ['!=', ['get', 'tipo'], 'eu'], minzoom: 14, layout: { 'text-field': ['get', 'nome'], 'text-font': FONTE_MAPA, 'text-size': 12, 'text-offset': [0, 1.4], 'text-anchor': 'top', 'text-max-width': 9 }, paint: { 'text-color': cores.neutro, 'text-halo-color': cores.aro, 'text-halo-width': 1.5 } });

  // Agrupamentos (zoom baixo): um número num círculo, sem cor de modal.
  map.addLayer({ id: 'v-cluster', type: 'circle', source: 'v-cidade', filter: ['has', 'point_count'], paint: { 'circle-color': cores.clusterFundo, 'circle-stroke-color': cores.clusterBorda, 'circle-stroke-width': 1.5, 'circle-radius': ['step', ['get', 'point_count'], 15, 50, 19, 200, 24] } });
  map.addLayer({ id: 'v-cluster-n', type: 'symbol', source: 'v-cidade', filter: ['has', 'point_count'], layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': FONTE_NEGRITO, 'text-size': 12.5, 'text-allow-overlap': true }, paint: { 'text-color': cores.clusterTexto }  });

  // Veículos ao vivo (por cima de tudo, menos dos anéis).
  for (const c of camadasDeVeiculos('v-cidade', 'v-cidade', cores, { filtro: ['!', ['has', 'point_count']], rotuloDesde: ZOOM_PILULA })) map.addLayer(c);
  for (const c of camadasDeVeiculos('v-linha', 'v-linha', cores, { maior: true, rotuloDesde: 12, sobrepor: true })) map.addLayer(c);

  // Destaque (veículo selecionado e veículo sob o mouse): a própria pílula, redesenhada com contorno nítido,
  // sombra suave e 6% maior, por cima das outras (sem círculo atrás). Abaixo do zoom 12, onde só se vê o ponto,
  // um aro fino em volta dele.
  const destaque = (id, tipo, variante) => {
    map.addLayer({ id: `${id}-seta`, type: 'symbol', source: 'v-dest', minzoom: 12, filter: ['==', ['get', 'tipo'], tipo], layout: { 'icon-image': imagemSeta(cores.tema), 'icon-rotate': ['get', 'rumo'], 'icon-rotation-alignment': 'map', 'icon-offset': OFFSETS_SETA, 'icon-size': 1.06, 'icon-allow-overlap': true, 'icon-ignore-placement': true } });
    map.addLayer({ id: `${id}-pil`, type: 'symbol', source: 'v-dest', minzoom: 12, filter: ['==', ['get', 'tipo'], tipo], layout: { 'icon-image': imagemPilula(cores.tema, variante), 'icon-size': 1.06, 'icon-allow-overlap': true, 'icon-ignore-placement': true } });
  };
  destaque('v-dest-sel', 'sel', 's');
  destaque('v-dest-hover', 'hover', 'h');
  for (const [id, tipo, largura] of [['v-dest-sel', 'sel', 2.5], ['v-dest-hover', 'hover', 2]]) {
    map.addLayer({ id, type: 'circle', source: 'v-dest', maxzoom: 12, filter: ['==', ['get', 'tipo'], tipo], paint: { 'circle-radius': 9, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': cores.destaque, 'circle-stroke-width': largura } });
  }
}

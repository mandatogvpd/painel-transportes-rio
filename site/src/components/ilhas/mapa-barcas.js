// Camada das Barcas ao vivo (sinal AIS). Fica vazia até /api/barcas responder `ativo: true` (Bloco B do plano: coletor + chave
// do AISStream). Ponto na cor das Barcas com aro, mais claro quando o sinal passa de 2 min; nome da embarcação de perto.
// O cartão (popup) diz sempre que o sinal é AIS e não vem do Estado (lib/mapa-barcas.js).
import { cartaoDaBarca } from '../../lib/mapa-barcas.js';

export const FONTE_BARCAS = 'barcas-vivo';

/** Fonte e camadas (idempotente; o "style.load" da troca de tema chama de novo). */
export function instalarCamadasBarcas(map, cores, { fonteDoTexto }) {
  if (map.getSource(FONTE_BARCAS)) return;
  map.addSource(FONTE_BARCAS, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  const opacidade = ['case', ['==', ['get', 'silenciosa'], 1], 0.5, 1];
  map.addLayer({
    id: 'barcas-vivo',
    type: 'circle',
    source: FONTE_BARCAS,
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 5, 13, 7.5, 16, 9],
      'circle-color': cores.barcas,
      'circle-stroke-color': cores.aro,
      'circle-stroke-width': 2.5,
      'circle-opacity': opacidade,
      'circle-stroke-opacity': opacidade,
    },
  });
  map.addLayer({
    id: 'barcas-vivo-nome',
    type: 'symbol',
    source: FONTE_BARCAS,
    minzoom: 12.5,
    layout: { 'text-field': ['get', 'nome'], 'text-font': fonteDoTexto, 'text-size': 11.5, 'text-offset': [0, 1.3], 'text-anchor': 'top', 'text-max-width': 10 },
    paint: { 'text-color': cores.neutro, 'text-halo-color': cores.aro, 'text-halo-width': 1.6, 'text-opacity': opacidade },
  });
}

/** Abre o cartão da barca (popup do MapLibre, montado com textContent: nada do sinal vira HTML). */
export function abrirCartaoDaBarca(maplibregl, map, feicao, aviso) {
  const c = cartaoDaBarca(feicao.properties, aviso);
  const caixa = document.createElement('div');
  caixa.className = 'mv-barca';
  const titulo = document.createElement('strong');
  titulo.className = 'mv-barca__nome';
  titulo.textContent = c.titulo;
  caixa.append(titulo);
  for (const l of c.linhas) {
    const p = document.createElement('p');
    p.textContent = l;
    caixa.append(p);
  }
  const fonte = document.createElement('p');
  fonte.className = 'mv-barca__fonte';
  fonte.textContent = c.aviso;
  caixa.append(fonte);
  return new maplibregl.Popup({ className: 'mv-barca-popup', offset: 12, maxWidth: '260px' }).setLngLat(feicao.geometry.coordinates).setDOMContent(caixa).addTo(map);
}

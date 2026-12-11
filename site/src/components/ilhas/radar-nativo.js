// Pontos do Radar de atrasos e lentidão desenhados NATIVAMENTE no canvas do MapLibre (fonte GeoJSON `radar`), no lugar dos
// marcadores HTML (maplibregl.Marker). Motivo (bug de 11/12/2026): o marcador HTML dependia do `transform` que o MapLibre
// escreve no elemento raiz; o CSS do ponto (`position: relative` e animação de pulso) brigava com ele e, ao dar zoom ou arrastar,
// os pontos "fugiam" das coordenadas reais. No canvas cada ponto é uma feição na coordenada exata: o MapLibre o reprojeta a cada
// quadro, junto com as ruas, e é impossível ele descolar.
//
// Desenho (de baixo para cima):
//   1. `radar-pulso`  : imagem animada (StyleImageInterface) com dois anéis que se expandem e somem; é só enfeite e não pega clique.
//                       Com "reduzir movimento" fica um halo parado.
//   2. `radar-nucleo` : círculo cheio na cor do tipo, com fio branco; é o alvo de clique (aumenta ao passar o mouse).
//   3. `radar-texto`  : o número de ônibus retidos ("!" nas linhas críticas).
// Dois tipos: `retencao` (vermelho, número de ônibus quase parados) e `critico` (âmbar, linha em situação crítica).

export const FONTE_RADAR = 'radar';
export const CAMADAS_RADAR = ['radar-nucleo'];
export const COR_NUCLEO = { retencao: '#c9261f', critico: '#f59e0b' };
export const COR_TEXTO = { retencao: '#ffffff', critico: '#1c2733' };
const TIPOS = ['retencao', 'critico'];

const LADO = 96; // lado lógico da imagem do pulso (px); a imagem tem PR vezes isso em pixels
const PR = 2;
const RAIO_NUCLEO = 12;
const CICLO_MS = 2400;
const INTERVALO_QUADRO_MS = 50; // ~20 quadros por segundo bastam para o pulso e poupam bateria

const idDoPulso = (tipo) => `radar-pulso|${tipo}`;

const rgba = (hex, a) => {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

/** Desenha um anel que se expande: `fase` de 0 a 1 (0 = recém-nascido, 1 = sumiu). */
function anel(g, cor, fase) {
  const centro = LADO / 2;
  const raio = RAIO_NUCLEO + 2 + (LADO / 2 - RAIO_NUCLEO - 3) * fase;
  const opacidade = 0.85 * (1 - fase) ** 1.4;
  if (opacidade <= 0.01) return;
  const gradiente = g.createRadialGradient(centro, centro, raio * 0.35, centro, centro, raio);
  gradiente.addColorStop(0, rgba(cor, opacidade * 0.1));
  gradiente.addColorStop(1, rgba(cor, opacidade * 0.5));
  g.beginPath();
  g.arc(centro, centro, raio, 0, Math.PI * 2);
  g.fillStyle = gradiente;
  g.fill();
  g.lineWidth = 1.25;
  g.strokeStyle = rgba(cor, opacidade);
  g.stroke();
}

/** Imagem do pulso de um tipo. `animado` = false: halo parado (reduzir movimento). */
function criarImagemDoPulso(map, tipo, animado) {
  const tela = document.createElement('canvas');
  tela.width = LADO * PR;
  tela.height = LADO * PR;
  const g = tela.getContext('2d', { willReadFrequently: true });
  g.scale(PR, PR);
  const cor = COR_NUCLEO[tipo];
  const dados = new Uint8Array(LADO * PR * LADO * PR * 4);
  const pintar = (t) => {
    g.clearRect(0, 0, LADO, LADO);
    if (animado) {
      anel(g, cor, (t % CICLO_MS) / CICLO_MS);
      anel(g, cor, ((t + CICLO_MS / 2) % CICLO_MS) / CICLO_MS);
    } else {
      anel(g, cor, 0.32);
    }
    dados.set(g.getImageData(0, 0, LADO * PR, LADO * PR).data);
  };
  pintar(0);
  const imagem = { width: LADO * PR, height: LADO * PR, data: dados };
  if (animado) {
    let ultimo = 0;
    imagem.render = () => {
      map.triggerRepaint(); // enquanto o Radar está ligado o mapa redesenha; ao desligar, a imagem sai e o laço acaba
      const agora = performance.now();
      if (agora - ultimo < INTERVALO_QUADRO_MS) return false;
      ultimo = agora;
      pintar(agora);
      return true;
    };
  }
  return imagem;
}

/** Instala as camadas do Radar (chamado por instalarCamadas, depois das camadas de veículos). `fonteNome` = `radar`. */
export function instalarCamadasRadar(map, fonteMapaNegrito) {
  const corPorTipo = (mapa) => ['match', ['get', 'tipo'], 'critico', mapa.critico, mapa.retencao];
  map.addLayer({
    id: 'radar-pulso',
    type: 'symbol',
    source: FONTE_RADAR,
    layout: { 'icon-image': ['concat', 'radar-pulso|', ['get', 'tipo']], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-pitch-alignment': 'viewport' },
  });
  map.addLayer({
    id: 'radar-nucleo',
    type: 'circle',
    source: FONTE_RADAR,
    paint: {
      'circle-radius': ['case', ['boolean', ['feature-state', 'hover'], false], RAIO_NUCLEO + 2.5, RAIO_NUCLEO],
      'circle-radius-transition': { duration: 150, delay: 0 },
      'circle-color': corPorTipo(COR_NUCLEO),
      'circle-stroke-color': ['case', ['==', ['get', 'sel'], 1], '#ffda00', '#ffffff'],
      'circle-stroke-width': ['case', ['==', ['get', 'sel'], 1], 3.5, ['boolean', ['feature-state', 'hover'], false], 2.25, 1.5],
      'circle-pitch-alignment': 'viewport',
    },
  });
  map.addLayer({
    id: 'radar-texto',
    type: 'symbol',
    source: FONTE_RADAR,
    layout: { 'text-field': ['get', 'texto'], 'text-font': fonteMapaNegrito, 'text-size': 12.5, 'text-allow-overlap': true, 'text-ignore-placement': true, 'text-pitch-alignment': 'viewport' },
    paint: { 'text-color': corPorTipo(COR_TEXTO) },
  });
}

/** GeoJSON dos itens do Radar: cada item { id, tipo, lat, lon, texto, titulo, linha? } vira um ponto com `id` numérico (feature-state). */
export function radarItensGeoJson(itens) {
  return {
    type: 'FeatureCollection',
    features: (itens ?? []).map((item, i) => ({
      type: 'Feature',
      id: i + 1,
      geometry: { type: 'Point', coordinates: [item.lon, item.lat] },
      properties: { chave: item.id, sel: item.sel ? 1 : 0, tipo: item.tipo, texto: item.texto ?? '', titulo: item.titulo ?? '', linha: item.linha ?? '', lat: item.lat, lon: item.lon },
    })),
  };
}

/**
 * Põe os itens no mapa. Com itens, garante as imagens do pulso (animadas, ou paradas com `semMovimento`); sem itens, tira as imagens
 * (e com elas o laço de redesenho). Idempotente: pode rodar a cada retrato e depois de uma troca de estilo (as imagens voltam).
 */
export function aplicarRadarNoMapa(map, itens, { semMovimento = false } = {}) {
  const fonte = map.getSource(FONTE_RADAR);
  if (!fonte) return;
  fonte.setData(radarItensGeoJson(itens));
  if (itens?.length) {
    for (const tipo of TIPOS) {
      if (!map.hasImage(idDoPulso(tipo))) map.addImage(idDoPulso(tipo), criarImagemDoPulso(map, tipo, !semMovimento), { pixelRatio: PR });
    }
  } else {
    for (const tipo of TIPOS) if (map.hasImage(idDoPulso(tipo))) map.removeImage(idDoPulso(tipo));
  }
}

/** Realça (aumenta) o ponto sob o mouse; `id` = id numérico da feição ou null. Devolve o id realçado agora. */
export function realcarRadar(map, antes, id) {
  if (antes === id) return id;
  if (antes != null && map.getSource(FONTE_RADAR)) map.setFeatureState({ source: FONTE_RADAR, id: antes }, { hover: false });
  if (id != null && map.getSource(FONTE_RADAR)) map.setFeatureState({ source: FONTE_RADAR, id }, { hover: true });
  return id;
}

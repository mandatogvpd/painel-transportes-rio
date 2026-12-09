// "Minha localização" no mapa: marcador HTML (sempre acima das camadas de ruas, pontos e veículos) no padrão
// dos mapas modernos: ponto azul vibrante com borda branca grossa, halo translúcido do raio de precisão e pulso
// suave (CSS, desligado com "reduzir movimento"). Origem que NÃO é o GPS (Casa, Trabalho, bairro, ponto
// escolhido no mapa) ganha só o ponto, sem halo nem pulso, para não parecer a posição da pessoa.
// O marcador não recebe clique: o mapa embaixo continua clicável.

const METROS_POR_PIXEL_Z0 = 156543.03392;

/** Diâmetro do halo (px) para `precisao` metros no zoom e latitude dados; limitado para ficar legível. */
export function diametroDoHalo(precisao, zoom, lat) {
  const mpp = (METROS_POR_PIXEL_Z0 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;
  const d = (2 * (Number(precisao) || 40)) / mpp;
  return Math.round(Math.max(56, Math.min(240, d)));
}

/** Cria o marcador; devolve { remover, atualizar({ lat, lon, precisao, fonte }) }. */
export function criarMarcadorLocalizacao(maplibregl, map, { lat, lon, precisao, fonte }) {
  const el = document.createElement('div');
  el.className = 'mv-eu';
  el.setAttribute('role', 'img');
  el.innerHTML = '<span class="mv-eu__halo"></span><span class="mv-eu__pulso"></span><span class="mv-eu__ponto"></span>';
  const marcador = new maplibregl.Marker({ element: el, anchor: 'center', pitchAlignment: 'map' }).setLngLat([lon, lat]).addTo(map);
  let atual = { lat, lon, precisao, fonte };
  const pintar = () => {
    const gps = atual.fonte === 'gps';
    el.classList.toggle('mv-eu--gps', gps);
    el.setAttribute('aria-label', gps ? 'Minha localização' : 'Lugar escolhido');
    el.style.setProperty('--halo', `${diametroDoHalo(atual.precisao, map.getZoom(), atual.lat)}px`);
  };
  pintar();
  map.on('zoom', pintar);
  return {
    atualizar(novo) {
      atual = { ...atual, ...novo };
      marcador.setLngLat([atual.lon, atual.lat]);
      pintar();
    },
    remover() {
      map.off('zoom', pintar);
      marcador.remove();
    },
  };
}

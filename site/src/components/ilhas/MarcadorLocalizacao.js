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
export function criarMarcadorLocalizacao(maplibregl, map, { lat, lon, precisao, fonte }, aoLugar) {
  const el = document.createElement('div');
  el.className = 'mv-eu';
  el.setAttribute('role', 'img');
  el.innerHTML = '<span class="mv-eu__halo"></span><span class="mv-eu__pulso"></span><span class="mv-eu__ponto"></span>';
  const marcador = new maplibregl.Marker({ element: el, anchor: 'center', pitchAlignment: 'map', draggable: false }).setLngLat([lon, lat]).addTo(map);
  let atual = { lat, lon, precisao, fonte };
  const pintar = () => {
    const gps = atual.fonte === 'gps';
    el.classList.toggle('mv-eu--gps', gps);
    const lugar = atual.fonte === 'casa' || atual.fonte === 'trabalho';
    el.classList.toggle('mv-eu--lugar', lugar && Boolean(aoLugar));
    // Casa e Trabalho: o pino pode ser arrastado para acertar a esquina ou a portaria.
    marcador.setDraggable(lugar && Boolean(aoLugar));
    el.setAttribute('aria-label', gps ? 'Minha localização' : lugar ? (atual.fonte === 'casa' ? 'Casa' : 'Trabalho') : 'Lugar escolhido');
    el.style.setProperty('--halo', `${diametroDoHalo(atual.precisao, map.getZoom(), atual.lat)}px`);
  };
  pintar();
  map.on('zoom', pintar);
  marcador.on('dragend', () => {
    const { lat: la, lng: lo } = marcador.getLngLat();
    if (aoLugar && (atual.fonte === 'casa' || atual.fonte === 'trabalho')) aoLugar(atual.fonte, 'mover', { lat: la, lon: lo });
  });
  // Casa e Trabalho: tocar no marcador abre um menu pequeno para trocar o endereço ou esquecer o lugar.
  let menu = null;
  const fecharMenu = () => { menu?.remove(); menu = null; };
  const abrirMenu = (e) => {
    e.stopPropagation();
    if (!aoLugar || (atual.fonte !== 'casa' && atual.fonte !== 'trabalho')) return;
    if (menu) return fecharMenu();
    const nome = atual.fonte === 'casa' ? 'Casa' : 'Trabalho';
    const caixa = document.createElement('div');
    caixa.className = 'mv-eu-menu';
    const botao = (texto, acao) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = texto;
      b.addEventListener('click', () => { fecharMenu(); aoLugar(atual.fonte, acao); });
      caixa.appendChild(b);
    };
    botao(`Trocar endereço de ${nome}`, 'trocar');
    botao(`Esquecer ${nome}`, 'esquecer');
    menu = new maplibregl.Popup({ closeButton: false, offset: 14, className: 'mv-eu-popup' }).setLngLat([atual.lon, atual.lat]).setDOMContent(caixa).addTo(map);
    menu.on('close', () => { menu = null; });
  };
  el.addEventListener('click', abrirMenu);
  return {
    atualizar(novo) {
      atual = { ...atual, ...novo };
      marcador.setLngLat([atual.lon, atual.lat]);
      pintar();
    },
    remover() {
      fecharMenu();
      map.off('zoom', pintar);
      marcador.remove();
    },
  };
}

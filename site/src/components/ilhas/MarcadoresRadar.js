// Marcadores do Radar de atrasos e lentidão no mapa: HTML (MapLibre Marker), no mesmo padrão do marcador "minha localização"
// (MarcadorLocalizacao.js): núcleo com borda fina de 1,25 px, halo radial que pulsa (CSS, parado com "reduzir movimento") e
// resposta ao passar o mouse e ao clicar. Dois tipos: `retencao` (vermelho, com o número de ônibus quase parados) e `critico`
// (âmbar, linha em situação crítica). São poucos (no máximo 12 + 8), então HTML não pesa; os veículos continuam na camada do mapa.


/**
 * Sincroniza os marcadores com `itens` [{ id, tipo, lat, lon, texto, titulo }]: cria os novos, move os existentes e
 * remove os que saíram. `estado` é um Map guardado por quem chama. `aoClicar(item)` trata o clique/Enter.
 */
export function sincronizarMarcadoresRadar(maplibregl, map, estado, itens, aoClicar) {
  const ids = new Set(itens.map((i) => i.id));
  for (const [id, m] of estado) {
    if (!ids.has(id)) {
      m.marcador.remove();
      estado.delete(id);
    }
  }
  for (const item of itens) {
    const existente = estado.get(item.id);
    if (existente) {
      existente.item = item;
      existente.marcador.setLngLat([item.lon, item.lat]);
      existente.el.setAttribute('aria-label', item.titulo);
      existente.texto.textContent = item.texto ?? '';
      continue;
    }
    const el = document.createElement('button');
    el.type = 'button';
    el.className = `mv-rd mv-rd--${item.tipo}`;
    el.setAttribute('aria-label', item.titulo);
    el.title = item.titulo;
    el.innerHTML = '<span class="mv-rd__pulso"></span><span class="mv-rd__pulso mv-rd__pulso--2"></span><span class="mv-rd__nucleo"><span class="mv-rd__texto"></span></span>';
    const texto = el.querySelector('.mv-rd__texto');
    texto.textContent = item.texto ?? '';
    const registro = { item, el, texto, marcador: null };
    el.addEventListener('click', (ev) => {
      ev.stopPropagation();
      aoClicar(registro.item);
    });
    registro.marcador = new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([item.lon, item.lat]).addTo(map);
    estado.set(item.id, registro);
  }
}

/** Tira todos os marcadores (Radar desligado ou outro modo). */
export function limparMarcadoresRadar(estado) {
  for (const m of estado.values()) m.marcador.remove();
  estado.clear();
}


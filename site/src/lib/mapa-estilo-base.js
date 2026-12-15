// Mapa-base do mapa ao vivo (OpenFreeMap), "pré-cozido": o mesmo preparo roda na borda (/api/estilo, functions/_lib/estilo.js)
// e, se a borda falhar, no navegador (transformStyle do MapLibre). Sem DOM e sem rede: só transforma o JSON.
//
// O que o preparo faz, sem mudar a aparência do mapa:
//   1. Embute o TileJSON "planet" (tiles, limites e zooms) na fonte `openmaptiles`: o MapLibre não precisa de uma 2ª viagem.
//   2. Poda o que nunca aparece no mapa do Rio: camadas que somem antes do zoom mínimo do mapa (9,5), escudos de rodovia
//      dos EUA, rótulo de capital do país (só Brasília) e fontes de dados sem camada (o relevo "ne2_shaded").
//   3. Nomes em português (mapa-idioma.js) e, no tema escuro, a paleta azul-marinho (mapa-tema-escuro.js).
import { traduzirEstilo } from './mapa-idioma.js';
import { tingirEstilo } from './mapa-tema-escuro.js';

/** Estilos originais do OpenFreeMap (claro = positron, escuro = dark, tingido de marinho aqui). */
export const ESTILOS_OPENFREEMAP = {
  claro: 'https://tiles.openfreemap.org/styles/positron',
  escuro: 'https://tiles.openfreemap.org/styles/dark',
};
/** Sobe quando o preparo muda: a cópia guardada no aparelho (localStorage) e na borda com outra versão é ignorada. */
export const VERSAO_ESTILO = 1;
export const META_VERSAO = 'mapatransportes:versao';
export const META_TEMA = 'mapatransportes:tema';

// Vista do mapa ao vivo (MapaVivo.jsx e mapa-boot.js usam os mesmos valores).
export const CENTRO_RIO = [-43.2, -22.92];
export const ZOOM_INICIAL = 10.8;
export const ZOOM_MINIMO_DO_MAPA = 9.5;
export const ZOOM_MAXIMO = 19.5;
/** Fontes das camadas dos ônibus (mapa-estilo.js: FONTE_NEGRITO nos números dos agrupamentos, FONTE_MAPA nos nomes). */
export const FONTES_DOS_ONIBUS = [['Noto Sans Bold'], ['Noto Sans Regular']];
export const LIMITES_RIO = [
  [-44.3, -23.3],
  [-42.7, -22.45],
];

/**
 * Camadas que existem no estilo do OpenFreeMap mas nunca desenham nada dentro dos limites do mapa do Rio:
 * os escudos das rodovias americanas (filtro `network` us-*) e o rótulo de capital do país (`capital` 2 = Brasília).
 */
export const CAMADAS_FORA_DO_RIO = new Set(['highway-shield-us-interstate', 'road_shield_us', 'label_city_capital']);

export const temaValido = (t) => t === 'claro' || t === 'escuro';

/** Tira as camadas que não aparecem no mapa do Rio e as fontes de dados que ficaram sem camada. Não altera o original. */
export function podarEstilo(estilo, { zoomMinimo = ZOOM_MINIMO_DO_MAPA } = {}) {
  const camadas = (estilo.layers ?? []).filter((c) => {
    if (CAMADAS_FORA_DO_RIO.has(c.id)) return false;
    // No MapLibre a camada some a partir do maxzoom: com o mapa preso em zoom >= zoomMinimo, ela nunca é desenhada.
    if (typeof c.maxzoom === 'number' && c.maxzoom <= zoomMinimo) return false;
    return true;
  });
  const usadas = new Set(camadas.map((c) => c.source).filter(Boolean));
  const fontes = Object.fromEntries(Object.entries(estilo.sources ?? {}).filter(([id]) => usadas.has(id)));
  return { ...estilo, sources: fontes, layers: camadas };
}

/** Fonte `openmaptiles` com o TileJSON embutido (sem `url`): o MapLibre pede os tiles direto. */
export function embutirTileJson(estilo, tilejson) {
  const fonte = estilo.sources?.openmaptiles;
  if (!fonte?.url || !Array.isArray(tilejson?.tiles) || !tilejson.tiles.length) return estilo;
  const { url: _url, ...resto } = fonte;
  const embutida = { ...resto, type: 'vector', tiles: tilejson.tiles };
  for (const k of ['bounds', 'minzoom', 'maxzoom', 'scheme', 'attribution']) if (tilejson[k] !== undefined && embutida[k] === undefined) embutida[k] = tilejson[k];
  return { ...estilo, sources: { ...estilo.sources, openmaptiles: embutida } };
}

/** Estilo pronto para o MapLibre (tema "claro" ou "escuro"). `tilejson` pode faltar: aí a fonte fica com a `url` original. */
export function prepararEstilo(estilo, tilejson, tema) {
  let s = embutirTileJson(estilo, tilejson);
  s = podarEstilo(s);
  if (tema === 'escuro') s = tingirEstilo(s);
  s = traduzirEstilo(s);
  return { ...s, metadata: { ...(s.metadata ?? {}), [META_VERSAO]: VERSAO_ESTILO, [META_TEMA]: tema } };
}

/** O estilo já passou pelo preparo desta versão (para o transformStyle não repetir o trabalho). */
export const estiloPreparado = (estilo, tema) => estilo?.metadata?.[META_VERSAO] === VERSAO_ESTILO && (!tema || estilo.metadata[META_TEMA] === tema);

/** Endereços que o mapa vai pedir logo de cara (sem codificar: o navegador codifica igual ao pedido do MapLibre): as letras (0-255) das fontes usadas e a folha de ícones. Para pré-carregar. */
export function recursosIniciais(estilo, { fontesExtras = [], densidade = 1 } = {}) {
  const pilhas = new Set(fontesExtras.map((f) => (Array.isArray(f) ? f.join(',') : f)));
  for (const c of estilo.layers ?? []) {
    const f = c.layout?.['text-font'];
    if (Array.isArray(f) && f.every((x) => typeof x === 'string')) pilhas.add(f.join(','));
  }
  const letras = typeof estilo.glyphs === 'string' ? [...pilhas].map((p) => estilo.glyphs.replace('{fontstack}', p).replace('{range}', '0-255')) : [];
  const sprite = typeof estilo.sprite === 'string' ? estilo.sprite : null;
  const sufixo = densidade > 1 ? '@2x' : '';
  return { letras, icones: sprite ? [`${sprite}${sufixo}.json`, `${sprite}${sufixo}.png`] : [] };
}

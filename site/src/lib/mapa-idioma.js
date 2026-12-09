// Mapa 100% em português do Brasil: nomes dos rótulos do mapa-base e textos dos controles do MapLibre.
// Sem DOM: o MapLibre chama `traduzirEstilo` pela opção `transformStyle` (claro e escuro).

/** Nome em português: o `name:pt` do OpenStreetMap, senão o nome em alfabeto latino, senão o nome local. */
export const NOME_EM_PORTUGUES = ["coalesce", ["get", "name:pt"], ["get", "name:latin"], ["get", "name"]];

const temNome = (campo) => JSON.stringify(campo ?? "").includes("name");

/**
 * Troca o `text-field` de todo rótulo do estilo (camadas `symbol`) que mostra nome. O estilo do OpenFreeMap prefere
 * `name_en` (por isso aparecia "Santos Dumont Airport" e "Fundão Island"); aqui a ordem é pt > latino > local.
 * Rótulos que não são nome (número de rodovia, altitude) ficam como estão.
 */
export const CREDITO_DO_MAPA_BASE =
  '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">© OpenMapTiles</a> Dados do <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';

export function traduzirEstilo(estilo) {
  // O crédito do mapa-base vem em inglês ("Data from"): a fonte do estilo manda mais que o que o servidor informa.
  const fontes = estilo.sources?.openmaptiles ? { ...estilo.sources, openmaptiles: { ...estilo.sources.openmaptiles, attribution: CREDITO_DO_MAPA_BASE } } : estilo.sources;
  return {
    ...estilo,
    ...(fontes ? { sources: fontes } : {}),
    layers: (estilo.layers ?? []).map((camada) => {
      if (camada.type !== "symbol" || !temNome(camada.layout?.["text-field"])) return camada;
      return { ...camada, layout: { ...camada.layout, "text-field": NOME_EM_PORTUGUES } };
    }),
  };
}

/** Textos dos controles do MapLibre (aria-label e title). */
export const TEXTOS_DO_MAPA = {
  "AttributionControl.ToggleAttribution": "Mostrar ou esconder os créditos do mapa",
  "AttributionControl.MapFeedback": "Enviar comentário sobre o mapa",
  "FullscreenControl.Enter": "Entrar em tela cheia",
  "FullscreenControl.Exit": "Sair da tela cheia",
  "GeolocateControl.FindMyLocation": "Encontrar a minha localização",
  "GeolocateControl.LocationNotAvailable": "Localização indisponível",
  "GlobeControl.Disable": "Desativar o globo",
  "GlobeControl.Enable": "Ativar o globo",
  "LogoControl.Title": "Logotipo do MapLibre",
  "NavigationControl.ResetBearing": "Arraste para girar o mapa, toque para apontar para o norte",
  "NavigationControl.ZoomIn": "Aproximar o mapa",
  "NavigationControl.ZoomOut": "Afastar o mapa",
  "ScaleControl.Feet": "pés",
  "ScaleControl.Kilometers": "km",
  "ScaleControl.Meters": "m",
  "ScaleControl.Miles": "mi",
  "ScaleControl.NauticalMiles": "mn",
  "TerrainControl.Disable": "Desativar o relevo",
  "TerrainControl.Enable": "Ativar o relevo",
  "CooperativeGesturesHandler.WindowsHelpText": "Use Ctrl + rolagem para aproximar o mapa",
  "CooperativeGesturesHandler.MacHelpText": "Use ⌘ + rolagem para aproximar o mapa",
  "CooperativeGesturesHandler.MobileHelpText": "Use dois dedos para mover o mapa",
  "Map.Title": "Mapa",
  "Marker.Title": "Marcador no mapa",
  "Popup.Close": "Fechar",
};

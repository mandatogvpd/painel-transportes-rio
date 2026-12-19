// Acerto de clique e toque no mapa ao vivo, sem DOM nem MapLibre (testável em Node).
//
// O ícone de um ônibus é pequeno e anda: acertar o pixel exato é difícil. Por isso o mapa consulta
// uma CAIXA em volta do clique (folga de FOLGA_MOUSE_PX / FOLGA_TOQUE_PX) e escolhe o alvo pela
// prioridade Veículo > Cluster > Ponto/Estação > Trilho > Mapa, e, dentro do mesmo tipo, o mais
// perto do clique. Todos os tratadores (clique, passar o mouse) usam esta mesma escolha.

export const FOLGA_MOUSE_PX = 14;
export const FOLGA_TOQUE_PX = 18;

/** Camadas de cada tipo de alvo, da maior prioridade para a menor. */
export const CAMADAS_POR_TIPO = {
  radar: ['radar-nucleo'], // ponto do Radar (retenção ou linha crítica), desenhado no canvas; ganha de todos
  veiculo: ['v-linha', 'v-linha-rotulo', 'v-cidade', 'v-anim', 'v-rotulo'], // v-anim: a fonte animada (zoom 13+)
  barca: ['barcas-vivo'], // Barcas ao vivo (sinal AIS)
  cluster: ['v-cluster'],
  ponto: ['perto-pts', 'pts-todos', 'pts', 'tril-e', 'term-miolo', 'term-aro', 'term-halo'],
  trajeto: ['cong-l'], // trecho congestionado do Radar (abre a linha)
  trilho: ['tril-l', 'tril-l-trem', 'tril-l-barcas'],
};
export const ORDEM_DE_PRIORIDADE = ['radar', 'veiculo', 'barca', 'cluster', 'ponto', 'trajeto', 'trilho'];

const tipoDaCamada = new Map();
for (const [tipo, ids] of Object.entries(CAMADAS_POR_TIPO)) for (const id of ids) tipoDaCamada.set(id, tipo);

/** Tipo de alvo de uma camada ('veiculo', 'cluster', 'ponto', 'trilho') ou null. */
export const tipoDaCamadaId = (id) => tipoDaCamada.get(id) ?? null;

/** Caixa [[x0, y0], [x1, y1]] em pixels em volta de um ponto da tela. */
export const caixaEmVolta = ({ x, y }, folga) => [
  [x - folga, y - folga],
  [x + folga, y + folga],
];

/** Folga certa para o aparelho: dedo pede mais que mouse. */
export const folgaDoEvento = (originalEvent) => (originalEvent && (originalEvent.pointerType === 'touch' || originalEvent.type?.startsWith('touch')) ? FOLGA_TOQUE_PX : FOLGA_MOUSE_PX);

/**
 * Escolhe o alvo entre as feições consultadas. `projetar([lon, lat])` devolve {x, y} na tela.
 * Devolve { tipo, feature, distanciaPx } ou null. Feições de linha (sem ponto) empatam em distância 0.
 */
export function escolherAlvo(features, ponto, projetar) {
  let melhor = null;
  for (const f of features ?? []) {
    const tipo = tipoDaCamadaId(f.layer?.id);
    if (!tipo) continue;
    if (f.layer.id === 'perto-pts' && f.properties?.tipo === 'eu') continue; // a bolinha "você está aqui" não é alvo
    const rank = ORDEM_DE_PRIORIDADE.indexOf(tipo);
    let distanciaPx = 0;
    if (f.geometry?.type === 'Point') {
      const p = projetar(f.geometry.coordinates);
      distanciaPx = Math.hypot(p.x - ponto.x, p.y - ponto.y);
    }
    if (!melhor || rank < melhor.rank || (rank === melhor.rank && distanciaPx < melhor.distanciaPx)) melhor = { tipo, feature: f, distanciaPx, rank };
  }
  if (!melhor) return null;
  const { rank, ...alvo } = melhor;
  return alvo;
}

/** Chave estável do veículo: linha + código (sem código, só a posição). */
export const chaveDeFeicao = (p) => (p.ordem ? `${p.linha}|${p.ordem}` : null);

/**
 * Pontos de destaque (anel) para o veículo selecionado e o que está sob o mouse. Procura as
 * posições ATUAIS (`features`, as que o mapa está desenhando, mesmo no meio da animação); se o
 * veículo saiu do mapa, usa as coordenadas guardadas.
 */
export function destaqueGeoJson(features, { selecionado = null, sobMouse = null } = {}) {
  // O destaque é a pílula redesenhada: leva junto o que ela precisa (cor, rótulo, modo, rumo, distância da seta).
  const visual = (p) => ({ cor: p.cor, rot: p.rot, modo: p.modo, rumo: p.rumo, d: p.d });
  const achar = (alvo) => {
    if (!alvo) return null;
    const f = alvo.chave ? features.find((x) => chaveDeFeicao(x.properties) === alvo.chave) : null;
    if (f) return { coordenadas: f.geometry.coordinates, props: visual(f.properties) };
    return { coordenadas: alvo.coordenadas, props: alvo.props ? visual(alvo.props) : {} };
  };
  const saida = [];
  const sel = achar(selecionado);
  if (sel) saida.push({ type: 'Feature', geometry: { type: 'Point', coordinates: sel.coordenadas }, properties: { tipo: 'sel', ...sel.props } });
  const hover = achar(sobMouse);
  if (hover && (!selecionado || sobMouse.chave !== selecionado.chave)) {
    saida.push({ type: 'Feature', geometry: { type: 'Point', coordinates: hover.coordenadas }, properties: { tipo: 'hover', ...hover.props } });
  }
  return { type: 'FeatureCollection', features: saida };
}

// Etapa 5 da fluidez (18/12/2026): o mapa pede ao /api/vivo só o que a tela precisa. Sem React nem MapLibre, para testar em Node.
//   - Zoom de cidade (até ZOOM_CLUSTERS): /api/vivo/clusters?z=<zoom> (poucos KB), desenhado como bolhas com o total da célula.
//   - Zoom de rua: /api/vivo?bbox=<tela + 15%, arredondada para fora em 2 casas> (só os veículos da área).
//   - A linha aberta (ou a do ônibus escolhido) vai junto em `linha=`: os veículos dela chegam inteiros, mesmo fora da tela.
//   - Retrato inteiro (/api/vivo) quando alguma parte do mapa precisa da cidade toda: Radar, avisos do sino, "perto de mim",
//     rankings, menu e "Só as minhas linhas".
// Formato da resposta do servidor: functions/_lib/vivo-recorte.js (os dois arquivos andam juntos; o teste confere as constantes).

export const ZOOM_CLUSTERS = 12;
export const ZOOM_CLUSTER_MIN = 8;
export const MARGEM_BBOX = 0.15;

/** Zoom inteiro que o mapa pede para os clusters (o servidor aceita de ZOOM_CLUSTER_MIN a ZOOM_CLUSTERS). */
export const zoomDosClusters = (zoom) => Math.min(ZOOM_CLUSTERS, Math.max(ZOOM_CLUSTER_MIN, Math.round(zoom)));

/** Caixa da tela + margem, arredondada PARA FORA em 2 casas (~1 km): [oeste, sul, leste, norte]. */
export function caixaDaTela([[oeste, sul], [leste, norte]], margem = MARGEM_BBOX) {
  const dx = (leste - oeste) * margem;
  const dy = (norte - sul) * margem;
  const r = (x) => Math.round(x * 100) / 100;
  return [r(Math.floor((oeste - dx) * 100) / 100), r(Math.floor((sul - dy) * 100) / 100), r(Math.ceil((leste + dx) * 100) / 100), r(Math.ceil((norte + dy) * 100) / 100)];
}

/** A caixa `fora` cobre a tela `dentro` ([[o, s], [l, n]])? */
export const caixaCobre = (fora, [[o, s], [l, n]]) => Boolean(fora) && o >= fora[0] && s >= fora[1] && l <= fora[2] && n <= fora[3];

/**
 * O pedido que a tela de agora precisa. `tela`: { zoom, limites: [[o, s], [l, n]] } (null antes do mapa existir);
 * `linha`: linha aberta ou do ônibus escolhido; `tudo`: alguma parte do mapa precisa da cidade inteira.
 * Devolve { modo: 'completo' | 'clusters' | 'bbox', url, z?, caixa? }.
 */
export function pedidoDaTela({ tela, linha = null, tudo = false }) {
  if (tudo || !tela) return { modo: "completo", url: "/api/vivo" };
  const sufixo = linha ? `&linha=${encodeURIComponent(linha)}` : "";
  if (tela.zoom < ZOOM_CLUSTERS + 1) {
    const z = zoomDosClusters(tela.zoom);
    return { modo: "clusters", z, url: `/api/vivo/clusters?z=${z}${sufixo}` };
  }
  const caixa = caixaDaTela(tela.limites);
  if (caixa[2] - caixa[0] > 2 || caixa[3] - caixa[1] > 2) return { modo: "completo", url: "/api/vivo" };
  return { modo: "bbox", caixa, url: `/api/vivo?bbox=${caixa.join(",")}${sufixo}` };
}

/**
 * O retrato guardado ainda serve para a tela nova? Mesmo modo e mesma linha; nos clusters, o mesmo zoom inteiro; na caixa, a tela
 * (sem a margem) ainda cabe na caixa pedida. Se serve, o mapa espera o próximo ciclo; se não, pede na hora.
 */
export function pedidoServe(anterior, novo, tela) {
  if (!anterior || anterior.modo !== novo.modo || anterior.linha !== novo.linha) return false;
  if (novo.modo === "completo") return true;
  if (novo.modo === "clusters") return anterior.z === novo.z;
  return caixaCobre(anterior.caixa, tela.limites);
}

/**
 * Bolhas dos clusters do servidor como pontos para a fonte agrupada do mapa: `n` = soma dos modos ligados (ônibus, BRT, VLT) na
 * célula; célula sem nenhum modo ligado some. O mapa agrupa de novo somando `n` (clusterProperties), então a contagem bate.
 */
export function clustersGeoJson(corpo, modos = null) {
  const colunas = corpo?.colunas_clusters ?? ["lng", "lat", "onibus", "brt", "vlt"];
  const iLng = colunas.indexOf("lng");
  const iLat = colunas.indexOf("lat");
  const porModo = ["onibus", "brt", "vlt"].map((m) => [m, colunas.indexOf(m)]);
  const features = [];
  for (const c of corpo?.clusters ?? []) {
    let n = 0;
    for (const [m, i] of porModo) if (!modos || modos.has(m)) n += c[i] ?? 0;
    if (n > 0) features.push({ type: "Feature", geometry: { type: "Point", coordinates: [c[iLng], c[iLat]] }, properties: { n, srv: 1 } });
  }
  return { type: "FeatureCollection", features };
}

/** Totais da cidade por modo: do servidor (`totais`, nos recortes) ou contados no retrato inteiro. */
export function totaisDoRetrato(vivo) {
  if (vivo?.totais) return { onibus: vivo.totais.onibus ?? 0, brt: vivo.totais.brt ?? 0, vlt: vivo.totais.vlt ?? 0 };
  const contagem = { onibus: 0, brt: 0, vlt: 0 };
  if (!vivo?.v || !vivo.modos) return contagem;
  for (const x of vivo.v) {
    const modo = vivo.modos[x[0]];
    if (modo in contagem) contagem[modo] += 1;
  }
  return contagem;
}

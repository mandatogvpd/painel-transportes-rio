// Peças puras do mapa ao vivo (sem DOM): decodificação do traçado, filtros e GeoJSON.
// Usadas pela ilha MapaVivo.jsx e testadas em tests/mapa-vivo.test.mjs.

// Mesmo formato dos códigos de linha da função /api/agora.
export const FORMATO_LINHA = /^[A-Za-z0-9][A-Za-z0-9 -]{0,19}$/;
export const SINAL_ANTIGO_S = 120; // acima disso o ônibus aparece esmaecido

/** Decodifica o "encoded polyline" (precisão 5) gerado em pipeline/src/painel/mapa.py. */
export function decodificarPolilinha(texto) {
  const pontos = [];
  let i = 0;
  let lat = 0;
  let lon = 0;
  const ler = () => {
    let resultado = 0;
    let deslocamento = 0;
    let byte;
    do {
      byte = texto.charCodeAt(i++) - 63;
      resultado |= (byte & 0x1f) << deslocamento;
      deslocamento += 5;
    } while (byte >= 0x20);
    return resultado & 1 ? ~(resultado >> 1) : resultado >> 1;
  };
  while (i < texto.length) {
    lat += ler();
    lon += ler();
    pontos.push([lon / 1e5, lat / 1e5]); // GeoJSON: [longitude, latitude]
  }
  return pontos;
}

/** Caixa [[oeste, sul], [leste, norte]] de uma lista de [lon, lat], ou null se vazia. */
export function limitesDe(coordenadas) {
  if (!coordenadas.length) return null;
  let oeste = Infinity;
  let sul = Infinity;
  let leste = -Infinity;
  let norte = -Infinity;
  for (const [lon, lat] of coordenadas) {
    if (lon < oeste) oeste = lon;
    if (lon > leste) leste = lon;
    if (lat < sul) sul = lat;
    if (lat > norte) norte = lat;
  }
  return [
    [oeste, sul],
    [leste, norte],
  ];
}

/**
 * Veículos do retrato de /api/vivo como GeoJSON. `linha` (código) e `sentido` (0 ou 1) filtram;
 * sem filtro, vêm todos. `deslocamentoS` soma o tempo desde que o retrato foi gerado à idade do sinal.
 */
export function veiculosGeoJson(vivo, { linha = null, sentido = null, deslocamentoS = 0 } = {}) {
  const features = [];
  if (vivo?.v) {
    const indice = linha === null ? -1 : vivo.linhas.indexOf(linha);
    if (linha === null || indice >= 0) {
      for (const [i, s, lat, lon, rumo, idade] of vivo.v) {
        if (linha !== null && i !== indice) continue;
        if (sentido !== null && s !== sentido) continue;
        features.push({
          type: "Feature",
          geometry: { type: "Point", coordinates: [lon, lat] },
          properties: { linha: vivo.linhas[i], sentido: s, rumo, idade: idade + deslocamentoS },
        });
      }
    }
  }
  return { type: "FeatureCollection", features };
}

/** Quantos veículos há por sentido numa linha: { 0, 1, sem, total }. */
export function contarDaLinha(vivo, linha) {
  const contagem = { 0: 0, 1: 0, sem: 0, total: 0 };
  const indice = vivo?.linhas?.indexOf(linha) ?? -1;
  if (indice < 0) return contagem;
  for (const linhaV of vivo.v) {
    if (linhaV[0] !== indice) continue;
    contagem[linhaV[1] === 0 || linhaV[1] === 1 ? linhaV[1] : "sem"] += 1;
    contagem.total += 1;
  }
  return contagem;
}

/** GeoJSON do traçado de cada sentido de uma linha (arquivo de dados/vivo/linhas/<código>.json). */
export function tracadosGeoJson(dadosLinha, sentidoEscolhido = null) {
  const features = (dadosLinha?.sentidos ?? []).map((s) => ({
    type: "Feature",
    geometry: { type: "LineString", coordinates: decodificarPolilinha(s.tracado) },
    properties: {
      sentido: s.id,
      destino: s.destino ?? "",
      selecionado: sentidoEscolhido === null || sentidoEscolhido === s.id ? 1 : 0,
    },
  }));
  return { type: "FeatureCollection", features };
}

/** GeoJSON dos pontos da linha (só os dos sentidos escolhidos), na ordem do percurso. */
export function pontosGeoJson(dadosLinha, sentidoEscolhido = null) {
  const porId = new Map((dadosLinha?.pontos ?? []).map((p) => [p.id, p]));
  const vistos = new Set();
  const features = [];
  for (const s of dadosLinha?.sentidos ?? []) {
    if (sentidoEscolhido !== null && s.id !== sentidoEscolhido) continue;
    s.pontos.forEach((id, ordem) => {
      const p = porId.get(id);
      if (!p || vistos.has(id)) return;
      vistos.add(id);
      features.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: [p.lon, p.lat] },
        properties: { id, nome: p.nome, sentido: s.id, ordem: ordem + 1 },
      });
    });
  }
  return { type: "FeatureCollection", features };
}

/** Lê o estado do endereço: ?linha=249&sentido=0. Valores inválidos viram null. */
export function lerEstadoDoEndereco(busca) {
  const p = new URLSearchParams(busca);
  const linha = (p.get("linha") ?? "").trim();
  const sentido = p.get("sentido");
  return {
    linha: FORMATO_LINHA.test(linha) ? linha : null,
    sentido: sentido === "0" ? 0 : sentido === "1" ? 1 : null,
  };
}

/** Monta o ?linha=...&sentido=... do endereço (vazio se não há linha). */
export function montarBusca({ linha, sentido }) {
  if (!linha) return "";
  const p = new URLSearchParams({ linha });
  if (sentido === 0 || sentido === 1) p.set("sentido", String(sentido));
  return `?${p.toString()}`;
}

/** Idade do sinal em texto curto: "35 s", "2 min". */
export function textoIdade(segundos) {
  const s = Math.max(0, Math.round(segundos));
  if (s < 90) return `${s} s`;
  return `${Math.round(s / 60)} min`;
}

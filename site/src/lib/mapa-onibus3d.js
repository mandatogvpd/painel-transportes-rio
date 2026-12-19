// Modo "Realista" dos ônibus: cada veículo vira um bloco 3D de verdade sobre o mapa (camada nativa
// `fill-extrusion` do MapLibre, sem biblioteca extra): carroceria na cor oficial da linha, teto claro e
// frente escura (para-brisa), girados pelo rumo (`rumo`, em graus a partir do norte, no sentido horário).
// Sem DOM nem MapLibre: só geometria (testável em Node). Decisão do gabinete, 10/12/2026.
//
// As medidas são de ônibus reais (comprimento x largura x altura, em metros) e crescem com o afastamento da
// câmera (`escalaPorZoom`), senão um ônibus de 12 m some no zoom de rua. O aumento é só visual.

export const DIMENSOES = {
  onibus: { comprimento: 12, largura: 2.55, altura: 3.1 },
  brt: { comprimento: 18.6, largura: 2.6, altura: 3.2 },
  vlt: { comprimento: 32, largura: 2.65, altura: 3.6 },
};
/** O 3D só aparece de perto (daqui em diante); antes disso valem os pontos e as pílulas. */
export const ZOOM_3D_MINIMO = 14.5;
export const COR_TETO = { claro: "#f4f7fb", escuro: "#cfdcf0" };
export const COR_FRENTE = { claro: "#16263d", escuro: "#06101f" };

const GRAUS = Math.PI / 180;

const canais = (hex) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
const paraHex = (c) => `#${c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`;
/** Mistura `a` com `b` (t de 0 a 1). Cores "#rrggbb"; fora disso devolve `a`. */
export function misturar(a, b, t) {
  if (!/^#[0-9a-f]{6}$/i.test(a) || !/^#[0-9a-f]{6}$/i.test(b)) return a;
  const x = canais(a);
  const y = canais(b);
  return paraHex(x.map((v, i) => v + (y[i] - v) * t));
}
const luminancia = (hex) => {
  const [r, g, b] = canais(hex);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
};
/** Carroceria: a cor oficial da linha; só as quase brancas escurecem um pouco, para o bloco aparecer sobre o mapa claro. */
export const corDaCarroceria = (cor) => (/^#[0-9a-f]{6}$/i.test(cor) && luminancia(cor) > 0.78 ? misturar(cor, "#4a5d78", 0.42) : cor);
const METROS_POR_GRAU_LAT = 110540;
const METROS_POR_GRAU_LON = 111320;

/** Fator de aumento por zoom: 1,5 de rua (zoom 17+) até 5 no zoom 14,5. */
export const escalaPorZoom = (zoom) => Math.max(1.5, Math.min(5, 1.5 * 2 ** ((17 - zoom) * 0.85)));

/** Retângulo girado: `u0..u1` ao longo do comprimento (de -0,5 a 0,5) e `meiaL` metros para cada lado. Anel fechado [lon,lat]. */
function retangulo(lon, lat, rumo, comprimento, meiaLargura, u0, u1) {
  const a = rumo * GRAUS;
  const frenteLon = Math.sin(a); // vetor da frente (leste, norte)
  const frenteLat = Math.cos(a);
  const ladoLon = Math.cos(a); // vetor do lado direito
  const ladoLat = -Math.sin(a);
  const mLon = METROS_POR_GRAU_LON * Math.cos(lat * GRAUS);
  const ponto = (u, s) => {
    const dx = frenteLon * u * comprimento + ladoLon * s; // metros a leste
    const dy = frenteLat * u * comprimento + ladoLat * s; // metros ao norte
    return [Math.round((lon + dx / mLon) * 1e7) / 1e7, Math.round((lat + dy / METROS_POR_GRAU_LAT) * 1e7) / 1e7];
  };
  const anel = [ponto(u0, -meiaLargura), ponto(u0, meiaLargura), ponto(u1, meiaLargura), ponto(u1, -meiaLargura)];
  anel.push(anel[0]);
  return anel;
}

/**
 * Blocos 3D de um veículo: carroceria (cor da linha), frente (escura) e teto (claro). Devolve 3 `Feature` de
 * polígono com `c` (cor), `b` (base, m), `h` (topo, m) e `o` (opacidade) prontos para a camada de extrusão.
 */
export function blocosDoOnibus({ lon, lat, rumo = 0, modo = "onibus", cor = "#2563eb", esmaecido = false, chave = "" }, { escala = 1, tema = "claro" } = {}) {
  const d = DIMENSOES[modo] ?? DIMENSOES.onibus;
  const comp = d.comprimento * escala;
  const meiaL = (d.largura * escala) / 2;
  const alto = d.altura * escala;
  const o = esmaecido ? 0.3 : 1;
  const corpo = corDaCarroceria(cor);
  const bloco = (anel, base, topo, c, parte) => ({
    type: "Feature",
    geometry: { type: "Polygon", coordinates: [anel] },
    properties: { parte, k: chave, c, b: Math.round(base * 100) / 100, h: Math.round(topo * 100) / 100, o },
  });
  const r = rumo || 0;
  return [
    bloco(retangulo(lon, lat, r, comp, meiaL, -0.5, 0.4), 0.35 * escala, alto, corpo, "corpo"),
    bloco(retangulo(lon, lat, r, comp, meiaL * 0.94, 0.4, 0.5), 0.35 * escala, alto * 0.97, COR_FRENTE[tema], "frente"),
    bloco(retangulo(lon, lat, r, comp, meiaL * 0.78, -0.44, 0.34), alto, alto + 0.28 * escala, misturar(corpo, COR_TETO[tema], 0.62), "teto"),
  ];
}

// Os blocos já são gerados meio nível de zoom ANTES de a camada 3D aparecer (minzoom ZOOM_3D_MINIMO − 0,2): ao aproximar, quando
// os pontos somem (zoom 14,5) os blocos já estão prontos na fonte, sem um instante vazio entre um e outro.
export const ZOOM_3D_DADOS = ZOOM_3D_MINIMO - 0.5;

/**
 * GeoJSON dos blocos de todos os veículos desenhados (`features` no formato de veiculosGeoJson: ponto + propriedades
 * `rumo`, `modo`, `cor`, `esm`). `zoom` abaixo de ZOOM_3D_DADOS devolve vazio (só pílulas). Cada bloco leva `k`
 * ("linha|ordem"), para os testes acharem o bloco de cada ônibus.
 */
export function onibus3dGeoJson(features, { zoom, tema = "claro", limite = 600 } = {}) {
  const vazio = { type: "FeatureCollection", features: [] };
  if (!features?.length || zoom < ZOOM_3D_DADOS) return vazio;
  const escala = escalaPorZoom(zoom);
  const saida = [];
  for (const f of features) {
    if (f.geometry?.type !== "Point" || f.properties?.point_count) continue;
    const [lon, lat] = f.geometry.coordinates;
    const p = f.properties;
    const chave = `${p.linha ?? ""}|${p.ordem ?? ""}`;
    saida.push(...blocosDoOnibus({ lon, lat, rumo: Number(p.rumo) || 0, modo: p.modo, cor: p.cor, esmaecido: p.esm === 1, chave }, { escala, tema }));
    if (saida.length >= limite * 3) break;
  }
  return { type: "FeatureCollection", features: saida };
}

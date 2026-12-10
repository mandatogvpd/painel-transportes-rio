// Trajetos das barcas (Rio ↔ Niterói, Cocotá e Paquetá) e estações que a Prefeitura não publica.
// Sem DOM nem MapLibre: usado por scripts/gerar-trilhos.mjs e testado em Node.
//
// ORIGEM DOS DADOS (nada aqui é dado oficial):
// - A camada "Estações das Barcas" da Prefeitura (pgeo3) cobre só o município do Rio: traz Praça XV, Cocotá e
//   Paquetá. Praça Araribóia e Charitas ficam em Niterói e NÃO estão na camada: as coordenadas abaixo são
//   aproximadas, conferidas sobre o mapa-base OpenStreetMap/OpenFreeMap (pontos de "terminal de balsa" do mapa).
// - A Prefeitura também não publica o trajeto na água. Cada rota abaixo é uma sequência de pontos de passagem
//   (`via`, em lon/lat) escolhidos sobre os canais de navegação da Baía de Guanabara, com apoio visual do mapa-base
//   e das rotas de balsa mapeadas no OpenStreetMap (ODbL; o crédito "Dados do OpenStreetMap" já aparece no mapa).
//   Os pontos foram curvados com Catmull-Rom centrípeta (`suavizarRota`) e conferidos por máquina: cada ponto do
//   trajeto, amostrado a cada ~50 m, cai dentro de um polígono de água do mapa-base (ver docs/OPERACAO.md).
// - Por isso as linhas saem com `aproximado: true` e o mapa avisa que o trajeto é aproximado.
// Se a camada da Prefeitura não responder, as coordenadas de reserva (`ESTACOES_DAS_BARCAS`) mantêm as 4 rotas.

const semAcento = (t) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const fatiar = (t) =>
  semAcento(t)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

// Metros por grau perto do Rio (lat -22,9): bastam para curvar e medir distâncias curtas.
const M_POR_GRAU_LON = 102610;
const M_POR_GRAU_LAT = 110950;

/**
 * Estações das barcas usadas pelas rotas. `daCamada: true` = a Prefeitura publica (usa-se a coordenada dela e esta
 * é só reserva); `daCamada: false` = fora do município do Rio, coordenada aproximada própria (não é dado oficial).
 */
export const ESTACOES_DAS_BARCAS = {
  "praca-xv": { nome: "Praça XV", coordenadas: [-43.172006, -22.902482], daCamada: true, combina: "praca xv" },
  cocota: { nome: "Cocotá", coordenadas: [-43.178481, -22.804139], daCamada: true, combina: "cocota" },
  paqueta: { nome: "Ilha de Paquetá", coordenadas: [-43.107105, -22.762156], daCamada: true, combina: "paqueta" },
  "praca-arariboia": { nome: "Praça Araribóia", coordenadas: [-43.12452, -22.8936], daCamada: false },
  charitas: { nome: "Charitas", coordenadas: [-43.09959, -22.93135], daCamada: false },
};

/**
 * As 4 rotas, sempre saindo da Praça XV. `via` são os pontos de passagem intermediários, na ordem da viagem
 * (a partir da Praça XV); a estação de partida e a de chegada entram nas pontas.
 */
export const ROTAS_DAS_BARCAS = [
  {
    id: "praca-arariboia",
    para: "praca-arariboia",
    // Praça XV → leste, ao sul da Ilha Fiscal → canal ao norte da ponta do Gragoatá → cais de Niterói
    via: [[-43.1668, -22.9021], [-43.1585, -22.9002], [-43.15, -22.8978], [-43.1417, -22.8954], [-43.1335, -22.8942], [-43.1285, -22.8941]],
  },
  {
    id: "charitas",
    para: "charitas",
    // Praça XV → ao norte do Santos Dumont → atravessa a baía rumo a sudeste, rente à enseada de Icaraí/Ingá → Charitas
    via: [[-43.169, -22.903], [-43.165, -22.9027], [-43.1573, -22.904], [-43.145, -22.9088], [-43.132, -22.9138], [-43.1204, -22.9182], [-43.1107, -22.922], [-43.1055, -22.9241], [-43.1022, -22.9267], [-43.1004, -22.9294]],
  },
  {
    id: "cocota",
    para: "cocota",
    // Praça XV → leste da Ilha Fiscal → norte pelo canal central, sob o vão central da Ponte Rio–Niterói → Cocotá
    via: [[-43.169, -22.9022], [-43.1655, -22.9005], [-43.1636, -22.8985], [-43.1612, -22.895], [-43.159, -22.8835], [-43.1561, -22.871], [-43.1558, -22.8575], [-43.1559, -22.8373], [-43.1548, -22.823], [-43.1552, -22.815], [-43.1587, -22.8106], [-43.1639, -22.8075], [-43.17, -22.8058]],
  },
  {
    id: "paqueta",
    para: "paqueta",
    // Praça XV → leste da Ilha Fiscal → canal central, sob a ponte → nordeste, por fora das ilhas do fundo da baía → Paquetá
    via: [[-43.169, -22.9022], [-43.1655, -22.9005], [-43.1636, -22.8985], [-43.1612, -22.895], [-43.159, -22.8835], [-43.1561, -22.871], [-43.1556, -22.8569], [-43.1523, -22.8373], [-43.1484, -22.8254], [-43.1444, -22.8164], [-43.1396, -22.8078], [-43.1340, -22.7996], [-43.1276, -22.7919], [-43.1206, -22.7848], [-43.1168, -22.7814], [-43.111, -22.7765], [-43.106, -22.7735], [-43.101, -22.77], [-43.0985, -22.766], [-43.0978, -22.7635], [-43.099, -22.7618], [-43.1015, -22.7611], [-43.105, -22.7612]],
  },
];

const distM = (a, b) => Math.hypot((b[0] - a[0]) * M_POR_GRAU_LON, (b[1] - a[1]) * M_POR_GRAU_LAT);
const arredondar = (v) => Math.round(v * 1e5) / 1e5;

/**
 * Curva uma sequência de pontos [lon, lat] com Catmull-Rom centrípeta (passa por todos eles, sem laços nem
 * excessos nas curvas fechadas). Devolve vértices a cada `passoM` metros, no máximo.
 */
export function suavizarRota(pontos, passoM = 120) {
  if (pontos.length < 3) return pontos.map((p) => [arredondar(p[0]), arredondar(p[1])]);
  const m = pontos.map(([lon, lat]) => [lon * M_POR_GRAU_LON, lat * M_POR_GRAU_LAT]);
  const ext = [[2 * m[0][0] - m[1][0], 2 * m[0][1] - m[1][1]], ...m, [2 * m.at(-1)[0] - m.at(-2)[0], 2 * m.at(-1)[1] - m.at(-2)[1]]];
  const alfa = 0.5;
  const saida = [];
  for (let i = 1; i < ext.length - 2; i++) {
    const [p0, p1, p2, p3] = [ext[i - 1], ext[i], ext[i + 1], ext[i + 2]];
    const t0 = 0;
    const t1 = t0 + Math.max(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), 1) ** alfa;
    const t2 = t1 + Math.max(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), 1) ** alfa;
    const t3 = t2 + Math.max(Math.hypot(p3[0] - p2[0], p3[1] - p2[1]), 1) ** alfa;
    const n = Math.max(4, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / passoM));
    for (let k = 0; k < n; k++) {
      const t = t1 + ((t2 - t1) * k) / n;
      const mistura = (a, b, ta, tb) => [((tb - t) * a[0] + (t - ta) * b[0]) / (tb - ta), ((tb - t) * a[1] + (t - ta) * b[1]) / (tb - ta)];
      const a1 = mistura(p0, p1, t0, t1);
      const a2 = mistura(p1, p2, t1, t2);
      const a3 = mistura(p2, p3, t2, t3);
      const b1 = mistura(a1, a2, t0, t2);
      const b2 = mistura(a2, a3, t1, t3);
      const c = mistura(b1, b2, t1, t2);
      saida.push([arredondar(c[0] / M_POR_GRAU_LON), arredondar(c[1] / M_POR_GRAU_LAT)]);
    }
  }
  saida.push([arredondar(pontos.at(-1)[0]), arredondar(pontos.at(-1)[1])]);
  return saida;
}

/** Acha a estação da camada da Prefeitura (feições GeoJSON de `modo: "barcas"`) pelo nome, ignorando acento. */
function acharNaCamada(estacoes, chave) {
  const base = ESTACOES_DAS_BARCAS[chave];
  if (!base.combina) return null;
  const f = (estacoes ?? []).find((e) => e?.properties?.modo === "barcas" && semAcento(e.properties.nome).includes(base.combina) && e.geometry?.type === "Point");
  if (!f) return null;
  // Guarda contra dado estranho: a camada não pode mover a estação mais de 1 km da posição conhecida.
  return distM(f.geometry.coordinates, base.coordenadas) < 1000 ? { nome: f.properties.nome, coordenadas: f.geometry.coordinates } : null;
}

/**
 * Monta as 4 rotas (curvilíneas, `aproximado: true`) e as estações que faltam na camada.
 * `estacoes`: feições de estação já lidas da Prefeitura (pode ser vazio: usa-se a coordenada de reserva).
 * Devolve `{ linhas, estacoes }`: `estacoes` são só as que NÃO vieram da camada (Praça Araribóia e Charitas
 * sempre; as outras só se a camada não as trouxe), prontas para somar às da Prefeitura.
 */
export function rotasDasBarcas(estacoes = []) {
  const posicao = {};
  const complementares = [];
  for (const [chave, base] of Object.entries(ESTACOES_DAS_BARCAS)) {
    const achada = acharNaCamada(estacoes, chave);
    posicao[chave] = { nome: achada?.nome ?? base.nome, coordenadas: achada?.coordenadas ?? base.coordenadas };
    if (!achada) complementares.push({ type: "Feature", geometry: { type: "Point", coordinates: base.coordenadas.map(arredondar) }, properties: { modo: "barcas", nome: base.nome } });
  }
  const origem = posicao["praca-xv"];
  const linhas = ROTAS_DAS_BARCAS.map((rota) => {
    const destino = posicao[rota.para];
    const caminho = suavizarRota([origem.coordenadas, ...rota.via, destino.coordenadas]);
    return {
      type: "Feature",
      geometry: { type: "LineString", coordinates: caminho },
      properties: { modo: "barcas", nome: `Barcas, ${origem.nome} a ${destino.nome}`, linha: `barcas-${fatiar(destino.nome)}`, aproximado: true },
    };
  });
  return { linhas, estacoes: complementares };
}

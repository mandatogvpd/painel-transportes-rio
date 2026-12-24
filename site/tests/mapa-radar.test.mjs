// Testes do Radar de atrasos e lentidão (regras em docs/METODOLOGIA-MAPA.md), do ônibus 3D e das boas-vindas.
import test from "node:test";
import assert from "node:assert/strict";
import {
  INTERVALO_MAX_S,
  INTERVALO_MIN_S,
  LEITURAS_LENTAS_MIN,
  MIN_LINHAS_RETIDAS,
  MIN_VEICULOS_RETIDOS,
  PONTA_DO_TRACADO_M,
  VELOCIDADE_RETIDO_KMH,
  codigosCriticos,
  gpsParadoHaS,
  marcarRadar,
  medidosAgora,
  novaMemoriaDeMovimento,
  ordenarCriticas,
  registrarMovimentos,
  retencoesMedidas,
} from "../src/lib/mapa-radar.js";
import { ZOOM_3D_DADOS, ZOOM_3D_MINIMO, blocosDoOnibus, corDaCarroceria, escalaPorZoom, onibus3dGeoJson } from "../src/lib/mapa-onibus3d.js";
import { CHAVE_BOAS_VINDAS, marcarBoasVindasVistas, precisaDeBoasVindas } from "../src/lib/mapa-boasvindas.js";

const T0 = Date.parse("2026-12-10T15:00:00Z");
const MLAT = 110540;
const MLON = 102600;

/** Retrato com `veiculos` = [{ linha, ordem, lat, lon, idade, sentido }]. */
const retrato = (geradoMs, veiculos) => {
  const linhas = [...new Set(veiculos.map((v) => v.linha))];
  return {
    gerado_em: new Date(geradoMs).toISOString(),
    linhas,
    modos: linhas.map(() => "onibus"),
    v: veiculos.map((v) => [linhas.indexOf(v.linha), v.sentido ?? 0, v.lat, v.lon, 0, v.idade ?? 5, v.ordem]),
  };
};

/** Seis ônibus de três linhas, no mesmo cruzamento; `anda` = metros que andaram em CADA um dos dois intervalos (3 leituras, 60 s entre elas). */
function engarrafamento(anda) {
  const base = { lat: -22.9, lon: -43.2 };
  const bus = [];
  for (let k = 0; k < 6; k++) bus.push({ linha: ["100", "200", "300"][k % 3], ordem: `A${k}`, lat: base.lat + (k * 8) / MLAT, lon: base.lon });
  const memoria = novaMemoriaDeMovimento();
  registrarMovimentos(memoria, retrato(T0, bus));
  registrarMovimentos(memoria, retrato(T0 + 60_000, bus.map((b) => ({ ...b, lat: b.lat + anda / MLAT }))));
  registrarMovimentos(memoria, retrato(T0 + 120_000, bus.map((b) => ({ ...b, lat: b.lat + (2 * anda) / MLAT }))));
  return memoria;
}

test("radar: medida velha deixa de valer e GPS congelado é avisado (não fica 'Medindo' nem 'andando')", () => {
  const vazia = novaMemoriaDeMovimento();
  assert.equal(medidosAgora(vazia, T0), 0);
  assert.equal(gpsParadoHaS(vazia, T0), null, "sem nenhuma leitura ainda está medindo");
  const memoria = engarrafamento(500); // andando; última leitura do GPS em T0 + 115 s
  assert.equal(medidosAgora(memoria, T0 + 121_000), 6);
  assert.equal(gpsParadoHaS(memoria, T0 + 121_000), null);
  assert.equal(medidosAgora(memoria, T0 + 115_000 + 121_000), 0, "leitura de mais de 2 minutos não conta como medida de agora");
  assert.equal(gpsParadoHaS(memoria, T0 + 115_000 + 121_000), 121);
  // uma leitura só, que nunca muda: antes ficava "Medindo…" para sempre
  const parada = novaMemoriaDeMovimento();
  for (let k = 0; k < 20; k++) registrarMovimentos(parada, { ...retrato(T0, [{ linha: "100", ordem: "A", lat: -22.9, lon: -43.2 }]) });
  assert.equal(medidosAgora(parada, T0 + 60_000), 0);
  assert.equal(gpsParadoHaS(parada, T0 + 60_000), null);
  assert.ok(gpsParadoHaS(parada, T0 + 300_000) > 120);
});

test("radar: seis ônibus de três linhas quase parados no mesmo trecho viram uma retenção medida", () => {
  const r = retencoesMedidas(engarrafamento(5), T0 + 121_000);
  assert.equal(r.length, 1);
  assert.equal(r[0].veiculos, 6);
  assert.deepEqual(r[0].linhas, ["100", "200", "300"]);
  assert.ok(r[0].raioM >= 120);
});

test("radar: só é retenção abaixo de 5 km/h, e por 2 intervalos seguidos (3 leituras)", () => {
  assert.equal(VELOCIDADE_RETIDO_KMH, 5);
  assert.equal(LEITURAS_LENTAS_MIN, 2);
  // 100 m em 60 s = 6 km/h: andando, não é retenção
  assert.equal(retencoesMedidas(engarrafamento(100), T0 + 121_000).length, 0);
  // 70 m em 60 s = 4,2 km/h: lento
  assert.equal(retencoesMedidas(engarrafamento(70), T0 + 121_000).length, 1);
  // só 2 leituras (1 intervalo lento) não bastam
  const m = novaMemoriaDeMovimento();
  const bus = [0, 1, 2].map((k) => ({ linha: ["100", "200", "300"][k], ordem: `B${k}`, lat: -22.9 + (k * 8) / MLAT, lon: -43.2 }));
  registrarMovimentos(m, retrato(T0, bus));
  registrarMovimentos(m, retrato(T0 + 60_000, bus));
  assert.equal(retencoesMedidas(m, T0 + 61_000).length, 0, "1 intervalo lento só");
  registrarMovimentos(m, retrato(T0 + 120_000, bus));
  assert.equal(retencoesMedidas(m, T0 + 121_000).length, 1, "2 intervalos seguidos: 3 ônibus de 3 linhas");
  // um intervalo rápido no meio zera a contagem
  registrarMovimentos(m, retrato(T0 + 180_000, bus.map((b) => ({ ...b, lat: b.lat + 300 / MLAT }))));
  assert.equal(retencoesMedidas(m, T0 + 181_000).length, 0, "voltou a andar");
});

test("radar: mínimos novos (3 ônibus de 2 linhas) e pontas de 200 m", () => {
  assert.equal(MIN_VEICULOS_RETIDOS, 3);
  assert.equal(MIN_LINHAS_RETIDAS, 2);
  assert.equal(PONTA_DO_TRACADO_M, 200);
});

test("radar: só vale par de leituras diferentes do GPS, de 20 s a 180 s; retrato repetido não cria par", () => {
  const bus = [{ linha: "100", ordem: "A1", lat: -22.9, lon: -43.2 }];
  const m = novaMemoriaDeMovimento();
  registrarMovimentos(m, retrato(T0, bus));
  registrarMovimentos(m, retrato(T0 + 30_000, bus.map((b) => ({ ...b, idade: 35 })))); // mesmo sinal do GPS (T0 - 5 s): repetido
  assert.equal([...m.values()][0].par, null);
  registrarMovimentos(m, retrato(T0 + 10_000, bus)); // só 10 s depois: curto demais
  assert.equal([...m.values()][0].par, null);
  registrarMovimentos(m, retrato(T0 + 60_000, bus));
  assert.ok([...m.values()][0].par.dt >= INTERVALO_MIN_S);
  assert.ok(Number.isFinite([...m.values()][0].par.kmh));
  registrarMovimentos(m, retrato(T0 + 60_000 + (INTERVALO_MAX_S + 30) * 1000, bus)); // longo demais
  assert.equal([...m.values()][0].par, null);
});

test("radar: veículo sem código ou sem viagem (sentido) fica fora; quem some do retrato sai da memória", () => {
  const m = novaMemoriaDeMovimento();
  registrarMovimentos(m, { gerado_em: new Date(T0).toISOString(), linhas: ["100"], modos: ["onibus"], v: [[0, 0, -22.9, -43.2, 0, 5, ""], [0, 1, -22.9, -43.2, 0, 5, "B1"]] });
  assert.equal(m.size, 1, "sem ordem não entra");
  registrarMovimentos(m, retrato(T0 + 60_000, [{ linha: "100", ordem: "B2", lat: -22.9, lon: -43.2 }]));
  assert.equal([...m.keys()].some((k) => k.includes("B1")), false, "B1 saiu do retrato");
  // sentido fora de 0/1: garagem ou deslocamento vazio
  const g = engarrafamento(0);
  for (const v of g.values()) v.sentido = null;
  assert.equal(retencoesMedidas(g, T0 + 121_000).length, 0);
});

test("radar: pouca gente parada, poucas linhas ou rua cheia de ônibus andando não são retenção", () => {
  const base = { lat: -22.9, lon: -43.2 };
  const montar = (parados, linhasDosParados, andando) => {
    const bus = [];
    for (let k = 0; k < parados + andando; k++) bus.push({ linha: k < parados ? linhasDosParados[k % linhasDosParados.length] : `X${k}`, ordem: `V${k}`, lat: base.lat + (k * 6) / MLAT, lon: base.lon });
    const m = novaMemoriaDeMovimento();
    registrarMovimentos(m, retrato(T0, bus));
    registrarMovimentos(m, retrato(T0 + 60_000, bus.map((b, k) => ({ ...b, lat: b.lat + (k < parados ? 3 : 100) / MLAT }))));
    registrarMovimentos(m, retrato(T0 + 120_000, bus.map((b, k) => ({ ...b, lat: b.lat + (k < parados ? 6 : 200) / MLAT }))));
    return retencoesMedidas(m, T0 + 121_000);
  };
  assert.equal(montar(2, ["1", "2"], 0).length, 0, "só 2 ônibus retidos");
  assert.equal(montar(3, ["1", "2", "3"], 0).length, 1, "3 ônibus de 3 linhas bastam");
  assert.equal(montar(6, ["1"], 0).length, 0, "só 1 linha");
  assert.equal(montar(5, ["1", "2", "3"], 6).length, 0, "retidos são menos de 60% dos medidos");
  assert.equal(montar(6, ["1", "2", "3"], 2).length, 1, "6 de 8 (75%) é retenção");
});

test("radar: leitura velha (mais de 120 s) não conta como agora", () => {
  assert.equal(retencoesMedidas(engarrafamento(5), T0 + 120_000 + 130_000).length, 0);
  assert.equal(retencoesMedidas(engarrafamento(5), T0 + 120_000 + 100_000).length, 1);
});

test("radar: ônibus que parou de mandar hora nova do GPS (3 retratos iguais) sai da retenção", () => {
  const base = { lat: -22.9, lon: -43.2 };
  const bus = [];
  for (let k = 0; k < 6; k++) bus.push({ linha: ["100", "200", "300"][k % 3], ordem: `A${k}`, lat: base.lat + (k * 8) / MLAT, lon: base.lon, idade: 0 });
  const m = novaMemoriaDeMovimento();
  for (const dt of [0, 60_000, 120_000]) registrarMovimentos(m, retrato(T0 + dt, bus));
  assert.equal(retencoesMedidas(m, T0 + 121_000).length, 1);
  // a hora do GPS fica em T0 + 120 s (a idade cresce junto com o relógio): 1 e 2 retratos repetidos ainda valem, o 3º derruba
  const parado = (extra) => retrato(T0 + 120_000 + extra, bus.map((b) => ({ ...b, idade: extra / 1000 })));
  registrarMovimentos(m, parado(30_000));
  registrarMovimentos(m, parado(60_000));
  assert.equal(retencoesMedidas(m, T0 + 181_000).length, 1, "2 retratos sem hora nova: ainda vale");
  registrarMovimentos(m, parado(90_000));
  assert.equal(retencoesMedidas(m, T0 + 211_000).length, 0, "3 retratos sem hora nova: sem sinal, fora da conta");
});

test("radar: retratos a cada 12 s com a mesma hora do GPS não derrubam a medida antes de 90 s sem hora nova", () => {
  const bus = [];
  for (let k = 0; k < 6; k++) bus.push({ linha: ["100", "200", "300"][k % 3], ordem: `A${k}`, lat: -22.9 + (k * 8) / MLAT, lon: -43.2, idade: 0 });
  const m = novaMemoriaDeMovimento();
  for (const dt of [0, 60_000, 120_000]) registrarMovimentos(m, retrato(T0 + dt, bus));
  const parado = (extra) => retrato(T0 + 120_000 + extra, bus.map((b) => ({ ...b, idade: extra / 1000 })));
  for (let s = 12; s <= 84; s += 12) registrarMovimentos(m, parado(s * 1000)); // 7 retratos repetidos, 84 s
  assert.equal(retencoesMedidas(m, T0 + 120_000 + 85_000).length, 1, "84 s sem hora nova ainda vale, mesmo com 7 retratos iguais");
  registrarMovimentos(m, parado(96_000));
  assert.equal(retencoesMedidas(m, T0 + 120_000 + 97_000).length, 0, "passou de 90 s: sem sinal");
});

test("radar: com exigirTracado, ônibus sem traçado conhecido não prova que está fora do terminal e não conta", () => {
  assert.equal(retencoesMedidas(engarrafamento(5), T0 + 121_000, { exigirTracado: true, tracadoDe: () => null }).length, 0);
});

test("radar: marcarRadar destaca as linhas críticas e esmaece as outras; desligado não mexe em nada", () => {
  const f = (linha) => ({ type: "Feature", geometry: { type: "Point", coordinates: [-43.2, -22.9] }, properties: { linha } });
  const radar = { ligado: true, codigos: new Set(["100"]), retencoes: [{ lat: -22.9, lon: -43.2, veiculos: 5 }] };
  const marcadas = marcarRadar([f("100"), f("200")], radar);
  assert.equal(marcadas[0].properties.crit, 1);
  assert.equal(marcadas[1].properties.esm, 1);
  const lista = [f("100")];
  assert.equal(marcarRadar(lista, { ligado: false, codigos: new Set() }), lista);
});

test("radar: ordem das críticas: sem sinal, depois vão maior, depois frota; empate pelo código", () => {
  const c = (linha, tipo, gravidade, veiculos = 1) => ({ linha, principal: { tipo }, gravidade, veiculos });
  const ordem = ordenarCriticas([c("B", "frota", 0.9), c("A", "vao", 0.6), c("C", "sem_sinal", 1), c("D", "vao", 0.8), c("E", "vao", 0.8)]).map((x) => x.linha);
  assert.deepEqual(ordem, ["C", "D", "E", "A", "B"]);
  assert.deepEqual([...codigosCriticos([c("A", "vao", 1)])], ["A"]);
});

// --- ônibus 3D ----------------------------------------------------------------------------------------
test("3D: três blocos por ônibus (corpo, frente, teto) com altura, base e cor", () => {
  const blocos = blocosDoOnibus({ lon: -43.2, lat: -22.9, rumo: 90, cor: "#d4351c" });
  assert.deepEqual(blocos.map((b) => b.properties.parte), ["corpo", "frente", "teto"]);
  assert.equal(blocos[0].properties.c, "#d4351c", "a carroceria usa a cor da linha");
  for (const b of blocos) {
    assert.ok(b.properties.h > b.properties.b, "topo acima da base");
    const anel = b.geometry.coordinates[0];
    assert.deepEqual(anel[0], anel.at(-1), "anel fechado");
  }
  assert.ok(blocos[2].properties.b >= blocos[0].properties.h, "o teto fica por cima do corpo");
});

test("3D: o corpo aponta para o rumo (mais comprido no sentido do rumo)", () => {
  const extensao = (rumo) => {
    const anel = blocosDoOnibus({ lon: -43.2, lat: -22.9, rumo })[0].geometry.coordinates[0];
    const lons = anel.map((p) => p[0]);
    const lats = anel.map((p) => p[1]);
    return { leste: (Math.max(...lons) - Math.min(...lons)) * 102600, norte: (Math.max(...lats) - Math.min(...lats)) * 110540 };
  };
  const paraLeste = extensao(90);
  const paraNorte = extensao(0);
  assert.ok(paraLeste.leste > paraLeste.norte * 2, "rumo 90: comprido de leste a oeste");
  assert.ok(paraNorte.norte > paraNorte.leste * 2, "rumo 0: comprido de norte a sul");
});

test("3D: abaixo do zoom mínimo não gera blocos; esmaecido vira translúcido; cor quase branca escurece", () => {
  const pontos = [{ type: "Feature", geometry: { type: "Point", coordinates: [-43.2, -22.9] }, properties: { rumo: 45, modo: "onibus", cor: "#ffffff", esm: 1 } }];
  assert.equal(onibus3dGeoJson(pontos, { zoom: ZOOM_3D_DADOS - 0.1 }).features.length, 0);
  const dentro = onibus3dGeoJson(pontos, { zoom: 16 });
  assert.equal(dentro.features.length, 3);
  assert.equal(dentro.features[0].properties.o, 0.3);
  assert.notEqual(corDaCarroceria("#ffffff"), "#ffffff");
  assert.equal(corDaCarroceria("#1b6fd0"), "#1b6fd0");
  assert.ok(escalaPorZoom(14.5) > escalaPorZoom(17) && escalaPorZoom(17) === 1.5);
  // agrupamentos (point_count) nunca viram ônibus
  assert.equal(onibus3dGeoJson([{ ...pontos[0], properties: { point_count: 5 } }], { zoom: 16 }).features.length, 0);
});

test("3D (pente-fino 18/12/2026): os blocos ficam prontos antes de a camada aparecer e cada um leva a chave do ônibus", () => {
  // A camada bus3d aparece no zoom ZOOM_3D_MINIMO − 0,2; os dados já existem desde ZOOM_3D_DADOS (sem instante vazio ao aproximar).
  assert.ok(ZOOM_3D_DADOS < ZOOM_3D_MINIMO - 0.2);
  const p = (ordem, lon) => ({ type: "Feature", geometry: { type: "Point", coordinates: [lon, -22.9] }, properties: { linha: "232", ordem, rumo: 0, modo: "onibus", cor: "#1b6fd0" } });
  const g = onibus3dGeoJson([p("A1", -43.2), p("B2", -43.201)], { zoom: ZOOM_3D_MINIMO - 0.2 });
  assert.equal(g.features.length, 6);
  assert.deepEqual([...new Set(g.features.map((f) => f.properties.k))], ["232|A1", "232|B2"]);
  // mesmas posições de entrada => mesmos blocos (o compositor pode reescrever sem o bloco "andar")
  assert.deepEqual(onibus3dGeoJson([p("A1", -43.2)], { zoom: 15 }), onibus3dGeoJson([p("A1", -43.2)], { zoom: 15 }));
});

// --- boas-vindas ---------------------------------------------------------------------------------------
test("boas-vindas: aparecem na primeira visita, e só nela; sem armazenamento não incomodam", () => {
  const dados = new Map();
  const armazem = { getItem: (k) => dados.get(k) ?? null, setItem: (k, v) => dados.set(k, v) };
  assert.equal(precisaDeBoasVindas(armazem), true);
  marcarBoasVindasVistas(armazem);
  assert.equal(dados.get(CHAVE_BOAS_VINDAS), "1");
  assert.equal(precisaDeBoasVindas(armazem), false);
  const quebrado = { getItem: () => { throw new Error("bloqueado"); }, setItem: () => { throw new Error("bloqueado"); } };
  assert.equal(precisaDeBoasVindas(quebrado), false);
  assert.doesNotThrow(() => marcarBoasVindasVistas(quebrado));
});

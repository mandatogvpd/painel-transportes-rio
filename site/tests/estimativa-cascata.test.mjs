// Pente-fino de 18/12/2026: cascata de velocidade do "a X min daqui (estimativa)" (lib/mapa-estimativa.js).
// 1) GTFS da faixa de agora; 2) GTFS da faixa mais próxima do mesmo tipo de dia; 3) GPS (leitura anterior do mesmo ônibus,
// ao longo do traçado); 4) velocidade típica da cidade (mediana das faixas do GTFS). Sem nenhuma, não há número.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  FONTES_DA_VELOCIDADE, IDADE_MAXIMA_S, MINUTOS_MAXIMOS, carregarVelocidadeTipica, definirVelocidadeTipica, escolherVelocidade, estimarChegada,
  textoMinutos, velocidadeDoDia, velocidadeMedida, velocidadesMedidas,
} from "../src/lib/mapa-estimativa.js";
import { prepararTracado } from "../src/lib/mapa-pontos.js";
import { medianaVelocidade, velocidadesProgramadas } from "../src/lib/velocidade-tipica.js";

const rio = (iso) => Date.parse(`${iso}-03:00`);
const UTIL = "2026-12-18"; // sexta
const SABADO = "2026-12-19";
// dia útil, sentido 0: das 6h às 9h em 55 min; das 17h às 20h em 66 min. Sentido 1 sem faixa.
const previsto = { u: [[0, 360, 540, 300, 55], [0, 1020, 1200, 300, 66]] };
const KM = 16_500;

test("limites revistos: sinal até 300 s (a janela do /api/vivo), espera até 60 min, quatro fontes na ordem", () => {
  assert.equal(IDADE_MAXIMA_S, 300);
  assert.equal(MINUTOS_MAXIMOS, 60);
  assert.deepEqual(FONTES_DA_VELOCIDADE, ["gtfs-agora", "gtfs-dia", "gps", "tipica"]);
});

test("fonte 2: faixa do GTFS mais próxima de agora, no mesmo tipo de dia", () => {
  const v = (h) => velocidadeDoDia(previsto, 0, KM, rio(`${UTIL}T${h}`));
  assert.equal(v("03:00:00"), KM / (55 * 60), "madrugada: a primeira faixa (6h)");
  assert.equal(v("23:30:00"), KM / (66 * 60), "noite: a última faixa (fim às 20h)");
  assert.equal(v("12:00:00"), KM / (55 * 60), "meio-dia: 3 h da faixa da manhã, 5 h da da tarde");
  assert.equal(v("01:00:00"), KM / (55 * 60), "1h: a faixa das 6h (5 h) ganha da das 20h (5 h) pela ordem; as duas valem");
  assert.equal(velocidadeDoDia(previsto, 0, KM, rio(`${SABADO}T10:00:00`)), null, "sábado sem faixa: não usa a do dia útil");
  assert.equal(velocidadeDoDia(previsto, 1, KM, rio(`${UTIL}T10:00:00`)), null, "sentido sem faixa");
  assert.equal(velocidadeDoDia(previsto, 0, 500, rio(`${UTIL}T10:00:00`)), null, "0,5 km em 55 min não é plausível");
});

// Traçado reto de oeste para leste, ~10 km na latitude -22.9.
const coords = Array.from({ length: 11 }, (_, k) => [-43.3 + k * 0.00975, -22.9]);
const tracado = prepararTracado(coords);
const lonEm = (m) => -43.3 + (m / 1000) * 0.00975;

test("fonte 3: GPS ao longo do traçado, com 20 s ou mais entre as leituras e só para a frente", () => {
  const atual = { lat: -22.9, lon: lonEm(2600), idade: 10 };
  const anterior = { lat: -22.9, lon: lonEm(2000), idade: 70 }; // 600 m em 60 s = 10 m/s = 36 km/h
  const v = velocidadeMedida(tracado, atual, anterior);
  assert.ok(Math.abs(v - 10) < 0.3, `~10 m/s (veio ${v})`);
  assert.equal(velocidadeMedida(tracado, atual, { ...anterior, idade: 25 }), null, "15 s entre leituras: curto demais");
  assert.equal(velocidadeMedida(tracado, anterior, { ...atual, idade: 90 }), null, "andou para trás no traçado");
  assert.equal(velocidadeMedida(tracado, atual, { lat: -22.9, lon: lonEm(2590), idade: 70 }), null, "10 m em 60 s: parado, não plausível");
  const vivo = { v: [[0, 0, -22.9, lonEm(2600), 90, 10, "A"], [0, 0, -22.9, lonEm(5000), 90, 10, "B"]], ant: [[0, -22.9, lonEm(2000), 70]] };
  const medidas = velocidadesMedidas(vivo, [0, 1], tracado);
  assert.deepEqual([...medidas.keys()], [0], "só quem tem leitura anterior");
  assert.equal(velocidadesMedidas({ v: vivo.v }, [0, 1], tracado).size, 0, "sem 'ant' (coletor-vivo desligado), nada medido");
});

test("cascata: cada fonte só entra quando a de cima falta, e a típica é a última", () => {
  definirVelocidadeTipica(null);
  const base = { previsto, sentido: 0, comprimentoM: KM };
  assert.equal(escolherVelocidade({ ...base, agoraMs: rio(`${UTIL}T07:00:00`) }).fonte, "gtfs-agora");
  assert.equal(escolherVelocidade({ ...base, agoraMs: rio(`${UTIL}T23:00:00`) }).fonte, "gtfs-dia");
  const sab = rio(`${SABADO}T10:00:00`);
  assert.deepEqual(escolherVelocidade({ ...base, agoraMs: sab, velocidadeMedidaMs: 6 }), { v: 6, fonte: "gps" });
  assert.equal(escolherVelocidade({ ...base, agoraMs: sab, velocidadeMedidaMs: 30 }), null, "GPS de 108 km/h não vale; sem típica, nada");
  definirVelocidadeTipica(22.4 / 3.6);
  assert.equal(escolherVelocidade({ ...base, agoraMs: sab }).fonte, "tipica");
  definirVelocidadeTipica(100);
  assert.equal(escolherVelocidade({ ...base, agoraMs: sab }), null, "típica fora de 8–45 km/h é recusada");
  definirVelocidadeTipica(null);
});

test("estimarChegada: diz a fonte e, sem número, o motivo; o texto continua 'estimativa'", () => {
  definirVelocidadeTipica(null);
  const op = { previsto, sentido: 0, tracado: { total: KM } };
  const manha = rio(`${UTIL}T07:00:00`); // 16,5 km em 55 min = 5 m/s
  assert.deepEqual(estimarChegada({ metros: 3000, idade: 0 }, { ...op, agoraMs: manha }), { min: 10, fonte: "gtfs-agora", motivo: null });
  assert.deepEqual(estimarChegada({ metros: 3000, idade: 301 }, { ...op, agoraMs: manha }), { min: null, fonte: "gtfs-agora", motivo: "sinal velho" });
  assert.equal(estimarChegada({ metros: 3000, idade: 290 }, { ...op, agoraMs: manha }).min, 6, "sinal de 290 s ainda vale (antes: só até 180 s)");
  assert.equal(estimarChegada({ metros: 5 * 60 * 55, idade: 0 }, { ...op, agoraMs: manha }).min, 55, "55 min ainda aparece (antes: só até 45)");
  assert.equal(estimarChegada({ metros: 5 * 60 * 61, idade: 0 }, { ...op, agoraMs: manha }).motivo, "espera longa");
  assert.equal(estimarChegada({ metros: 3000, idade: 0 }, { ...op, agoraMs: rio(`${SABADO}T10:00:00`) }).motivo, "sem velocidade");
  assert.equal(estimarChegada({ metros: 3000, idade: 0, velocidadeMs: 5 }, { ...op, agoraMs: rio(`${SABADO}T10:00:00`) }).fonte, "gps");
  assert.equal(textoMinutos(55), "a 55 min daqui (estimativa)");
});

test("velocidade típica: mediana das faixas plausíveis do GTFS; o arquivo é lido uma vez e falha em silêncio", async () => {
  // traçado de ~10 km e faixas de 30 min (20 km/h), 60 min (10 km/h) e 5 min (120 km/h, fora)
  const tracadoCodificado = (() => {
    let [plat, plon] = [0, 0];
    let saida = "";
    const num = (v) => {
      let x = v < 0 ? ~(v << 1) : v << 1;
      let s = "";
      while (x >= 0x20) {
        s += String.fromCharCode((0x20 | (x & 0x1f)) + 63);
        x >>= 5;
      }
      return s + String.fromCharCode(x + 63);
    };
    for (const [lon, lat] of coords) {
      const [a, b] = [Math.round(lat * 1e5), Math.round(lon * 1e5)];
      saida += num(a - plat) + num(b - plon);
      [plat, plon] = [a, b];
    }
    return saida;
  })();
  const linha = { sentidos: [{ id: 0, tracado: tracadoCodificado }], previsto: { u: [[0, 360, 420, 600, 30], [0, 420, 480, 600, 60], [0, 480, 540, 600, 5]] } };
  const vs = velocidadesProgramadas(linha);
  assert.equal(vs.length, 2, "a de 120 km/h fica de fora");
  assert.ok(Math.abs(medianaVelocidade([10, 20, 30]) - 20) < 1e-9);
  let pedidos = 0;
  const buscar = async () => {
    pedidos++;
    return { ok: true, json: async () => ({ mediana_kmh: 22.4 }) };
  };
  await carregarVelocidadeTipica(buscar);
  await carregarVelocidadeTipica(buscar);
  assert.equal(pedidos, 1);
  assert.equal(escolherVelocidade({ previsto: null, sentido: 0, comprimentoM: KM, agoraMs: Date.now() }).fonte, "tipica");
  definirVelocidadeTipica(null);
});

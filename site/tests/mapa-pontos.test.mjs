// Testes do "Perto de mim" (src/lib/mapa-pontos.js). Rodar: npm --prefix site run testar
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  agruparPontosPorCelula,
  chegadasAoPonto,
  alternarFavorita,
  distanciaReta,
  ehNavegadorInterno,
  lerFavoritas,
  lerLugares,
  salvarLugar,
  textoErroLocalizacao,
  posicaoDoVeiculo,
  posicoesDosPontos,
  prepararTracado,
  textoDistancia,
  textoPontos,
} from "../src/lib/mapa-pontos.js";

// Traçado reto de oeste para leste (~1,1 km por 0,01 grau de longitude perto do Rio).
const LAT = -22.9;
const tracadoReto = prepararTracado([
  [-43.3, LAT],
  [-43.29, LAT],
  [-43.28, LAT],
]);
const pontosNaReta = [-43.298, -43.294, -43.29, -43.286, -43.282].map((lon, i) => ({ id: `p${i}`, lat: LAT, lon }));

test("agruparPontosPorCelula junta linhas num ponto e separa por célula", () => {
  const arquivos = [
    {
      codigo: "100",
      sentidos: [{ id: 0, pontos: ["a", "b"] }],
      pontos: [
        { id: "a", nome: "A", lat: -22.9, lon: -43.2 },
        { id: "b", nome: "B", lat: -22.95, lon: -43.3 },
      ],
    },
    {
      codigo: "200",
      sentidos: [{ id: 1, pontos: ["a"] }],
      pontos: [{ id: "a", nome: "A", lat: -22.9, lon: -43.2 }],
    },
  ];
  const mapa = agruparPontosPorCelula(arquivos, (lat) => (lat > -22.92 ? "norte" : "sul"));
  assert.deepEqual([...mapa.keys()].sort(), ["norte", "sul"]);
  const norte = mapa.get("norte");
  assert.deepEqual(norte.linhas, ["100", "200"]);
  assert.deepEqual(norte.pontos[0], ["a", "A", -22.9, -43.2, [[0, 0, 1], [1, 1, 1]]]);
  assert.ok(!("_i" in norte));
  assert.deepEqual(mapa.get("sul").pontos[0][4], [[0, 0, 2]]);
});

test("distanciaReta confere com 1 grau de latitude (~111 km)", () => {
  const d = distanciaReta(-23, -43, -22, -43);
  assert.ok(Math.abs(d - 111_195) < 300);
});

test("posicoesDosPontos cresce ao longo do traçado", () => {
  const a = posicoesDosPontos(tracadoReto, pontosNaReta);
  for (let i = 1; i < a.length; i++) assert.ok(a[i] > a[i - 1]);
  assert.ok(Math.abs(a[2] - 1.0 * 1025) < 60); // 0,01 grau ≈ 1.025 m neste paralelo
});

test("chegadasAoPonto conta pontos e metros do ônibus até o ponto, só os que ainda não passaram", () => {
  const along = posicoesDosPontos(tracadoReto, pontosNaReta);
  // ônibus perto do ponto 0 (antes dele) e ônibus já depois do ponto 3
  const veiculos = [
    { lat: LAT + 0.0001, lon: -43.299, idade: 35, ordem: "A1" },
    { lat: LAT, lon: -43.285, idade: 10, ordem: "A2" },
  ];
  const r = chegadasAoPonto({ tracado: tracadoReto, alongPontos: along, indiceAlvo: 3, veiculos });
  assert.equal(r.length, 1); // o A2 já passou do ponto 3
  assert.equal(r[0].ordem, "A1");
  assert.equal(r[0].pontosAteAqui, 4); // pontos 0,1,2,3
  assert.ok(Math.abs(r[0].metros - (along[3] - 102.5)) < 150);
  assert.equal(r[0].idade, 35);
});

test("veículo longe do traçado não entra nas chegadas", () => {
  const along = posicoesDosPontos(tracadoReto, pontosNaReta);
  const r = chegadasAoPonto({
    tracado: tracadoReto,
    alongPontos: along,
    indiceAlvo: 4,
    veiculos: [{ lat: LAT + 0.01, lon: -43.295, idade: 5, ordem: "X" }],
  });
  assert.deepEqual(r, []);
});

test("linha que passa duas vezes pela mesma rua: usa a passagem antes do ponto", () => {
  // vai de oeste a leste e volta pelo mesmo caminho (como numa linha circular com retorno)
  const t = prepararTracado([
    [-43.3, LAT],
    [-43.28, LAT],
    [-43.3, LAT + 0.00001],
  ]);
  const ida = posicaoDoVeiculo(t, LAT, -43.29, 500); // alvo na ida
  const volta = posicaoDoVeiculo(t, LAT, -43.29, 3500); // alvo na volta
  assert.ok(ida < 1500 && volta > 2000);
});

test("textos de distância e de pontos", () => {
  assert.equal(textoDistancia(347), "350 m");
  assert.equal(textoDistancia(4), "10 m");
  assert.equal(textoDistancia(1800), "1,8 km");
  assert.equal(textoPontos(4), "a 4 pontos daqui");
  assert.equal(textoPontos(1), "este é o próximo ponto dele");
});

test("navegador interno de aplicativo é reconhecido e o erro de GPS tem texto próprio", () => {
  assert.ok(ehNavegadorInterno("Mozilla/5.0 (iPhone) Instagram 300.0"));
  assert.ok(ehNavegadorInterno("... [FBAN/FBIOS;FBAV/400]"));
  assert.ok(!ehNavegadorInterno("Mozilla/5.0 Chrome/120 Safari/537"));
  assert.match(textoErroLocalizacao(1), /negada/);
  assert.match(textoErroLocalizacao(1, true), /dentro de um aplicativo/);
  assert.match(textoErroLocalizacao(undefined), /não informa/);
});

test("Casa, Trabalho e favoritas ficam só no localStorage, com validação", () => {
  const memoria = new Map();
  globalThis.localStorage = {
    getItem: (k) => memoria.get(k) ?? null,
    setItem: (k, v) => memoria.set(k, v),
  };
  try {
    assert.deepEqual(lerLugares(), { casa: null, trabalho: null });
    salvarLugar("casa", { lat: -22.912345678, lon: -43.2 });
    assert.deepEqual(lerLugares().casa, { lat: -22.9123, lon: -43.2 }); // sem precisão de metro
    salvarLugar("casa", null);
    assert.equal(lerLugares().casa, null);
    memoria.set("painel-mapa-lugares", JSON.stringify({ casa: { lat: "x", lon: 1 } }));
    assert.equal(lerLugares().casa, null); // dado corrompido é ignorado
    assert.deepEqual(alternarFavorita("636"), ["636"]);
    assert.deepEqual(alternarFavorita("249"), ["249", "636"]);
    assert.deepEqual(alternarFavorita("636"), ["249"]);
    memoria.set("painel-mapa-favoritas", "{lixo");
    assert.deepEqual(lerFavoritas(), []);
  } finally {
    delete globalThis.localStorage;
  }
});

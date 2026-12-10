// Índice bairro -> linhas (lib/mapa-bairros-indice.js), com dados fictícios.
import assert from "node:assert/strict";
import { test } from "node:test";

import { criarLocalizador, indexarLinhasPorBairro, pontoNoAnel } from "../src/lib/mapa-bairros-indice.js";

// Dois quadrados lado a lado: A (x 0..1) e B (x 1..2).
const A = { id: "1", nome: "Alfa", regiao: "Centro", poligonos: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]] };
const B = { id: "2", nome: "Beta", regiao: "Centro", poligonos: [[[1, 0], [2, 0], [2, 1], [1, 1], [1, 0]]] };

// Polilinha codificada de (lat 0.5, lon 0.5) -> (lat 0.5, lon 1.5), precisão 5 (lat, lon).
function codificar(pontos) {
  let saida = "";
  let al = 0;
  let ao = 0;
  for (const [lat, lon] of pontos) {
    const il = Math.round(lat * 1e5);
    const io = Math.round(lon * 1e5);
    for (const d of [il - al, io - ao]) {
      let v = d < 0 ? ~(d << 1) : d << 1;
      while (v >= 0x20) {
        saida += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
        v >>= 5;
      }
      saida += String.fromCharCode(v + 63);
    }
    al = il;
    ao = io;
  }
  return saida;
}

test("pontoNoAnel e localizador acham o bairro certo (e nenhum fora)", () => {
  assert.equal(pontoNoAnel(0.5, 0.5, A.poligonos[0]), true);
  assert.equal(pontoNoAnel(1.5, 0.5, A.poligonos[0]), false);
  const onde = criarLocalizador([A, B]);
  assert.equal(onde(0.5, 0.5), "1");
  assert.equal(onde(1.5, 0.5), "2");
  assert.equal(onde(5, 5), null);
});

test("indexarLinhasPorBairro: linhas pelo traçado e pelos pontos, pontos principais e estações", () => {
  const l1 = { codigo: "100", sentidos: [{ id: 0, tracado: codificar([[0.5, 0.5], [0.5, 0.9]]) }], pontos: [{ id: "p1", nome: "Ponto Um", lat: 0.5, lon: 0.5 }] };
  const l2 = { codigo: "20", sentidos: [{ id: 0, tracado: codificar([[0.5, 0.4], [0.5, 1.5]]) }], pontos: [{ id: "p1", nome: "Ponto Um", lat: 0.5, lon: 0.5 }, { id: "p2", nome: "Ponto Dois", lat: 0.5, lon: 1.5 }] };
  const r = indexarLinhasPorBairro({ bairros: [A, B], arquivosDeLinha: [l1, l2], estacoes: [{ nome: "Est", modo: "metro", lon: 1.5, lat: 0.5 }] });
  assert.deepEqual(r.bairros["1"].l, ["20", "100"]); // ordem numérica
  assert.deepEqual(r.bairros["2"].l, ["20"]);
  assert.deepEqual(r.bairros["1"].p[0], ["Ponto Um", 2, 0.5, 0.5]);
  assert.deepEqual(r.bairros["2"].e, [["Est", "metro"]]);
});

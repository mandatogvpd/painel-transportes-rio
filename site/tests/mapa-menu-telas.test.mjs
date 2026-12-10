// Textos e agrupamentos das telas Bairros e BRT do Menu (lib/mapa-menu-telas.js).
import assert from "node:assert/strict";
import { test } from "node:test";

import { agruparBairros, horaCurta, horarioDoDia, textoLinhas, trajetoComSeta } from "../src/lib/mapa-menu-telas.js";

test("horaCurta e horarioDoDia: madrugada do dia seguinte volta para 0h", () => {
  assert.equal(horaCurta(200), "3h20");
  assert.equal(horaCurta(1453), "0h13");
  assert.equal(horaCurta(1440), "0h");
  assert.equal(horarioDoDia({ u: [200, 1453], s: [1, 2] }), "dia útil das 3h20 às 0h13");
  assert.equal(horarioDoDia({ s: [1, 2] }), "");
  assert.equal(horarioDoDia(null), "");
});

test("trajetoComSeta troca só o primeiro ' - '", () => {
  assert.equal(trajetoComSeta("Santa Cruz - Terminal Alvorada"), "Santa Cruz ↔ Terminal Alvorada");
  assert.equal(trajetoComSeta("Bangu"), "Bangu");
});

test("agruparBairros: regiões e bairros em ordem alfabética, filtro sem acento", () => {
  const b = [
    { id: 1, nome: "Realengo", regiao: "Bangu" },
    { id: 2, nome: "Bangu", regiao: "Bangu" },
    { id: 3, nome: "Centro", regiao: "Centro" },
    { id: 4, nome: "Méier", regiao: "Méier" },
  ];
  const g = agruparBairros(b);
  assert.deepEqual(g.map((x) => x.regiao), ["Bangu", "Centro", "Méier"]);
  assert.deepEqual(g[0].itens.map((x) => x.nome), ["Bangu", "Realengo"]);
  assert.deepEqual(agruparBairros(b, "meier").map((x) => x.itens[0].nome), ["Méier"]);
  assert.deepEqual(agruparBairros(b, "zzz"), []);
});

test("textoLinhas pluraliza", () => {
  assert.equal(textoLinhas(1), "1 linha");
  assert.equal(textoLinhas(79), "79 linhas");
});

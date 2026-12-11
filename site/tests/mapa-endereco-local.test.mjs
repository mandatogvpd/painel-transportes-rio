import test from "node:test";
import assert from "node:assert/strict";
import { agruparLogradouros, carregarLogradouros, indexarLogradouros, normalizarTermo, sugerirDestinos, sugerirLogradouros } from "../src/lib/mapa-endereco-local.js";
import { sugestoesLocais } from "../src/lib/mapa-endereco.js";

test("normaliza termo: minúsculas, sem acento, espaços colapsados", () => {
  assert.equal(normalizarTermo("  Praça   MAUÁ "), "praca maua");
});

test("índice de logradouros: junta pontos próximos, descarta nome genérico (muitos lugares) e o que está fora do Rio", () => {
  const { versao, itens } = agruparLogradouros([
    ["Conde de Bonfim", -22.9248, -43.2337],
    ["Conde de Bonfim", -22.9251, -43.2339], // mesmo lugar (poucas dezenas de metros)
    ["Santo Antônio", -22.9, -43.2],
    ["Santo Antônio", -22.95, -43.4],
    ["Santo Antônio", -22.8, -43.3], // 3 lugares distantes: ambíguo, sai
    ["Rua Niterói", -22.88, -43.0], // fora da caixa do Rio
    ["ab", -22.9, -43.2], // nome curto demais
    ["Rua Sem Número", "x", -43.2],
  ]);
  assert.equal(versao, 1);
  assert.deepEqual(itens, [["Conde de Bonfim", -22.9248, -43.2337]]);
});

test("índice de logradouros: dois lugares distantes do mesmo nome ficam (até 2)", () => {
  const { itens } = agruparLogradouros([["Rua Alfa", -22.9, -43.2], ["Rua Alfa", -22.95, -43.4]]);
  assert.equal(itens.length, 2);
});

test("indexar tolera JSON ausente ou torto", () => {
  assert.deepEqual(indexarLogradouros(null), []);
  assert.deepEqual(indexarLogradouros({ itens: [["", 1, 2], ["Rua B", "x", 2], ["Rua Édson", -22.9, -43.2]] }).map((x) => x.chave), ["rua edson"]);
});

test("carrega o índice uma vez só por sessão e nunca lança (404 ou rede caída viram lista vazia)", async () => {
  let chamadas = 0;
  const estado = { promessa: null };
  const ok = async () => (chamadas++, { ok: true, json: async () => ({ versao: 1, itens: [["Rua Ômega", -22.9, -43.2]] }) });
  const [a, b] = await Promise.all([carregarLogradouros(ok, estado), carregarLogradouros(ok, estado)]);
  assert.equal(chamadas, 1);
  assert.equal(a, b);
  assert.equal(a[0].chave, "rua omega");
  assert.deepEqual(await carregarLogradouros(async () => ({ ok: false }), { promessa: null }), []);
  assert.deepEqual(await carregarLogradouros(async () => { throw new Error("offline"); }, { promessa: null }), []);
});

test("sugestões de lugares conhecidos e ruas: começo do nome primeiro, limite respeitado", () => {
  const destinos = [{ nome: "Aeroporto do Galeão", lat: -22.81, lon: -43.25 }, { nome: "Galeria Tal", lat: -22.9, lon: -43.2 }, { nome: "Praça do Galeão", lat: -22.8, lon: -43.2 }];
  assert.deepEqual(sugerirDestinos("gal", destinos).map((x) => x.nome), ["Galeria Tal", "Aeroporto do Galeão", "Praça do Galeão"]);
  assert.deepEqual(sugerirDestinos("g", destinos), [], "1 letra não sugere");
  const indice = indexarLogradouros({ itens: [["Rua das Flores", -22.9, -43.2], ["Flores do Campo", -22.91, -43.21]] });
  assert.deepEqual(sugerirLogradouros("flor", indice, 1).map((x) => x.nome), ["Flores do Campo"]);
});

test("desempenho: filtrar um índice do tamanho do real (~5 mil nomes) leva bem menos de 50 ms", () => {
  const itens = Array.from({ length: 6000 }, (_, i) => [`Rua Número ${i} Fulano de Tal`, -22.9 - (i % 100) / 1000, -43.2 - (i % 90) / 1000]);
  const indice = indexarLogradouros({ itens });
  const bairros = Array.from({ length: 160 }, (_, i) => ({ nome: `Bairro ${i}`, centro: [-43.2, -22.9] }));
  const estacoes = Array.from({ length: 300 }, (_, i) => ({ nome: `Estação ${i}`, modo: "trem", centro: [-43.2, -22.9] }));
  sugestoesLocais("rua", { bairros, estacoes, logradouros: indice }); // aquece
  const t0 = performance.now();
  for (let k = 0; k < 10; k++) sugestoesLocais("rua número 59", { bairros, estacoes, logradouros: indice });
  assert.ok((performance.now() - t0) / 10 < 50, "cada digitação responde em menos de 50 ms");
});

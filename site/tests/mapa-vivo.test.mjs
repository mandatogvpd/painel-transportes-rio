// Testes das peças puras do mapa ao vivo (src/lib/mapa-vivo.js).
// Rodar: npm --prefix site run testar
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  contarDaLinha,
  decodificarPolilinha,
  avisoDoFeed,
  lerEstadoDoEndereco,
  limitesDe,
  montarBusca,
  pontosGeoJson,
  textoIdade,
  tracadosGeoJson,
  veiculosGeoJson,
} from "../src/lib/mapa-vivo.js";

// Exemplo público do formato (o mesmo usado no teste do robô, em pipeline/tests/test_mapa.py).
const EXEMPLO = "_p~iF~ps|U_ulLnnqC_mqNvxq`@";

const VIVO = {
  linhas: ["636", "006"],
  v: [
    [0, 0, -22.9, -43.2, 90, 20],
    [0, 1, -22.8, -43.1, 180, 200],
    [0, -1, -22.7, -43.0, 0, 10],
    [1, 0, -22.6, -42.9, 45, 30],
  ],
};

test("decodificarPolilinha lê o exemplo público do formato (em [lon, lat])", () => {
  assert.deepEqual(decodificarPolilinha(EXEMPLO), [
    [-120.2, 38.5],
    [-120.95, 40.7],
    [-126.453, 43.252],
  ]);
  assert.deepEqual(decodificarPolilinha(""), []);
});

test("limitesDe devolve a caixa dos pontos", () => {
  assert.deepEqual(
    limitesDe([
      [-43.2, -22.9],
      [-43.1, -22.95],
      [-43.3, -22.8],
    ]),
    [
      [-43.3, -22.95],
      [-43.1, -22.8],
    ],
  );
  assert.equal(limitesDe([]), null);
});

test("veiculosGeoJson filtra por linha e sentido e soma o atraso à idade", () => {
  assert.equal(veiculosGeoJson(VIVO).features.length, 4);
  const linha = veiculosGeoJson(VIVO, { linha: "636" });
  assert.equal(linha.features.length, 3);
  const ida = veiculosGeoJson(VIVO, { linha: "636", sentido: 0, deslocamentoS: 15 });
  assert.equal(ida.features.length, 1);
  assert.deepEqual(ida.features[0].geometry.coordinates, [-43.2, -22.9]); // [lon, lat]
  assert.equal(ida.features[0].properties.idade, 35);
  assert.equal(veiculosGeoJson(VIVO, { linha: "999" }).features.length, 0);
  assert.equal(veiculosGeoJson(null).features.length, 0);
});

test("contarDaLinha separa ida, volta e sem sentido", () => {
  assert.deepEqual(contarDaLinha(VIVO, "636"), { 0: 1, 1: 1, sem: 1, total: 3 });
  assert.deepEqual(contarDaLinha(VIVO, "006"), { 0: 1, 1: 0, sem: 0, total: 1 });
  assert.deepEqual(contarDaLinha(VIVO, "999"), { 0: 0, 1: 0, sem: 0, total: 0 });
});

const LINHA = {
  sentidos: [
    { id: 0, destino: "Beta", tracado: EXEMPLO, pontos: ["p1", "p2"] },
    { id: 1, destino: "Alfa", tracado: EXEMPLO, pontos: ["p2", "p3"] },
  ],
  pontos: [
    { id: "p1", nome: "Um", lat: -22.9, lon: -43.2 },
    { id: "p2", nome: "Dois", lat: -22.8, lon: -43.1 },
    { id: "p3", nome: "Três", lat: -22.7, lon: -43.0 },
  ],
};

test("tracadosGeoJson marca o sentido escolhido", () => {
  const todos = tracadosGeoJson(LINHA);
  assert.deepEqual(
    todos.features.map((f) => f.properties.selecionado),
    [1, 1],
  );
  const so1 = tracadosGeoJson(LINHA, 1);
  assert.deepEqual(
    so1.features.map((f) => f.properties.selecionado),
    [0, 1],
  );
  assert.equal(so1.features[1].properties.destino, "Alfa");
});

test("pontosGeoJson não repete o ponto e respeita o sentido", () => {
  assert.deepEqual(
    pontosGeoJson(LINHA).features.map((f) => f.properties.id),
    ["p1", "p2", "p3"],
  );
  assert.deepEqual(
    pontosGeoJson(LINHA, 1).features.map((f) => f.properties.id),
    ["p2", "p3"],
  );
  assert.equal(pontosGeoJson(LINHA).features[0].properties.ordem, 1);
});

test("estado do endereço: aceita linha e sentido válidos e ignora o resto", () => {
  assert.deepEqual(lerEstadoDoEndereco("?linha=636&sentido=1"), { linha: "636", sentido: 1, ponto: null });
  assert.deepEqual(lerEstadoDoEndereco("?linha=VLT-Linha%201"), { linha: "VLT-Linha 1", sentido: null, ponto: null });
  assert.deepEqual(lerEstadoDoEndereco("?linha=../../x&sentido=7"), { linha: null, sentido: null, ponto: null });
  assert.deepEqual(lerEstadoDoEndereco(""), { linha: null, sentido: null, ponto: null });
});

test("montarBusca devolve o endereço que lerEstadoDoEndereco entende", () => {
  assert.equal(montarBusca({ linha: null, sentido: null }), "");
  assert.equal(montarBusca({ linha: "636", sentido: null }), "?linha=636");
  const busca = montarBusca({ linha: "VLT-Linha 1", sentido: 0, ponto: null });
  assert.deepEqual(lerEstadoDoEndereco(busca), { linha: "VLT-Linha 1", sentido: 0, ponto: null });
});

test("textoIdade", () => {
  assert.equal(textoIdade(35.4), "35 s");
  assert.equal(textoIdade(120), "2 min");
  assert.equal(textoIdade(-5), "0 s");
});

test("o endereço guarda e lê o ponto com a célula H3", () => {
  const e = lerEstadoDoEndereco("?ponto=4122O00302C0&cel=88a8a02101fffff");
  assert.deepEqual(e.ponto, { id: "4122O00302C0", cel: "88a8a02101fffff" });
  assert.equal(lerEstadoDoEndereco("?ponto=x").ponto, null); // sem célula
  assert.equal(lerEstadoDoEndereco("?ponto=../x&cel=88a8a02101fffff").ponto, null);
  assert.equal(montarBusca({ ponto: e.ponto }), "?ponto=4122O00302C0&cel=88a8a02101fffff");
  assert.equal(montarBusca({ linha: "636", sentido: null, ponto: e.ponto }), "?linha=636"); // linha vence
});

test("avisoDoFeed: em dia não avisa; oscilação, atraso e feed parado avisam com texto", () => {
  const agora = Date.parse("2026-12-08T20:10:00Z");
  const base = { gerado_em: "2026-12-08T20:09:40Z", feeds: { onibus: { dado_em: "2026-12-08T20:09:30Z" } }, feeds_fora_do_ar: [] };
  assert.equal(avisoDoFeed(base, agora), null);
  assert.equal(avisoDoFeed(null, agora), null);
  const osc = avisoDoFeed({ ...base, oscilou: true, gerado_em: "2026-12-08T20:07:00Z" }, agora);
  assert.equal(osc.tipo, "oscilou");
  assert.match(osc.texto, /oscilou.*3 min/);
  const parado = avisoDoFeed({ ...base, feeds: { onibus: { dado_em: "2026-12-08T20:00:00Z" } } }, agora);
  assert.equal(parado.tipo, "atrasado");
  assert.match(parado.texto, /ônibus há 10 min/);
  const atrasado = avisoDoFeed({ ...base, gerado_em: "2026-12-08T20:05:00Z" }, agora);
  assert.equal(atrasado.tipo, "atrasado");
  const parcial = avisoDoFeed({ ...base, feeds_fora_do_ar: ["brt"] }, agora);
  assert.equal(parcial.tipo, "parcial");
  assert.match(parcial.texto, /BRT/);
});

test("prioridadeDoRotulo: favorita vem antes, depois a linha com menos ônibus mais à frente, depois o sinal mais novo", async () => {
  const { prioridadeDoRotulo } = await import("../src/lib/mapa-vivo.js");
  assert.ok(prioridadeDoRotulo(true, 40, 300) < prioridadeDoRotulo(false, 0, 0), "favorita sempre à frente");
  assert.ok(prioridadeDoRotulo(false, 0, 100) < prioridadeDoRotulo(false, 1, 0), "primeiro da linha antes do segundo");
  assert.ok(prioridadeDoRotulo(false, 3, 10) < prioridadeDoRotulo(false, 3, 300), "sinal mais novo desempata");
  assert.equal(prioridadeDoRotulo(false, 500, 0), prioridadeDoRotulo(false, 50, 0), "posição limitada a 50");
});

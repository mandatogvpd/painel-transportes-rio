import test from "node:test";
import assert from "node:assert/strict";
import { caixaEmVolta, destaqueGeoJson, escolherAlvo, folgaDoEvento, FOLGA_MOUSE_PX, FOLGA_TOQUE_PX, tipoDaCamadaId } from "../src/lib/mapa-toque.js";

const projetar = ([x, y]) => ({ x, y }); // coordenadas já em pixels, para testar
const ponto = (id, camada, x, y, props = {}) => ({ layer: { id: camada }, geometry: { type: "Point", coordinates: [x, y] }, properties: { ...props, id } });
const linha = (camada) => ({ layer: { id: camada }, geometry: { type: "LineString", coordinates: [[0, 0], [9, 9]] }, properties: {} });
const alvo = (fs) => escolherAlvo(fs, { x: 100, y: 100 }, projetar);

test("a prioridade é veículo > cluster > ponto/estação > trilho", () => {
  const todos = [linha("tril-l"), ponto("e", "tril-e", 100, 100), ponto("c", "v-cluster", 100, 100), ponto("v", "v-cidade", 110, 110)];
  assert.equal(alvo(todos).tipo, "veiculo");
  assert.equal(alvo(todos.slice(0, 3)).tipo, "cluster");
  assert.equal(alvo(todos.slice(0, 2)).tipo, "ponto");
  assert.equal(alvo(todos.slice(0, 1)).tipo, "trilho");
  assert.equal(alvo([]), null);
  assert.equal(alvo([ponto("x", "bairro-fundo", 100, 100)]), null);
});

test("no mesmo tipo vale o mais perto do clique, e a bolinha 'você' nunca é alvo", () => {
  const a = alvo([ponto("longe", "v-cidade", 112, 100), ponto("perto", "v-cidade", 103, 101), ponto("meio", "v-rotulo", 108, 100)]);
  assert.equal(a.feature.properties.id, "perto");
  assert.ok(a.distanciaPx < 4);
  assert.equal(alvo([ponto("eu", "perto-pts", 100, 100, { tipo: "eu" })]), null);
  assert.equal(alvo([ponto("p", "perto-pts", 100, 100, { tipo: "ponto" })]).tipo, "ponto");
});

test("a caixa de busca tem a folga pedida e o dedo ganha mais que o mouse", () => {
  assert.deepEqual(caixaEmVolta({ x: 50, y: 60 }, 14), [[36, 46], [64, 74]]);
  assert.ok(FOLGA_MOUSE_PX >= 12 && FOLGA_MOUSE_PX <= 16);
  assert.ok(FOLGA_TOQUE_PX >= FOLGA_MOUSE_PX);
  assert.equal(folgaDoEvento({ pointerType: "touch" }), FOLGA_TOQUE_PX);
  assert.equal(folgaDoEvento({ type: "touchend" }), FOLGA_TOQUE_PX);
  assert.equal(folgaDoEvento({ type: "click" }), FOLGA_MOUSE_PX);
  assert.equal(folgaDoEvento(undefined), FOLGA_MOUSE_PX);
  assert.equal(tipoDaCamadaId("v-linha"), "veiculo");
});

test("o destaque segue a posição atual do veículo e esconde o anel do mouse sobre o selecionado", () => {
  const feats = [{ geometry: { coordinates: [1, 2] }, properties: { linha: "636", ordem: "A1" } }, { geometry: { coordinates: [3, 4] }, properties: { linha: "10", ordem: "B2" } }];
  const sel = { chave: "636|A1", coordenadas: [0, 0] };
  const hover = { chave: "10|B2", coordenadas: [0, 0] };
  const d = destaqueGeoJson(feats, { selecionado: sel, sobMouse: hover }).features;
  assert.deepEqual(d.map((f) => [f.properties.tipo, f.geometry.coordinates]), [["sel", [1, 2]], ["hover", [3, 4]]]);
  assert.equal(destaqueGeoJson(feats, { selecionado: sel, sobMouse: sel }).features.length, 1);
  // veículo que saiu da tela: usa a última coordenada guardada
  assert.deepEqual(destaqueGeoJson([], { selecionado: sel }).features[0].geometry.coordinates, [0, 0]);
  assert.equal(destaqueGeoJson(feats, {}).features.length, 0);
});

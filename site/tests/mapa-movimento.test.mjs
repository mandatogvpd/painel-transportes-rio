import test from "node:test";
import assert from "node:assert/strict";
import { prepararTracado, distanciaReta } from "../src/lib/mapa-pontos.js";
import { chaveDoVeiculo, criarControleDeFluidez, planejarMovimento, pontoNoTracado, posicaoNoTrecho, trechoPercorrido } from "../src/lib/mapa-movimento.js";

// Traçado em "L": 1 km para o leste e depois 1 km para o norte (a linha dobra a esquina).
const lat0 = -22.9;
const graus = 1000 / (Math.cos((lat0 * Math.PI) / 180) * 111320);
const L = prepararTracado([[-43.2, lat0], [-43.2 + graus, lat0], [-43.2 + graus, lat0 + 1000 / 110540]]);
const naPosicao = (m) => { const [lon, lat] = pontoNoTracado(L, m); return { lat, lon }; };

test("o ponto no traçado anda pela esquina, não corta o quarteirão", () => {
  const [lon, lat] = pontoNoTracado(L, 1500);
  assert.ok(Math.abs(lon - (-43.2 + graus)) < 1e-6); // já na rua de cima
  assert.ok(lat > lat0);
  assert.ok(Math.abs(distanciaReta(lat0, -43.2, lat, lon) - Math.hypot(1000, 500)) < 5);
});

test("o trecho percorrido sai das duas leituras e a animação nunca passa delas", () => {
  const trecho = trechoPercorrido(L, naPosicao(900), naPosicao(1200));
  assert.ok(Math.abs(trecho.de - 900) < 2 && Math.abs(trecho.ate - 1200) < 2);
  const meio = posicaoNoTrecho(L, trecho, 0.5);
  const esperado = pontoNoTracado(L, 1050);
  assert.ok(Math.abs(meio[0] - esperado[0]) < 1e-5 && Math.abs(meio[1] - esperado[1]) < 1e-5);
  assert.deepEqual(posicaoNoTrecho(L, trecho, 7), posicaoNoTrecho(L, trecho, 1)); // não extrapola
  assert.deepEqual(posicaoNoTrecho(L, trecho, -3), posicaoNoTrecho(L, trecho, 0));
});

test("sem animação quando anda para trás, está parado, pula demais ou sai do traçado", () => {
  assert.equal(trechoPercorrido(L, naPosicao(900), naPosicao(800)), null);
  assert.equal(trechoPercorrido(L, naPosicao(900), naPosicao(901)), null);
  assert.equal(trechoPercorrido(L, naPosicao(100), naPosicao(1500)), null);
  assert.equal(trechoPercorrido(L, naPosicao(900), { lat: lat0 + 0.01, lon: -43.19 }), null);
});

test("o plano só inclui veículos com código, nas duas leituras, no mesmo sentido e com traçado", () => {
  const v = (m, extra = {}) => ({ ...naPosicao(m), sentido: 0, linha: "636", ...extra });
  const antes = new Map([["636|A", v(100)], ["636|B", v(200)], ["636|C", v(300)], ["636|D", v(400)]]);
  const depois = new Map([["636|A", v(300)], ["636|B", v(400, { sentido: 1 })], ["636|C", v(500, { sentido: -1 })], ["636|E", v(900)]]);
  const plano = planejarMovimento(antes, depois, (linha, sentido) => (sentido === 0 ? L : null));
  assert.deepEqual([...plano.keys()], ["636|A"]);
  assert.equal(chaveDoVeiculo("636", ""), null);
  assert.equal(chaveDoVeiculo("636", "A1"), "636|A1");
});

test("o controle de fluidez espaça as atualizações quando o custo é alto e depois desliga", () => {
  const c = criarControleDeFluidez({ janela: 3 });
  assert.equal(c.intervaloMs, 0);
  for (let i = 0; i < 3; i++) c.registrar(2); // barato: segue
  assert.equal(c.intervaloMs, 0);
  const niveis = [];
  for (let k = 0; k < 5; k++) {
    for (let i = 0; i < 3; i++) c.registrar(30);
    niveis.push(c.desligado ? "off" : c.intervaloMs);
  }
  assert.deepEqual(niveis, [33, 66, 100, 200, "off"]);
});

import test from "node:test";
import assert from "node:assert/strict";
import { prepararTracado, distanciaReta } from "../src/lib/mapa-pontos.js";
import { chaveDoVeiculo, criarControleDeFluidez, intervaloMinimoPorCarga, planejarMovimento, pontoNoTracado, posicaoNoTrecho, trechoPercorrido } from "../src/lib/mapa-movimento.js";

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

// --- retrato estabilizado: nunca volta no tempo nem no traçado --------------------------------------
import { estabilizarRetrato, alongAgora, suavizar, RUIDO_GPS_M } from "../src/lib/mapa-movimento.js";

const GERADO = Date.parse("2026-12-09T15:00:00Z");
const retrato = (segundos, linhas) => ({ gerado_em: new Date(GERADO + segundos * 1000).toISOString(), linhas: ["636"], v: linhas.map(([m, idade, sentido = 0]) => { const { lat, lon } = naPosicao(m); return [0, sentido, lat, lon, 90, idade, "A1"]; }) });
const pos = (r) => ({ lat: r.v[0][2], lon: r.v[0][3] });

test("retrato repetido (mesma hora) ou mais velho não faz o veículo voltar", () => {
  const mem = new Map();
  const r1 = estabilizarRetrato(mem, retrato(0, [[500, 10]]), () => L);
  const r2 = estabilizarRetrato(mem, retrato(30, [[800, 10]]), () => L); // hora 20 s -> avançou
  assert.ok(Math.abs(distanciaReta(pos(r2).lat, pos(r2).lon, naPosicao(800).lat, naPosicao(800).lon)) < 1);
  // pacote velho: mesma hora do sinal (ts <= aceito) e posição de volta
  const r3 = estabilizarRetrato(mem, retrato(60, [[600, 50]]), () => L); // ts = 10 s < 20 s aceito
  assert.deepEqual(pos(r3), pos(r2));
  // o mesmo retrato de novo: nada muda
  assert.deepEqual(pos(estabilizarRetrato(mem, retrato(60, [[600, 50]]), () => L)), pos(r2));
});

test("ruído de GPS (menos que 15 m) mantém a posição, sem reanimar", () => {
  const mem = new Map();
  const r1 = estabilizarRetrato(mem, retrato(0, [[500, 5]]), () => L);
  const r2 = estabilizarRetrato(mem, retrato(30, [[500 + RUIDO_GPS_M - 5, 5]]), () => L);
  assert.deepEqual(pos(r2), pos(r1));
  assert.ok(r2.v[0][5] < 6); // a idade acompanha a leitura mais nova, não a posição velha
});

test("recuo no traçado com hora mais nova é descartado; avanço normal é aceito", () => {
  const mem = new Map();
  estabilizarRetrato(mem, retrato(0, [[900, 5]]), () => L);
  const recuo = estabilizarRetrato(mem, retrato(30, [[700, 5]]), () => L);
  assert.ok(Math.abs(distanciaReta(pos(recuo).lat, pos(recuo).lon, naPosicao(900).lat, naPosicao(900).lon)) < 1);
  const avanco = estabilizarRetrato(mem, retrato(60, [[1100, 5]]), () => L);
  assert.ok(Math.abs(distanciaReta(pos(avanco).lat, pos(avanco).lon, naPosicao(1100).lat, naPosicao(1100).lon)) < 1);
});

test("o intervalo real entre leituras vira a duração, limitado a 12–60 s, e some quem sai do mapa", () => {
  const mem = new Map();
  estabilizarRetrato(mem, retrato(0, [[100, 0]]), () => L);
  const r = estabilizarRetrato(mem, retrato(45, [[400, 0]]), () => L);
  assert.equal(r.v[0][7], 45_000);
  const lento = estabilizarRetrato(mem, retrato(45 + 300, [[800, 0]]), () => L);
  assert.equal(lento.v[0][7], 60_000);
  estabilizarRetrato(mem, { ...retrato(400, []), v: [] }, () => L);
  assert.equal(mem.size, 0);
});

test("a animação desacelera ao chegar, não extrapola e continua de onde o ícone está", () => {
  assert.equal(suavizar(0), 0);
  assert.equal(suavizar(1), 1);
  assert.equal(suavizar(3), 1);
  assert.ok(suavizar(0.5) > 0.5); // começa mais rápido...
  assert.ok(1 - suavizar(0.9) < 0.2 * (1 - suavizar(0.5))); // ...e chega devagar
  const v = (m, extra = {}) => ({ ...naPosicao(m), sentido: 0, linha: "636", intervaloMs: 30_000, ...extra });
  const tracado = () => L;
  const antes = new Map([["636|A", v(100)]]);
  const meio = new Map([["636|A", v(400)]]);
  const plano1 = planejarMovimento(antes, meio, tracado, { agora: 0 });
  assert.equal(plano1.get("636|A").duracaoMs, 30_000);
  const aqui = alongAgora(plano1.get("636|A"), 15_000); // metade do tempo
  assert.ok(aqui > 100 && aqui < 400);
  // leitura nova com o ícone ainda a caminho: a etapa nova sai de `aqui`, não de 400 nem de 100
  const depois = new Map([["636|A", v(700)]]);
  const plano2 = planejarMovimento(meio, depois, tracado, { agora: 15_000, atual: plano1 });
  assert.ok(Math.abs(plano2.get("636|A").trecho.de - aqui) < 0.01);
  assert.ok(plano2.get("636|A").trecho.ate > 690);
  // posição lida igual: sem plano novo (não reinicia)
  assert.equal(planejarMovimento(meio, new Map([["636|A", v(400)]]), tracado, { agora: 20_000, atual: plano1 }).size, 0);
});

test("intervaloMinimoPorCarga: poucos ônibus 30 fps, muitos 15 fps", () => {
  assert.equal(intervaloMinimoPorCarga(0), 33);
  assert.equal(intervaloMinimoPorCarga(150), 33);
  assert.equal(intervaloMinimoPorCarga(151), 50);
  assert.equal(intervaloMinimoPorCarga(500), 50);
  assert.equal(intervaloMinimoPorCarga(1900), 66);
});

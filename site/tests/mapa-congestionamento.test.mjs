// "Trajetos congestionados" (lib/mapa-congestionamento.js) e a regra dos 150 m das pontas (lib/mapa-radar.js).
import assert from "node:assert/strict";
import { test } from "node:test";

import { contarPorNivel, maiorVaoComTrecho, nivelDaRetencao, nivelDoVao, trajetosDaLinha, trajetosDasRetencoes, trajetosGeoJson, trechoDoTracado } from "../src/lib/mapa-congestionamento.js";
import { naPontaDoTracado, novaMemoriaDeMovimento, registrarMovimentos, retencoesMedidas } from "../src/lib/mapa-radar.js";
import { prepararTracado } from "../src/lib/mapa-pontos.js";

// Traçado reto de ~11 km para leste (0,1 grau de longitude a ~-22,9° ≈ 10,2 km).
const reta = prepararTracado([[-43.3, -22.9], [-43.2, -22.9]]);
const naReta = (frac) => ({ lat: -22.9, lon: -43.3 + 0.1 * frac });

test("níveis: vão de 60% é vermelho, de 40% é laranja, menos que isso não entra; retenção 8/6/4", () => {
  assert.equal(nivelDoVao(0.6), "vermelho");
  assert.equal(nivelDoVao(0.45), "laranja");
  assert.equal(nivelDoVao(0.3), null);
  assert.equal(nivelDaRetencao(9), "vermelho");
  assert.equal(nivelDaRetencao(6), "laranja");
  assert.equal(nivelDaRetencao(4), "amarelo");
});

test("trechoDoTracado devolve só o pedaço pedido", () => {
  const t = trechoDoTracado(reta, reta.total * 0.25, reta.total * 0.75);
  assert.equal(t.length, 2);
  assert.ok(Math.abs(t[0][0] - (-43.3 + 0.025)) < 1e-4);
  assert.ok(Math.abs(t[1][0] - (-43.3 + 0.075)) < 1e-4);
});

test("maiorVaoComTrecho acha o espaço entre os dois ônibus mais distantes seguidos", () => {
  const v = maiorVaoComTrecho(reta, [naReta(0.05), naReta(0.1), naReta(0.8)]);
  assert.ok(Math.abs(v.fracao - 0.7) < 0.01);
  assert.ok(Math.abs(v.de / reta.total - 0.1) < 0.01 && Math.abs(v.ate / reta.total - 0.8) < 0.01);
  assert.equal(maiorVaoComTrecho(reta, [naReta(0.5)]), null);
});

test("trajetosDaLinha: vão grande vira trecho colorido; vão pequeno e VLT ficam de fora", () => {
  const vivo = { linhas: ["100"], modos: ["onibus"], v: [[0, 0, naReta(0.05).lat, naReta(0.05).lon, 0, 10, "A"], [0, 0, naReta(0.75).lat, naReta(0.75).lon, 0, 10, "B"]] };
  const r = trajetosDaLinha({ linha: "100", vivo, dadosLinha: {}, tracados: { 0: reta }, agoraMs: Date.now() });
  assert.equal(r.length, 1);
  assert.equal(r[0].nivel, "vermelho"); // 70% do traçado
  assert.match(r[0].motivo, /70%/);
  const curto = { ...vivo, v: [[0, 0, naReta(0.1).lat, naReta(0.1).lon, 0, 10, "A"], [0, 0, naReta(0.3).lat, naReta(0.3).lon, 0, 10, "B"], [0, 0, naReta(0.5).lat, naReta(0.5).lon, 0, 10, "C"]] };
  assert.deepEqual(trajetosDaLinha({ linha: "100", vivo: curto, dadosLinha: {}, tracados: { 0: reta }, agoraMs: Date.now() }), []);
  assert.deepEqual(trajetosDaLinha({ linha: "100", vivo: { ...vivo, modos: ["vlt"] }, dadosLinha: {}, tracados: { 0: reta }, agoraMs: Date.now() }), []);
});

test("trajetosDasRetencoes: pedaço do traçado em volta dos retidos; geojson põe o mais grave por cima", () => {
  const ret = [{ veiculos: 8, retidos: [{ linha: "1", sentido: 0, ...naReta(0.5) }, { linha: "1", sentido: 0, ...naReta(0.51) }] }, { veiculos: 4, retidos: [{ linha: "2", sentido: 0, ...naReta(0.2) }] }];
  const tr = trajetosDasRetencoes(ret, () => reta);
  assert.deepEqual(tr.map((t) => t.nivel), ["vermelho", "amarelo"]);
  const g = trajetosGeoJson(tr);
  assert.deepEqual(g.features.map((f) => f.properties.nivel), ["amarelo", "vermelho"]);
  assert.deepEqual(contarPorNivel(tr), { vermelho: 1, laranja: 0, amarelo: 1 });
});

test("radar: ônibus parado nos primeiros ou últimos 150 m do traçado (terminal) não conta como retenção", () => {
  const memo = novaMemoriaDeMovimento();
  const agora = Date.now();
  const retrato = (lon, ts) => ({ gerado_em: new Date(ts).toISOString(), linhas: ["1", "2", "3", "4"], v: ["A", "B", "C", "D"].map((o, i) => [i, 0, -22.9, lon, 0, 0, o]) });
  // quatro ônibus de quatro linhas parados a ~50 m do começo do traçado
  const lonTerminal = -43.3 + 0.0005;
  registrarMovimentos(memo, retrato(lonTerminal, agora - 60_000));
  registrarMovimentos(memo, retrato(lonTerminal, agora));
  const sem = retencoesMedidas(memo, agora);
  assert.equal(sem.length, 1); // sem traçado conhecido, vale
  assert.equal(naPontaDoTracado({ linha: "1", sentido: 0, lat: -22.9, lon: lonTerminal }, () => reta), true);
  assert.deepEqual(retencoesMedidas(memo, agora, { tracadoDe: () => reta }), []);
  // no meio do traçado, continua valendo
  const memo2 = novaMemoriaDeMovimento();
  const meio = -43.25;
  registrarMovimentos(memo2, retrato(meio, agora - 60_000));
  registrarMovimentos(memo2, retrato(meio, agora));
  const com = retencoesMedidas(memo2, agora, { tracadoDe: () => reta });
  assert.equal(com.length, 1);
  assert.equal(com[0].retidos.length, 4);
});

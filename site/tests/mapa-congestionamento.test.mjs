// "Trajetos congestionados" (lib/mapa-congestionamento.js) e a regra dos 200 m das pontas (lib/mapa-radar.js).
import assert from "node:assert/strict";
import { test } from "node:test";

import { contarPorNivel, limitarTrajetos, maiorVaoComTrecho, nivelDaRetencao, nivelDoVao, trajetosDaLinha, trajetosDasRetencoes, trajetosGeoJson, trechoDoTracado } from "../src/lib/mapa-congestionamento.js";
import { naPontaDoTracado, novaMemoriaDeMovimento, registrarMovimentos, retencoesMedidas } from "../src/lib/mapa-radar.js";
import { prepararTracado } from "../src/lib/mapa-pontos.js";

// Traçado reto de ~11 km para leste (0,1 grau de longitude a ~-22,9° ≈ 10,2 km).
const reta = prepararTracado([[-43.3, -22.9], [-43.2, -22.9]]);
const naReta = (frac) => ({ lat: -22.9, lon: -43.3 + 0.1 * frac });

test("níveis: vão de 85% é vermelho, de 70% é laranja, menos que isso não entra; retenção 8/6/3", () => {
  assert.equal(nivelDoVao(0.9), "vermelho");
  assert.equal(nivelDoVao(0.75), "laranja");
  assert.equal(nivelDoVao(0.6), null);
  assert.equal(nivelDaRetencao(9), "vermelho");
  assert.equal(nivelDaRetencao(6), "laranja");
  assert.equal(nivelDaRetencao(3), "amarelo");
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

const habitual = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 10)); // mediana de 10 ônibus em qualquer hora
const AGORA = Date.parse("2026-12-09T15:00:00Z"); // quarta-feira
const veic = (frac, ordem) => [0, 0, naReta(frac).lat, naReta(frac).lon, 0, 10, ordem];
const dos = (...fracs) => ({ linhas: ["100"], modos: ["onibus"], v: fracs.map((f, i) => veic(f, `O${i}`)) });
const calendario = { dias_especiais: {}, ate: "2027-12-31" };
const rodar = (vivo, extra = {}) => trajetosDaLinha({ linha: "100", vivo, dadosLinha: { habitual }, tracados: { 0: reta }, agoraMs: AGORA, calendario, ...extra });

test("trajetosDaLinha: só com base habitual, frota abaixo de 60% e vão extremo; pinta só o trecho sem ônibus", () => {
  const r = rodar(dos(0.05, 0.8)); // 2 de 10 (20%) e vão de 75% do traçado
  assert.equal(r.length, 1);
  assert.equal(r[0].nivel, "laranja"); // vão entre 70% e 85%
  assert.match(r[0].motivo, /20% do habitual/);
  assert.ok(r[0].coordenadas.length >= 2 && r[0].coordenadas.length <= 3, "só o pedaço, não o traçado todo");
  assert.equal(rodar(dos(0.05, 0.92))[0].nivel, "vermelho", "vão de 87%");
  const poucos = rodar(dos(0.05, 0.8), { dadosLinha: { habitual: habitual.map((d) => d.map(() => 20)) } });
  assert.equal(poucos[0].nivel, "vermelho", "2 de 20 (10%): frota abaixo de 15% do habitual");
});

test("trajetosDaLinha: sem base habitual, frota normal, mediana pequena, VLT ou retrato incompleto não pintam nada", () => {
  assert.deepEqual(rodar(dos(0.05, 0.9), { dadosLinha: {} }), [], "sem habitual");
  assert.deepEqual(rodar(dos(0.05, 0.9), { calendario: null }), [], "sem calendário não sabe se é feriado");
  assert.deepEqual(rodar(dos(0.05, 0.9), { retratoIntegro: false }), [], "retrato incompleto");
  assert.deepEqual(rodar({ ...dos(0.05, 0.9), modos: ["vlt"] }), [], "VLT");
  assert.deepEqual(rodar(dos(0.05, 0.9), { dadosLinha: { habitual: habitual.map((d) => d.map(() => 4)) } }), [], "mediana de 4 é pouca para concluir");
  assert.deepEqual(rodar(dos(0.05, 0.2, 0.35, 0.5, 0.65, 0.8)), [], "6 de 10 (60%): frota perto do normal");
  assert.deepEqual(rodar(dos(0.1, 0.3, 0.5)), [], "vão de 20% não é desvio, mesmo com frota baixa");
});

test("limitarTrajetos: no máximo 15 anomalias, as mais graves primeiro; uma retenção com várias linhas conta uma vez", () => {
  const t = (grupo, nivel, severidade, linha = "1") => ({ linha, sentido: 0, nivel, grupo, severidade, coordenadas: [[0, 0], [1, 1]] });
  const muitos = [];
  for (let i = 0; i < 30; i++) muitos.push(t(`g${i}`, i % 2 ? "laranja" : "amarelo", i));
  muitos.push(t("grave", "vermelho", 1), t("grave", "vermelho", 1, "2"));
  const r = limitarTrajetos(muitos, 15);
  assert.equal(new Set(r.map((x) => x.grupo)).size, 15);
  assert.equal(r.filter((x) => x.grupo === "grave").length, 2, "mantém todos os trechos do grupo");
  assert.ok(r.every((x) => x.nivel !== "amarelo"), "laranja vem antes de amarelo");
  assert.equal(limitarTrajetos([]).length, 0);
});

test("trajetosDasRetencoes: pedaço do traçado em volta dos retidos; geojson põe o mais grave por cima", () => {
  const ret = [{ veiculos: 8, linhas: ["1", "2"], retidos: [{ linha: "1", sentido: 0, ...naReta(0.5) }, { linha: "1", sentido: 0, ...naReta(0.51) }] }, { veiculos: 3, linhas: ["2", "3"], retidos: [{ linha: "2", sentido: 0, ...naReta(0.2) }] }];
  const tr = trajetosDasRetencoes(ret, () => reta);
  assert.deepEqual(tr.map((t) => t.nivel), ["vermelho", "amarelo"]);
  assert.deepEqual(tr.map((t) => t.grupo), ["ret1", "ret2"]);
  const g = trajetosGeoJson(tr);
  assert.deepEqual(g.features.map((f) => f.properties.nivel), ["amarelo", "vermelho"]);
  assert.deepEqual(contarPorNivel(tr), { vermelho: 1, laranja: 0, amarelo: 1 });
});

test("radar: ônibus parado nos primeiros ou últimos 200 m do traçado (terminal) não conta como retenção", () => {
  const memo = novaMemoriaDeMovimento();
  const agora = Date.now();
  const retrato = (lon, ts) => ({ gerado_em: new Date(ts).toISOString(), linhas: ["1", "2", "3", "4"], v: ["A", "B", "C", "D"].map((o, i) => [i, 0, -22.9, lon, 0, 0, o]) });
  // quatro ônibus de quatro linhas parados a ~50 m do começo do traçado
  const lonTerminal = -43.3 + 0.0005;
  registrarMovimentos(memo, retrato(lonTerminal, agora - 120_000));
  registrarMovimentos(memo, retrato(lonTerminal, agora - 60_000));
  registrarMovimentos(memo, retrato(lonTerminal, agora));
  const sem = retencoesMedidas(memo, agora);
  assert.equal(sem.length, 1); // sem traçado conhecido, vale
  assert.equal(naPontaDoTracado({ linha: "1", sentido: 0, lat: -22.9, lon: lonTerminal }, () => reta), true);
  assert.deepEqual(retencoesMedidas(memo, agora, { tracadoDe: () => reta }), []);
  // no meio do traçado, continua valendo
  const memo2 = novaMemoriaDeMovimento();
  const meio = -43.25;
  registrarMovimentos(memo2, retrato(meio, agora - 120_000));
  registrarMovimentos(memo2, retrato(meio, agora - 60_000));
  registrarMovimentos(memo2, retrato(meio, agora));
  const com = retencoesMedidas(memo2, agora, { tracadoDe: () => reta });
  assert.equal(com.length, 1);
  assert.equal(com[0].retidos.length, 4);
});

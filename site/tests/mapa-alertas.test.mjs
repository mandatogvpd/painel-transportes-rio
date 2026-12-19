import test from "node:test";
import assert from "node:assert/strict";
import { prepararTracado } from "../src/lib/mapa-pontos.js";
import { pontoNoTracado } from "../src/lib/mapa-movimento.js";
import { alertasDaLinha, csvDoRetrato, linhasDoRetrato, maiorVao } from "../src/lib/mapa-alertas.js";

const lat0 = -22.9;
const km = 1000 / (Math.cos((lat0 * Math.PI) / 180) * 111320);
const reta = prepararTracado([[-43.2, lat0], [-43.2 + 5 * km, lat0]]); // 5 km para o leste
const em = (m) => { const [lon, lat] = pontoNoTracado(reta, m); return { lat, lon }; };

test("o maior vão é a maior distância pelo traçado entre dois ônibus seguidos", () => {
  const v = maiorVao(reta, [em(4000), em(500), em(1000), em(1200)]);
  assert.ok(Math.abs(v.metros - 2800) < 5); // de 1200 m até 4000 m
  assert.equal(v.quantos, 4);
});

test("com menos de dois ônibus no traçado não há vão para medir", () => {
  assert.equal(maiorVao(reta, [em(100)]), null);
  assert.equal(maiorVao(reta, [em(100), { lat: -22.5, lon: -43.0 }]), null);
});

test("alerta de vão em km e sem minutos; um por sentido", () => {
  const veiculos = [em(0), em(3000)].map((p) => ({ ...p, sentido: 0 }));
  const a = alertasDaLinha({ veiculos, tracados: { 0: reta }, faixas: null });
  assert.equal(a.length, 1);
  assert.match(a[0].texto, /ida: 3,0 km/);
  assert.doesNotMatch(a[0].texto, /minut/);
});

test("sem ônibus e com partidas programadas: alerta; sem partidas programadas: nada", () => {
  const faixas = { ida: { inicio: "06:00", fim: "08:59", partidas: 12 } };
  assert.equal(alertasDaLinha({ veiculos: [], tracados: {}, faixas })[0].tipo, "sem_sinal");
  assert.deepEqual(alertasDaLinha({ veiculos: [], tracados: {}, faixas: { ida: { partidas: 0 } } }), []);
  assert.deepEqual(alertasDaLinha({ veiculos: [], tracados: {}, faixas: null }), []);
});

test("o CSV traz só contagens por linha (sem posições nem códigos de veículo), com BOM e ponto e vírgula", () => {
  const vivo = { fonte: "GPS", gerado_em: "2026-12-08T22:00:00Z", janela_segundos: 300, linhas: ["636", "VLT-Linha 1"], modos: ["onibus", "vlt"],
    v: [[0, 0, -22.9, -43.2, 0, 5, "A1"], [0, 1, -22.9, -43.2, 0, 5, "A2"], [1, 0, -22.8, -43.1, 0, 5, "114"]] };
  const csv = csvDoRetrato(vivo);
  assert.ok(csv.startsWith("﻿"));
  assert.match(csv, /Linha;Modo;Veículos com sinal;Ida;Volta;Sem sentido\r\n636;Ônibus;2;1;1;0\r\nVLT-Linha 1;VLT;1;1;0;0/);
  assert.ok(!/-22\.9|A1|114/.test(csv));
  assert.equal(linhasDoRetrato(vivo)[0].codigo, "636");
});

// ---- sprint 4: critério proporcional do vão e alerta de frota ---------------------------------
import { alertaFrota, diaEHoraRio, quadroDoDia } from "../src/lib/mapa-alertas.js";

test("o vão só vira atenção quando ocupa 50% ou mais do traçado do sentido", () => {
  const curto = alertasDaLinha({ veiculos: [em(0), em(1000)].map((p) => ({ ...p, sentido: 0 })), tracados: { 0: reta }, faixas: null });
  assert.equal(curto[0].nivel, "info"); // 1 km de 5 km = 20%
  assert.match(curto[0].texto, /1,0 km de 5,0 km do traçado \(20%\)/);
  const meio = alertasDaLinha({ veiculos: [em(0), em(2500)].map((p) => ({ ...p, sentido: 0 })), tracados: { 0: reta }, faixas: null });
  assert.equal(meio[0].nivel, "atencao"); // exatamente 50%
  assert.equal(meio[0].titulo, "Trecho longo sem ônibus (Ida)");
  assert.match(meio[0].linha, /km vazios entre dois ônibus · 50% do trajeto$/);
  assert.match(meio[0].detalhe, /^2 ônibus com sinal neste sentido · medido pelo traçado oficial/);
  const longo = alertasDaLinha({ veiculos: [em(0), em(4000)].map((p) => ({ ...p, sentido: 0 })), tracados: { 0: reta }, faixas: null });
  assert.equal(longo[0].nivel, "atencao");
});

// Terça-feira, 8/12/2026, 10h07 no Rio (13h07 UTC).
const TERCA_10H = Date.parse("2026-12-08T13:07:00Z");
const CAL = { dias_especiais: { "2026-12-25": "domingo" }, ate: "2027-01-07" };
const matriz = (dia, hora, v) => Array.from({ length: 7 }, (_, d) => Array.from({ length: 24 }, (_, h) => (d === dia && h === hora ? v : null)));

test("dia e hora são lidos no horário do Rio, com segunda = 0", () => {
  assert.deepEqual(diaEHoraRio(TERCA_10H), { dia: 1, hora: 10 });
  assert.deepEqual(diaEHoraRio(Date.parse("2026-12-07T02:30:00Z")), { dia: 6, hora: 23 }); // domingo à noite no Rio
});

test("frota abaixo de 50% da mediana: alerta com os dois números lado a lado", () => {
  const a = alertaFrota({ habitual: matriz(1, 10, 10), agora: 4, agoraMs: TERCA_10H, calendario: CAL });
  assert.equal(a.nivel, "atencao");
  assert.equal(a.titulo, "Frota abaixo do normal");
  assert.match(a.texto, /^4 ônibus com sinal agora · o normal é 10 \(terças-feiras, 10h, últimas 8 semanas\)\./);
});

test("frota em 50% ou mais da mediana não alerta", () => {
  assert.equal(alertaFrota({ habitual: matriz(1, 10, 10), agora: 5, agoraMs: TERCA_10H, calendario: CAL }), null);
  assert.equal(alertaFrota({ habitual: matriz(1, 10, 10), agora: 9, agoraMs: TERCA_10H, calendario: CAL }), null);
});

test("sem referência confiável não há alerta: matriz ausente, célula vazia ou mediana menor que 4", () => {
  assert.equal(alertaFrota({ habitual: null, agora: 0, agoraMs: TERCA_10H, calendario: CAL }), null);
  assert.equal(alertaFrota({ habitual: matriz(1, 9, 10), agora: 0, agoraMs: TERCA_10H, calendario: CAL }), null);
  assert.equal(alertaFrota({ habitual: matriz(1, 10, 3.5), agora: 0, agoraMs: TERCA_10H, calendario: CAL }), null);
});

test("a linha completa soma o alerta de frota ao do vão e conta ônibus distintos", () => {
  const veiculos = [em(0), em(100), em(200)].map((p, i) => ({ ...p, sentido: 0, ordem: `A${i}` }));
  veiculos.push({ ...em(300), sentido: 0, ordem: "A1" }); // mesmo ônibus lido duas vezes
  const a = alertasDaLinha({ veiculos, tracados: { 0: reta }, faixas: null, frota: { habitual: matriz(1, 10, 10), agoraMs: TERCA_10H, calendario: CAL } });
  const f = a.find((x) => x.tipo === "frota");
  assert.match(f.texto, /^3 ônibus com sinal agora · o normal é 10/);
  assert.ok(a.some((x) => x.tipo === "vao" && x.nivel === "info"));
});

test("sem nenhum ônibus, a frota abaixo do normal aparece com 0 contra a mediana", () => {
  const a = alertasDaLinha({ veiculos: [], tracados: {}, faixas: null, frota: { habitual: matriz(1, 10, 10), agoraMs: TERCA_10H, calendario: CAL } });
  assert.match(a[0].texto, /^0 ônibus com sinal agora · o normal é 10/);
});

const SEXTA_NATAL_10H = Date.parse("2026-12-25T13:07:00Z"); // sexta-feira, feriado: quadro de domingo

test("em feriado de dia útil, o alerta compara com a base de domingo (e diz isso)", () => {
  // Matriz com 10 na sexta (índice 4) e 12 no domingo (índice 6): em 25/12 vale o domingo.
  const habitual = Array.from({ length: 7 }, (_, d) => Array.from({ length: 24 }, (_, h) => (h === 10 ? (d === 6 ? 12 : d === 4 ? 10 : null) : null)));
  const a = alertaFrota({ habitual, agora: 5, agoraMs: SEXTA_NATAL_10H, calendario: CAL });
  assert.match(a.texto, /^5 ônibus com sinal agora · o normal é 12 \(feriado, quadro de domingos, 10h/);
  // 7 ônibus seria normal contra a sexta (10), mas está abaixo de 50% de 12? não: 7 >= 6, sem alerta.
  assert.equal(alertaFrota({ habitual, agora: 7, agoraMs: SEXTA_NATAL_10H, calendario: CAL }), null);
});

test("sem calendário, ou com a data além da validade dele, o alerta de frota fica calado", () => {
  const habitual = matriz(1, 10, 10);
  assert.equal(alertaFrota({ habitual, agora: 0, agoraMs: TERCA_10H }), null);
  assert.equal(alertaFrota({ habitual, agora: 0, agoraMs: TERCA_10H, calendario: { dias_especiais: null, ate: "2027-01-07" } }), null);
  assert.equal(alertaFrota({ habitual, agora: 0, agoraMs: TERCA_10H, calendario: { dias_especiais: {}, ate: "2026-12-07" } }), null);
  assert.equal(quadroDoDia(TERCA_10H, 1, CAL).feriado, false);
});

test("medianaHabitual: lê a matriz do dia e da hora; sem calendário válido ou sem matriz devolve null", async () => {
  const { medianaHabitual } = await import("../src/lib/mapa-alertas.js");
  const habitual = Array.from({ length: 7 }, (_, d) => Array.from({ length: 24 }, () => d + 1));
  const quarta = Date.parse("2026-12-09T15:00:00Z"); // quarta = índice 2
  const calendario = { dias_especiais: { "2026-12-09": "domingo" }, ate: "2027-12-31" };
  assert.equal(medianaHabitual({ habitual, agoraMs: quarta, calendario: { dias_especiais: {}, ate: "2027-12-31" } }), 3);
  assert.equal(medianaHabitual({ habitual, agoraMs: quarta, calendario }), 7, "feriado usa o quadro de domingo");
  assert.equal(medianaHabitual({ habitual, agoraMs: quarta }), null);
  assert.equal(medianaHabitual({ habitual: null, agoraMs: quarta, calendario }), null);
  assert.equal(medianaHabitual({ habitual, agoraMs: quarta, calendario: { dias_especiais: {}, ate: "2026-01-01" } }), null, "calendário vencido");
});

// ---- ajuste de 19/12/2026: a caixa "Avisos da linha" só abre para alerta real ----
test("caixa de avisos: espaço entre ônibus abaixo de 50% (fato neutro) não entra; trecho longo, frota e comboio entram", async () => {
  const { alertasDoCartao, FRACAO_VAO_ATENCAO } = await import("../src/lib/mapa-alertas.js");
  assert.equal(FRACAO_VAO_ATENCAO, 0.5);
  const lista = [
    { id: "vao-1", tipo: "vao", nivel: "info", linha: "10 m vazios entre dois ônibus · 0% do trajeto" },
    { id: "vao-0", tipo: "vao", nivel: "atencao" },
    { id: "frota", tipo: "frota", nivel: "atencao" },
    { id: "comboio", tipo: "comboio", nivel: "atencao" },
  ];
  assert.deepEqual(alertasDoCartao(lista).map((a) => a.id), ["vao-0", "frota", "comboio"]);
  assert.deepEqual(alertasDoCartao([lista[0]]), [], "só fato neutro: a caixa não aparece");
  assert.deepEqual(alertasDoCartao(null), []);
  const comp = (await import("node:fs")).readFileSync(new URL("../src/components/ilhas/AvisosDaLinha.jsx", import.meta.url), "utf8");
  assert.match(comp, /return alertasDoCartao\(/);
});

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

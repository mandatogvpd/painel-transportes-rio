import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { distanciaAoSegmento, maiorSegmentoM, removerSobreposicao, simplificarGeometria, simplificarTrecho } from "../src/lib/simplificar-linha.js";

const graus = (m) => m / 111320;

test("tira vértices alinhados e mantém as esquinas e as pontas", () => {
  const reta = [[0, 0], [graus(100), 0], [graus(200), 0], [graus(300), 0], [graus(300), graus(100)]];
  const s = simplificarTrecho(reta, 3);
  assert.equal(s.length, 3); // começo, esquina, fim
  assert.deepEqual(s[0], reta[0]);
  assert.deepEqual(s[2], reta[4]);
});

test("um laço (começa e termina no mesmo ponto) não vira reta nem some", () => {
  const laco = [[0, 0], [graus(300), 0], [graus(300), graus(300)], [0, graus(300)], [0, 0]];
  const s = simplificarTrecho(laco, 3);
  assert.ok(s.length >= 4, `só ${s.length} pontos`);
  assert.ok(maiorSegmentoM({ type: "LineString", coordinates: s }) < 350);
});

test("cada trecho do MultiLineString é simplificado sozinho, sem ser ligado aos outros", () => {
  const g = { type: "MultiLineString", coordinates: [[[0, 0], [graus(50), 0], [graus(100), 0]], [[1, 1], [1 + graus(50), 1]]] };
  const s = simplificarGeometria(g, 3);
  assert.equal(s.coordinates.length, 2);
  assert.equal(s.coordinates[0].length, 2);
  assert.deepEqual(s.coordinates[1], g.coordinates[1]);
  assert.equal(simplificarGeometria({ type: "Point", coordinates: [1, 2] }).type, "Point");
});

test("nenhum vértice original fica a mais de 3 m da linha simplificada", () => {
  const zigue = Array.from({ length: 60 }, (_, i) => [graus(i * 40), graus(Math.sin(i / 3) * 60)]);
  const s = simplificarTrecho(zigue, 3);
  for (const p of zigue) {
    const d = Math.min(...s.slice(1).map((b, i) => distanciaAoSegmento(p, s[i], b)));
    assert.ok(d <= 3.01, `desvio de ${d.toFixed(1)} m`);
  }
});

test("linhas do mesmo modal lado a lado: o pedaço duplicado sai, o que diverge fica", () => {
  const leste = (m) => m / 111320;
  const norte = (m) => m / 110574;
  const a = { type: "Feature", properties: { nome: "A" }, geometry: { type: "LineString", coordinates: [[0, 0], [leste(1000), 0]] } };
  // B anda 10 m ao lado de A por 600 m e depois segue sozinha para o norte
  const b = { type: "Feature", properties: { nome: "B" }, geometry: { type: "LineString", coordinates: [[0, norte(10)], [leste(600), norte(10)], [leste(600), norte(800)]] } };
  const saida = removerSobreposicao([a, b]);
  assert.equal(saida.length, 2);
  assert.deepEqual(saida[0].geometry, a.geometry); // a primeira fica inteira
  const resto = saida[1].geometry.coordinates;
  const comprimento = resto.slice(1).reduce((s, p, i) => s + Math.hypot((p[0] - resto[i][0]) * 111320, (p[1] - resto[i][1]) * 110574), 0);
  assert.ok(comprimento > 700 && comprimento < 900, `restou ${Math.round(comprimento)} m`); // só a parte que diverge (~800 m) + costura
  assert.equal(saida[1].properties.nome, "B");
  // uma cópia exata some por inteiro
  assert.equal(removerSobreposicao([a, { ...a, properties: { nome: "C" } }]).length, 1);
  // linhas longe uma da outra não mudam
  const longe = { ...b, geometry: { type: "LineString", coordinates: [[0, norte(500)], [leste(600), norte(500)]] } };
  assert.equal(removerSobreposicao([a, longe]).length, 2);
});

// O arquivo gerado fica em public/dados (ignorado pelo Git): só confere quando o build o criou.
const arquivo = new URL("../public/dados/vivo/trilhos.json", import.meta.url);
test("trilhos.json: nenhuma linha do mesmo modal corre por cima de outra (Metrô 1 e 2 na Av. Presidente Vargas)", { skip: !existsSync(arquivo) }, () => {
  const d = JSON.parse(readFileSync(arquivo, "utf8"));
  const trechos = (f) => (f.geometry.type === "LineString" ? [f.geometry.coordinates] : f.geometry.coordinates);
  for (const modo of ["metro", "trem", "vlt"]) {
    const fs = d.linhas.features.filter((f) => f.properties.modo === modo);
    for (let i = 1; i < fs.length; i++) {
      for (let j = 0; j < i; j++) {
        let dentro = 0;
        for (const t of trechos(fs[i])) for (const p of t) for (const u of trechos(fs[j])) for (let k = 1; k < u.length; k++) if (distanciaAoSegmento(p, u[k - 1], u[k]) < 15) dentro += 1;
        // só os vértices de "costura" (começo e fim de cada pedaço) podem encostar na outra linha
        assert.ok(dentro <= 2 * trechos(fs[i]).length + 2, `${modo}: ${fs[i].properties.nome} tem ${dentro} vértices sobre ${fs[j].properties.nome}`);
      }
    }
  }
});

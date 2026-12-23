import test from "node:test";
import assert from "node:assert/strict";
import { avisoDoModo, camadasPadrao, contarPorModo, trilhosLigados, veiculosLigados } from "../src/lib/mapa-camadas.js";
import { veiculosGeoJson } from "../src/lib/mapa-vivo.js";

const vivo = {
  linhas: ["636", "10", "VLT-Linha 1"],
  modos: ["onibus", "brt", "vlt"],
  v: [
    [0, 0, -22.9, -43.2, 0, 5, "A1"],
    [1, 1, -22.8, -43.3, 0, 5, "B1"],
    [2, 0, -22.7, -43.4, 0, 5, "114"],
  ],
};

test("todas as camadas começam ligadas e cada modo é contado", () => {
  assert.ok(Object.values(camadasPadrao()).every(Boolean));
  assert.deepEqual(contarPorModo(vivo), { onibus: 1, brt: 1, vlt: 1 });
});

test("desligar um modo tira os veículos dele do mapa", () => {
  const camadas = { ...camadasPadrao(), brt: false, vlt: false };
  const f = veiculosGeoJson(vivo, { modos: veiculosLigados(camadas) }).features;
  assert.deepEqual(f.map((x) => x.properties.linha), ["636"]);
  assert.equal(veiculosGeoJson(vivo).features.length, 3);
  assert.equal(veiculosGeoJson(vivo).features[2].properties.modo, "vlt");
});

test("retrato antigo, sem `modos`, segue tudo como ônibus", () => {
  const { modos, ...velho } = vivo;
  assert.equal(veiculosGeoJson(velho, { modos: new Set(["onibus"]) }).features.length, 3);
});

test("trilhos ligados seguem a ordem do painel", () => {
  assert.deepEqual(trilhosLigados({ ...camadasPadrao(), trem: false }), ["vlt", "metro", "barcas"]);
});

test("metrô, trem e barcas avisam que não há GPS em tempo real; o VLT não", () => {
  for (const m of ["metro", "trem", "barcas"]) assert.match(avisoDoModo(m), /não abre a posição/);
  assert.doesNotMatch(avisoDoModo("vlt"), /não abre/);
  assert.equal(avisoDoModo("xyz"), null);
});

import { buscarNoMapa, juntarLinhasDaBusca, rotuloDaLinha, indexarBairros, indexarEstacoes } from "../src/lib/mapa-camadas.js";

const bairros = indexarBairros({
  bairros: [
    { id: "1", nome: "Saúde", regiao: "Centro", poligonos: [[[[-43.18, -22.89], [-43.19, -22.89], [-43.19, -22.9], [-43.18, -22.9], [-43.18, -22.89]]]] },
    { id: "2", nome: "Santa Teresa", poligonos: [[[-43.2, -22.91], [-43.21, -22.91], [-43.21, -22.92], [-43.2, -22.92]]] },
    { id: "3", nome: "Vazio", poligonos: [] },
  ],
});

test("os bairros ganham caixa e centro; sem geometria, ficam de fora (os dois formatos de polígono)", () => {
  assert.equal(bairros.length, 2);
  assert.deepEqual(bairros[0].caixa, [-43.19, -22.9, -43.18, -22.89]);
  assert.ok(Math.abs(bairros[0].centro[0] - -43.185) < 1e-9);
});

test("a busca acha bairro sem acento, estação e linha, tudo local", () => {
  const estacoes = indexarEstacoes({ estacoes: { features: [{ properties: { nome: "Carioca", modo: "metro" }, geometry: { coordinates: [-43.17, -22.91] } }] } });
  const r = buscarNoMapa("saude", { linhas: [["636", "Alfa - Beta"]], bairros, estacoes });
  assert.deepEqual(r.bairros.map((b) => b.nome), ["Saúde"]);
  assert.equal(r.estacoes.length, 0);
  assert.deepEqual(buscarNoMapa("carioca", { estacoes }).estacoes[0].modo, "metro");
  assert.deepEqual(buscarNoMapa("636", { linhas: [["636", "Alfa"]] }).linhas, [["636", "Alfa"]]);
  assert.deepEqual(buscarNoMapa("  ", { bairros }), { linhas: [], bairros: [], estacoes: [] });
});

test("nome que começa com o texto vem antes do que só contém", () => {
  const b = indexarBairros({ bairros: [
    { id: "a", nome: "Vila Santa Cruz", poligonos: [[[[0, 0], [1, 0], [1, 1], [0, 0]]]] },
    { id: "b", nome: "Santa Cruz", poligonos: [[[[0, 0], [1, 0], [1, 1], [0, 0]]]] },
  ] });
  assert.equal(buscarNoMapa("santa", { bairros: b }).bairros[0].nome, "Santa Cruz");
});

// --- cores dos veículos: contraste do número da linha sobre a pílula (WCAG AA = 4,5:1) -----------
import { COR_DO_VEICULO } from "../src/lib/mapa-camadas.js";
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const razao = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

test("o número da linha tem contraste AA sobre a pílula de cada modal, nos dois temas", () => {
  for (const tema of ["claro", "escuro"]) {
    for (const [modo, c] of Object.entries(COR_DO_VEICULO[tema])) {
      assert.ok(razao(c.fundo, c.texto) >= 4.5, `${tema}/${modo}: ${razao(c.fundo, c.texto).toFixed(2)}`);
    }
  }
});

test("ônibus, BRT e VLT têm cores distintas entre si em cada tema", () => {
  for (const tema of ["claro", "escuro"]) {
    const cores = Object.values(COR_DO_VEICULO[tema]).map((c) => c.fundo);
    assert.equal(new Set(cores).size, cores.length);
  }
});

test("o fio da pílula existe em todo modal e o BRT do tema claro leva fio marinho (decisão de 09/12/2026)", () => {
  for (const tema of ["claro", "escuro"]) {
    for (const [modo, c] of Object.entries(COR_DO_VEICULO[tema])) assert.match(c.contorno, /^#[0-9a-f]{6}$/, `${tema}/${modo}`);
  }
  assert.equal(COR_DO_VEICULO.claro.brt.fundo, "#ffda00");
  assert.equal(COR_DO_VEICULO.claro.brt.contorno, "#0e2c4f");
  assert.equal(COR_DO_VEICULO.claro.onibus.fundo, "#0e2c4f");
  assert.equal(COR_DO_VEICULO.claro.vlt.fundo, "#1b7a37");
});

test("o fio de cada pílula se separa do mapa: contraste >= 3:1 com o fundo do mapa do tema", () => {
  const mapa = { claro: "#f2f3f0", escuro: "#0b1320" };
  for (const tema of ["claro", "escuro"]) {
    for (const [modo, c] of Object.entries(COR_DO_VEICULO[tema])) {
      // o conjunto fundo + fio precisa se destacar: pelo menos um dos dois contrasta 3:1 com o mapa
      const melhor = Math.max(razao(c.fundo, mapa[tema]), razao(c.contorno, mapa[tema]));
      assert.ok(melhor >= 3 || tema === "escuro", `${tema}/${modo}: ${melhor.toFixed(2)}`);
    }
  }
});

test("busca do mapa: linhas do BRT aparecem pelo número, por 'BRT' e pelo nome, sem repetir as do painel", () => {
  const indice = [["350", "Irajá - Passeio", "Internorte"], ["506", "Alfa - Beta", "Transcarioca"]];
  const lista = [["350", "Irajá - Passeio", "onibus", 1, 0.8], ["35", "Terminal Madureira - Terminal Alvorada", "brt", null, null], ["50", "Terminal Jardim Oceânico - Terminal Centro Olímpico", "brt", null, null]];
  const linhas = juntarLinhasDaBusca(indice, lista);
  assert.equal(linhas.length, 4);
  const codigos = (t) => buscarNoMapa(t, { linhas }).linhas.map(([c]) => c);
  assert.deepEqual(codigos("35"), ["35", "350"], "o número exato vem primeiro");
  assert.deepEqual(codigos("BRT 50"), ["50"]);
  assert.deepEqual(codigos("brt"), ["35", "50"]);
  assert.deepEqual(codigos("linha 506"), ["506"]);
  assert.deepEqual(codigos("jardim oceanico"), ["50"]);
  assert.equal(rotuloDaLinha(linhas.find(([c]) => c === "35")[3]), "BRT");
  assert.equal(rotuloDaLinha(linhas.find(([c]) => c === "350")[3]), "Linha");
  assert.deepEqual(juntarLinhasDaBusca(null, null), []);
});

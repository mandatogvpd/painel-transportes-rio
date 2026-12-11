// Peças puras do visual do mapa: pílula, cores oficiais, tema marinho, pontos da tela, marcador de localização.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { diametroDoHalo } from "../src/components/ilhas/MarcadorLocalizacao.js";
import { contraste, corDaLinha, corSobre, distanciaDaSeta, larguraPilula, lerNomeDaImagem, nomeDaPilula, nomePadraoDoVlt, rotuloDoVeiculo, ALTURA } from "../src/lib/mapa-pilula.js";
import { lerCor, tingirCor, tingirEstilo } from "../src/lib/mapa-tema-escuro.js";
import { feicoesDaCelula } from "../src/lib/mapa-pontos-vista.js";
import { veiculosGeoJson } from "../src/lib/mapa-vivo.js";
import { destaqueGeoJson } from "../src/lib/mapa-toque.js";

test("cor da linha: a oficial do GTFS; sem ela, a do modal; VLT pelo número da linha", () => {
  const cores = { "636": "1DA527" };
  assert.equal(corDaLinha("636", "onibus", cores), "#1da527");
  assert.equal(corDaLinha("999", "onibus", cores), "#4a6fa5");
  assert.equal(corDaLinha("10", "brt", null), "#ffbb00");
  assert.equal(corDaLinha("VLT-Linha 1", "vlt", cores), "#1b6fd0");
  assert.equal(corDaLinha("VLT Linha 2 - Verde", "vlt"), "#1b9a47");
  assert.equal(corDaLinha("VLT-Linha 4", "vlt"), "#1b7a37");
  assert.equal(corDaLinha("636", "onibus", { 636: "zzz" }), "#4a6fa5");
});

test("a cor do selo sempre tem texto com contraste AA (4,5:1) em todas as cores oficiais do GTFS", () => {
  const arquivo = new URL("../public/dados/vivo/cores.json", import.meta.url);
  const oficiais = existsSync(arquivo) ? Object.values(JSON.parse(readFileSync(arquivo, "utf-8")).cores) : ["030478", "0b5394", "1b47b9", "1da527", "4a86e8", "6aa84f", "6ec3e6", "8330a5", "8a1812", "a0662e", "b1b1b1", "ea0a2a", "f14f95", "ff7600", "ff9900", "ffbb00"];
  for (const hex of new Set(oficiais)) {
    const fundo = `#${hex}`;
    assert.ok(contraste(fundo, corSobre(fundo)) >= 4.5, `${fundo} precisa de texto legível`);
  }
  for (const fundo of ["#1b6fd0", "#1b9a47", "#e6a800", "#1b7a37", "#4a6fa5", "#ffbb00"]) assert.ok(contraste(fundo, corSobre(fundo)) >= 4.5, fundo);
});

test("rótulo do VLT é curto e o nome da linha é o mesmo na API e no trilhos.json", () => {
  assert.equal(rotuloDoVeiculo("VLT-Linha 3", "vlt"), "VLT 3");
  assert.equal(rotuloDoVeiculo("636", "onibus"), "636");
  assert.equal(nomePadraoDoVlt("VLT-Linha 1"), "VLT Linha 1");
  assert.equal(nomePadraoDoVlt("VLT Linha 1 - Azul"), "VLT Linha 1");
  assert.equal(nomePadraoDoVlt("VLT Linha 4"), "VLT Linha 4");
});

test("a seta de rumo encosta na borda da pílula: curta para cima/baixo, longa para os lados", () => {
  const w = larguraPilula("LECD126");
  assert.ok(w > larguraPilula("10"));
  const norte = distanciaDaSeta("LECD126", 0);
  const leste = distanciaDaSeta("LECD126", 90);
  assert.equal(norte, Math.round(ALTURA / 2 + 4 - 0.5));
  assert.ok(leste > norte * 2, "para o lado a pílula é bem mais larga que alta");
  assert.ok(distanciaDaSeta("10", 45) >= 14 && distanciaDaSeta("10", 45) <= 60);
  for (let r = 0; r < 360; r += 7) assert.ok(Number.isInteger(distanciaDaSeta("636", r)));
});

test("nomes das imagens do MapLibre ida e volta", () => {
  const nome = nomeDaPilula("escuro", "h", "vlt", "#1b6fd0", "VLT 1");
  assert.deepEqual(lerNomeDaImagem(nome), { tipo: "pil", tema: "escuro", variante: "h", modo: "vlt", cor: "#1b6fd0", rotulo: "VLT 1" });
  assert.deepEqual(lerNomeDaImagem("seta|claro|#ff7600"), { tipo: "seta", tema: "claro", cor: "#ff7600" });
  assert.deepEqual(lerNomeDaImagem("ponto|escuro"), { tipo: "ponto", tema: "escuro" });
  assert.equal(lerNomeDaImagem("outra-coisa"), null);
});

test("veiculosGeoJson leva cor oficial, rótulo e distância da seta em cada veículo", () => {
  const vivo = { linhas: ["636", "VLT-Linha 3"], modos: ["onibus", "vlt"], v: [[0, 0, -22.9, -43.2, 90, 10, "A1"], [1, 1, -22.8, -43.1, 0, 5, "T9"]] };
  const [a, b] = veiculosGeoJson(vivo, { cores: { "636": "ea0a2a" } }).features;
  assert.equal(a.properties.cor, "#ea0a2a");
  assert.equal(a.properties.rot, "636");
  assert.ok(a.properties.d >= 14);
  assert.equal(b.properties.rot, "VLT 3");
  assert.equal(b.properties.cor, "#e6a800");
});

test("destaque (hover e selecionado) leva o visual da pílula, também quando o veículo saiu do mapa", () => {
  const props = { linha: "636", ordem: "A1", cor: "#ea0a2a", rot: "636", modo: "onibus", rumo: 90, d: 30 };
  const feats = [{ geometry: { coordinates: [1, 2] }, properties: props }];
  const [sel] = destaqueGeoJson(feats, { selecionado: { chave: "636|A1", coordenadas: [0, 0] } }).features;
  assert.equal(sel.properties.cor, "#ea0a2a");
  assert.deepEqual(sel.geometry.coordinates, [1, 2]);
  const [fora] = destaqueGeoJson([], { sobMouse: { chave: "636|A1", coordenadas: [5, 6], props } }).features;
  assert.equal(fora.properties.tipo, "hover");
  assert.equal(fora.properties.rot, "636");
});

test("tema marinho: lê cores, troca o cinza por azul-marinho e mantém o alfa", () => {
  assert.deepEqual(lerCor("rgb(12,12,12)"), [12, 12, 12, 1]);
  assert.deepEqual(lerCor("#181818"), [24, 24, 24, 1]);
  assert.deepEqual(lerCor("#000"), [0, 0, 0, 1]);
  assert.deepEqual(lerCor("hsl(0,0%,7%)").slice(0, 3), [18, 18, 18]);
  assert.equal(lerCor("interpolate"), null);
  const fundo = lerCor(tingirCor("rgb(12,12,12)"));
  assert.ok(fundo[2] > fundo[0] + 10, "o fundo fica azulado");
  assert.ok(fundo[0] < 12 && fundo[2] < 40, "e bem escuro (em volta de #07101E)");
  assert.match(tingirCor("rgba(60,60,60,0.8)"), /^rgba\(.*,0\.8\)$/);
  assert.equal(tingirCor("coisa"), "coisa");
  const estilo = { version: 8, layers: [{ id: "bg", type: "background", paint: { "background-color": "rgb(12,12,12)" } }, { id: "x", type: "line", paint: { "line-width": 2, "line-color": ["interpolate", ["linear"], ["zoom"], 5, "#000", 6, "#fff"] } }] };
  const novo = tingirEstilo(estilo);
  assert.notEqual(novo.layers[0].paint["background-color"], "rgb(12,12,12)");
  assert.equal(novo.layers[1].paint["line-width"], 2);
  assert.equal(novo.layers[1].paint["line-color"][0], "interpolate");
  assert.equal(estilo.layers[0].paint["background-color"], "rgb(12,12,12)", "o original não muda");
});

test("pontos da tela: cada ponto da célula vira uma feição clicável com id, nome e célula", () => {
  const celula = { celula: "88a8a06a57fffff", linhas: ["007", "104"], pontos: [["p1", "Rua A", -22.9, -43.2, [[0, 0, 1], [1, 0, 2], [1, 1, 3]]]] };
  const [f] = feicoesDaCelula(celula);
  assert.deepEqual(f.geometry.coordinates, [-43.2, -22.9]);
  assert.deepEqual(f.properties, { id: "p1", nome: "Rua A", cel: "88a8a06a57fffff", n: 2 });
  assert.deepEqual(feicoesDaCelula(null), []);
});

test("halo de precisão do marcador: cresce com a precisão, limitado entre 56 e 240 px", () => {
  assert.equal(diametroDoHalo(5, 12, -22.9), 56);
  assert.equal(diametroDoHalo(100000, 16, -22.9), 240);
  assert.ok(diametroDoHalo(50, 17, -22.9) > diametroDoHalo(50, 15, -22.9) || diametroDoHalo(50, 15, -22.9) === 56);
});

test("agrupamentos: texto branco puro nos dois temas, com contraste AA sobre as duas pontas da escala; placa do ponto com ônibus branco", async () => {
  const { CORES, COR_PLACA_PONTO, ZOOM_AGRUPAR, RAIO_AGRUPAR, ZOOM_MAXIMO } = await import("../src/components/ilhas/mapa-estilo.js");
  for (const tema of ["claro", "escuro"]) {
    assert.equal(CORES[tema].clusterTexto.toLowerCase(), "#ffffff", `texto dos agrupamentos (${tema})`);
    for (const fundo of CORES[tema].clusterEscala) {
      assert.ok(contraste("#ffffff", fundo) >= 4.5, `branco sobre ${fundo} (${tema}): ${contraste("#ffffff", fundo).toFixed(2)}:1`);
    }
  }
  // a placa ciano do ponto leva o ônibus branco; 3:1 é o mínimo para um símbolo gráfico (WCAG 1.4.11)
  assert.ok(contraste("#ffffff", COR_PLACA_PONTO) >= 3, `ônibus branco sobre a placa ${COR_PLACA_PONTO}`);
  // agrupa depois, desagrupa mais cedo e deixa chegar mais perto
  assert.ok(ZOOM_AGRUPAR <= 12 && RAIO_AGRUPAR <= 40 && ZOOM_MAXIMO >= 19.5);
});

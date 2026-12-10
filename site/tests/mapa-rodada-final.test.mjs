// Peças puras da rodada final do /mapa/: cores dos trilhos, português no mapa, tarifas, seguir ônibus,
// compartilhar e opções. (sem DOM nem MapLibre)
import assert from "node:assert/strict";
import { test } from "node:test";
import { COR_DAS_BARCAS, COR_DO_TRILHO, fatiar, idDoTrilho } from "../src/lib/trilhos-id.js";
import { rotasDasBarcas } from "../src/lib/barcas-rotas.js";
import { NOME_EM_PORTUGUES, TEXTOS_DO_MAPA, traduzirEstilo } from "../src/lib/mapa-idioma.js";
import { acharVeiculo } from "../src/lib/mapa-seguir.js";
import { linkWhatsApp, textoWhatsApp } from "../src/lib/mapa-compartilhar.js";
import { OPCOES_PADRAO, definirTemaDaPagina, lerOpcoes, temaDaBarra } from "../src/lib/mapa-opcoes.js";
import { lerNomeDaImagem } from "../src/lib/mapa-pilula.js";

test("cada linha de metrô e ramal de trem tem identificador e a cor viva pedida", () => {
  assert.equal(idDoTrilho("metro", "Metrô Linha 1"), "metro-1");
  assert.equal(idDoTrilho("trem", "Trem, ramal Belford Roxo"), "trem-belford-roxo");
  assert.equal(idDoTrilho("trem", "Trem, ramal Vila Inhomirim"), "trem-vila-inhomirim");
  assert.equal(idDoTrilho("vlt", "VLT Linha 2 - Verde"), "vlt-2");
  assert.equal(fatiar("Ilha de Paquetá"), "ilha-de-paqueta");
  const esperado = { "metro-1": "#ff6b00", "metro-2": "#00b14f", "metro-4": "#ffd000", "trem-deodoro": "#ef4444", "trem-santa-cruz": "#22c55e", "trem-japeri": "#2563eb", "trem-paracambi": "#38bdf8", "trem-belford-roxo": "#a855f7", "trem-saracuruna": "#f97316", "trem-vila-inhomirim": "#84cc16", "trem-guapimirim": "#eab308" };
  assert.deepEqual(COR_DO_TRILHO, esperado);
  assert.match(COR_DAS_BARCAS.claro, /^#[0-9a-f]{6}$/);
});

test("barcas: 4 rotas saem da Praça XV, são curvas (não retas) e ficam marcadas como aproximadas", () => {
  const est = (nome, c) => ({ type: "Feature", geometry: { type: "Point", coordinates: c }, properties: { modo: "barcas", nome } });
  const { linhas, estacoes } = rotasDasBarcas([est("Praça XV", [-43.172, -22.9025]), est("Cocotá", [-43.1785, -22.8041]), est("Ilha de Paquetá", [-43.1071, -22.7622])]);
  assert.equal(linhas.length, 4);
  assert.ok(linhas.every((r) => r.properties.aproximado && r.properties.modo === "barcas" && r.geometry.type === "LineString" && r.geometry.coordinates.length > 20));
  assert.deepEqual(linhas.map((r) => r.properties.linha).sort(), ["barcas-charitas", "barcas-cocota", "barcas-ilha-de-paqueta", "barcas-praca-arariboia"]);
  // Praça Araribóia e Charitas não vêm da camada do Rio: entram como estações complementares.
  assert.deepEqual(estacoes.map((e) => e.properties.nome).sort(), ["Charitas", "Praça Araribóia"]);
  // Sem nenhuma estação da camada (Prefeitura fora do ar), as 4 rotas saem do mesmo jeito, com as coordenadas de reserva.
  const reserva = rotasDasBarcas([]);
  assert.equal(reserva.linhas.length, 4);
  assert.equal(reserva.estacoes.length, 5);
});

test("todo rótulo com nome do estilo usa name:pt > name:latin > name; outros rótulos ficam", () => {
  const estilo = {
    sources: { openmaptiles: { type: "vector", url: "x" } },
    layers: [
      { id: "a", type: "symbol", layout: { "text-field": ["coalesce", ["get", "name_en"], ["get", "name"]], "text-size": 12 } },
      { id: "b", type: "symbol", layout: { "text-field": ["case", ["has", "name:nonlatin"], ["concat", ["get", "name:latin"], " ", ["get", "name:nonlatin"]], ["coalesce", ["get", "name_en"], ["get", "name"]]] } },
      { id: "c", type: "symbol", layout: { "text-field": ["to-string", ["get", "ref"]] } },
      { id: "d", type: "line", paint: {} },
    ],
  };
  const novo = traduzirEstilo(estilo);
  assert.deepEqual(novo.layers[0].layout["text-field"], NOME_EM_PORTUGUES);
  assert.deepEqual(novo.layers[1].layout["text-field"], NOME_EM_PORTUGUES);
  assert.deepEqual(novo.layers[2].layout["text-field"], ["to-string", ["get", "ref"]]);
  assert.equal(novo.layers[0].layout["text-size"], 12);
  assert.doesNotMatch(JSON.stringify(novo), /name_en/);
  assert.match(novo.sources.openmaptiles.attribution, /Dados do/);
  assert.deepEqual(NOME_EM_PORTUGUES, ["coalesce", ["get", "name:pt"], ["get", "name:latin"], ["get", "name"]]);
});

test("os textos do MapLibre estão em português (nenhum resto de inglês)", () => {
  for (const [k, v] of Object.entries(TEXTOS_DO_MAPA)) assert.doesNotMatch(v, /\b(Zoom|Toggle|Find my|Reset|Enter|Exit|Drag|Disable|Enable|Map feedback)\b/i, k);
  assert.equal(TEXTOS_DO_MAPA["NavigationControl.ZoomIn"], "Aproximar o mapa");
});

// As tarifas, a regra do Jaé e as contas do "Meus gastos" (que substituiu a calculadora) são testadas em mapa-gastos.test.mjs.

test("seguir ônibus: acha pelo código e, sem código, o mais perto na mesma linha", () => {
  const vivo = { linhas: ["100", "200"], v: [[0, 0, -22.9, -43.2, 0, 10, "A1"], [0, 0, -22.91, -43.21, 0, 10, "A2"], [1, 0, -22.9, -43.2, 0, 10, "B1"]] };
  assert.deepEqual(acharVeiculo(vivo, { linha: "100", ordem: "A2" }), { lon: -43.21, lat: -22.91 });
  assert.equal(acharVeiculo(vivo, { linha: "100", ordem: "ZZ" }), null);
  assert.deepEqual(acharVeiculo(vivo, { linha: "100", ordem: "" }, [-43.209, -22.909]), { lon: -43.21, lat: -22.91 });
  assert.equal(acharVeiculo(vivo, { linha: "100", ordem: "" }, [-40, -20]), null);
  assert.equal(acharVeiculo(vivo, { linha: "999", ordem: "A1" }), null);
});

test("WhatsApp: texto curto com linha, nota IQT, ar-condicionado e link; sem dado, sem frase", () => {
  const cartao = { nota: { nota: 0.82 }, ar: { pct_com_ar: 0.912 } };
  const t = textoWhatsApp({ linha: "249", nome: "Alto da Boa Vista", cartao, link: "https://x/mapa/?linha=249" });
  assert.match(t, /Linha 249, Alto da Boa Vista/);
  assert.match(t, /nota IQT 0,82/);
  assert.match(t, /ar-condicionado em 91,2%/);
  assert.match(t, /https:\/\/x\/mapa\/\?linha=249$/);
  assert.doesNotMatch(textoWhatsApp({ linha: "1", link: "l" }), /IQT|ar-condicionado/);
  assert.match(linkWhatsApp("a b\nc"), /^https:\/\/wa\.me\/\?text=a%20b%0Ac$/);
});

test("opções: lê e valida; tema auto/claro/escuro conversa com a barra do topo", () => {
  const armazem = (v) => ({ getItem: () => v, setItem() {}, removeItem() {} });
  assert.deepEqual(lerOpcoes(armazem("lixo")), OPCOES_PADRAO);
  assert.equal(lerOpcoes(armazem(JSON.stringify({ mapa3d: true, detalhado: "x" }))).mapa3d, true);
  assert.equal(lerOpcoes(armazem(JSON.stringify({ detalhado: "x" }))).detalhado, true);
  assert.equal(temaDaBarra(armazem("dark")), "escuro");
  assert.equal(temaDaBarra(armazem("light")), "claro");
  assert.equal(temaDaBarra(armazem(null)), "auto");
  const dados = {};
  const doc = { documentElement: { dataset: {} }, querySelector: () => ({ setAttribute() {} }) };
  const arm = { setItem: (k, v) => (dados[k] = v), removeItem: (k) => delete dados[k] };
  definirTemaDaPagina("escuro", doc, arm, () => true);
  assert.equal(dados["painel-tema"], "dark");
  assert.equal(doc.documentElement.dataset.theme, "dark");
  definirTemaDaPagina("auto", doc, arm, () => false);
  assert.equal("painel-tema" in dados, false);
  assert.equal(doc.documentElement.dataset.theme, "dark", "auto segue o aparelho");
});

test("imagens do mapa: nomes da pílula simples e da seta do traçado", () => {
  assert.equal(lerNomeDaImagem("pil|claro|xs|onibus|#112233|249").variante, "xs");
  assert.deepEqual(lerNomeDaImagem("tseta|claro|"), { tipo: "tseta", tema: "claro" });
});

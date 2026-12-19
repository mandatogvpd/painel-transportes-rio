// Fluidez do mapa ao vivo, Etapas 1 e 2 (18/12/2026): escolha das pílulas em JS, cadência pelo zoom, caixa da tela com margem e
// gravador de fontes (setData só quando o dado muda). Rodar: npm --prefix site run testar
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { caixaComMargem, chaveDaFeicao, dentroDaCaixa, escolherPilulas, intervaloDoQuadro, metrosPorPixel } from "../src/lib/mapa-pilulas.js";
import { criarGravadorDeFontes } from "../src/lib/mapa-fontes.js";

const pil = (chave, x, y, ps, largura = 40, altura = 22) => ({ chave, x, y, ps, largura, altura });

test("pílulas: sem sobreposição, todas aparecem", () => {
  const r = escolherPilulas([pil("a", 0, 0, 1), pil("b", 100, 0, 1), pil("c", 0, 100, 1)]);
  assert.deepEqual([...r].sort(), ["a", "b", "c"]);
});

test("pílulas: quem se sobrepõe perde para a menor prioridade (ps)", () => {
  const r = escolherPilulas([pil("repetido", 10, 5, 3), pil("favorita", 0, 0, 0), pil("primeiro", 20, 0, 1)]);
  assert.deepEqual([...r], ["favorita"]);
});

test("pílulas: encostadas mas sem cruzar contam como livres; a folga separa", () => {
  const juntas = [pil("a", 0, 0, 1), pil("b", 40, 0, 1)]; // bordas em x=20 exatamente
  assert.equal(escolherPilulas(juntas).size, 2);
  assert.equal(escolherPilulas(juntas, { folga: 4 }).size, 1);
});

test("pílulas: empate de prioridade é decidido pela chave (resultado estável, não pisca)", () => {
  const a = escolherPilulas([pil("x2", 5, 0, 1), pil("x1", 0, 0, 1)]);
  const b = escolherPilulas([pil("x1", 0, 0, 1), pil("x2", 5, 0, 1)]);
  assert.deepEqual([...a], ["x1"]);
  assert.deepEqual([...b], ["x1"]);
});

test("pílulas: pílula larga que atravessa várias células da grade ainda colide", () => {
  const r = escolherPilulas([pil("larga", 0, 0, 0, 300, 22), pil("na-ponta", 140, 0, 1)]);
  assert.deepEqual([...r], ["larga"]);
});

test("pílulas: mil veículos numa tela em tempo curto", () => {
  const itens = Array.from({ length: 1000 }, (_, i) => pil(`v${i}`, (i * 37) % 1280, (i * 53) % 800, i % 7));
  const t0 = performance.now();
  const r = escolherPilulas(itens);
  assert.ok(performance.now() - t0 < 100, "escolha rápida");
  assert.ok(r.size > 50 && r.size < 1000);
});

test("cadência: metros por pixel ÷ 12 m/s, entre 33 e 200 ms", () => {
  const lat = -22.9;
  // zoom 14 no Rio (tiles de 512 px): ~4,4 m/px -> ~367 ms -> teto de 200 ms
  assert.equal(intervaloDoQuadro({ lat, zoom: 14 }), 200);
  // zoom 16: ~1,1 m/px -> ~92 ms; zoom 17: ~0,55 m/px -> ~46 ms
  const z16 = intervaloDoQuadro({ lat, zoom: 16 });
  assert.ok(z16 > 85 && z16 < 100, `z16 = ${z16}`);
  const z17 = intervaloDoQuadro({ lat, zoom: 17 });
  assert.ok(z17 > 40 && z17 < 50, `z17 = ${z17}`);
  // zoom 18 ou mais: piso de 33 ms
  assert.equal(intervaloDoQuadro({ lat, zoom: 19.5 }), 33);
  assert.ok(Math.abs(metrosPorPixel(0, 0) - 78271.5) < 1);
});

test("cadência: mais de 150 na tela = no mínimo 80 ms; mais de 1.500 = não anima", () => {
  assert.equal(intervaloDoQuadro({ lat: -22.9, zoom: 19.5, visiveis: 150 }), 33);
  assert.equal(intervaloDoQuadro({ lat: -22.9, zoom: 19.5, visiveis: 151 }), 80);
  assert.equal(intervaloDoQuadro({ lat: -22.9, zoom: 14, visiveis: 400 }), 200);
  assert.equal(intervaloDoQuadro({ lat: -22.9, zoom: 16, visiveis: 1501 }), null);
});

test("caixa da tela com 15% de margem para cada lado", () => {
  const c = caixaComMargem({ oeste: -43.2, leste: -43.1, sul: -22.95, norte: -22.85 });
  assert.ok(Math.abs(c.oeste - -43.215) < 1e-9 && Math.abs(c.leste - -43.085) < 1e-9);
  assert.ok(Math.abs(c.sul - -22.965) < 1e-9 && Math.abs(c.norte - -22.835) < 1e-9);
  assert.ok(dentroDaCaixa([-43.21, -22.9], c));
  assert.ok(!dentroDaCaixa([-43.3, -22.9], c));
});

test("chave da feição: linha + ordem; sem ordem, a posição", () => {
  assert.equal(chaveDaFeicao({ properties: { linha: "474", ordem: "A1" }, geometry: { coordinates: [0, 0] } }), "474|A1");
  assert.equal(chaveDaFeicao({ properties: { linha: "474", ordem: "" }, geometry: { coordinates: [-43.123456, -22.9] } }), "474|-43.12346|-22.90000");
});

// --- Etapa 2: gravador de fontes ------------------------------------------------------------------
function mapaFalso(ids) {
  const fontes = new Map(ids.map((id) => [id, { id, gravacoes: 0, setData() { this.gravacoes += 1; } }]));
  return { fontes, getSource: (id) => fontes.get(id) };
}

test("gravador: grava na primeira vez e não regrava com as mesmas dependências", () => {
  const g = criarGravadorDeFontes();
  const m = mapaFalso(["tril", "trac"]);
  const trilhos = { linhas: [] };
  assert.equal(g.gravar(m, "tril", [trilhos, "metro,trem"], () => ({})), true);
  assert.equal(g.gravar(m, "tril", [trilhos, "metro,trem"], () => ({})), false);
  assert.equal(g.gravar(m, "tril", [trilhos, "metro"], () => ({})), true, "camada desligada regrava");
  assert.equal(g.gravar(m, "tril", [{ linhas: [] }, "metro"], () => ({})), true, "objeto novo (outro arquivo) regrava");
  assert.equal(m.fontes.get("tril").gravacoes, 3);
});

test("gravador: fonte que ainda não existe não grava e não guarda lembrança", () => {
  const g = criarGravadorDeFontes();
  const m = mapaFalso([]);
  assert.equal(g.gravar(m, "pts", [1], () => ({})), false);
  m.fontes.set("pts", { gravacoes: 0, setData() { this.gravacoes += 1; } });
  assert.equal(g.gravar(m, "pts", [1], () => ({})), true, "quando a fonte aparece, grava");
});

test("gravador: troca de tema (fonte nova) regrava uma vez", () => {
  const g = criarGravadorDeFontes();
  const m = mapaFalso(["bairro"]);
  const deps = [null];
  g.gravar(m, "bairro", deps, () => ({}));
  m.fontes.set("bairro", { gravacoes: 0, setData() { this.gravacoes += 1; } }); // setStyle refez a fonte
  assert.equal(g.gravar(m, "bairro", deps, () => ({})), true);
  assert.equal(g.gravar(m, "bairro", deps, () => ({})), false);
});

test("gravador: `montar` só roda quando vai gravar", () => {
  const g = criarGravadorDeFontes();
  const m = mapaFalso(["trac"]);
  let montagens = 0;
  const montar = () => (montagens++, {});
  g.gravar(m, "trac", ["x"], montar);
  g.gravar(m, "trac", ["x"], montar);
  assert.equal(montagens, 1);
});

// --- garantias de código (o que não dá para ver só com as funções puras) ----------------------------
const ler = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("Etapa 1: o laço da animação nunca escreve na fonte agrupada v-cidade", () => {
  const hook = ler("../src/components/ilhas/useMovimentoSuave.js");
  assert.doesNotMatch(hook, /getSource\(\s*['"]v-cidade['"]/);
  assert.doesNotMatch(hook, /'v-cidade'/);
  assert.match(hook, /escreverAnimada\(map\)/);
});

test("Etapa 1: v-anim sem agrupamento; v-cidade com agrupamento e camadas de veículo só até o zoom da animada", () => {
  const estilo = ler("../src/components/ilhas/mapa-estilo.js");
  assert.match(estilo, /addSource\('v-anim', \{ type: 'geojson', data: vazio \}\)/);
  assert.match(estilo, /addSource\('v-cidade', \{ type: 'geojson', data: vazio, cluster: true/);
  assert.match(estilo, /camadasDeVeiculos\('v-cidade', 'v-cidade', cores, \{[^}]*ate: ZOOM_ANIMADA/);
  assert.match(estilo, /camadasDeVeiculos\('v-anim', 'v-anim', cores, \{[^}]*desde: ZOOM_ANIMADA, soComPilula: true/);
  assert.match(estilo, /'icon-allow-overlap': Boolean\(sobrepor \|\| soComPilula\)/);
  assert.match(estilo, /'icon-ignore-placement': Boolean\(sobrepor \|\| soComPilula\)/);
});

test("Etapa 2: o redesenho do mapa passa todas as fontes fixas pelo gravador", () => {
  const vivo = ler("../src/components/ilhas/MapaVivo.jsx");
  const inicio = vivo.indexOf("function usarEstadoNoMapa(");
  const corpo = vivo.slice(inicio, vivo.indexOf("\nfunction Icone(", inicio));
  for (const id of ["tril", "cong", "trac", "trac-fav", "pts", "frente", "pts-todos", "perto", "bairro", "barcas-vivo"]) {
    assert.match(corpo, new RegExp(`gravador\\.gravar\\(map, '${id}'`), `fonte ${id} pelo gravador`);
  }
  assert.doesNotMatch(corpo, /fonte\('(tril|trac|pts|bairro|perto|frente)'\)\?\.setData/, "nenhum setData direto nas fontes fixas");
});

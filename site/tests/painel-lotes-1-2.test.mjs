// Lotes 1 e 2 da auditoria do painel (24/12/2026): o que contrariava a Nota Técnica e os gráficos de barras.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { linhaPrincipal, nomeComVariantes, somarVariantes } from "../src/lib/variantes.js";

const raiz = new URL("../src/", import.meta.url);
const ler = (c) => readFileSync(new URL(c, raiz), "utf-8").replace(/\r\n/g, "\n");
const fontes = readdirSync(raiz, { recursive: true })
  .map((f) => String(f).replaceAll("\\", "/"))
  .filter((f) => /\.(astro|jsx|js|ts)$/.test(f));

test("variantes: SV, SN, SP, SVA e o R do Sistema RIO voltam à linha principal; o resto fica igual", () => {
  for (const [c, b] of [["SP864", "864"], ["SV606", "606"], ["SVA665", "665"], ["SN007", "007"], ["809R", "809"], ["864", "864"]]) assert.equal(linhaPrincipal(c), b);
  for (const c of ["LECD150", "C3101", "GARAGEM", "TIG", "Y85", "(não informado)"]) assert.equal(linhaPrincipal(c), c);
});

test("variantes: soma, reordena, guarda os códigos e não mistura modos", () => {
  const r = somarVariantes(
    [
      { servico: "10", modo: "Ônibus", descricao: "A", media: 50 },
      { servico: "SP864", modo: "Ônibus", descricao: "parcial", media: 40 },
      { servico: "864", modo: "Ônibus", descricao: "principal", media: 30 },
      { servico: "864", modo: "Van", descricao: "van", media: 5 },
    ],
    ["media"],
  );
  assert.deepEqual(r.map((l) => [l.servico, l.modo, l.media]), [["864", "Ônibus", 70], ["10", "Ônibus", 50], ["864", "Van", 5]]);
  assert.equal(r[0].descricao, "principal");
  assert.equal(nomeComVariantes(r[0]), "864 + SP864");
  assert.equal(nomeComVariantes(r[1]), "10");
  assert.equal(nomeComVariantes({ servico: "685", variantes: ["SN685", "SV685"] }), "685 + 2 variantes");
});

test("site sem glosa por tecnologia nem promessa sobre exclusividade até a leitura dos documentos", () => {
  for (const f of fontes) {
    const t = ler(f);
    assert.doesNotMatch(t, /valor_glosado|\bglosas?\b/i, f);
    assert.doesNotMatch(t, /perder a exclusividade/i, f);
  }
});

test("subsídio: valor apurado não é chamado de pago", () => {
  for (const f of ["components/landing/SubsidioLinha.astro", "pages/subsidio.astro"]) assert.doesNotMatch(ler(f), /viagens pagas|sem pagamento/i, f);
});

test("frota: BRT fora da porcentagem de ar e da idade dos ônibus", () => {
  const t = ler("pages/frota.astro");
  assert.match(t, /const comAr = onibus\.filter/);
  assert.match(t, /const idades = onibus\.map/);
  assert.match(t, /percentual\(comAr, onibus\.length\)/);
});

test("Sistema RIO: as quatro páginas com nota por consórcio trazem o aviso", () => {
  for (const p of ["rankings", "consorcios", "comparar", "qualidade"]) assert.match(ler(`pages/${p}.astro`), /<AvisoSistemaRio \/>/, p);
});

test("barras: linha só onde há sequência, com nome na legenda", () => {
  const b = ler("components/graficos/Barras.jsx");
  assert.match(b, /linhaGuia = false/);
  assert.match(b, /Linha: liga o topo das barras/);
  assert.doesNotMatch(ler("components/ilhas/CompararIQT.jsx"), /linhaGuia/);
});

test("a página do subsídio não carrega nem os campos crus de glosa", () => {
  const t = ler("pages/subsidio.astro");
  assert.doesNotMatch(t, /\.\.\.l\b/);
});

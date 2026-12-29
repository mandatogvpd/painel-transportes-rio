// Auditoria de contas (28/12/2026): cada teste trava um erro de conta ou de texto que não pode voltar ao site.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";

const raiz = new URL("../src/", import.meta.url);
const ler = (c) => readFileSync(new URL(c, raiz), "utf-8").replace(/\s+/g, " ");
const textos = readdirSync(raiz, { recursive: true })
  .map((c) => c.replaceAll("\\", "/"))
  .filter((c) => /\.(astro|jsx|tsx|ts|js)$/.test(c));

test("penalidade: o corte é menos de 60% (e menos de 40%), nunca 'até'", () => {
  for (const c of textos) assert.doesNotMatch(ler(c), /até [46]0 ?%|[46]0 ?% ou menos/i, c);
  assert.match(ler("pages/glossario.astro"), /Abaixo de 60%, há penalidade; com exatamente 60%, não/);
});

test("eleição: a página diz que o dia fica fora da média e que outubro de 2026 foi puxado para cima", () => {
  assert.match(ler("pages/como-calculamos.astro"), /ponto facultativo e dia de eleição ficam de fora/);
  assert.match(ler("pages/subsidio.astro"), /domingo de eleição, os ônibus rodaram o dobro do previsto/);
});

test("multas: os totais dizem que incluem as canceladas", () => {
  assert.match(ler("pages/fiscalizacao.astro"), /Os totais incluem as multas que depois foram canceladas: \$\{inteiro\(canceladas\)\}/);
});

test("subsídio: nenhum valor por km digitado (mudou em 04/01/2026)", () => {
  for (const c of textos) assert.doesNotMatch(ler(c), /R\$ ?(3,06|4,08)/, c);
});

test("frota: a idade e o total dizem a data e que o BRT fica à parte", () => {
  const t = ler("pages/frota.astro");
  assert.match(t, /ônibus licenciados em \$\{data\(frota\[0\]\?\.data\)\}, sem o BRT/);
  assert.match(t, /idade média dos ônibus licenciados, sem o BRT \(pelo ano de fabricação\)/);
});

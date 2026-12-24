// Cumprimento nos picos: a conta (soma primeiro, divide depois) e o que o cartão promete.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { chegaramACem, cumprimento, mesesDoAno } from "../src/lib/pico.js";

const r = (mes, consorcio, dia, manha, tarde) => ({
  mes, consorcio,
  km_planejada: dia[0], km_apurada: dia[1],
  km_planejada_manha: manha[0], km_apurada_manha: manha[1],
  km_planejada_tarde: tarde[0], km_apurada_tarde: tarde[1],
});

test("o dia passa de 100% com os dois picos abaixo", () => {
  const c = cumprimento([r("2026-01", "A", [1000, 1030], [200, 180], [200, 176])]);
  assert.equal(c.manha, 0.9);
  assert.equal(c.tarde, 0.88);
  assert.equal(c.dia, 1.03);
  assert.ok(Math.abs(c.fora - 674 / 600) < 1e-9);
  assert.equal(c.partePico, 0.4);
});

test("soma antes de dividir, e sem plano não inventa número", () => {
  const c = cumprimento([r("2026-01", "A", [100, 100], [10, 10], [10, 10]), r("2026-01", "B", [900, 450], [90, 45], [90, 45])]);
  assert.equal(c.manha, 0.55);
  assert.equal(cumprimento([]).manha, null);
});

test("mesesDoAno e chegaramACem", () => {
  assert.deepEqual(mesesDoAno(["2025-11", "2025-12"]), ["2025-11", "2025-12"]);
  assert.deepEqual(mesesDoAno(["2025-12", "2026-01"]), ["2026-01"]);
  const cem = chegaramACem([r("2024-12", "A", [100, 100], [10, 10.1], [10, 9]), r("2026-01", "A", [100, 100], [10, 9], [10, 9])]);
  assert.deepEqual(cem.map((x) => x.mes), ["2024-12"]);
});

test("arquivos públicos do subsídio sem campo de glosa", { skip: !existsSync(new URL("../public/dados/subsidio/pico.json", import.meta.url)) }, () => {
  for (const f of ["subsidio/linhas", "subsidio/mensal_valor", "subsidio/pico", "landing/subsidio_desempenho"]) {
    assert.doesNotMatch(readFileSync(new URL(`../public/dados/${f}.json`, import.meta.url), "utf8"), /glosa/i, f);
  }
});

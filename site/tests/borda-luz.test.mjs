// Testes da parte matemática do Border Glow dos cartões de destaque (src/lib/borda-luz.js).
// Rodar: npm --prefix site run testar
import assert from "node:assert/strict";
import { test } from "node:test";

import { PROXIMIDADE, distanciaAoRetangulo, forcaDaBorda } from "../src/lib/borda-luz.js";

test("a distância é 0 dentro do cartão e na borda", () => {
  assert.equal(distanciaAoRetangulo(10, 10, 100, 50), 0);
  assert.equal(distanciaAoRetangulo(0, 0, 100, 50), 0);
  assert.equal(distanciaAoRetangulo(100, 50, 100, 50), 0);
});

test("a distância fora do cartão é até a borda mais próxima (ou o canto)", () => {
  assert.equal(distanciaAoRetangulo(-30, 10, 100, 50), 30);
  assert.equal(distanciaAoRetangulo(40, -12, 100, 50), 12);
  assert.equal(distanciaAoRetangulo(120, 20, 100, 50), 20);
  assert.ok(Math.abs(distanciaAoRetangulo(130, 80, 100, 50) - Math.hypot(30, 30)) < 1e-9);
});

test("a força é 1 dentro do cartão e zera na proximidade", () => {
  assert.equal(forcaDaBorda(0), 1);
  assert.equal(forcaDaBorda(-5), 1);
  assert.equal(forcaDaBorda(PROXIMIDADE), 0);
  assert.equal(forcaDaBorda(PROXIMIDADE + 80), 0);
});

test("a força cai com o quadrado da distância e nunca sai de 0 a 1", () => {
  assert.equal(forcaDaBorda(55, 110), 0.25);
  let anterior = 1;
  for (let d = 1; d <= 140; d += 7) {
    const f = forcaDaBorda(d, 110);
    assert.ok(f >= 0 && f <= 1, `fora de 0 a 1 em ${d}px`);
    assert.ok(f <= anterior, `não caiu em ${d}px`);
    anterior = f;
  }
});

test("sem proximidade, só o cursor dentro acende a borda", () => {
  assert.equal(forcaDaBorda(10, 0), 0);
  assert.equal(forcaDaBorda(0, 0), 1);
});

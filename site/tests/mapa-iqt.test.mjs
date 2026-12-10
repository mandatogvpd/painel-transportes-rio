import test from "node:test";
import assert from "node:assert/strict";
import { nivelDoIqt } from "../src/lib/mapa-iqt.js";

test("faixas do IQT", () => {
  assert.equal(nivelDoIqt(0.8).nivel, "otimo");
  assert.equal(nivelDoIqt(0.79).nivel, "medio");
  assert.equal(nivelDoIqt(0.6).nivel, "medio");
  assert.equal(nivelDoIqt(0.59).nivel, "baixo");
  assert.equal(nivelDoIqt(0.4).nivel, "baixo");
  assert.equal(nivelDoIqt(0.39).nivel, "ruim");
  assert.equal(nivelDoIqt(null), null);
});

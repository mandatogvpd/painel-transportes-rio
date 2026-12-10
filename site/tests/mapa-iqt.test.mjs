import test from "node:test";
import assert from "node:assert/strict";
import { nivelDoIqt } from "../src/lib/mapa-iqt.js";

test("faixas do IQT", () => {
  assert.equal(nivelDoIqt(0.8).nivel, "otimo");
  assert.equal(nivelDoIqt(0.79).nivel, "medio");
  assert.equal(nivelDoIqt(0.62).nivel, "medio");
  assert.equal(nivelDoIqt(0.61).nivel, "medio");
  assert.equal(nivelDoIqt(0.6).nivel, "baixo"); // ≤ 0,60 é vermelho, nunca amarelo
  assert.equal(nivelDoIqt(0.604).nivel, "baixo");
  assert.equal(nivelDoIqt(0.5).nivel, "baixo");
  assert.equal(nivelDoIqt(0.49).nivel, "ruim");
  assert.equal(nivelDoIqt(0.45).nivel, "ruim");
  assert.equal(nivelDoIqt(0.44).nivel, "critico");
  assert.equal(nivelDoIqt(null), null);
});

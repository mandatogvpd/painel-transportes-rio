// Letreiro de ônibus (matriz de pontos) do "Meus gastos": lib/mapa-led.js.
import assert from "node:assert/strict";
import { test } from "node:test";

import { LINHAS_DA_MATRIZ, pontosDoTexto } from "../src/lib/mapa-led.js";

test("pontosDoTexto: 'R$ 0,00' tem largura certa e todos os pontos dentro da grade de 7 linhas", () => {
  const { pontos, colunas } = pontosDoTexto("R$ 0,00");
  // R(5)+1 $(5)+1 espaço(3)+1 0(5)+1 ,(2)+1 0(5)+1 0(5) = 36 colunas
  assert.equal(colunas, 36);
  assert.ok(pontos.length > 40);
  for (const [x, y] of pontos) {
    assert.ok(x >= 0 && x < colunas && y >= 0 && y < LINHAS_DA_MATRIZ);
  }
});

test("pontosDoTexto: caractere desconhecido vira espaço; texto vazio não tem pontos", () => {
  assert.deepEqual(pontosDoTexto("").pontos, []);
  assert.equal(pontosDoTexto("R$\u00a05").colunas, pontosDoTexto("R$ 5").colunas);
});

// Dicas do mapa (posição) e quadros do tracejado das Barcas: lógica pura, sem navegador.
import test from 'node:test';
import assert from 'node:assert/strict';
import { posicionarDica } from '../src/lib/mapa-dicas.js';
import { QUADROS, baiaVisivel, quadroDoTracejado } from '../src/components/ilhas/animar-barcas.js';

const tela = { largura: 1280, altura: 800 };
const dica = { largura: 120, altura: 28 };

test('dica abaixo do elemento, centralizada', () => {
  const p = posicionarDica({ left: 600, top: 100, bottom: 144, width: 44 }, dica, tela);
  assert.equal(p.lado, 'abaixo');
  assert.equal(p.top, 152);
  assert.equal(p.left, 622 - 60);
});

test('sem espaço embaixo, vai para cima', () => {
  const p = posicionarDica({ left: 600, top: 760, bottom: 790, width: 44 }, dica, tela);
  assert.equal(p.lado, 'acima');
  assert.ok(p.top + dica.altura < 760);
});

test('nunca sai da tela pelas laterais', () => {
  const esq = posicionarDica({ left: 0, top: 100, bottom: 144, width: 20 }, dica, tela);
  assert.equal(esq.left, 8);
  const dir = posicionarDica({ left: 1270, top: 100, bottom: 144, width: 10 }, dica, tela);
  assert.equal(dir.left, 1280 - 8 - 120);
  assert.ok(dir.seta >= 12 && dir.seta <= 108);
});

test('tracejado das Barcas: 40 quadros do mesmo comprimento de período, sem valores negativos', () => {
  assert.equal(QUADROS.length, 40);
  for (const q of QUADROS) {
    assert.ok(q.every((n) => n >= 0));
    const soma = q.reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(soma - 4) < 0.01, `período 4, veio ${soma}`);
  }
  assert.deepEqual(quadroDoTracejado(0), [0, 0, 2.2, 1.8]);
});

test('baiaVisivel: só anima as Barcas quando a Baía aparece na tela', () => {
  assert.equal(baiaVisivel(-43.25, -22.95, -43.15, -22.88), true); // Centro e Niterói
  assert.equal(baiaVisivel(-43.60, -23.05, -43.45, -22.95), false); // Zona Oeste
  assert.equal(baiaVisivel(-44, -24, -42, -22), true); // cidade inteira
});

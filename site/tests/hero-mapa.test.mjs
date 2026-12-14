// Testes das contas do topo com o mapa (src/lib/hero-mapa.js).
// Rodar: npm --prefix site run testar
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  HERO_MAPA,
  aproximar,
  enquadrar,
  formatoDaTela,
  ordemDeCarga,
  pastaDosQuadros,
  progressoDaCortina,
  progressoDaSecao,
  quadroDoProgresso,
  quadroMaisProximo,
  temaDisponivel,
  urlDoQuadro,
} from "../src/lib/hero-mapa.js";

test("ajustes do topo dentro de faixas que funcionam", () => {
  assert.ok(HERO_MAPA.alturaVh > 100, "a seção precisa ser mais alta que a tela para haver rolagem");
  assert.ok(HERO_MAPA.lerp > 0 && HERO_MAPA.lerp <= 1);
  assert.ok(HERO_MAPA.cortina >= 0 && HERO_MAPA.cortina <= 1.5);
  assert.ok(HERO_MAPA.limiteRetrato > 0.5 && HERO_MAPA.limiteRetrato < 1);
});

test("acabamento do mapa: desfoque leve e grão/linhas dentro de 0 a 1", () => {
  const { desfoquePx, ruido } = HERO_MAPA.acabamento;
  // Desfoque "bem leve": acima de ~1,2 px o mapa vira imagem fora de foco (comparado no navegador).
  assert.ok(desfoquePx >= 0 && desfoquePx <= 1.2, "desfoque bem leve, em px CSS");
  for (const [nome, v] of Object.entries(ruido)) {
    assert.ok(typeof v === "number" && v >= 0 && v <= 1, `${nome} do ruído entre 0 e 1`);
  }
});

test("progresso vai de 0 (topo da seção no palco) a 1 (fim do percurso) e não passa disso", () => {
  // Seção de 3000px, palco de 800px fixo a 61px do topo: percurso de 2200px.
  assert.equal(progressoDaSecao(61, 3000, 800, 61), 0);
  assert.equal(progressoDaSecao(500, 3000, 800, 61), 0);
  assert.equal(progressoDaSecao(61 - 1100, 3000, 800, 61), 0.5);
  assert.equal(progressoDaSecao(61 - 2200, 3000, 800, 61), 1);
  assert.equal(progressoDaSecao(-9999, 3000, 800, 61), 1);
  // Seção sem percurso (topo estático): sempre 0.
  assert.equal(progressoDaSecao(-200, 800, 800, 61), 0);
});

test("quadro acompanha o progresso nos dois sentidos, do 1º ao último", () => {
  assert.equal(quadroDoProgresso(0, 190), 1);
  assert.equal(quadroDoProgresso(1, 190), 190);
  assert.equal(quadroDoProgresso(0.5, 190), 96);
  assert.equal(quadroDoProgresso(-0.2, 190), 1);
  assert.equal(quadroDoProgresso(1.3, 190), 190);
  const ida = [0, 0.25, 0.5, 0.75, 1].map((p) => quadroDoProgresso(p, 190));
  const volta = [1, 0.75, 0.5, 0.25, 0].map((p) => quadroDoProgresso(p, 190));
  assert.deepEqual(volta, [...ida].reverse());
});

test("lerp aproxima aos poucos e encosta no alvo", () => {
  let atual = 0;
  const passos = [];
  for (let i = 0; i < 200 && atual !== 1; i++) {
    atual = aproximar(atual, 1, 0.12);
    passos.push(atual);
  }
  assert.ok(passos[0] > 0 && passos[0] < 0.2, "primeiro passo pequeno");
  assert.equal(atual, 1, "chega ao alvo em vez de ficar oscilando");
  assert.equal(aproximar(0.5, 0.2, 0.12) < 0.5, true, "também volta (rolagem para cima)");
});

test("enquadramento cover encostado à direita, sem distorcer", () => {
  // Tela 16:10 mais alta que o quadro 16:9: corta à esquerda, nada sobra embaixo.
  const a = enquadrar(1440, 900, 1920, 1080, 2.1);
  assert.equal(a.x + a.largura, 1440, "encostado à direita");
  assert.equal(a.altura, 900);
  assert.ok(a.x < 0, "corta o excesso à esquerda");
  assert.ok(Math.abs(a.largura / a.altura - 1920 / 1080) < 1e-9, "mesma proporção");
  // Tela mais larga que o quadro: cobre a largura e corta igual em cima e embaixo.
  const b = enquadrar(1920, 1000, 1920, 1080, 2.1);
  assert.equal(b.largura, 1920);
  assert.equal(b.x, 0);
  assert.ok(b.y < 0, "corta em cima e embaixo");
  assert.ok(Math.abs(-b.y - (b.y + b.altura - 1000)) < 1e-9, "corte simétrico");
});

test("formato retrato centralizado: corta igual dos dois lados", () => {
  // Celular 390×844 com o quadro em retrato 638×1080: cobre a altura e corta as laterais por igual.
  const r = enquadrar(390, 844, 638, 1080, Infinity, 0.5);
  assert.ok(Math.abs(r.altura - 844) < 1e-9);
  assert.ok(r.x < 0);
  assert.ok(Math.abs(-r.x - (r.x + r.largura - 390)) < 1e-9, "corte simétrico");
});

test("celular em pé usa os quadros em retrato; telas deitadas, os em paisagem", () => {
  const { limiteRetrato } = HERO_MAPA;
  assert.equal(formatoDaTela(390, 844, limiteRetrato, true), "retrato");
  assert.equal(formatoDaTela(768, 1024, limiteRetrato, true), "retrato");
  assert.equal(formatoDaTela(1440, 900, limiteRetrato, true), "paisagem");
  assert.equal(formatoDaTela(844, 390, limiteRetrato, true), "paisagem");
  assert.equal(formatoDaTela(390, 844, limiteRetrato, false), "paisagem", "sem retrato gerado");
  assert.equal(formatoDaTela(390, 0, limiteRetrato, true), "paisagem");
  assert.equal(pastaDosQuadros("dark", "retrato"), "dark-retrato");
  assert.equal(pastaDosQuadros("light", "paisagem"), "light");
});

test("em tela ultrawide o mapa para de crescer e a esquerda fica com a cor de fundo", () => {
  const r = enquadrar(3440, 1380, 1920, 1080, 2.1);
  assert.equal(r.x + r.largura, 3440, "encostado à direita");
  assert.ok(r.x > 0, "sobra espaço à esquerda (pintado com a cor da borda)");
  assert.ok(Math.abs(r.largura - 1380 * 2.1) < 1e-9);
});

test("ordem de carga começa pelos pedidos, cobre todos uma vez só e espalha a amostra", () => {
  const ordem = ordemDeCarga(190, [96, 1]);
  assert.deepEqual(ordem.slice(0, 2), [96, 1]);
  assert.equal(ordem.length, 190);
  assert.equal(new Set(ordem).size, 190);
  assert.ok(ordem.includes(190));
  // Logo no começo já há quadros espalhados pela animação toda.
  const inicio = ordem.slice(0, 14);
  assert.ok(Math.max(...inicio) - Math.min(...inicio) > 150);
});

test("sem o quadro pedido, usa o carregado mais próximo", () => {
  const carregados = [];
  carregados[1] = true;
  carregados[50] = true;
  carregados.length = 191;
  assert.equal(quadroMaisProximo(carregados, 40), 50);
  assert.equal(quadroMaisProximo(carregados, 20), 1);
  assert.equal(quadroMaisProximo([], 10), null);
});

test("tema: escuro só quando a página pede e existe; senão claro", () => {
  assert.equal(temaDisponivel("dark", ["light", "dark"]), "dark");
  assert.equal(temaDisponivel("light", ["light", "dark"]), "light");
  assert.equal(temaDisponivel("dark", ["light"]), "light");
  assert.equal(temaDisponivel("light", ["dark"]), "dark");
  assert.equal(temaDisponivel("light", []), null);
});

test("endereço do quadro tem 4 dígitos e a versão", () => {
  assert.equal(urlDoQuadro("light", 7, "abc123"), "/frames/light/frame_0007.webp?v=abc123");
  assert.equal(urlDoQuadro("dark-retrato", 95, "f0"), "/frames/dark-retrato/frame_0095.webp?v=f0");
});

test("cortina só começa quando o vídeo acaba e termina quando o mapa solta", () => {
  // Seção de 3800px com 800px de cortina, palco de 800px no topo: vídeo nos primeiros 2200px.
  assert.equal(progressoDaSecao(-2200, 3800 - 800, 800), 1, "o vídeo acaba antes da cortina");
  assert.equal(progressoDaCortina(-1100, 3800, 800, 800), 0, "no meio do vídeo, cortina parada");
  assert.equal(progressoDaCortina(-2200, 3800, 800, 800), 0);
  assert.equal(progressoDaCortina(-2600, 3800, 800, 800), 0.5);
  assert.equal(progressoDaCortina(-3000, 3800, 800, 800), 1, "o mapa solta com a cortina fechada");
  assert.equal(progressoDaCortina(-9999, 3800, 800, 800), 1);
  // Sem cortina ("reduzir movimento"): sempre 0.
  assert.equal(progressoDaCortina(-9999, 800, 800, 0), 0);
});

test("ordemDeCarga em conexão lenta (passo mínimo 8) só traz os quadros espaçados, sem repetir", () => {
  const completa = ordemDeCarga(190, [96, 1]);
  const leve = ordemDeCarga(190, [96, 1], 8);
  assert.ok(leve.length < completa.length / 6, `leve=${leve.length} completa=${completa.length}`);
  assert.equal(new Set(leve).size, leve.length);
  assert.deepEqual(leve.slice(0, 2), [96, 1]);
  assert.ok(leve.includes(190));
  // o que a ordem leve traz é sempre um começo da ordem completa (mesma prioridade)
  assert.deepEqual(ordemDeCarga(190, [96, 1], 1), completa);
});

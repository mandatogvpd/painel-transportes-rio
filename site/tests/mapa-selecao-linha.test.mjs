// Linha escolhida no mapa (18/12/2026): só o traçado dela fica na tela, as camadas voltam ao fechar, e o traçado usa uma cor
// viva com contorno nítido nos dois temas. Rodar: npm --prefix site run testar
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { camadasDaSelecao, camadasPadrao, trilhosLigados } from "../src/lib/mapa-camadas.js";
import { contraste } from "../src/lib/mapa-pilula.js";
import { CONTORNO_FORTE, FUNDO_DO_MAPA, TRACADO_ESCOLHIDO, corDoTracadoEscolhido, estiloDoTracadoEscolhido, saturacao } from "../src/lib/mapa-tracado.js";

const ler = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("linha escolhida: some metrô, trem, VLT, Barcas, Barcas ao vivo e traçados favoritos", () => {
  const camadas = camadasPadrao();
  const s = camadasDaSelecao(camadas, "249");
  assert.deepEqual(s.trilhos, []);
  assert.equal(s.barcasAoVivo, false);
  assert.equal(s.tracadosFavoritos, false);
  // As escolhas da pessoa não são tocadas.
  assert.deepEqual(camadas, camadasPadrao());
});

test("ao fechar a linha, o mapa volta exatamente ao que a pessoa tinha ligado", () => {
  const camadas = { ...camadasPadrao(), trem: false, barcas: false };
  const antes = camadasDaSelecao(camadas, null);
  camadasDaSelecao(camadas, "249");
  const depois = camadasDaSelecao(camadas, null);
  assert.deepEqual(depois, antes);
  assert.deepEqual(depois.trilhos, trilhosLigados(camadas));
  assert.deepEqual(depois.trilhos, ["vlt", "metro"]);
  assert.equal(depois.barcasAoVivo, false);
  assert.equal(depois.tracadosFavoritos, true);
  assert.equal(camadasDaSelecao(camadasPadrao(), null).barcasAoVivo, true);
});

test("o mapa usa camadasDaSelecao para trilhos, Barcas ao vivo e traçados favoritos", () => {
  const fonte = ler("../src/components/ilhas/MapaVivo.jsx");
  assert.match(fonte, /const selecao = camadasDaSelecao\(e\.camadas, e\.linha, e\.foco, e\.opcoes\)/);
  assert.match(fonte, /const trilhos = selecao\.trilhos/);
  assert.match(fonte, /selecao\.tracadosFavoritos/);
  assert.match(fonte, /selecao\.barcasAoVivo/);
  assert.doesNotMatch(fonte, /setCamadas\([^)]*linha/, "escolher uma linha não muda as camadas da pessoa");
});

test("traçado escolhido: núcleo com contraste forte sobre o fundo e sobre o contorno, nos dois temas", () => {
  for (const tema of ["claro", "escuro"]) {
    const t = TRACADO_ESCOLHIDO[tema];
    assert.ok(contraste(t.nucleo, FUNDO_DO_MAPA[tema]) >= 4.5, `${tema}: núcleo x fundo`);
    assert.ok(contraste(t.nucleo, t.contorno) >= 4.5, `${tema}: núcleo x contorno`);
  }
  assert.equal(TRACADO_ESCOLHIDO.claro.nucleo, "#005a91");
  assert.equal(TRACADO_ESCOLHIDO.escuro.nucleo, "#00bce8");
  assert.equal(TRACADO_ESCOLHIDO.escuro.contorno, "#0e2c4f");
});

test("cor pessoal: vale sempre que for viva; cinza ou inválida cai na cor do tema", () => {
  assert.equal(corDoTracadoEscolhido(null, "claro"), "#005a91");
  assert.equal(corDoTracadoEscolhido(null, "escuro"), "#00bce8");
  assert.equal(corDoTracadoEscolhido("#c2185b", "claro"), "#c2185b");
  assert.equal(corDoTracadoEscolhido("#9e9e9e", "claro"), "#005a91", "cinza");
  // pente-fino 18/12/2026: cor que some no fundo fica, com contorno forte (antes virava a cor do tema)
  assert.equal(corDoTracadoEscolhido("#ffe082", "claro"), "#ffe082", "amarelo claro no claro, com contorno marinho");
  assert.equal(corDoTracadoEscolhido("#1a237e", "escuro"), "#1a237e", "marinho no escuro, com contorno branco");
  assert.equal(corDoTracadoEscolhido("#ffda00", "escuro"), "#ffda00");
  assert.equal(corDoTracadoEscolhido("não é cor", "claro"), "#005a91");
  assert.equal(saturacao("#808080"), 0);
});

test("laranja e amarelo (pente-fino 18/12/2026): a cor escolhida aparece nos dois temas, com contorno legível", () => {
  const laranja = "#f28c00";
  const amarelo = "#ffda00";
  // claro: as duas somem no fundo claro, então ganham o contorno marinho #0E2C4F, reforçado
  for (const cor of [laranja, amarelo]) {
    const e = estiloDoTracadoEscolhido(cor, "claro");
    assert.deepEqual(e, { nucleo: cor, contorno: "#0e2c4f", reforcado: true }, `claro ${cor}`);
    assert.ok(contraste(e.nucleo, e.contorno) >= 3 && contraste(e.contorno, FUNDO_DO_MAPA.claro) >= 3, `claro ${cor}: contraste`);
  }
  // escuro: contrastam com o fundo marinho; ficam com o contorno normal do tema (#0E2C4F)
  for (const cor of [laranja, amarelo]) {
    const e = estiloDoTracadoEscolhido(cor, "escuro");
    assert.deepEqual(e, { nucleo: cor, contorno: "#0e2c4f", reforcado: false }, `escuro ${cor}`);
    assert.ok(contraste(e.nucleo, FUNDO_DO_MAPA.escuro) >= 3 && contraste(e.nucleo, e.contorno) >= 3, `escuro ${cor}: contraste`);
  }
  assert.equal(CONTORNO_FORTE.claro, "#0e2c4f");
});

test("paleta da 'Cor no seu mapa': toda cor aparece como escolhida e fica legível (núcleo ou contorno com 3:1 sobre o fundo)", () => {
  const cartao = ler("../src/components/ilhas/CartaoLinha.jsx");
  const paleta = [...cartao.matchAll(/\['(#[0-9a-f]{6})', '[^']+'\]/gi)].map((m) => m[1].toLowerCase());
  assert.ok(paleta.length >= 7 && paleta.includes("#f28c00") && paleta.includes("#ffda00"));
  for (const tema of ["claro", "escuro"]) {
    for (const cor of paleta) {
      const e = estiloDoTracadoEscolhido(cor, tema);
      assert.equal(e.nucleo, cor, `${tema} ${cor}: a cor escolhida é a que aparece`);
      assert.ok(contraste(e.nucleo, e.contorno) >= 3, `${tema} ${cor}: núcleo x contorno`);
      assert.ok(contraste(e.nucleo, FUNDO_DO_MAPA[tema]) >= 3 || contraste(e.contorno, FUNDO_DO_MAPA[tema]) >= 3, `${tema} ${cor}: legível no fundo`);
    }
  }
});

test("estilo: brilho, contorno espesso e núcleo do traçado escolhido saem de TRACADO_ESCOLHIDO", () => {
  const estilo = ler("../src/components/ilhas/mapa-estilo.js");
  assert.match(estilo, /id: 'trac-brilho'/);
  assert.match(estilo, /id: 'trac-contorno'[^\n]*\['get', 'contorno'\][^\n]*tracado\.contorno/);
  assert.match(estilo, /id: 'trac-sel'[^\n]*tracado\.nucleo/);
  const ordem = ["trac-brilho", "trac-contorno", "trac-sel", "trac-setas"].map((id) => estilo.indexOf(`id: '${id}'`));
  assert.deepEqual([...ordem].sort((a, b) => a - b), ordem, "brilho por baixo, setas por cima");
});

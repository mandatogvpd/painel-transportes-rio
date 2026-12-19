// Camadas religáveis com uma linha aberta (Rodada A, 18/12/2026): ao abrir a linha os chips aparecem desligados, a pessoa religa o
// que quiser e ele volta na hora junto com a linha; ao fechar, as escolhas de antes voltam inteiras. Rodar: npm --prefix site run testar
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { FOCO_DA_LINHA, camadasDaSelecao, camadasNaTela, camadasPadrao, focoDaLinha, linhaIsolada, mudarFoco } from "../src/lib/mapa-camadas.js";

const ler = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("abrir a linha: os chips aparecem desligados e as escolhas guardadas não mudam", () => {
  const camadas = camadasPadrao();
  const opcoes = { tracadoMinhas: true, soMinhas: false };
  const tela = camadasNaTela(camadas, opcoes, "232", null);
  for (const id of ["onibus", "brt", "vlt", "metro", "trem", "barcas"]) assert.equal(tela.camadas[id], false, id);
  assert.equal(tela.opcoes.tracadoMinhas, false);
  assert.equal(tela.camadas.pontos, true, "Todos os pontos não entra no foco");
  assert.deepEqual(camadas, camadasPadrao());
  assert.equal(opcoes.tracadoMinhas, true);
  const s = camadasDaSelecao(camadas, "232", null, opcoes);
  assert.deepEqual(s.trilhos, []);
  assert.equal(s.barcasAoVivo, false);
  assert.equal(s.tracadosFavoritos, false);
  assert.equal(s.outrosVeiculos.size, 0);
  assert.equal(linhaIsolada(null, "232"), true);
});

test("religar um modal nas Camadas com a linha aberta: ele volta na hora, junto com a linha", () => {
  const camadas = camadasPadrao();
  let foco = mudarFoco(null, "232", { metro: true });
  let s = camadasDaSelecao(camadas, "232", foco, {});
  assert.deepEqual(s.trilhos, ["metro"]);
  foco = mudarFoco(foco, "232", { barcas: true, onibus: true, tracadoMinhas: true });
  s = camadasDaSelecao(camadas, "232", foco, {});
  assert.deepEqual(s.trilhos, ["metro", "barcas"]);
  assert.equal(s.barcasAoVivo, true);
  assert.equal(s.tracadosFavoritos, true);
  assert.deepEqual([...s.outrosVeiculos], ["onibus"]);
  assert.equal(linhaIsolada(foco, "232"), false, "outros ônibus voltaram, esmaecidos");
  // Religar no foco vale mesmo para o que estava desligado antes de abrir a linha: é escolha da pessoa agora.
  const semTrem = { ...camadasPadrao(), trem: false };
  assert.deepEqual(camadasDaSelecao(semTrem, "232", mudarFoco(null, "232", { trem: true }), {}).trilhos, ["trem"]);
});

test("fechar a linha devolve exatamente as escolhas de antes; outra linha começa do foco padrão", () => {
  const camadas = { ...camadasPadrao(), trem: false, barcas: false };
  const antes = camadasDaSelecao(camadas, null);
  const foco = mudarFoco(null, "232", { metro: true, vlt: true, onibus: true });
  camadasDaSelecao(camadas, "232", foco, {});
  assert.deepEqual(camadasDaSelecao(camadas, null, foco), antes);
  assert.deepEqual(camadasNaTela(camadas, { tracadoMinhas: true }, null, foco), { camadas, opcoes: { tracadoMinhas: true } });
  assert.equal(focoDaLinha(foco, "100"), FOCO_DA_LINHA, "outra linha não herda o foco");
  assert.equal(focoDaLinha(foco, null), null);
  assert.throws(() => { FOCO_DA_LINHA.metro = true; });
});

test("o mapa liga chips, isolar e traçado das minhas linhas ao foco da linha aberta", () => {
  const mapa = ler("../src/components/ilhas/MapaVivo.jsx");
  assert.match(mapa, /onMudarCamada=\{mudarCamada\}/);
  assert.match(mapa, /camadas=\{tela\.camadas\}/);
  assert.match(mapa, /opcoes=\{tela\.opcoes\}/);
  assert.match(mapa, /if \(linha && id !== 'pontos'\) setFoco\(\(f\) => mudarFoco\(f, linha, \{ \[id\]: ligada \}\)\)/);
  assert.match(mapa, /setFoco\(null\)/, "fechar a linha esquece o foco");
  assert.match(mapa, /isolar=\{linhaIsolada\(foco, linha\)\}/);
  assert.doesNotMatch(mapa, /setIsolar/);
  const painel = ler("../src/components/ilhas/CamadasPainel.jsx");
  assert.match(painel, /ao fechar a linha, volta tudo como estava/);
});

// Fluidez do mapa (rodada de 14/12/2026): par "ant → atual" na abertura, GPS contínuo com 3 estados e volta à aba sem reset.
import assert from "node:assert/strict";
import { test } from "node:test";

import { DURACAO_CAMERA_MS, LIMIAR_BUSCA_M, LIMIAR_CAMERA_M, OPCOES_GPS, criarRastreioGps, passoDoRastreio, proximoModoGps } from "../src/lib/mapa-gps.js";
import { decidirVoltaDaAba } from "../src/lib/mapa-aba.js";
import { estabilizarRetrato, prepararMemoria, retratoAnterior } from "../src/lib/mapa-movimento.js";
import { chaveDeCelulas } from "../src/lib/mapa-pontos-vista.js";

// --- par ant → atual ------------------------------------------------------------------------------
const GERADO = "2026-12-14T15:00:00Z";
const retrato = (extra = {}) => ({
  gerado_em: GERADO,
  linhas: ["636"],
  v: [
    [0, 0, -22.901, -43.2, 90, 5, "A1"], // andou ~110 m
    [0, 1, -22.95, -43.25, 10, 8, "B2"], // sem leitura anterior
  ],
  ant: [[0, -22.9, -43.2, 35]],
  ...extra,
});

test("retratoAnterior: monta o retrato de antes só com as posições reais de ant", () => {
  const antes = retratoAnterior(retrato());
  assert.equal(antes.v.length, 1);
  assert.deepEqual(antes.v[0], [0, 0, -22.9, -43.2, 90, 35, "A1"]);
  assert.equal(antes.ant, undefined);
  assert.equal(retratoAnterior({ ...retrato(), ant: [] }), null);
  assert.equal(retratoAnterior({ ...retrato(), ant: undefined }), null);
  assert.equal(retratoAnterior({ ...retrato(), ant: [[9, -22.9, -43.2, 35]] }), null); // índice que não existe
});

test("prepararMemoria: na abertura o 1º retrato já tem um intervalo real (anterior → atual), sem esperar o 2º", () => {
  const memoria = new Map();
  const vivo = retrato();
  prepararMemoria(memoria, vivo, () => null);
  assert.equal(memoria.size, 1);
  const estavel = estabilizarRetrato(memoria, vivo, () => null);
  const [, , lat, , , , , intervaloMs] = estavel.v[0];
  assert.equal(lat, -22.901); // a posição atual é a lida agora
  assert.equal(intervaloMs, 30_000); // 35 s − 5 s: o intervalo REAL entre as duas leituras
  // O veículo sem par segue com o intervalo padrão (nada inventado).
  assert.equal(estavel.v[1].length, 8);
});

test("prepararMemoria: com memória e sem pausa longa não mexe; com pausa longa recomeça das leituras reais", () => {
  const memoria = new Map();
  estabilizarRetrato(memoria, retrato({ ant: [] }), () => null);
  const antes = [...memoria.entries()];
  prepararMemoria(memoria, retrato(), () => null);
  assert.deepEqual([...memoria.entries()], antes);
  prepararMemoria(memoria, retrato(), () => null, { pausaLonga: true });
  assert.equal(memoria.size, 1);
});

// --- GPS contínuo ---------------------------------------------------------------------------------
test("GPS: os 3 estados do botão e as transições", () => {
  assert.equal(proximoModoGps("desligado", "toque"), "acompanhando");
  assert.equal(proximoModoGps("acompanhando", "arrastou"), "livre");
  assert.equal(proximoModoGps("livre", "toque"), "acompanhando"); // centraliza e trava de novo
  assert.equal(proximoModoGps("acompanhando", "toque"), "desligado");
  assert.equal(proximoModoGps("livre", "limpar"), "desligado");
  assert.equal(proximoModoGps("acompanhando", "limpar"), "desligado");
  assert.equal(proximoModoGps("desligado", "arrastou"), "desligado");
  assert.equal(proximoModoGps("livre", "arrastou"), "livre");
});

test("GPS: câmera só com mais de ~12 m e só acompanhando; busca só com mais de ~45 m", () => {
  const base = { lat: -22.9, lon: -43.2 };
  const passoM = (metros) => ({ lat: base.lat + metros / 111_320, lon: base.lon });
  const ref = { camera: base, busca: base };
  assert.deepEqual(passoDoRastreio({ modo: "acompanhando", ref, pos: passoM(5) }), { camera: false, busca: false });
  assert.deepEqual(passoDoRastreio({ modo: "acompanhando", ref, pos: passoM(LIMIAR_CAMERA_M + 3) }), { camera: true, busca: false });
  assert.deepEqual(passoDoRastreio({ modo: "acompanhando", ref, pos: passoM(LIMIAR_BUSCA_M + 5) }), { camera: true, busca: true });
  // Livre: a câmera não segue, mas a busca continua valendo.
  assert.deepEqual(passoDoRastreio({ modo: "livre", ref, pos: passoM(LIMIAR_BUSCA_M + 5) }), { camera: false, busca: true });
  assert.ok(DURACAO_CAMERA_MS > 0 && DURACAO_CAMERA_MS < 1500);
});

function ambienteFalso() {
  const chamadas = { watch: [], clear: [] };
  let proximoId = 1;
  const geolocation = {
    watchPosition(ok, erro, opcoes) {
      const id = proximoId++;
      chamadas.watch.push({ id, ok, erro, opcoes });
      return id;
    },
    clearWatch: (id) => chamadas.clear.push(id),
  };
  const ouvintes = new Set();
  const documento = {
    hidden: false,
    addEventListener: (tipo, f) => tipo === "visibilitychange" && ouvintes.add(f),
    removeEventListener: (tipo, f) => tipo === "visibilitychange" && ouvintes.delete(f),
    esconder(h) {
      documento.hidden = h;
      for (const f of [...ouvintes]) f();
    },
  };
  return { geolocation, documento, chamadas, ouvintes };
}
const leitura = (lat, lon, accuracy = 20) => ({ coords: { latitude: lat, longitude: lon, accuracy } });

test("GPS: watchPosition com alta precisão, aceita leituras e limpa tudo ao parar", () => {
  const { geolocation, documento, chamadas, ouvintes } = ambienteFalso();
  const lidas = [];
  const r = criarRastreioGps({ geolocation, documento, aoPosicao: (p, primeira) => lidas.push([p, primeira]), aoErro: () => {} });
  assert.equal(r.ativo, false);
  r.iniciar();
  assert.equal(chamadas.watch.length, 1);
  assert.deepEqual(chamadas.watch[0].opcoes, { enableHighAccuracy: true, maximumAge: 5_000, timeout: 15_000 });
  assert.deepEqual(OPCOES_GPS, chamadas.watch[0].opcoes);
  chamadas.watch[0].ok(leitura(-22.9, -43.2, 30));
  chamadas.watch[0].ok(leitura(-22.9001, -43.2, 12));
  assert.deepEqual(lidas.map(([, primeira]) => primeira), [true, false]);
  assert.deepEqual(lidas[1][0], { lat: -22.9001, lon: -43.2, precisao: 12 });
  r.iniciar(); // idempotente: um watch só
  assert.equal(chamadas.watch.length, 1);
  r.parar();
  assert.deepEqual(chamadas.clear, [1]);
  assert.equal(r.ativo, false);
  assert.equal(ouvintes.size, 0);
});

test("GPS: aba escondida pausa o watch (bateria) e ao voltar retoma; permissão negada para sozinho", () => {
  const { geolocation, documento, chamadas } = ambienteFalso();
  const erros = [];
  const r = criarRastreioGps({ geolocation, documento, aoPosicao: () => {}, aoErro: (e, p) => erros.push([e.code, p]) });
  r.iniciar();
  documento.esconder(true);
  assert.deepEqual(chamadas.clear, [1]);
  assert.equal(r.observando, false);
  assert.equal(r.ativo, true); // o modo continua; só o relógio do GPS dorme
  documento.esconder(false);
  assert.equal(chamadas.watch.length, 2);
  assert.equal(r.observando, true);
  chamadas.watch[1].erro({ code: 1 });
  assert.deepEqual(erros, [[1, true]]);
  assert.equal(r.ativo, false);
  assert.deepEqual(chamadas.clear, [1, 2]);
});

test("GPS: iniciar com a aba já escondida só liga o watch ao voltar", () => {
  const { geolocation, documento, chamadas } = ambienteFalso();
  documento.hidden = true;
  const r = criarRastreioGps({ geolocation, documento, aoPosicao: () => {} });
  r.iniciar();
  assert.equal(chamadas.watch.length, 0);
  documento.esconder(false);
  assert.equal(chamadas.watch.length, 1);
  r.parar();
});

// --- volta à aba ----------------------------------------------------------------------------------
test("volta à aba: saída curta ou leitura fresca não faz nada (sem pedido, sem aviso)", () => {
  assert.deepEqual(decidirVoltaDaAba({ ausenteMs: 5_000, idadeLeituraMs: 40_000 }), { buscar: false, avisarJa: false });
  assert.deepEqual(decidirVoltaDaAba({ ausenteMs: 14_999, idadeLeituraMs: 14_999 }), { buscar: false, avisarJa: false });
  assert.deepEqual(decidirVoltaDaAba({ ausenteMs: 60_000, idadeLeituraMs: 8_000 }), { buscar: false, avisarJa: false });
  assert.deepEqual(decidirVoltaDaAba({ ausenteMs: null, idadeLeituraMs: 90_000 }), { buscar: false, avisarJa: false }); // foco da janela não conta
});

test("volta à aba: ausência longa busca em silêncio; só avisa já se o sinal na tela passa de 60 s", () => {
  assert.deepEqual(decidirVoltaDaAba({ ausenteMs: 20_000, idadeLeituraMs: 25_000 }), { buscar: true, avisarJa: false });
  assert.deepEqual(decidirVoltaDaAba({ ausenteMs: 40_000, idadeLeituraMs: 55_000 }), { buscar: true, avisarJa: false });
  assert.deepEqual(decidirVoltaDaAba({ ausenteMs: 300_000, idadeLeituraMs: 310_000 }), { buscar: true, avisarJa: true });
  assert.deepEqual(decidirVoltaDaAba({ ausenteMs: 20_000, idadeLeituraMs: Infinity }), { buscar: true, avisarJa: true });
});

test("volta à aba: o retrato novo depois de uma ausência não zera a memória à toa (só recomeça pelo par ant → atual)", () => {
  const memoria = new Map();
  estabilizarRetrato(memoria, retrato({ ant: [] }), () => null);
  // Ausência curta: o retrato seguinte entra normalmente, na memória existente.
  const tamanho = memoria.size;
  prepararMemoria(memoria, retrato({ gerado_em: "2026-12-14T15:00:12Z" }), () => null, { pausaLonga: false });
  assert.equal(memoria.size, tamanho);
});

// --- pontos por célula ---------------------------------------------------------------------------
test("pontos da tela: mesma lista de células (em qualquer ordem) gera a mesma chave, e nada é refeito", () => {
  assert.equal(chaveDeCelulas(["b", "a", "c"]), chaveDeCelulas(["c", "b", "a"]));
  assert.notEqual(chaveDeCelulas(["a", "b"]), chaveDeCelulas(["a", "b", "c"]));
});

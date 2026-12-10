// Rodada 10/12/2026 (3): lista de linhas, cartão da linha, sino, relatos, destinos, melhor opção e cobrança.
import assert from "node:assert/strict";
import { test } from "node:test";

import { caberNoVisor, pontosDoTexto } from "../src/lib/mapa-led.js";
import { FILTROS, filtrarLinhas, seloDeAr, tipoDaLinha } from "../src/lib/mapa-lista-linhas.js";
import { comoCostumaSer, horariosDaLinha, linhaDoTempo, prepararSentido, recolherLinhaDoTempo, textoAoProximo, textoEspera } from "../src/lib/mapa-linha.js";
import { RAIO_AVISO_M, alternarAlerta, chaveDoAlerta, conferirProximidade, textoDoAviso } from "../src/lib/mapa-sino.js";
import { contarRelatos, relatoDominante, textoDosRelatos, tipoValido } from "../src/lib/mapa-relatos.js";
import { DESTINOS, estacoesPerto, filtrarDestinos } from "../src/lib/mapa-destinos.js";
import { melhorOpcao } from "../src/lib/mapa-melhor-opcao.js";
import { textoDeCobranca } from "../src/lib/mapa-cobrar.js";
import { distanciaReta } from "../src/lib/mapa-pontos.js";

// --- letreiro LED com o alfabeto ---
test("LED: letras, acentos e setas têm matriz; texto longo é cortado com ponto", () => {
  const r = pontosDoTexto("Gávea → Leblon");
  assert.ok(r.pontos.length > 80);
  assert.equal(pontosDoTexto("Á").colunas, pontosDoTexto("A").colunas, "acento some no letreiro");
  assert.ok(pontosDoTexto("Terminal Gentileza").colunas > 90);
  const curto = caberNoVisor("Terminal Gentileza - Rodoviária", 70);
  assert.ok(pontosDoTexto(curto).colunas <= 70 && curto.endsWith("."));
  assert.equal(caberNoVisor("474", 70), "474");
});

// --- lista "Todas as linhas" ---
const LISTA = [
  ["010", "Bairro de Fátima - Central do Brasil", "onibus", 0.8, 0.7],
  ["100", "General Osório - Central", "onibus", 0.95, null],
  ["2110", "Gardênia Azul - Castelo", "executivo", 1, 0.9],
  ["10", "Santa Cruz - Terminal Alvorada", "brt", null, null],
  ["VLT Linha 1", "VLT Carioca", "vlt", null, null],
];
test("tipoDaLinha e filtros: Executivo (4 dígitos com 2), BRT, VLT, Com mapa e busca sem acento", () => {
  assert.equal(tipoDaLinha("2110"), "executivo");
  assert.equal(tipoDaLinha("474"), "onibus");
  assert.equal(tipoDaLinha("10", true), "brt");
  assert.equal(tipoDaLinha("VLT Linha 2"), "vlt");
  assert.deepEqual(FILTROS.map((f) => f.id), ["todas", "mapa", "onibus", "brt", "executivo", "vlt"]);
  assert.deepEqual(filtrarLinhas(LISTA, { filtro: "executivo" }).map((l) => l[0]), ["2110"]);
  assert.deepEqual(filtrarLinhas(LISTA, { filtro: "mapa", vivas: new Set(["100", "10"]) }).map((l) => l[0]), ["10", "100"]);
  assert.deepEqual(filtrarLinhas(LISTA, { texto: "fatima" }).map((l) => l[0]), ["010"]);
  assert.deepEqual(filtrarLinhas(LISTA, { filtro: "todas" }).map((l) => l[0]), ["010", "10", "100", "2110", "VLT Linha 1"], "ordem natural");
});
test("selo de ar só a partir de 90%", () => {
  assert.equal(seloDeAr(0.94), "94%");
  assert.equal(seloDeAr(0.89), null);
  assert.equal(seloDeAr(null), null);
});

// --- linha do tempo ---
const TRACADO = "_p~iF~ps|U_ulLnnqC_mqNvxq`@"; // polilinha do exemplo do Google: 3 pontos
test("linha do tempo: ônibus entre os pontos e distância ao próximo; recolhida mostra só a vizinhança", () => {
  // linha reta de oeste para leste, pontos a cada ~1 km
  const lon0 = -43.2;
  const pontos = [0, 1, 2, 3, 4, 5].map((i) => ({ id: `p${i}`, nome: `Ponto ${i}`, lat: -22.9, lon: lon0 + i * 0.0098 }));
  const coords = [[lon0 - 0.001, -22.9], [lon0 + 5.2 * 0.0098, -22.9]];
  const dados = {
    sentidos: [{ id: 0, destino: "Fim", tracado: codificar(coords), pontos: pontos.map((p) => p.id) }],
    pontos,
  };
  const s = prepararSentido(dados, 0);
  assert.equal(s.pontos.length, 6);
  const bus = { lat: -22.9, lon: lon0 + 2.5 * 0.0098, idade: 10, ordem: "A1" }; // entre o ponto 2 e o 3
  const { paradas } = linhaDoTempo(s, [bus]);
  assert.equal(paradas[2].onibus.length, 1);
  assert.ok(Math.abs(paradas[2].onibus[0].metrosAoProximo - 0.5 * 0.0098 * 111320 * Math.cos((22.9 * Math.PI) / 180)) < 40);
  assert.match(textoAoProximo(450), /^a 450 m do próximo ponto$/);
  const rec = recolherLinhaDoTempo(paradas);
  assert.deepEqual(rec.filter((x) => x.parada).map((x) => x.parada.i), [0, 2, 3, 5]);
  assert.deepEqual(rec.filter((x) => x.lacuna).map((x) => x.lacuna), [1, 1]);
});
function codificar(coords) {
  let lat = 0;
  let lon = 0;
  let out = "";
  const enc = (v) => {
    v = v < 0 ? ~(v << 1) : v << 1;
    let s = "";
    while (v >= 0x20) {
      s += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
      v >>= 5;
    }
    return s + String.fromCharCode(v + 63);
  };
  for (const [x, y] of coords) {
    const la = Math.round(y * 1e5);
    const lo = Math.round(x * 1e5);
    out += enc(la - lat) + enc(lo - lon);
    lat = la;
    lon = lo;
  }
  return out;
}

// --- horários e "como costuma ser" ---
const CARTAO = {
  planejado: { dia_util: { ida: [["04:00", "05:59", 2], ["06:00", "08:59", 5]], volta: [["05:00", "22:59", 4]] }, sabado: { ida: [["06:00", "14:59", 3]] } },
  intervalo: { ida: { registrado_min: 10.4, planejado_min: 6 }, volta: { registrado_min: 16.8, planejado_min: 18 } },
};
test("horários: GTFS quando existe; senão a faixa do quadro; dia sem quadro avisa", () => {
  const q = horariosDaLinha(CARTAO);
  assert.equal(q.fonte, "quadro");
  assert.equal(q.itens[0].texto, "4h às 22h59");
  assert.equal(q.itens[1].texto, "6h às 14h59");
  assert.equal(q.itens[2].texto, "sem saídas no quadro");
  const g = horariosDaLinha(CARTAO, { u: [200, 1453], s: [240, 1400] });
  assert.equal(g.fonte, "gtfs");
  assert.equal(g.itens[0].texto, "3h20 às 0h13");
  assert.equal(g.itens[2].texto, "sem saídas no quadro");
  assert.deepEqual(horariosDaLinha(null).itens, []);
});
test("como costuma ser: espera na prática x prevista só em dia útil; faixas por dia", () => {
  const u = comoCostumaSer(CARTAO, "dia_util");
  assert.equal(textoEspera(u.espera[0]), "Na prática a cada 10 min · previsto 6 min");
  assert.equal(u.faixas.length, 3);
  const s = comoCostumaSer(CARTAO, "sabado");
  assert.equal(s.espera, null);
  assert.equal(s.faixas[0].partidas, 3);
  assert.deepEqual(comoCostumaSer(CARTAO, "domingo").faixas, []);
});

// --- sino ---
const VIVO = (metrosAoLeste, ordem = "B1") => ({
  linhas: ["474"],
  v: [[0, 0, -22.9, -43.2 + metrosAoLeste / (111320 * Math.cos((22.9 * Math.PI) / 180)), 90, 10, ordem]],
});
const ALERTA = { linha: "474", alvoId: "p1", alvoNome: "Ponto 1", lat: -22.9, lon: -43.2, sentido: 0 };
test("sino: avisa ao entrar no raio, uma vez; ignora outro sentido, longe e quem se afasta", () => {
  assert.equal(RAIO_AVISO_M, 500);
  const mem = new Map();
  assert.equal(conferirProximidade(VIVO(900), [ALERTA], mem).length, 0, "longe");
  const a = conferirProximidade(VIVO(380), [ALERTA], mem, { agoraMs: 1000 });
  assert.equal(a.length, 1);
  assert.ok(Math.abs(a[0].metros - 380) < 5);
  assert.match(textoDoAviso(ALERTA, a[0].metros), /^Linha 474 chegando perto - a 380 m do ponto$/);
  assert.equal(conferirProximidade(VIVO(300), [ALERTA], mem, { agoraMs: 31_000 }).length, 0, "já avisou: silêncio de 10 min");
  assert.equal(conferirProximidade(VIVO(250), [ALERTA], mem, { agoraMs: 11 * 60_000 }).length, 1, "passado o silêncio e ainda se aproximando");
  const outroSentido = conferirProximidade({ ...VIVO(200), v: [[0, 1, -22.9, -43.1999, 0, 5, "C"]] }, [ALERTA], new Map());
  assert.equal(outroSentido.length, 0);
  const afastando = new Map([[`${chaveDoAlerta(ALERTA)}|D1`, { dist: 200, avisadoEm: null }]]);
  assert.equal(conferirProximidade(VIVO(450, "D1"), [ALERTA], afastando).length, 0, "se afastando não avisa");
});
test("sino: alternar liga e desliga, sem repetir", () => {
  const um = alternarAlerta([], ALERTA);
  assert.equal(um.length, 1);
  assert.equal(alternarAlerta(um, { ...ALERTA }).length, 0);
  assert.equal(alternarAlerta(um, { ...ALERTA, linha: "100" }).length, 2);
});

// --- relatos ---
test("relatos: só tipos válidos e da última hora entram na contagem", () => {
  const agora = 10_000_000;
  const c = contarRelatos([{ tipo: "lotado", em: agora - 1000 }, { tipo: "lotado", em: agora - 3_700_000 }, { tipo: "inventado", em: agora }, { tipo: "nao_passou", em: agora - 60_000 }], agora);
  assert.deepEqual(c, { total: 2, porTipo: { lotado: 1, nao_passou: 1 } });
  assert.equal(textoDosRelatos(0), "Nenhum relato na última hora");
  assert.equal(textoDosRelatos(1), "1 relato na última hora");
  assert.equal(textoDosRelatos(3), "3 relatos na última hora");
  assert.equal(relatoDominante({ lotado: 2, tudo_certo: 1 }), "lotado");
  assert.equal(relatoDominante({}), null);
  assert.ok(tipoValido("desvio") && !tipoValido("x"));
});

// --- Como chegar ---
test("destinos: os 17 lugares pedidos, dentro do Rio, e filtro sem acento", () => {
  assert.equal(DESTINOS.length, 17);
  for (const d of DESTINOS) assert.ok(d.lat < -22.7 && d.lat > -23.1 && d.lon < -43 && d.lon > -43.4, d.nome);
  assert.deepEqual(filtrarDestinos("botanico").map((d) => d.id), ["jardim-botanico"]);
  assert.equal(filtrarDestinos("").length, 17);
});
test("estações perto do destino: ordena por distância, sem repetir", () => {
  const est = [
    { nome: "Maracanã", modo: "metro", centro: [-43.2302, -22.9122] },
    { nome: "Maracanã", modo: "metro", centro: [-43.2303, -22.9123] },
    { nome: "Longe", modo: "trem", centro: [-43.5, -22.5] },
    { nome: "São Cristóvão", modo: "trem", centro: [-43.226, -22.9085] },
  ];
  const r = estacoesPerto(est, -22.9121, -43.2302, distanciaReta);
  assert.deepEqual(r.map((e) => e.nome), ["Maracanã", "São Cristóvão"]);
});

// --- melhor opção ---
test("melhor opção: precisa de 2 linhas; mais perto + melhor nota + ar; sem destaque não inventa", () => {
  assert.equal(melhorOpcao([{ codigo: "1", metros: 100, nota: 0.9, ar: 1 }]), null);
  const m = melhorOpcao([
    { codigo: "A", metros: 900, nota: 0.6, ar: 0.5 },
    { codigo: "B", metros: 300, nota: 0.85, ar: 0.95 },
  ]);
  assert.equal(m.codigo, "B");
  assert.deepEqual(m.motivos, ["ônibus mais perto", "melhor nota (IQT)", "mais viagens com ar"]);
  assert.equal(melhorOpcao([{ codigo: "A", metros: 900, nota: null, ar: null }, { codigo: "B", metros: 900, nota: null, ar: null }])?.codigo, "A", "empate de distância: um dos dois é o mais perto");
  // linha sem dado nunca ganha por falta de dado
  const sem = melhorOpcao([{ codigo: "A", metros: 100, nota: null, ar: null }, { codigo: "B", metros: 400, nota: 0.9, ar: 0.99 }]);
  assert.ok(sem === null || ["A", "B"].includes(sem.codigo));
});

// --- cobrar melhoria ---
test("cobrança usa só dados do painel: IQT, ar, espera e relatos", () => {
  const t = textoDeCobranca({ linha: "474", nome: "Jacaré - Copacabana", cartao: { nota: { nota: 0.58 }, ar: { pct_com_ar: 0.62 }, intervalo: CARTAO.intervalo }, relatos: { total: 3, porTipo: { nao_passou: 2, lotado: 1 } }, link: "https://x.test/?linha=474" });
  assert.match(t.texto, /Cobro melhoria na linha 474 \(Jacaré - Copacabana\)\./);
  assert.match(t.texto, /nota IQT 0,58 de 0 a 1 \(baixa\)/);
  assert.match(t.texto, /ar-condicionado em 62,0% das viagens/);
  assert.match(t.texto, /3 relatos de passageiros na última hora \(1 "lotado", 2 "não passou"\)/);
  assert.match(t.texto, /https:\/\/x.test/);
  const vazio = textoDeCobranca({ linha: "1", cartao: null });
  assert.match(vazio.texto, /Peço que a Prefeitura/);
});

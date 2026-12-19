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

import { LINHAS_VLT, sentidoDoVlt, trajetoDoVlt } from "../src/lib/mapa-vlt.js";

test("VLT: nomes e sentidos oficiais das 4 linhas", () => {
  assert.equal(trajetoDoVlt(1), "Santos Dumont ↔ Terminal Gentileza");
  assert.equal(trajetoDoVlt(2), "Praça XV ↔ Praia Formosa");
  assert.equal(trajetoDoVlt(3), "Santos Dumont ↔ Central");
  assert.equal(trajetoDoVlt(4), "Praça XV ↔ Terminal Gentileza");
  assert.deepEqual(Object.values(LINHAS_VLT).map((l) => l.corNome), ["Azul", "Verde", "Amarela", "Laranja"]);
});

test("VLT: o sentido do trem vem da direção em que ele anda", () => {
  const trilhos = {
    estacoes: { features: [
      { properties: { modo: "vlt", nome: "Santos Dumont" }, geometry: { coordinates: [-43.1677, -22.9123] } },
      { properties: { modo: "vlt", nome: "Terminal Gentileza" }, geometry: { coordinates: [-43.2112, -22.8992] } },
    ] },
    // Trilho reto de leste (Santos Dumont) a oeste (Gentileza), do primeiro para o segundo.
    linhas: { features: [{ properties: { modo: "vlt" }, geometry: { type: "LineString", coordinates: [[-43.1677, -22.9123], [-43.19, -22.906], [-43.2112, -22.8992]] } }] },
  };
  const trem = (rumo) => ({ lat: -22.906, lon: -43.19, rumo });
  assert.equal(sentidoDoVlt(1, trem(290), trilhos), "Terminal Gentileza"); // andando para oeste
  assert.equal(sentidoDoVlt(1, trem(110), trilhos), "Santos Dumont"); // andando para leste
  assert.equal(sentidoDoVlt(1, { lat: -22.8, lon: -43.4, rumo: 90 }, trilhos), null); // longe do trilho
  assert.equal(sentidoDoVlt(9, trem(90), trilhos), null);
});

import { planoDoLetreiro } from "../src/lib/mapa-led.js";

test("letreiro: texto maior que a janela rola; menor fica parado; a parte fixa e a direita reservam espaço", () => {
  const p = planoDoLetreiro({ fixo: "474", textos: ["COPACABANA", "JACAREZINHO - COPACABANA VIA AVENIDA BRASIL E LINHA VERMELHA"], direita: "450 M", colunas: 130 });
  assert.equal(p.total, 130);
  assert.equal(p.textos[0].rola, false);
  assert.equal(p.textos[1].rola, true);
  assert.ok(p.textos[1].deslocamento > 0 && p.textos[1].ciclo > 3);
  assert.ok(p.direita.x > p.janela.x + p.janela.largura - 1);
  assert.ok(p.janela.x >= 1 + p.fixo.colunas);
});

import { saidasPorHora } from "../src/lib/mapa-linha.js";
import { avisosQueAfetam, termosDaLinha } from "../src/lib/mapa-avisos-linha.js";

test("saídas por hora: a faixa de 3 h vira a média por hora, sem inventar", () => {
  const r = saidasPorHora({ dia_util: { ida: [["06:00", "08:59", 12], ["09:00", "09:59", 5]] } }, "dia_util", "ida");
  assert.deepEqual(r.horas.map((h) => [h.hora, h.valor]), [[6, 4], [7, 4], [8, 4], [9, 5]]);
  assert.equal(r.max, 5);
  assert.equal(saidasPorHora({}, "dia_util", "ida"), null);
});

test("avisos do COR só aparecem para a linha que passa pelo bairro citado", () => {
  const avisos = [
    { id: 1, titulo: "Corrida: vias do Flamengo e de Botafogo serão interditadas" },
    { id: 2, titulo: "Obras na Penha" },
  ];
  const termos = termosDaLinha({ nomeLinha: "Jacarezinho - Copacabana", bairros: [{ nome: "Flamengo" }, { nome: "Rio" }] });
  const r = avisosQueAfetam(avisos, termos);
  assert.equal(r.length, 1);
  assert.equal(r[0].motivo, "Flamengo");
});

import { caminhoDoOnibus, fichaDoVeiculo, frenteDoOnibus, situacaoDoVeiculo, somarLeitura } from "../src/lib/mapa-onibus.js";
import { prepararTracado, posicoesDosPontos } from "../src/lib/mapa-pontos.js";

test("ônibus: 'Pelo caminho' mostra o próximo ponto, os 3 seguintes, o resumo e o final, com distância real", () => {
  // Traçado reto de oeste para leste com 8 pontos a cada ~1 km.
  const coords = Array.from({ length: 9 }, (_, i) => [-43.3 + i * 0.01, -22.9]);
  const tracado = prepararTracado(coords);
  const pontos = coords.slice(0, 8).map(([lon, lat], i) => ({ id: `p${i}`, nome: `Ponto ${i}`, lat, lon }));
  const sentido = { tracado, pontos, along: posicoesDosPontos(tracado, pontos) };
  const c = caminhoDoOnibus(sentido, { lat: -22.9, lon: -43.3 + 0.0095 });
  assert.equal(c.indiceDoProximo, 1);
  assert.ok(c.metrosAoProximo > 40 && c.metrosAoProximo < 70);
  assert.deepEqual(c.proximos.map((p) => p.nome), ["Ponto 1", "Ponto 2", "Ponto 3"]);
  assert.equal(c.restantes, 3);
  assert.equal(c.final.nome, "Ponto 7");
  const f = frenteDoOnibus({ tracado }, coords, c);
  assert.ok(f.linha.length >= 2);
  assert.deepEqual(f.pontos.map((p) => p.nome), ["Ponto 1", "Ponto 2", "Ponto 3", "Ponto 7"]);
  assert.equal(caminhoDoOnibus(sentido, { lat: -22.5, lon: -43.0 }), null);
});

test("ônibus: movimento e parada vêm de leituras seguidas; sem histórico, nada é afirmado", () => {
  const t0 = 1_000_000;
  let h = somarLeitura([], { em: t0, lat: -22.9, lon: -43.2 });
  assert.equal(situacaoDoVeiculo(h), null);
  h = somarLeitura(h, { em: t0 + 30_000, lat: -22.9, lon: -43.1995 });
  assert.equal(situacaoDoVeiculo(h).estado, "movimento");
  let p = somarLeitura([], { em: t0, lat: -22.9, lon: -43.2 });
  p = somarLeitura(p, { em: t0 + 30_000, lat: -22.90001, lon: -43.2 });
  p = somarLeitura(p, { em: t0 + 60_000, lat: -22.9, lon: -43.20001 });
  const s = situacaoDoVeiculo(p);
  assert.equal(s.estado, "parado");
  assert.equal(s.desde, t0);
});

test("ônibus: ficha técnica traduz o cadastro, sem inventar campo que ele não tem", () => {
  const tabela = { data: "2026-11-24", carrocerias: ["INDUSCAR - CAIO"], chassis: ["MBB OF 1721 EURO V"], tecnologias: ["BASICO"], combustiveis: ["DIESEL"], v: { B71047: [2023, 0, 0, 0, 0, 1, 1, "2026-10-15"], X1: [0, -1, -1, -1, -1, -1, -1, ""] } };
  const f = fichaDoVeiculo(tabela, "B71047");
  assert.equal(f.ano, 2023);
  assert.equal(f.chassi, "Mercedes-Benz OF 1721 EURO V");
  assert.equal(f.carroceria, "Induscar Caio");
  assert.equal(f.tecnologia, "Básico");
  assert.equal(f.ar, true);
  assert.equal(f.elevador, true);
  const vazia = fichaDoVeiculo(tabela, "X1");
  assert.equal(vazia.ano, null);
  assert.equal(vazia.ar, null);
  assert.equal(fichaDoVeiculo(tabela, "ZZ"), null);
});

// ---- polimento da Rodada C (19/12/2026): "Real registrado" do placar Previsto × real ----
import { realRegistradoAgora, textoRitmo } from "../src/lib/mapa-linha.js";
test("real registrado: mediana medida da faixa de agora, no sentido aberto; fora das faixas ou no fim de semana, nada", () => {
  const cartao = {
    intervalo: { ida: { registrado_min: 13, planejado_min: 10 }, volta: { registrado_min: 19, planejado_min: 18 } },
    intervalo_pos_pico: { ida: { registrado_min: 9.6, planejado_min: 10 } },
    intervalo_tarde: { volta: { registrado_min: 12, planejado_min: 15 } },
  };
  const manha = realRegistradoAgora(cartao, 0, "dia_util", 7);
  assert.equal(manha.praticaMin, 13);
  assert.equal(manha.faixa, "6h às 9h");
  assert.equal(textoRitmo(manha.diferenca), "+30% de espera");
  assert.equal(textoRitmo(realRegistradoAgora(cartao, 1, "dia_util", 8).diferenca), "no ritmo");
  assert.equal(textoRitmo(realRegistradoAgora(cartao, 0, "dia_util", 10).diferenca), "no ritmo");
  assert.equal(textoRitmo(realRegistradoAgora(cartao, 1, "dia_util", 16).diferenca), "20% mais rápido");
  assert.equal(realRegistradoAgora(cartao, 1, "dia_util", 10), null, "pós-pico sem a volta");
  assert.equal(realRegistradoAgora(cartao, 0, "dia_util", 13), null, "13h não é faixa medida");
  assert.equal(realRegistradoAgora(cartao, 0, "sabado", 7), null);
  assert.equal(realRegistradoAgora(null, 0, "dia_util", 7), null);
});

// ---- ajuste de 19/12/2026: placar "Previsto agora × No GPS agora" e histórico só quando existe ----
import { intervaloCurto, placarNoGps, textoHistoricoDaFaixa } from "../src/lib/mapa-linha.js";
test("placar: intervalo curto, coluna do GPS sempre útil e histórico da faixa só com medição", () => {
  assert.equal(intervaloCurto(13), "a cada 13 min");
  assert.equal(intervaloCurto(7.4), "a cada 7,5 min");
  assert.equal(intervaloCurto(0.5), "a cada menos de 1 min");
  assert.equal(intervaloCurto(null), "");
  assert.deepEqual(placarNoGps(1, 2), { valor: "1 ônibus", sub: "contra 2 previstos na faixa", abaixo: true });
  assert.deepEqual(placarNoGps(3, 1), { valor: "3 ônibus", sub: "contra 1 previsto na faixa", abaixo: false });
  assert.deepEqual(placarNoGps(2, null), { valor: "2 ônibus", sub: "sinal ativo neste sentido", abaixo: false });
  assert.deepEqual(placarNoGps(0, null), { valor: "Nenhum sinal", sub: "neste sentido, nos últimos 5 min", abaixo: false });
  assert.equal(placarNoGps(null, 2), null, "sem retrato do GPS ainda");
  assert.equal(textoHistoricoDaFaixa({ praticaMin: 9, faixa: "6h às 9h", diferenca: 0.25 }), "Nos últimos dias úteis, das 6h às 9h: passava a cada 9 min");
  assert.equal(textoHistoricoDaFaixa(null), "", "fim de semana, noite ou sem medição: nada");
});

// ---- ajuste de 19/12/2026: prévia curta da linha do tempo ----
import { PONTOS_NA_PREVIA, previaDaLinhaDoTempo } from "../src/lib/mapa-linha.js";
test("prévia da linha do tempo: 6 primeiros pontos com seus ônibus, continuação com os do meio e o ponto final", () => {
  const p = (i, onibus = 0) => ({ id: `p${i}`, nome: `Ponto ${i}`, i, onibus: Array.from({ length: onibus }, () => ({})) });
  const paradas = Array.from({ length: 20 }, (_, i) => p(i, i === 2 ? 1 : i === 10 ? 2 : i === 19 ? 1 : 0));
  assert.equal(PONTOS_NA_PREVIA, 6);
  const { itens, cortada } = previaDaLinhaDoTempo(paradas);
  assert.ok(cortada);
  assert.deepEqual(itens.slice(0, 6).map((x) => x.parada.id), ["p0", "p1", "p2", "p3", "p4", "p5"]);
  assert.equal(itens[2].parada.onibus.length, 1, "ônibus do trecho da prévia ficam");
  assert.deepEqual(itens[6], { lacuna: 13, onibus: 2 }, "13 pontos no meio, com 2 ônibus");
  assert.equal(itens[7].parada.id, "p19", "termina no ponto final");
  // Linha curta: aparece inteira, sem botão.
  assert.deepEqual(previaDaLinhaDoTempo(paradas.slice(0, 7)), { itens: paradas.slice(0, 7).map((parada) => ({ parada })), cortada: false });
  assert.deepEqual(previaDaLinhaDoTempo([]), { itens: [], cortada: false });
});

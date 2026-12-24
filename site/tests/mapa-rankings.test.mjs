// Testes dos rankings do painel do mapa (src/lib/mapa-rankings.js), com dados fictícios e, se o arquivo
// existir, uma conferência com os dados reais da landing (só regras que valem para qualquer versão do dado).
// Rodar: npm --prefix site run testar
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { esperaComparada } from "../src/lib/landing-comum.js";
import {
  NOTA_DE_ALERTA,
  TAMANHO,
  apoioDoItem,
  criteriosDe,
  diferencaDeEspera,
  fonteDaQualidade,
  minutos,
  montarRankingEspera,
  montarRankingQualidade,
  temDadosSuficientes,
  textoDeVeiculosAgora,
  veiculosPorLinha,
} from "../src/lib/mapa-rankings.js";

const CRITERIOS = { dias: 28, dias_minimos: 14, intervalos_minimos: 20, intervalo_planejado_maximo_min: 30, pico_manha: [6, 9], pico_tarde: [15, 18] };

/** Linha fictícia: nota, dias de dado de km (null = sem indicador de km) e km planejada. */
function linha(codigo, { nota = null, dias = 28, km = 1000, intervalo = null, nome, consorcio = "Consórcio A" } = {}) {
  return {
    codigo,
    nome: nome ?? `Linha ${codigo}`,
    consorcio,
    sistema: "SPPO",
    km: dias === null ? null : { pct: 0.9, km_planejada: km, km_rodada_limitada: km * 0.9, dias, faixas: 100, faixas_abaixo_60: 1 },
    intervalo,
    nota: nota === null ? null : { trimestre: "2026T3", nota },
  };
}
const sentido = (registrado, planejado, intervalos = 50) => ({ registrado_min: registrado, planejado_min: planejado, intervalos, pct_acima_do_dobro: 0.1, faixas: 7, faixas_sem_partida: 0 });
const dadosDe = (linhas) => ({
  periodos: { intervalo: { inicio: "2026-10-27", fim: "2026-11-23" }, nota: "2026T3" },
  criterios: CRITERIOS,
  linhas: Object.fromEntries(linhas.map((l) => [l.codigo, l])),
});

// ------------------------------------------------------------------ qualidade (IQT)

test("critérios: lê os do robô e usa os valores atuais quando faltam", () => {
  assert.deepEqual(criteriosDe(dadosDe([])), { diasMinimos: 14, intervalosMinimos: 20, planejadoMaximoMin: 30, picoManha: [6, 9] });
  assert.deepEqual(criteriosDe(null), { diasMinimos: 14, intervalosMinimos: 20, planejadoMaximoMin: 30, picoManha: [6, 9] });
  assert.equal(criteriosDe({ criterios: { dias_minimos: 10 } }).diasMinimos, 10);
});

test("piores: da menor nota para a maior, só 10, com posição e nota em texto", () => {
  const linhas = Array.from({ length: 15 }, (_, i) => linha(`L${String(i + 1).padStart(2, "0")}`, { nota: 0.5 + i * 0.02 }));
  const r = montarRankingQualidade(dadosDe(linhas), { lado: "piores" });
  assert.equal(r.itens.length, TAMANHO);
  assert.deepEqual(r.itens.map((i) => i.posicao), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.equal(r.itens[0].codigo, "L01");
  assert.equal(r.itens[0].notaTexto, "0,50");
  assert.equal(r.itens[9].codigo, "L10");
  assert.equal(r.total, 15);
  assert.equal(r.empate, null);
  assert.equal(r.trimestre, "2026T3");
  assert.equal(r.trimestreTexto, "3º trimestre de 2026");
});

test("melhores: da maior nota para a menor", () => {
  const linhas = Array.from({ length: 12 }, (_, i) => linha(`L${String(i + 1).padStart(2, "0")}`, { nota: 0.6 + i * 0.03 }));
  const r = montarRankingQualidade(dadosDe(linhas), { lado: "melhores" });
  assert.equal(r.itens[0].codigo, "L12");
  assert.equal(r.itens[0].notaTexto, "0,93");
  assert.ok(r.itens.every((it, k, a) => k === 0 || a[k - 1].nota >= it.nota));
});

test("linha sem nota não entra; nota 0 entra", () => {
  const r = montarRankingQualidade(dadosDe([linha("A", { nota: null }), linha("B", { nota: 0 }), linha("C", { nota: 0.7 })]), { lado: "piores" });
  assert.deepEqual(r.itens.map((i) => i.codigo), ["B", "C"]);
  assert.equal(r.total, 2);
});

test("mínimo de dados: sem o indicador de km ou com menos de 14 dias, a linha fica fora (e o filtro pode ser desligado)", () => {
  const dados = dadosDe([
    linha("SEM_KM", { nota: 0.2, dias: null }),
    linha("POUCOS", { nota: 0.3, dias: 13 }),
    linha("NO_LIMITE", { nota: 0.4, dias: 14 }),
    linha("OK", { nota: 0.5, dias: 28 }),
  ]);
  const com = montarRankingQualidade(dados, { lado: "piores", soComDadosSuficientes: true });
  assert.deepEqual(com.itens.map((i) => i.codigo), ["NO_LIMITE", "OK"]);
  assert.equal(com.total, 2);
  assert.equal(com.deixadasDeFora, 2);
  assert.equal(com.diasMinimos, 14);
  const sem = montarRankingQualidade(dados, { lado: "piores", soComDadosSuficientes: false });
  assert.deepEqual(sem.itens.map((i) => i.codigo), ["SEM_KM", "POUCOS", "NO_LIMITE", "OK"]);
  assert.equal(sem.deixadasDeFora, 0);
  assert.equal(temDadosSuficientes(dados.linhas.POUCOS, criteriosDe(dados)), false);
  assert.equal(temDadosSuficientes(dados.linhas.NO_LIMITE, criteriosDe(dados)), true);
});

test("o filtro é ligado por padrão", () => {
  const dados = dadosDe([linha("A", { nota: 0.1, dias: null }), linha("B", { nota: 0.9 })]);
  assert.deepEqual(montarRankingQualidade(dados).itens.map((i) => i.codigo), ["B"]);
});

test("nota abaixo de 0,80 leva o aviso; 0,80 não", () => {
  assert.equal(NOTA_DE_ALERTA, 0.8);
  const r = montarRankingQualidade(dadosDe([linha("A", { nota: 0.79 }), linha("B", { nota: 0.8 })]), { lado: "piores" });
  assert.deepEqual(r.itens.map((i) => [i.codigo, i.abaixoDoAlerta]), [["A", true], ["B", false]]);
});

test("empate de nota: as de maior quilometragem planejada vêm primeiro, depois o código; o empate na borda é avisado", () => {
  // 8 linhas com nota 0.60 e 7 com 0.70: o corte de 10 cai no meio das de 0.70.
  const linhas = [
    ...Array.from({ length: 8 }, (_, i) => linha(`P${i}`, { nota: 0.6, km: 100 })),
    linha("G1", { nota: 0.7, km: 9000 }),
    linha("G2", { nota: 0.7, km: 8000 }),
    ...Array.from({ length: 5 }, (_, i) => linha(`Q${i}`, { nota: 0.7, km: 500 + i })),
  ];
  const r = montarRankingQualidade(dadosDe(linhas), { lado: "piores" });
  assert.equal(r.itens.length, 10);
  assert.deepEqual(r.itens.slice(8).map((i) => i.codigo), ["G1", "G2"]);
  assert.deepEqual(r.empate, { valor: 0.7, valorTexto: "0,70", quantidade: 7, mostradas: 2 });
});

test("empate de nota: sem aviso quando a borda não esconde ninguém", () => {
  const linhas = [...Array.from({ length: 9 }, (_, i) => linha(`A${i}`, { nota: 0.5 + i * 0.01 })), linha("Z", { nota: 0.9 }), linha("Y", { nota: 0.91 })];
  assert.equal(montarRankingQualidade(dadosDe(linhas), { lado: "piores" }).empate, null);
});

test("lista vazia quando ninguém tem nota", () => {
  const r = montarRankingQualidade(dadosDe([linha("A")]), { lado: "piores" });
  assert.deepEqual(r.itens, []);
  assert.equal(r.total, 0);
  assert.equal(montarRankingQualidade(null).itens.length, 0);
});

test("fonte da nota: trimestre e quem publica", () => {
  assert.match(fonteDaQualidade("2026T3"), /3º trimestre de 2026/);
  assert.match(fonteDaQualidade("2026T3"), /SMTR/);
  assert.doesNotMatch(fonteDaQualidade(null), /undefined|null/);
});

// ------------------------------------------------------------------ espera (intervalo entre ônibus)

test("diferença de espera: a mesma escrita da página inicial, com o tipo e o aviso de espera longa", () => {
  for (const r of [0.4733, 0.5, 0.99, 1, 1.003, 1.1, 1.25, 1.2549, 1.6, 2.5567]) assert.equal(diferencaDeEspera(r).texto, esperaComparada(r), String(r));
  assert.deepEqual(diferencaDeEspera(1.6), { texto: "+60%", tipo: "mais", rotulo: "demora a mais que o previsto", rotuloCurto: "a mais que o previsto", ruim: true });
  assert.equal(diferencaDeEspera(1).rotuloCurto, "como previsto");
  assert.equal(diferencaDeEspera(0.5).texto, "−50%");
  assert.equal(diferencaDeEspera(0.5).tipo, "menos");
  assert.equal(diferencaDeEspera(0.5).ruim, false);
  assert.equal(diferencaDeEspera(1.003).tipo, "igual");
  assert.equal(diferencaDeEspera(1.2).ruim, false); // até 25% acima do programado não alarma
  assert.equal(diferencaDeEspera(1.3).ruim, true);
  assert.equal(diferencaDeEspera(null).tipo, "sem-dado");
  assert.equal(diferencaDeEspera(undefined).texto, "—");
});

test("minutos como na página da linha", () => {
  assert.equal(minutos(15), "15 min");
  assert.equal(minutos(30.5), "30,5 min");
  assert.equal(minutos(null), "—");
});

const comEspera = [
  linha("MAIOR", { intervalo: { ida: sentido(30.5, 15), volta: sentido(46.2, 15), razao: 2.5567 } }),
  linha("MEIO", { intervalo: { ida: sentido(18, 12), razao: 1.5 } }),
  linha("PERTO", { intervalo: { ida: sentido(12.1, 12), volta: sentido(11.9, 12), razao: 1.0 } }),
  linha("LEVE_MENOS", { intervalo: { circular: sentido(11, 12), razao: 0.9167 } }),
  linha("MUITO_MENOS", { intervalo: { ida: sentido(6, 12), razao: 0.5 } }),
  linha("SEM_RAZAO", { intervalo: { ida: sentido(6, 12) } }),
  linha("SEM_INTERVALO"),
];

test("mais espera: da maior razão para a menor, com os dois números por sentido (ida, volta, circular)", () => {
  const r = montarRankingEspera(dadosDe(comEspera), { ordem: "mais-espera" });
  assert.deepEqual(r.itens.map((i) => i.codigo), ["MAIOR", "MEIO", "PERTO", "LEVE_MENOS", "MUITO_MENOS"]);
  const primeiro = r.itens[0];
  assert.equal(primeiro.posicao, 1);
  assert.equal(primeiro.diferenca.texto, "+156%");
  assert.deepEqual(primeiro.sentidos.map((s) => [s.rotulo, s.registrado, s.planejado]), [
    ["Ida", "30,5 min", "15 min"],
    ["Volta", "46,2 min", "15 min"],
  ]);
  assert.equal(r.itens[3].sentidos[0].rotulo, "Circular");
});

test("mais regulares: da mais perto do programado (razão 1) para a mais longe, para cima ou para baixo", () => {
  const r = montarRankingEspera(dadosDe(comEspera), { ordem: "mais-regulares" });
  assert.deepEqual(r.itens.map((i) => i.codigo), ["PERTO", "LEVE_MENOS", "MEIO", "MUITO_MENOS", "MAIOR"]);
  assert.equal(r.itens[0].diferenca.tipo, "desvio");
  assert.equal(r.itens[0].diferenca.texto, "1%");
  assert.equal(r.ordem, "mais-regulares");
  assert.ok(r.itens[0].gradiente < r.itens[4].gradiente); // verde → vermelho
  assert.equal(r.itens[4].gradiente, 1);
});

test("mais regulares: ida abaixo e volta acima do previsto não se anulam (a média das razões enganava)", () => {
  const dados = dadosDe([
    linha("CANCELA", { intervalo: { ida: sentido(6, 12), volta: sentido(18, 12), razao: 1.0 } }),
    linha("REGULAR", { intervalo: { ida: sentido(13, 12), volta: sentido(12.5, 12), razao: 1.07 } }),
  ]);
  const r = montarRankingEspera(dados, { ordem: "mais-regulares" });
  assert.deepEqual(r.itens.map((i) => i.codigo), ["REGULAR", "CANCELA"]);
  assert.equal(r.itens[1].diferenca.texto, "50%");
});

test("razão zero ou negativa não entra no ranking de espera", () => {
  const dados = dadosDe([linha("ZERO", { intervalo: { ida: sentido(6, 12), razao: 0 } }), linha("NEG", { intervalo: { ida: sentido(6, 12), razao: -0.4 } })]);
  assert.equal(montarRankingEspera(dados).itens.length, 0);
});

test("ordem desconhecida cai em mais espera", () => {
  assert.equal(montarRankingEspera(dadosDe(comEspera), { ordem: "qualquer" }).ordem, "mais-espera");
});

test("espera: só entra linha com razão e com sentido válido; conta quem ficou sem dado; mostra período e horário", () => {
  const r = montarRankingEspera(dadosDe(comEspera));
  assert.equal(r.total, 5);
  assert.equal(r.semDado, 2); // SEM_RAZAO e SEM_INTERVALO
  assert.equal(r.horario, "6h às 8h59");
  assert.equal(r.periodoTexto, "de 27/10 a 23/11/2026");
  assert.equal(r.intervalosMinimos, 20);
  assert.equal(r.planejadoMaximoMin, 30);
});

test("espera: sentido sem número válido (planejado 0 ou texto) é descartado e a linha sem nenhum sentido sai", () => {
  const dados = dadosDe([
    linha("A", { intervalo: { ida: sentido(10, 0), volta: sentido(10, 10), razao: 1 } }),
    linha("B", { intervalo: { ida: { registrado_min: "x", planejado_min: 10 }, razao: 1.2 } }),
  ]);
  const r = montarRankingEspera(dados);
  assert.deepEqual(r.itens.map((i) => i.codigo), ["A"]);
  assert.deepEqual(r.itens[0].sentidos.map((s) => s.chave), ["volta"]);
});

test("espera: sem nenhuma linha com dado, a lista é vazia (a tela diz 'sem dado no período')", () => {
  const r = montarRankingEspera(dadosDe([linha("A"), linha("B")]));
  assert.deepEqual(r.itens, []);
  assert.equal(r.total, 0);
  assert.equal(r.semDado, 2);
  assert.equal(montarRankingEspera(null).itens.length, 0);
});

test("espera: no máximo 10 linhas e empate de razão desempata pelo código", () => {
  const linhas = Array.from({ length: 14 }, (_, i) => linha(`L${String(i).padStart(2, "0")}`, { intervalo: { ida: sentido(12, 10), razao: 1.2 } }));
  const r = montarRankingEspera(dadosDe(linhas));
  assert.equal(r.itens.length, 10);
  assert.equal(r.total, 14);
  assert.deepEqual(r.itens.slice(0, 3).map((i) => i.codigo), ["L00", "L01", "L02"]);
});

// ------------------------------------------------------------------ ao vivo

const VIVO = {
  linhas: ["636", "006", "350"],
  v: [
    [0, 0],
    [0, 1],
    [1, 0],
    [9, 0], // índice fora da lista: ignorado
  ],
};

test("ônibus agora por linha, a partir do retrato do mapa", () => {
  const m = veiculosPorLinha(VIVO);
  assert.equal(m.get("636"), 2);
  assert.equal(m.get("006"), 1);
  assert.equal(m.get("350"), undefined);
  assert.equal(veiculosPorLinha(null).size, 0);
  assert.equal(veiculosPorLinha({}).size, 0);
});

test("textos de ônibus agora e da linha de apoio", () => {
  assert.equal(textoDeVeiculosAgora(1), "1 ônibus agora");
  assert.equal(textoDeVeiculosAgora(3), "3 ônibus agora");
  assert.equal(textoDeVeiculosAgora(0), "");
  assert.equal(textoDeVeiculosAgora(undefined), "");
  assert.equal(apoioDoItem("Intersul", 2), "Intersul · 2 ônibus agora");
  assert.equal(apoioDoItem("Intersul", 0), "Intersul");
  assert.equal(apoioDoItem(null, 2), "2 ônibus agora");
  assert.equal(apoioDoItem(null, 0), "");
});

// ------------------------------------------------------------------ conferência com os dados reais (se houver)

const pasta = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "public", "dados", "landing");
const lerJson = (nome) => {
  const arquivo = path.join(pasta, nome);
  return fs.existsSync(arquivo) ? JSON.parse(fs.readFileSync(arquivo, "utf-8")) : null;
};

test("dados reais: a lista de espera tem os mesmos códigos do ranking de intervalo da página inicial", { skip: !lerJson("linhas.json") || !lerJson("rankings.json") }, () => {
  const dados = lerJson("linhas.json");
  const oficial = lerJson("rankings.json").intervalo;
  const completo = montarRankingEspera(dados, { ordem: "mais-espera", tamanho: 100000 });
  assert.equal(completo.total, oficial.linhas_ranqueadas);
  // A ordem oficial é da menor para a maior razão: a nossa "mais espera" é o inverso (empates à parte).
  const razoes = completo.itens.map((i) => i.razao);
  assert.deepEqual(razoes, [...oficial.ordem.map((l) => l[4])].reverse());
  assert.deepEqual(new Set(completo.itens.map((i) => i.codigo)), new Set(oficial.ordem.map((l) => l[1])));
  assert.equal(montarRankingEspera(dados).itens[0].razao, Math.max(...oficial.ordem.map((l) => l[4])));
});

test("dados reais: toda linha do ranking de espera mostra minutos válidos e a nota sempre está entre 0 e 1", { skip: !lerJson("linhas.json") }, () => {
  const dados = lerJson("linhas.json");
  for (const lado of ["piores", "melhores"]) {
    for (const filtro of [true, false]) {
      const r = montarRankingQualidade(dados, { lado, soComDadosSuficientes: filtro });
      assert.equal(r.itens.length, TAMANHO);
      assert.ok(r.itens.every((i) => i.nota >= 0 && i.nota <= 1 && i.codigo && i.notaTexto !== "—"));
      assert.ok(r.trimestre);
    }
  }
  for (const ordem of ["mais-espera", "mais-regulares"]) {
    const r = montarRankingEspera(dados, { ordem });
    assert.equal(r.itens.length, TAMANHO);
    for (const i of r.itens) {
      assert.ok(i.sentidos.length > 0);
      for (const s of i.sentidos) assert.ok(s.registradoMin > 0 && s.planejadoMin > 0);
      if (ordem === "mais-espera") assert.equal(i.diferenca.texto, esperaComparada(i.razao));
      assert.ok(i.gradiente >= 0 && i.gradiente <= 1);
    }
  }
});

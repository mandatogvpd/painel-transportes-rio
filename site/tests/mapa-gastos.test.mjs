// "Meus gastos" do Menu do mapa: tarifas de 2026, regra do Jaé, totais de hoje/semana/mês (data de Brasília),
// leitura de valores ("12,50") e armazenamento tolerante (JSON corrompido, localStorage indisponível). Sem DOM.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  ATALHOS_LANCAMENTO,
  LIMITE_LANCAMENTOS,
  MAX_TRECHOS,
  MODAIS_TARIFA,
  AVISO_FONTES,
  FONTES_TARIFAS,
  OUTRAS_TARIFAS_BARCAS,
  SEMANAS_NO_MES,
  VALOR_MAXIMO,
  VIAGENS_POR_TARIFA_JAE,
  VIAGENS_POR_TARIFA_JAE_COM_BRT,
  adicionarLancamento,
  agruparTrajetos,
  calcularDia,
  calcularProjecao,
  criarLancamento,
  dataEmBrasilia,
  dataHoraCurta,
  desfazerUltimo,
  lerValor,
  limitarDias,
  maisRecentesPrimeiro,
  moverTrecho,
  normalizarLancamentos,
  normalizarRotina,
  paradasDaRotina,
  reais,
  removerLancamento,
  rotaDoTrajeto,
  rotinaPadrao,
  rotuloDoMes,
  totaisDosLancamentos,
  totalDaSemana,
  totalDeHoje,
  totalDoMes,
} from "../src/lib/mapa-tarifas.js";
import { CHAVES, gravarDias, gravarLancamentos, gravarRotina, lerDias, lerLancamentos, lerRotina } from "../src/lib/mapa-gastos-armazem.js";

const sp = (s) => s.replace(/ /g, " "); // o formato de reais usa espaço sem quebra
const t = (...modais) => modais.map((m, i) => (typeof m === "string" ? { id: `t${i}`, modal: m } : { id: `t${i}`, ...m }));
const valorDoDia = (...modais) => calcularDia(t(...modais)).total;

// Armazenamento falso: guarda texto como o localStorage.
function armazemFalso(inicial = {}) {
  const dados = new Map(Object.entries(inicial));
  return { getItem: (k) => (dados.has(k) ? dados.get(k) : null), setItem: (k, v) => void dados.set(k, String(v)), removeItem: (k) => void dados.delete(k), dados };
}

// ---------------------------------------------------------------------------------------------- tarifas

test("tarifas de 2026 informadas pelo gabinete: ônibus/BRT/VLT 5,00; trem 7,60; metrô 7,90; barcas 5,00", () => {
  const tarifa = (id) => MODAIS_TARIFA.find((m) => m.id === id).tarifa;
  assert.equal(tarifa("onibus"), 5);
  assert.equal(tarifa("brt"), 5);
  assert.equal(tarifa("vlt"), 5);
  assert.equal(tarifa("trem"), 7.6);
  assert.equal(tarifa("metro"), 7.9);
  assert.equal(tarifa("barcas"), 5);
  assert.deepEqual(MODAIS_TARIFA.filter((m) => m.municipal).map((m) => m.id), ["onibus", "brt", "vlt"]);
  assert.deepEqual(MODAIS_TARIFA.filter((m) => m.brt).map((m) => m.id), ["brt"]);
  assert.deepEqual(ATALHOS_LANCAMENTO.map((a) => [a.rotulo, a.valor]), [["Ônibus/BRT/VLT", 5], ["Trem (SuperVia)", 7.6], ["MetrôRio", 7.9], ["Barcas", 5]]);
  assert.deepEqual(OUTRAS_TARIFAS_BARCAS.map((b) => [b.id, b.valor]), [["charitas", 7.7], ["social", 5]]);
});

test("\"De onde vêm as tarifas\": cada valor com o ato informado pelo gabinete, e o aviso de que não foi verificado", () => {
  const por = Object.fromEntries(FONTES_TARIFAS.map((f) => [f.id, f]));
  assert.match(sp(por.municipal.titulo), /R\$ 5,00/);
  assert.equal(por.municipal.ato, "Decreto Rio nº 57.473/2025");
  assert.match(sp(por.trem.titulo), /R\$ 7,60/);
  assert.equal(por.trem.ato, "Deliberação Agetransp nº 1.687/2025");
  assert.match(sp(por.metro.titulo), /R\$ 7,90/);
  assert.equal(por.metro.ato, "Decreto Estadual nº 50.208/2026");
  assert.match(sp(por.barcas.titulo), /R\$ 5,00/);
  assert.equal(por.barcas.ato, "Decreto Estadual nº 50.087/2026");
  assert.match(sp(por.barcas.nota), /Charitas custa R\$ 7,70 e a Tarifa Social estadual, R\$ 5,00/);
  assert.equal(por.jae.ato, "transportes.prefeitura.rio/integracoes");
  assert.match(AVISO_FONTES, /informados pelo gabinete em 10\/12\/2026; conferir no ato oficial/);
  assert.match(AVISO_FONTES, /não verificou/);
  assert.ok(FONTES_TARIFAS.every((f) => !/[a-z]R\$ ?\d| R\$ \d/.test(f.titulo)), "valores usam espaço sem quebra (não quebram a linha entre R$ e o número)");
});

test("a regra antiga (1 tarifa a cada 4 viagens) saiu: o limite é 2 viagens, ou 3 com BRT", () => {
  assert.equal(VIAGENS_POR_TARIFA_JAE, 2);
  assert.equal(VIAGENS_POR_TARIFA_JAE_COM_BRT, 3);
  // 4 viagens de ônibus no dia: antes dariam 1 tarifa; agora são 2 trajetos de 2 viagens = 2 tarifas
  assert.equal(valorDoDia("onibus", "onibus", "onibus", "onibus"), 10);
});

test("o código-fonte cita as fontes como informadas pelo gabinete, sem afirmar que foram verificadas", () => {
  const fonte = readFileSync(new URL("../src/lib/mapa-tarifas.js", import.meta.url), "utf8");
  for (const ato of ["57.473/2025", "1.687/2025", "50.208/2026", "50.087/2026", "transportes.prefeitura.rio/integracoes"]) assert.ok(fonte.includes(ato), ato);
  assert.match(fonte, /informad[oa]s? pelo gabinete em 10\/12\/2026/i);
  assert.match(fonte, /conferir no ato oficial/i);
});

// ---------------------------------------------------------------------------------------------- regra do Jaé

test("Jaé: ida + volta integradas no dia = 2 tarifas = R$ 10,00 (a volta, mais de 3 h depois, é outro trajeto)", () => {
  const dia = calcularDia(t("onibus", { modal: "onibus", intervalo: true }));
  assert.equal(dia.cobrancas, 2);
  assert.equal(dia.total, 10);
  assert.deepEqual(dia.trajetos.map((x) => x.indices), [[0], [1]]);
  // ida e volta de 2 ônibus cada (4 viagens), com a volta marcada: 2 trajetos de 2 viagens = R$ 10,00
  const quatro = calcularDia(t("onibus", "onibus", { modal: "onibus", intervalo: true }, "onibus"));
  assert.equal(quatro.total, 10);
  assert.deepEqual(quatro.trajetos.map((x) => x.viagens), [2, 2]);
  assert.ok(quatro.trajetos.every((x) => x.integrado));
  assert.equal(quatro.economia, 10, "separado seriam 4 tarifas (R$ 20,00)");
  assert.equal(quatro.integracaoAplicada, true);
});

test("Jaé: sem marca de intervalo, trechos municipais seguidos dividem a tarifa até o limite", () => {
  assert.equal(valorDoDia("onibus"), 5);
  assert.equal(valorDoDia("onibus", "onibus"), 5, "2 viagens municipais cabem em 1 tarifa");
  assert.equal(valorDoDia("onibus", "vlt"), 5);
  assert.equal(valorDoDia("onibus", "onibus", "onibus"), 10, "3 ônibus: o terceiro estoura o limite de 2 e abre outro trajeto");
  assert.deepEqual(agruparTrajetos(t("onibus", "onibus", "onibus")).map((x) => x.indices), [[0, 1], [2]]);
  assert.equal(valorDoDia("vlt", "onibus", "vlt", "onibus", "onibus"), 15, "5 trechos sem BRT = 3 trajetos (2 + 2 + 1)");
});

test("Jaé: o trajeto com BRT cabe até 3 viagens municipais", () => {
  assert.equal(valorDoDia("onibus", "brt", "onibus"), 5);
  assert.equal(valorDoDia("onibus", "onibus", "brt"), 5, "o BRT que chega depois também libera a 3ª viagem");
  assert.equal(valorDoDia("brt", "onibus", "vlt"), 5);
  assert.equal(valorDoDia("brt", "brt", "brt", "brt"), 10, "a 4ª viagem abre outro trajeto");
  const tres = calcularDia(t("onibus", "brt", "onibus"));
  assert.equal(tres.trajetos[0].limite, 3);
  assert.equal(tres.trajetos[0].temBrt, true);
  assert.equal(tres.trajetos[0].viagens, 3);
  assert.equal(tres.economia, 10);
  const semBrt = agruparTrajetos(t("onibus", "onibus"))[0];
  assert.equal(semBrt.limite, 2);
  assert.equal(semBrt.temBrt, false);
});

test("sequência Casa → Trabalho → Faculdade → Casa: cada seta é um trecho; 3 ônibus = 2 trajetos = R$ 10,00", () => {
  const rotina = { origem: "Casa", trechos: [{ id: "a", modal: "onibus", destino: "Trabalho" }, { id: "b", modal: "onibus", destino: "Faculdade" }, { id: "c", modal: "onibus", destino: "Casa" }] };
  const dia = calcularDia(rotina.trechos);
  assert.equal(dia.total, 10);
  const paradas = paradasDaRotina(rotina);
  assert.deepEqual(paradas, ["Casa", "Trabalho", "Faculdade", "Casa"]);
  assert.deepEqual(dia.trajetos.map((x) => rotaDoTrajeto(x, paradas)), ["Casa → Trabalho → Faculdade", "Faculdade → Casa"]);
  // com um BRT no meio, os 3 trechos viram 1 trajeto
  assert.equal(calcularDia([{ modal: "onibus" }, { modal: "brt" }, { modal: "onibus" }]).total, 5);
});

test("metrô, trem e barcas pagam tarifa própria e fecham o trajeto municipal", () => {
  assert.equal(valorDoDia("metro"), 7.9);
  assert.equal(valorDoDia("trem"), 7.6);
  assert.equal(valorDoDia("barcas"), 5);
  assert.equal(valorDoDia("metro", "metro"), 15.8, "dois trechos de metrô = duas tarifas");
  const misto = calcularDia(t("onibus", "metro", "onibus", "onibus"));
  assert.deepEqual(misto.trajetos.map((x) => [x.tipo, x.indices]), [["jae", [0]], ["proprio", [1]], ["jae", [2, 3]]]);
  assert.equal(misto.total, 5 + 7.9 + 5);
  assert.equal(misto.cobrancas, 3);
  assert.equal(valorDoDia("onibus", "trem", "barcas", "metro"), 5 + 7.6 + 5 + 7.9);
  assert.equal(calcularDia(t("metro", "trem")).integracaoAplicada, false);
  assert.equal(calcularDia(t("metro", "trem")).temMunicipal, false);
  assert.equal(calcularDia(t("metro")).economia, 0);
});

test("dia sem trechos ou com modal desconhecido não cobra nada", () => {
  assert.equal(calcularDia([]).total, 0);
  assert.equal(calcularDia(undefined).total, 0);
  assert.equal(calcularDia([{ modal: "teleférico" }, null]).total, 0);
  assert.equal(calcularDia([]).cobrancas, 0);
});

test("projeção: dia, semana (1 a 7 dias) e mês (52/12 semanas)", () => {
  const rotina = t("onibus", { modal: "onibus", intervalo: true }); // R$ 10,00 por dia
  const p = calcularProjecao(rotina, 5);
  assert.equal(p.diario, 10);
  assert.equal(p.semanal, 50);
  assert.equal(p.mensal, Math.round(5000 * SEMANAS_NO_MES) / 100);
  assert.equal(p.mensal, 216.67);
  assert.equal(calcularProjecao(rotina, 9).dias, 7, "no máximo 7 dias");
  assert.equal(calcularProjecao(rotina, 9).semanal, 70);
  assert.equal(calcularProjecao(rotina, 0).dias, 1, "no mínimo 1 dia");
  assert.equal(calcularProjecao(rotina, "abc").dias, 5);
  assert.equal(limitarDias(null), 5);
  assert.equal(limitarDias(3.9), 3);
  assert.equal(calcularProjecao(t("metro"), 6).semanal, 47.4);
  assert.equal(calcularProjecao([], 5).mensal, 0);
});

// ---------------------------------------------------------------------------------------------- datas e totais

test("data de Brasília: a virada do dia e do mês segue o fuso, não o UTC", () => {
  assert.deepEqual(dataEmBrasilia("2026-12-11T02:30:00Z"), { ano: 2026, mes: 12, dia: 10 }); // 23h30 do dia 10
  assert.deepEqual(dataEmBrasilia("2026-12-01T02:00:00Z"), { ano: 2026, mes: 11, dia: 30 });
  assert.deepEqual(dataEmBrasilia("2026-12-01T03:00:00Z"), { ano: 2026, mes: 12, dia: 1 });
  assert.equal(dataEmBrasilia("lixo"), null);
  assert.equal(rotuloDoMes(new Date("2026-12-10T15:00:00Z")), "Dezembro até agora");
  assert.equal(rotuloDoMes(new Date("2026-12-01T02:00:00Z")), "Novembro até agora");
  assert.equal(rotuloDoMes(new Date("2026-03-15T12:00:00Z")), "Março até agora");
  assert.equal(dataHoraCurta("2026-12-10T17:32:00Z"), "10/12, 14:32");
  assert.equal(dataHoraCurta("lixo"), "");
});

test("totais de hoje, da semana (segunda a domingo) e do mês, em reais, pela data de Brasília", () => {
  // quinta, 10/12/2026 12h em Brasília; a semana vai de segunda 7/12 a domingo 13/12
  const agora = new Date("2026-12-10T15:00:00Z");
  const em = (iso, valor) => ({ id: iso, valor, rotulo: "x", em: iso });
  const lista = [
    em("2026-11-30T14:00:00Z", 100), // novembro
    em("2026-12-01T02:00:00Z", 1), // 30/11 às 23h em Brasília: novembro
    em("2026-12-01T03:00:00Z", 10), // 1/12 às 0h: dezembro, fora da semana
    em("2026-12-07T02:59:00Z", 20), // 6/12 às 23h59 (domingo da semana anterior)
    em("2026-12-07T03:00:00Z", 5), // 7/12 às 0h (segunda): na semana
    em("2026-12-09T20:00:00Z", 7.9), // quarta
    em("2026-12-10T11:00:00Z", 5), // hoje, 8h
    em("2026-12-11T02:30:00Z", 7.6), // hoje, 23h30
    em("2026-12-11T03:00:00Z", 50), // 11/12 às 0h: amanhã (ainda no mês e na semana)
    { id: "ruim", valor: 5, rotulo: "x", em: "data errada" }, // ignorado
  ];
  assert.equal(totalDeHoje(lista, agora), 12.6);
  assert.equal(totalDaSemana(lista, agora), 75.5);
  assert.equal(totalDoMes(lista, agora), 105.5);
  const r = totaisDosLancamentos(lista, agora);
  assert.deepEqual([r.hoje, r.rotuloMes], [12.6, "Dezembro até agora"]);
  assert.deepEqual([r.mes, r.semana], [105.5, 75.5]);
  assert.equal(totalDoMes(lista, new Date("2026-12-01T02:00:00Z")), 101, "às 23h de 30/11 em Brasília, o mês é novembro");
  assert.deepEqual(totaisDosLancamentos([], agora), { mes: 0, semana: 0, hoje: 0, rotuloMes: "Dezembro até agora" });
  // domingo: a semana ainda é a de segunda a domingo (7 a 13/12)
  assert.equal(totalDaSemana([em("2026-12-13T20:00:00Z", 3), em("2026-12-14T12:00:00Z", 9)], new Date("2026-12-13T15:00:00Z")), 3);
});

test("somar em centavos não acumula erro de ponto flutuante", () => {
  const lista = Array.from({ length: 10 }, (_, i) => ({ id: String(i), valor: 0.1, rotulo: "x", em: "2026-12-10T15:00:00Z" }));
  assert.equal(totalDoMes(lista, new Date("2026-12-10T15:00:00Z")), 1);
  assert.equal(sp(reais(7.9 + 7.6)), "R$ 15,50");
});

// ---------------------------------------------------------------------------------------------- lançamentos

test("lançar, desfazer o último e apagar um lançamento", () => {
  const agora = new Date("2026-12-10T15:00:00Z");
  const a = criarLancamento({ valor: 5, rotulo: "Ônibus/BRT/VLT" }, agora, "a");
  assert.deepEqual(a, { id: "a", valor: 5, rotulo: "Ônibus/BRT/VLT", em: "2026-12-10T15:00:00.000Z" });
  const b = criarLancamento({ valor: 7.9, rotulo: "MetrôRio" }, new Date("2026-12-10T16:00:00Z"), "b");
  const c = criarLancamento({ valor: 12.5, rotulo: "  " }, new Date("2026-12-10T16:00:00Z"), "c");
  assert.equal(c.rotulo, "Outro valor", "sem rótulo, vira Outro valor");
  let lista = [];
  for (const l of [a, b, c]) lista = adicionarLancamento(lista, l);
  assert.equal(lista.length, 3);
  assert.deepEqual(maisRecentesPrimeiro(lista).map((l) => l.id), ["c", "b", "a"], "empate de horário: o incluído por último vem primeiro");
  assert.deepEqual(desfazerUltimo(lista).map((l) => l.id), ["a", "b"]);
  assert.deepEqual(removerLancamento(lista, "b").map((l) => l.id), ["a", "c"]);
  assert.deepEqual(desfazerUltimo([]), []);
  const fora = [criarLancamento({ valor: 1, rotulo: "x" }, new Date("2026-12-10T20:00:00Z"), "tarde"), criarLancamento({ valor: 1, rotulo: "x" }, new Date("2026-12-10T10:00:00Z"), "cedo")];
  assert.deepEqual(desfazerUltimo(fora).map((l) => l.id), ["cedo"], "desfaz o mais recente por data, mesmo fora de ordem");
});

test("a lista tem teto: acima de LIMITE_LANCAMENTOS, saem os mais antigos", () => {
  let lista = [];
  for (let i = 0; i < LIMITE_LANCAMENTOS + 5; i++) lista = adicionarLancamento(lista, { id: String(i), valor: 1, rotulo: "x", em: "2026-12-10T15:00:00.000Z" });
  assert.equal(lista.length, LIMITE_LANCAMENTOS);
  assert.equal(lista[0].id, "5");
});

// ---------------------------------------------------------------------------------------------- "12,50"

test("lerValor: aceita vírgula, ponto, milhar e R$", () => {
  assert.deepEqual(lerValor("12,50"), { valor: 12.5 });
  assert.deepEqual(lerValor("12,5"), { valor: 12.5 });
  assert.deepEqual(lerValor("12.50"), { valor: 12.5 });
  assert.deepEqual(lerValor(" R$ 7,90 "), { valor: 7.9 });
  assert.deepEqual(lerValor("5"), { valor: 5 });
  assert.deepEqual(lerValor("1.234,56"), { valor: 1234.56 });
  assert.deepEqual(lerValor("1.234"), { valor: 1234 }, "ponto com 3 dígitos depois é milhar");
  assert.deepEqual(lerValor("0,05"), { valor: 0.05 });
  assert.deepEqual(lerValor("9999,99"), { valor: VALOR_MAXIMO });
  assert.deepEqual(lerValor(7.6), { valor: 7.6 }, "número também vale");
});

test("lerValor: rejeita vazio, zero, negativo, letras, casas demais e acima de R$ 9.999,99, com mensagem", () => {
  for (const ruim of ["", "   ", null, undefined]) assert.match(lerValor(ruim).erro, /Digite um valor/);
  for (const zero of ["0", "0,00", "0.0"]) assert.match(lerValor(zero).erro, /maior que zero/);
  assert.match(lerValor("-5").erro, /maior que zero/);
  assert.match(lerValor("−5").erro, /maior que zero/);
  assert.match(lerValor("abc").erro, /Use só números/);
  assert.match(lerValor("NaN").erro, /Use só números/);
  assert.match(lerValor("Infinity").erro, /Use só números/);
  assert.match(lerValor("1e3").erro, /Use só números/);
  assert.match(lerValor("12,505").erro, /2 casas/);
  assert.match(lerValor("12,5,3").erro, /inválido/);
  assert.match(lerValor("5.").erro, /inválido/);
  assert.match(lerValor("10000").erro, /máximo é R\$\s9\.999,99/);
  assert.match(lerValor("10.000,00").erro, /máximo/);
  for (const ruim of ["", "0", "abc", "10000"]) assert.equal(lerValor(ruim).valor, undefined);
});

// ---------------------------------------------------------------------------------------------- armazenamento

test("armazenamento: grava e lê de volta (chaves com o prefixo meus-gastos:)", () => {
  const armazem = armazemFalso();
  const lista = [criarLancamento({ valor: 5, rotulo: "Ônibus/BRT/VLT" }, new Date("2026-12-10T15:00:00Z"), "a")];
  assert.equal(gravarLancamentos(lista, armazem), true);
  assert.deepEqual(lerLancamentos(armazem), lista);
  const rotina = { origem: "Casa", trechos: [{ id: "x", modal: "brt", destino: "Centro", intervalo: false }, { id: "y", modal: "metro", destino: "Casa", intervalo: true }] };
  assert.equal(gravarRotina(rotina, armazem), true);
  assert.deepEqual(lerRotina(armazem), rotina);
  assert.equal(gravarDias(6, armazem), true);
  assert.equal(lerDias(armazem), 6);
  assert.deepEqual([...armazem.dados.keys()].sort(), ["meus-gastos:dias", "meus-gastos:lancamentos", "meus-gastos:rotina"]);
  assert.deepEqual(Object.values(CHAVES).sort(), [...armazem.dados.keys()].sort());
  assert.ok(Object.values(CHAVES).every((c) => c.startsWith("meus-gastos:")));
});

test("armazenamento vazio: lançamentos [], rotina de exemplo (ida e volta = R$ 10,00) e 5 dias", () => {
  const armazem = armazemFalso();
  assert.deepEqual(lerLancamentos(armazem), []);
  assert.equal(lerDias(armazem), 5);
  const r = lerRotina(armazem);
  assert.equal(r.origem, "Casa");
  assert.deepEqual(r.trechos.map((x) => [x.modal, x.destino, x.intervalo]), [["onibus", "Trabalho", false], ["onibus", "Casa", true]]);
  assert.equal(calcularDia(r.trechos).total, 10);
  assert.equal(rotinaPadrao().trechos.length, 2);
});

test("armazenamento corrompido: JSON quebrado, tipos errados e itens inválidos não derrubam nada", () => {
  const armazem = armazemFalso({ [CHAVES.lancamentos]: "{isto não é json", [CHAVES.rotina]: "[[[", [CHAVES.dias]: "texto solto" });
  assert.deepEqual(lerLancamentos(armazem), []);
  assert.equal(lerRotina(armazem).trechos.length, 2, "rotina corrompida volta ao exemplo");
  assert.equal(lerDias(armazem), 5);
  for (const lixo of ["null", "42", '"texto"', "true", "[]", "{}", '{"itens":"x"}']) {
    const a = armazemFalso({ [CHAVES.lancamentos]: lixo, [CHAVES.rotina]: lixo, [CHAVES.dias]: lixo });
    assert.deepEqual(lerLancamentos(a), [], lixo);
    assert.ok(lerRotina(a).trechos.length >= 0, lixo);
    assert.equal(lerDias(a), 5, lixo);
  }
  const misto = armazemFalso({
    [CHAVES.lancamentos]: JSON.stringify({
      v: 1,
      itens: [
        { id: "ok", valor: 5, rotulo: "Ônibus", em: "2026-12-10T15:00:00Z" },
        { id: "sem-data", valor: 5, rotulo: "x" },
        { id: "data-ruim", valor: 5, rotulo: "x", em: "ontem" },
        { id: "negativo", valor: -3, rotulo: "x", em: "2026-12-10T15:00:00Z" },
        { id: "enorme", valor: 1e9, rotulo: "x", em: "2026-12-10T15:00:00Z" },
        { id: "texto", valor: "abc", rotulo: "x", em: "2026-12-10T15:00:00Z" },
        { id: "ok", valor: 7.9, rotulo: "Repetido", em: "2026-12-10T16:00:00Z" },
        null,
        7,
        "x",
      ],
    }),
    [CHAVES.rotina]: JSON.stringify({ origem: 5, trechos: [{ id: "a", modal: "teleférico", destino: "x" }, { id: "b", modal: "trem", destino: "y".repeat(100), intervalo: "sim" }, 3, null] }),
    [CHAVES.dias]: JSON.stringify({ dias: 99 }),
  });
  const lista = lerLancamentos(misto);
  assert.equal(lista.length, 2);
  assert.deepEqual(lista.map((l) => l.valor), [5, 7.9]);
  assert.notEqual(lista[0].id, lista[1].id, "id repetido ganha um novo");
  const r = lerRotina(misto);
  assert.equal(r.origem, "Casa", "origem que não é texto volta ao padrão");
  assert.equal(r.trechos.length, 1);
  assert.equal(r.trechos[0].modal, "trem");
  assert.equal(r.trechos[0].destino.length, 24);
  assert.equal(r.trechos[0].intervalo, false);
  assert.equal(lerDias(misto), 7);
  assert.deepEqual(normalizarRotina({ origem: "Casa", trechos: [] }), { origem: "Casa", trechos: [] }, "rotina vazia, escolhida pela pessoa, é válida");
  assert.equal(normalizarRotina({ trechos: Array.from({ length: 30 }, () => ({ modal: "onibus" })) }).trechos.length, MAX_TRECHOS);
  assert.equal(normalizarLancamentos(undefined).length, 0);
});

test("localStorage indisponível ou cheio: ler devolve o padrão e gravar devolve false, sem lançar erro", () => {
  const quebrado = {
    getItem() {
      throw new Error("SecurityError");
    },
    setItem() {
      throw new Error("QuotaExceededError");
    },
    removeItem() {
      throw new Error("SecurityError");
    },
  };
  assert.deepEqual(lerLancamentos(quebrado), []);
  assert.equal(lerRotina(quebrado).trechos.length, 2);
  assert.equal(lerDias(quebrado), 5);
  assert.equal(gravarLancamentos([], quebrado), false);
  assert.equal(gravarRotina(rotinaPadrao(), quebrado), false);
  assert.equal(gravarDias(3, quebrado), false);
  const semArmazem = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  assert.deepEqual(lerLancamentos(semArmazem), [], "armazenamento que não devolve nada: padrão");
});

test("mover trecho: troca com o vizinho e respeita as pontas", () => {
  const ids = (l) => l.map((x) => x.id);
  const base = t("onibus", "brt", "metro");
  assert.deepEqual(ids(moverTrecho(base, 1, -1)), ["t1", "t0", "t2"]);
  assert.deepEqual(ids(moverTrecho(base, 1, 1)), ["t0", "t2", "t1"]);
  assert.equal(moverTrecho(base, 0, -1), base);
  assert.equal(moverTrecho(base, 2, 1), base);
  assert.equal(moverTrecho(base, 9, 1), base);
});

// ---------------------------------------------------------------------------------------------- a tela

test("MeusGastos.jsx: texto de privacidade exato, chaves meus-gastos:, tema do cartão e nenhum envio de rede", () => {
  const tela = readFileSync(new URL("../src/components/ilhas/MeusGastos.jsx", import.meta.url), "utf8");
  assert.ok(tela.includes("Seus gastos ficam só neste aparelho. O Painel não envia esses dados para lugar nenhum."));
  assert.ok(tela.includes("import '../../styles/mapa-gastos.css'"));
  assert.doesNotMatch(tela, /\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|new Image\s*\(/, "tudo fica no aparelho: nada de rede");
  const css = readFileSync(new URL("../src/styles/mapa-gastos.css", import.meta.url), "utf8");
  assert.match(css, /#0e2c4f/i);
  assert.match(css, /#ffda00/i);
  const armazem = readFileSync(new URL("../src/lib/mapa-gastos-armazem.js", import.meta.url), "utf8");
  assert.doesNotMatch(armazem, /\bfetch\s*\(|XMLHttpRequest|sendBeacon/);
  assert.match(armazem, /meus-gastos:/);
});

test("MenuRapido.jsx abre o Meus gastos no lugar da calculadora antiga", () => {
  const menu = readFileSync(new URL("../src/components/ilhas/MenuRapido.jsx", import.meta.url), "utf8");
  assert.match(menu, /<strong>Meus gastos<\/strong>/);
  assert.match(menu, /Calculator01Icon/);
  assert.match(menu, /MeusGastos/);
  assert.doesNotMatch(menu, /VIAGENS_POR_TARIFA_JAE|calcularGasto|Quanto você gasta de passagem|mv-calc/);
});

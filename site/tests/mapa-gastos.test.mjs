// "Meus gastos" do Menu do mapa: tarifas de 2026, regra do Jaé, totais de hoje/semana/mês (data de Brasília),
// leitura de valores ("12,50") e armazenamento tolerante (JSON corrompido, localStorage indisponível). Sem DOM.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  ATALHOS_LANCAMENTO,
  LIMITE_LANCAMENTOS,
  MAX_TRAJETOS_EXTRAS,
  MAX_TRANSPORTES_POR_TRAJETO,
  MODAIS_TARIFA,
  AVISO_FONTES,
  FONTES_TARIFAS,
  OUTRAS_TARIFAS_BARCAS,
  SEMANAS_NO_MES,
  VALOR_MAXIMO,
  VIAGENS_POR_TARIFA_JAE,
  VIAGENS_POR_TARIFA_JAE_COM_BRT,
  adicionarLancamento,
  adicionarTransporte,
  agruparTrajetos,
  botaoDoCabecalho,
  calcularCombos,
  calcularDia,
  calcularTrajeto,
  combosVazios,
  criarLancamento,
  dataEmBrasilia,
  dataHoraCurta,
  desfazerUltimo,
  itemDoCombo,
  lancamentoDoCombo,
  lerValor,
  limitarDias,
  limparTudo,
  maisRecentesPrimeiro,
  nomeDoExtra,
  normalizarCombos,
  normalizarLancamentos,
  novoExtra,
  projetarDia,
  reais,
  removerLancamento,
  removerTransporte,
  rotuloDoCombo,
  rotuloDoMes,
  temAlgoParaLimpar,
  temCombo,
  totaisDosLancamentos,
  totalDaSemana,
  totalDeHoje,
  totalDoMes,
} from "../src/lib/mapa-tarifas.js";
import { CHAVES, CHAVE_ROTINA_ANTIGA, gravarCombos, gravarDias, gravarLancamentos, lerCombos, lerDias, lerLancamentos, removerRotinaAntiga } from "../src/lib/mapa-gastos-armazem.js";

const sp = (s) => s.replace(/\u00a0/g, " "); // o formato de reais usa espaço sem quebra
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

test("Jaé: ida e volta são trajetos diferentes: cada bloco paga a sua tarifa (2 tarifas = R$ 10,00 por dia)", () => {
  const ida = calcularTrajeto(t("onibus"));
  const volta = calcularTrajeto(t("onibus"));
  assert.equal(ida.total + volta.total, 10);
  // ida e volta de 2 ônibus cada (4 viagens), em blocos separados: 2 tarifas de 2 viagens = R$ 10,00 (e não 4 tarifas)
  const dia = calcularCombos({ ida: { trechos: t("onibus", "onibus") }, volta: { trechos: t("onibus", "onibus") }, extras: [] }, 5);
  assert.equal(dia.total, 10);
  assert.equal(dia.ida.total, 5);
  assert.equal(dia.volta.total, 5);
  assert.ok(dia.ida.trajetos.every((x) => x.integrado) && dia.volta.trajetos.every((x) => x.integrado));
  assert.equal(dia.semIntegracao, 20, "separado seriam 4 tarifas (R$ 20,00)");
  assert.equal(dia.economia, 10);
  assert.equal(dia.integracaoAplicada, true);
  // a mesma ida + volta num bloco só (uma janela de 3 h) caberia em 2 viagens e cobraria 2 tarifas, não 1
  assert.equal(valorDoDia("onibus", "onibus", "onibus", "onibus"), 10);
});

test("Jaé: dentro de um trajeto, viagens municipais seguidas dividem a tarifa até o limite", () => {
  assert.equal(valorDoDia("onibus"), 5);
  assert.equal(valorDoDia("onibus", "onibus"), 5, "2 viagens municipais cabem em 1 tarifa");
  assert.equal(valorDoDia("onibus", "vlt"), 5);
  assert.equal(valorDoDia("onibus", "onibus", "onibus"), 10, "3 ônibus: o terceiro estoura o limite de 2 e abre outra tarifa");
  assert.deepEqual(agruparTrajetos(t("onibus", "onibus", "onibus")).map((x) => x.indices), [[0, 1], [2]]);
  assert.equal(valorDoDia("vlt", "onibus", "vlt", "onibus", "onibus"), 15, "5 transportes sem BRT = 3 tarifas (2 + 2 + 1)");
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

test("Ida = Ônibus + Metrô e Volta = BRT + Ônibus + Ônibus: cada sentido com o seu valor e o total do dia", () => {
  const combos = { ida: { trechos: t("onibus", "metro") }, volta: { trechos: t("brt", "onibus", "onibus") }, extras: [] };
  const c = calcularCombos(combos, 5);
  assert.equal(c.ida.total, 12.9, "ônibus 5,00 + metrô 7,90 (o metrô não integra)");
  assert.deepEqual(c.ida.trajetos.map((x) => x.tipo), ["jae", "proprio"]);
  assert.equal(c.volta.total, 5, "com BRT, 3 viagens municipais em 1 tarifa");
  assert.equal(c.volta.trajetos[0].limite, 3);
  assert.equal(c.total, 17.9);
  assert.equal(c.diario, 17.9);
  assert.equal(c.trajetosMontados, 2);
  assert.equal(c.semanal, 89.5);
  assert.equal(c.semIntegracao, 5 + 7.9 + 15);
  assert.equal(c.economia, 10);
  // caminhos diferentes na ida e na volta: um bloco não interfere no outro (mesmo com ônibus nos dois)
  const so = calcularCombos({ ida: { trechos: t("onibus") }, volta: { trechos: t("onibus", "onibus", "onibus") }, extras: [] }, 5);
  assert.equal(so.ida.total, 5);
  assert.equal(so.volta.total, 10, "3 ônibus sem BRT na volta: 2 tarifas");
  assert.equal(so.total, 15);
});

test("trajetos extras (faculdade, academia): valor isolado de cada um, com nome, somados ao total do dia", () => {
  const faculdade = { id: "f", nome: "Faculdade", trechos: t("onibus", "brt") };
  const academia = { id: "a", nome: "  ", trechos: t("metro") };
  const vazio = { id: "v", nome: "Vazio", trechos: [] };
  const c = calcularCombos({ ida: { trechos: t("onibus") }, volta: { trechos: t("onibus") }, extras: [faculdade, academia, vazio] }, 5);
  assert.deepEqual(c.extras.map((e) => [e.nome, e.total, e.vazio]), [["Faculdade", 5, false], ["Outro trajeto 2", 7.9, false], ["Vazio", 0, true]]);
  assert.equal(c.total, 5 + 5 + 5 + 7.9);
  assert.equal(c.trajetosMontados, 4, "o trajeto vazio não conta");
  assert.equal(nomeDoExtra("  Academia ", 0), "Academia");
  assert.equal(nomeDoExtra("", 2), "Outro trajeto 3");
  const novo = novoExtra("x".repeat(60));
  assert.equal(novo.nome.length, 24);
  assert.deepEqual(novo.trechos, []);
  assert.equal(MAX_TRAJETOS_EXTRAS, 4);
});

test("combo vazio não cobra nada: sem transportes, o valor é 0 e nenhum botão de lançar existe", () => {
  const vazio = combosVazios();
  assert.equal(temCombo(vazio), false);
  const c = calcularCombos(vazio, 5);
  assert.deepEqual([c.total, c.semanal, c.mensal, c.trajetosMontados], [0, 0, 0, 0]);
  assert.equal(c.ida.vazio, true);
  assert.equal(calcularTrajeto([]).vazio, true);
  for (const q of ["ida", "volta", "dia", "inexistente"]) assert.equal(itemDoCombo(vazio, q), null, q);
  assert.equal(lancamentoDoCombo(vazio, "ida"), null);
  assert.equal(temCombo({ ida: { trechos: t("brt") }, volta: { trechos: [] }, extras: [] }), true);
  assert.equal(temCombo({ ida: { trechos: [] }, volta: { trechos: [] }, extras: [{ id: "e", nome: "", trechos: t("brt") }] }), true);
  assert.equal(temCombo(undefined), false);
});

test("atalhos de 1 toque: um lançamento por botão, com o valor certo (Ida, Volta, Dia completo, extra)", () => {
  const combos = { ida: { trechos: t("onibus", "metro") }, volta: { trechos: t("brt", "onibus") }, extras: [{ id: "fac", nome: "Faculdade", trechos: t("onibus") }] };
  const agora = new Date("2026-12-11T12:00:00Z");
  const ida = lancamentoDoCombo(combos, "ida", agora, "i");
  assert.deepEqual(ida, { id: "i", valor: 12.9, rotulo: "Combo Ida", em: "2026-12-11T12:00:00.000Z" });
  assert.deepEqual(lancamentoDoCombo(combos, "volta", agora, "v"), { id: "v", valor: 5, rotulo: "Combo Volta", em: "2026-12-11T12:00:00.000Z" });
  assert.deepEqual(lancamentoDoCombo(combos, "dia", agora, "d"), { id: "d", valor: 22.9, rotulo: "Combo Dia completo", em: "2026-12-11T12:00:00.000Z" });
  assert.deepEqual(lancamentoDoCombo(combos, "fac", agora, "f"), { id: "f", valor: 5, rotulo: "Combo Faculdade", em: "2026-12-11T12:00:00.000Z" });
  assert.equal(lancamentoDoCombo(combos, "nao-existe"), null);
  assert.equal(rotuloDoCombo("ida"), "Combo Ida");
  assert.equal(rotuloDoCombo("dia"), "Combo Dia completo");
  // só a Ida montada: a Volta não tem botão
  const soIda = { ida: { trechos: t("onibus") }, volta: { trechos: [] }, extras: [] };
  assert.equal(itemDoCombo(soIda, "volta"), null);
  assert.equal(itemDoCombo(soIda, "ida").valor, 5);
  // cada toque entra no histórico como UM lançamento, e desfazer (remover pelo id) tira só ele
  let lista = [];
  for (const q of ["ida", "volta", "dia"]) lista = adicionarLancamento(lista, lancamentoDoCombo(combos, q, agora, q));
  assert.equal(lista.length, 3);
  assert.equal(totalDeHoje(lista, agora), 12.9 + 5 + 22.9);
  assert.deepEqual(removerLancamento(lista, "dia").map((l) => l.id), ["ida", "volta"]);
  assert.equal(totalDeHoje(removerLancamento(lista, "dia"), agora), 17.9);
});

test("adicionar e remover transportes de um trajeto, com teto e sem aceitar transporte desconhecido", () => {
  let lista = [];
  lista = adicionarTransporte(lista, "onibus", "a");
  lista = adicionarTransporte(lista, "metro", "b");
  assert.deepEqual(lista.map((x) => [x.id, x.modal]), [["a", "onibus"], ["b", "metro"]]);
  assert.equal(adicionarTransporte(lista, "teleférico"), lista, "desconhecido: a mesma lista");
  assert.deepEqual(removerTransporte(lista, "a").map((x) => x.id), ["b"]);
  for (let i = 0; i < 10; i++) lista = adicionarTransporte(lista, "brt");
  assert.equal(lista.length, MAX_TRANSPORTES_POR_TRAJETO);
  const cheia = adicionarTransporte(lista, "vlt");
  assert.equal(cheia, lista, "trajeto cheio: a mesma lista");
});

test("\"Limpar tudo\" vira \"Desfazer\": um botão só, que volta a \"Limpar tudo\" com novos lançamentos ou ao desfazer", () => {
  const lanc = [criarLancamento({ valor: 5, rotulo: "Ônibus/BRT/VLT" }, new Date("2026-12-11T12:00:00Z"), "a")];
  const combos = { ida: { trechos: t("onibus", "metro") }, volta: { trechos: t("brt") }, extras: [novoExtra("Faculdade")] };
  assert.equal(temAlgoParaLimpar(lanc, combosVazios()), true);
  assert.equal(temAlgoParaLimpar([], combos), true);
  assert.equal(temAlgoParaLimpar([], { ...combosVazios(), extras: [novoExtra()] }), true, "um trajeto extra vazio também se apaga");
  assert.equal(temAlgoParaLimpar([], combosVazios()), false);
  // 1) com algo: "Limpar tudo"
  assert.equal(botaoDoCabecalho({ temAlgo: true, apagado: false }), "limpar");
  const { depois, copia } = limparTudo({ lancamentos: lanc, combos, dias: 3 });
  assert.deepEqual(depois.lancamentos, []);
  assert.equal(temCombo(depois.combos), false);
  assert.equal(depois.combos.extras.length, 0);
  assert.equal(depois.dias, 3, "os dias por semana ficam");
  assert.equal(temAlgoParaLimpar(depois.lancamentos, depois.combos), false);
  // 2) logo depois de limpar: "Desfazer" (mesmo sem nada na tela), nunca os dois
  assert.equal(botaoDoCabecalho({ temAlgo: false, apagado: true }), "desfazer");
  // 3) desfazer devolve tudo exatamente como estava
  assert.deepEqual(copia.lancamentos, lanc);
  assert.deepEqual(copia.combos, combos);
  assert.equal(copia.dias, 3);
  assert.equal(calcularCombos(copia.combos, 5).total, 12.9 + 5);
  // 4) com algo novo (a tela zera a cópia) ou depois de desfazer: volta a "Limpar tudo"
  assert.equal(botaoDoCabecalho({ temAlgo: true, apagado: false }), "limpar");
  // 5) nada para apagar e nada para desfazer: o botão não aparece
  assert.equal(botaoDoCabecalho({ temAlgo: false, apagado: false }), null);
  // limpar duas vezes seguidas não quebra: a cópia do segundo é vazia, e a tela só a guarda se houver algo para apagar
  const de_novo = limparTudo({ lancamentos: depois.lancamentos, combos: depois.combos, dias: depois.dias });
  assert.deepEqual(de_novo.depois.lancamentos, []);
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
  const dez = { ida: { trechos: t("onibus") }, volta: { trechos: t("onibus") }, extras: [] }; // R$ 10,00 por dia
  const p = calcularCombos(dez, 5);
  assert.equal(p.diario, 10);
  assert.equal(p.semanal, 50);
  assert.equal(p.mensal, Math.round(5000 * SEMANAS_NO_MES) / 100);
  assert.equal(p.mensal, 216.67);
  assert.equal(calcularCombos(dez, 9).dias, 7, "no máximo 7 dias");
  assert.equal(calcularCombos(dez, 9).semanal, 70);
  assert.equal(calcularCombos(dez, 0).dias, 1, "no mínimo 1 dia");
  assert.equal(calcularCombos(dez, "abc").dias, 5);
  assert.equal(limitarDias(null), 5);
  assert.equal(limitarDias(3.9), 3);
  assert.equal(calcularCombos({ ida: { trechos: t("metro") }, volta: { trechos: [] }, extras: [] }, 6).semanal, 47.4);
  assert.equal(calcularCombos(combosVazios(), 5).mensal, 0);
  assert.deepEqual(projetarDia(10, 5), { dias: 5, diario: 10, semanal: 50, mensal: 216.67 });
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
  const combos = {
    ida: { trechos: [{ id: "x", modal: "onibus" }, { id: "y", modal: "metro" }] },
    volta: { trechos: [{ id: "z", modal: "brt" }] },
    extras: [{ id: "e1", nome: "Faculdade", trechos: [{ id: "w", modal: "trem" }] }],
  };
  assert.equal(gravarCombos(combos, armazem), true);
  assert.deepEqual(lerCombos(armazem), combos);
  assert.equal(gravarDias(6, armazem), true);
  assert.equal(lerDias(armazem), 6);
  assert.deepEqual([...armazem.dados.keys()].sort(), ["meus-gastos:combos", "meus-gastos:dias", "meus-gastos:lancamentos"]);
  assert.deepEqual(Object.values(CHAVES).sort(), [...armazem.dados.keys()].sort());
  assert.ok(Object.values(CHAVES).every((c) => c.startsWith("meus-gastos:")));
  assert.ok(CHAVE_ROTINA_ANTIGA.startsWith("meus-gastos:"));
});

test("a rotina da versão anterior não é lida e sai do aparelho", () => {
  const armazem = armazemFalso({ [CHAVE_ROTINA_ANTIGA]: JSON.stringify({ v: 1, origem: "Casa", trechos: [{ id: "a", modal: "onibus", destino: "Trabalho", intervalo: false }] }) });
  assert.equal(temCombo(lerCombos(armazem)), false, "o combo não nasce da rotina antiga");
  removerRotinaAntiga(armazem);
  assert.equal(armazem.dados.has(CHAVE_ROTINA_ANTIGA), false);
  removerRotinaAntiga({ getItem: () => null, setItem() {}, removeItem() { throw new Error("SecurityError"); } }); // não lança
});

test("armazenamento vazio: lançamentos [], combos vazios (botões de lançar ocultos) e 5 dias", () => {
  const armazem = armazemFalso();
  assert.deepEqual(lerLancamentos(armazem), []);
  assert.equal(lerDias(armazem), 5);
  const c = lerCombos(armazem);
  assert.deepEqual([c.ida.trechos, c.volta.trechos, c.extras], [[], [], []]);
  assert.equal(temCombo(c), false);
  assert.equal(itemDoCombo(c, "dia"), null);
});

test("armazenamento corrompido: JSON quebrado, tipos errados e itens inválidos não derrubam nada", () => {
  const armazem = armazemFalso({ [CHAVES.lancamentos]: "{isto não é json", [CHAVES.combos]: "[[[", [CHAVES.dias]: "texto solto" });
  assert.deepEqual(lerLancamentos(armazem), []);
  assert.equal(temCombo(lerCombos(armazem)), false, "combo corrompido volta vazio");
  assert.equal(lerDias(armazem), 5);
  for (const lixo of ["null", "42", '"texto"', "true", "[]", "{}", '{"itens":"x"}', '{"ida":5,"volta":"x","extras":7}']) {
    const a = armazemFalso({ [CHAVES.lancamentos]: lixo, [CHAVES.combos]: lixo, [CHAVES.dias]: lixo });
    assert.deepEqual(lerLancamentos(a), [], lixo);
    assert.equal(temCombo(lerCombos(a)), false, lixo);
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
    [CHAVES.combos]: JSON.stringify({
      ida: { trechos: [{ id: "a", modal: "teleférico" }, { id: "b", modal: "trem" }, 3, null, { id: "b", modal: "onibus" }] },
      volta: { trechos: "nada" },
      extras: [{ id: "e", nome: "y".repeat(100), trechos: [{ id: "c", modal: "brt" }] }, null, 5, ...Array.from({ length: 10 }, () => ({ nome: "n", trechos: [] }))],
    }),
    [CHAVES.dias]: JSON.stringify({ dias: 99 }),
  });
  const lista = lerLancamentos(misto);
  assert.equal(lista.length, 2);
  assert.deepEqual(lista.map((l) => l.valor), [5, 7.9]);
  assert.notEqual(lista[0].id, lista[1].id, "id repetido ganha um novo");
  const c = lerCombos(misto);
  assert.deepEqual(c.ida.trechos.map((x) => x.modal), ["trem", "onibus"], "modal desconhecido e lixo saem");
  assert.notEqual(c.ida.trechos[0].id, c.ida.trechos[1].id, "id repetido ganha um novo");
  assert.deepEqual(c.volta.trechos, []);
  assert.equal(c.extras.length, MAX_TRAJETOS_EXTRAS, "no máximo 4 extras");
  assert.equal(c.extras[0].nome.length, 24);
  assert.equal(c.extras[0].trechos[0].modal, "brt");
  assert.equal(lerDias(misto), 7);
  assert.deepEqual(normalizarCombos({ ida: { trechos: [] }, volta: { trechos: [] }, extras: [] }), combosVazios(), "combo vazio, escolhido pela pessoa, é válido");
  assert.equal(normalizarCombos({ ida: { trechos: Array.from({ length: 30 }, () => ({ modal: "onibus" })) } }).ida.trechos.length, MAX_TRANSPORTES_POR_TRAJETO);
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
  assert.equal(temCombo(lerCombos(quebrado)), false);
  assert.equal(lerDias(quebrado), 5);
  assert.equal(gravarLancamentos([], quebrado), false);
  assert.equal(gravarCombos(combosVazios(), quebrado), false);
  assert.equal(gravarDias(3, quebrado), false);
  const semArmazem = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  assert.deepEqual(lerLancamentos(semArmazem), [], "armazenamento que não devolve nada: padrão");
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

test("MeusGastos.jsx: um botão só para limpar e desfazer, seta nas barcas e Meus combos no topo de \"Lançar um gasto\"", () => {
  const tela = readFileSync(new URL("../src/components/ilhas/MeusGastos.jsx", import.meta.url), "utf8");
  assert.doesNotMatch(tela, /Tudo apagado\.\{' '\}/, "a faixa amarela separada \"Tudo apagado. Desfazer\" saiu");
  assert.doesNotMatch(tela, /mg-aviso--info/);
  assert.doesNotMatch(tela, /Mais de 3 h/, "a caixa \"Mais de 3 h depois do trecho anterior\" saiu");
  assert.match(tela, /botaoDoCabecalho/);
  assert.match(tela, /'Desfazer' : 'Limpar tudo'/);
  assert.match(tela, /Outras tarifas das barcas/);
  assert.match(tela, /ArrowRight01Icon/);
  assert.match(tela, /Adicionar outro trajeto/);
  assert.match(tela, /Ida/);
  assert.match(tela, /\(ex\.: Casa → Trabalho\)/);
  assert.match(tela, /\(ex\.: Trabalho → Casa\)/);
  assert.match(tela, /Lançar \{b\.nome\}/);
  assert.match(tela, /Montar meu combo/);
  const css = readFileSync(new URL("../src/styles/mapa-gastos.css", import.meta.url), "utf8");
  assert.match(css, /\.mg-mais\[open\] > summary \.mg-mais__seta svg \{\s*transform: rotate\(90deg\)/);
  assert.match(css, /\.mg-mais__seta svg \{\s*transition: transform 0\.15s/);
  const semMovimento = css.slice(css.indexOf("@media (prefers-reduced-motion: no-preference)"));
  assert.ok(semMovimento.includes(".mg-mais__seta svg {\n    transition") || semMovimento.includes(".mg-mais__seta svg {\r\n    transition"), "a transição da seta só existe sem \"reduzir movimento\"");
  assert.match(css, /outline: 1px solid var\(--ciano\)/);
  assert.match(css, /\.mg-mais > summary:hover \{\s*border-color: var\(--marinho\)/);
});

test("MenuRapido.jsx abre o Meus gastos no lugar da calculadora antiga", () => {
  const menu = readFileSync(new URL("../src/components/ilhas/MenuRapido.jsx", import.meta.url), "utf8");
  assert.match(menu, /<strong>Meus gastos<\/strong>/);
  assert.match(menu, /Calculator01Icon/);
  assert.match(menu, /MeusGastos/);
  assert.doesNotMatch(menu, /VIAGENS_POR_TARIFA_JAE|calcularGasto|Quanto você gasta de passagem|mv-calc/);
});

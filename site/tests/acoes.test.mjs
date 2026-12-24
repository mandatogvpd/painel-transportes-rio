// Testes dos textos do compartilhamento e do relatório, da validação do contato e da função
// /api/contato (functions/api/contato.js). Só dados fictícios (@example.com, telefones inventados).
// Rodar: npm --prefix site run testar
import assert from "node:assert/strict";
import { test } from "node:test";

import { lerCadastro, lerEmail, lerLinha, lerNome, lerTelefone, mascararTelefone } from "../src/lib/contato.js";
import {
  destaquesDaLinha,
  metricasDaLinha,
  textoWhatsAppDaCidade,
  textoWhatsAppDaLinha,
  urlCurta,
  textoSeguro,
  urlWhatsApp,
} from "../src/lib/compartilhar-texto.js";
import { receberContato } from "../../functions/api/contato.js";

const LINHA = {
  codigo: "249",
  nome: "Água Santa - Carioca",
  nota: { trimestre: "2026T3", nota: 0.94 },
  posNota: { posicao: 7, total: 423 },
  ar: { pct_com_ar: 0.934 },
  posAr: { posicao: 147, total: 400 },
  km: { pct: 0.949 },
  posKm: { posicao: 55, total: 405 },
  intervalo: { razao: 0.73 },
  posIntervalo: { posicao: 9, total: 310 },
  intervaloTarde: { razao: 1.12 },
  frota: { veiculosDia: 25.4 },
  url: "https://exemplo.test/linha/249/",
};

test("métricas: cada número com a posição ao lado; sem dado, não aparece", () => {
  const m = metricasDaLinha(LINHA);
  assert.deepEqual(m.map((x) => x.chave), ["nota", "ar", "km", "espera", "espera_tarde", "frota"]);
  assert.equal(m[0].valor, "0,94");
  assert.equal(m[0].posicao, "7º de 423");
  assert.equal(m[3].rotulo, "Tempo entre ônibus, de manhã");
  assert.equal(m[3].valor, "−27%");
  assert.equal(m[3].posicao, "9º de 310");
  // A tarde vem logo depois da manhã e não tem posição: o ranking é só da manhã.
  assert.equal(m[4].rotulo, "Tempo entre ônibus, à tarde");
  assert.equal(m[4].valor, "+12%");
  assert.equal(m[4].posicao, null);
  assert.equal(m[5].valor, "25");
  assert.equal(m[5].posicao, null);
  const sem = metricasDaLinha({ ...LINHA, nota: null, ar: null, km: null, intervalo: null, intervaloTarde: null, frota: null });
  assert.deepEqual(sem, []);
  // Só a tarde, ou dados antigos sem o campo da tarde.
  assert.deepEqual(metricasDaLinha({ ...LINHA, intervalo: null }).map((x) => x.chave), ["nota", "ar", "km", "espera_tarde", "frota"]);
  const { intervaloTarde: _tarde, ...antigo } = LINHA;
  assert.deepEqual(metricasDaLinha(antigo).map((x) => x.chave), ["nota", "ar", "km", "espera", "frota"]);
});

test("texto do WhatsApp: humano, com posições e o link da linha no fim", () => {
  const t = textoWhatsAppDaLinha(LINHA);
  assert.match(t, /^Como está a linha 249 \(Água Santa - Carioca\)\?\n\n- Nota da Prefeitura/);
  assert.match(t, /Nota da Prefeitura: 0,94 de 1 \(7º de 423\)/);
  assert.match(t, /Ar-condicionado em 93,4% das viagens \(147º de 400\)/);
  assert.match(t, /- Espera entre ônibus de manhã: 27% menor que a programada \(9º de 310\)\n/);
  assert.match(t, /- Espera entre ônibus à tarde: 12% maior que a programada\n/);
  assert.ok(!/à tarde: .*\(\d+º de/.test(t), "a tarde não tem posição no ranking");
  assert.match(t, /25 ônibus rodam nela por dia/);
  assert.ok(t.endsWith("https://exemplo.test/linha/249/"));
  const link = urlWhatsApp(t);
  assert.ok(link.startsWith("https://wa.me/?text="));
  assert.equal(decodeURIComponent(link.split("text=")[1]), t);
});

test("texto do WhatsApp: a espera à tarde sozinha, e a diferença de 0% dita como igual", () => {
  const soTarde = textoWhatsAppDaLinha({ ...LINHA, intervalo: null, posIntervalo: null, intervaloTarde: { razao: 0.5 } });
  assert.match(soTarde, /- Espera entre ônibus à tarde: 50% menor que a programada\n/);
  assert.ok(!/de manhã/.test(soTarde));
  const igual = textoWhatsAppDaLinha({ ...LINHA, intervalo: { razao: 1 }, intervaloTarde: { razao: 1.004 } });
  assert.match(igual, /- Espera entre ônibus de manhã: igual à programada \(9º de 310\)\n/);
  assert.match(igual, /- Espera entre ônibus à tarde: igual à programada\n/);
  // Dados antigos, sem o campo da tarde: o texto de antes, só com a manhã.
  const { intervaloTarde: _tarde, ...antigo } = LINHA;
  assert.ok(!/à tarde/.test(textoWhatsAppDaLinha(antigo)));
});

test("WhatsApp: sem emoji, marcador estranho nem espaço especial; só letras do português e pontuação comum", () => {
  const sujo = "Linha 249 \u{1F68C} \u2022 nota \u221227%\u00A0\u2014 ok\u200B \u201Caspas\u201D";
  assert.equal(textoSeguro(sujo), 'Linha 249 - nota -27% - ok "aspas"');
  const textos = [
    textoWhatsAppDaLinha({ ...LINHA, nome: "Praça Seca \u2013 Candelária \u{1F68C}" }),
    textoWhatsAppDaLinha(LINHA),
    textoWhatsAppDaCidade({ km_pct: 0.9, ar_pct_com_ar: 0.913, intervalo_pico: { pct_acima_do_dobro: 0.2 }, nota_media_ponderada_km: 0.83, url: "https://exemplo.test/" }),
  ];
  for (const t of textos) {
    // Só ASCII visível, quebra de linha e letras/sinais do Latin-1 (á, ç, º...): nada de emoji, "•" ou espaço sem quebra.
    assert.match(t, /^[\n\x20-\x7E\u00A1-\u00FF]+$/u, t);
    assert.ok(!/[\u{1F000}-\u{1FFFF}\u2022\u2212\u00A0\uFFFD]/u.test(t), t);
    // A URL do WhatsApp volta exatamente o mesmo texto ao ser lida (UTF-8 + escape de URL) e traz o link no fim.
    const link = urlWhatsApp(t);
    assert.equal(decodeURIComponent(link.split("text=")[1]), t);
    assert.ok(!/[^\x21-\x7E]/.test(link), "a URL só tem caracteres ASCII");
    assert.match(t, /https:\/\/exemplo\.test\/\S*$/);
  }
});

test("texto do WhatsApp da cidade e endereço curto", () => {
  const t = textoWhatsAppDaCidade({ km_pct: 0.9, ar_pct_com_ar: 0.913, nota_media_ponderada_km: 0.83, url: "https://exemplo.test/" });
  assert.match(t, /rodaram 90,0% do trajeto previsto/);
  assert.match(t, /Busque a sua linha: https:\/\/exemplo.test\/$/);
  assert.equal(urlCurta("https://exemplo.test/linha/249/"), "exemplo.test/linha/249");
});

test("destaques: só 10 melhores, 10 piores e nota abaixo de 0,80", () => {
  const d = destaquesDaLinha({
    nota: { trimestre: "2026T3", nota: 0.78 },
    posNota: { posicao: 300, total: 423 },
    posKm: { posicao: 3, total: 405 },
    posAr: { posicao: 395, total: 400 },
    posIntervalo: { posicao: 100, total: 310 },
  });
  assert.equal(d.positivos.length, 1);
  assert.match(d.positivos[0], /3º de 405/);
  assert.equal(d.atencao.length, 2);
  assert.match(d.atencao.join(" "), /abaixo de 0,80/);
});

test("nome: obrigatório, só letras e sinais de nome, espaços arrumados", () => {
  assert.equal(lerNome("  Maria   da Silva "), "Maria da Silva");
  assert.equal(lerNome("João d'Ávila-Souza"), "João d'Ávila-Souza");
  assert.equal(lerNome("Zé"), "Zé");
  for (const ruim of ["", "   ", "A", "123", "Maria1", "<b>Maria</b>", "=SOMA(A1)", "x".repeat(81)]) assert.equal(lerNome(ruim), null, ruim);
});

test("telefone: WhatsApp com DDD, com ou sem +55, normalizado; e-mail e lixo não valem", () => {
  assert.equal(lerTelefone("(21) 99999-0000"), "5521999990000");
  assert.equal(lerTelefone("+55 21 99999-0000"), "5521999990000");
  assert.equal(lerTelefone("21999990000"), "5521999990000");
  assert.equal(lerTelefone("21 2222-3333"), "552122223333");
  for (const ruim of ["", "abc", "99999", "(00) 99999-0000", "(21) 89999-0000", "a@example.com", "2199999000", "5".repeat(31)]) {
    assert.equal(lerTelefone(ruim), null, ruim);
  }
});

test("e-mail: opcional; em branco vale, preenchido precisa ter formato de e-mail", () => {
  assert.deepEqual(lerEmail(""), { valor: null });
  assert.deepEqual(lerEmail(null), { valor: null });
  assert.deepEqual(lerEmail("  Nome@Example.com "), { valor: "nome@example.com" });
  for (const ruim of ["nome@", "nome", "a@b.c", "x@y", "x".repeat(130) + "@example.com"]) assert.equal(lerEmail(ruim), null, ruim);
});

test("cadastro: nome e telefone obrigatórios, e-mail opcional; devolve o primeiro campo ruim", () => {
  const bom = { nome: "Maria Souza", telefone: "(21) 99999-0000", email: "" };
  assert.deepEqual(lerCadastro(bom), { ok: true, nome: "Maria Souza", telefone: "5521999990000", email: null });
  assert.equal(lerCadastro({ ...bom, email: "maria@example.com" }).email, "maria@example.com");
  assert.deepEqual(lerCadastro({ ...bom, nome: "" }), { ok: false, campo: "nome" });
  assert.deepEqual(lerCadastro({ ...bom, telefone: "" }), { ok: false, campo: "telefone" });
  assert.deepEqual(lerCadastro({ ...bom, email: "maria@" }), { ok: false, campo: "email" });
  assert.deepEqual(lerCadastro({ nome: "", telefone: "" }), { ok: false, campo: "nome" });
  assert.deepEqual(lerCadastro(), { ok: false, campo: "nome" });
});

test("máscara do telefone: celular, fixo, colado com +55 e limite de 11 dígitos", () => {
  assert.equal(mascararTelefone(""), "");
  assert.equal(mascararTelefone("2"), "(2");
  assert.equal(mascararTelefone("21"), "(21");
  assert.equal(mascararTelefone("219"), "(21) 9");
  assert.equal(mascararTelefone("21999"), "(21) 999");
  assert.equal(mascararTelefone("2199999"), "(21) 9999-9");
  assert.equal(mascararTelefone("2122223333"), "(21) 2222-3333");
  assert.equal(mascararTelefone("21999990000"), "(21) 99999-0000");
  assert.equal(mascararTelefone("+55 (21) 99999-0000"), "(21) 99999-0000");
  assert.equal(mascararTelefone("219999900001234"), "(21) 99999-0000");
  // A máscara é idempotente e o resultado é aceito pela validação.
  assert.equal(mascararTelefone("(21) 99999-0000"), "(21) 99999-0000");
  assert.equal(lerTelefone(mascararTelefone("21999990000")), "5521999990000");
});

test("linha: só código de linha (letras, números, hífen)", () => {
  assert.equal(lerLinha("369"), "369");
  assert.equal(lerLinha(" SP803 "), "SP803");
  for (const ruim of [null, "", "<script>", "a b", "x".repeat(13)]) assert.equal(lerLinha(ruim), null, String(ruim));
});

function pedido(corpo, { origem = "https://exemplo.test", url = "https://exemplo.test/api/contato" } = {}) {
  const cabecalhos = { "Content-Type": "application/json" };
  if (origem) cabecalhos.Origin = origem;
  return new Request(url, { method: "POST", headers: cabecalhos, body: typeof corpo === "string" ? corpo : JSON.stringify(corpo) });
}
function bancoFalso() {
  const guardados = [];
  return {
    guardados,
    prepare: () => ({ bind: (...v) => ({ run: async () => guardados.push(v) }) }),
  };
}
/** fetch falso da planilha: guarda o que foi enviado e responde como o Apps Script. */
function planilhaFalsa({ ok = true, resposta = { ok: true } } = {}) {
  const envios = [];
  const buscar = async (url, init) => {
    envios.push({ url, corpo: JSON.parse(init.body) });
    return new Response(JSON.stringify(resposta), { status: ok ? 200 : 500 });
  };
  return { envios, buscar };
}
const BOM = { nome: "Maria Souza", telefone: "(21) 99999-0000", email: "", consentimento: true, origem: "card_acompanhe" };
const AGORA = new Date("2026-12-04T15:00:00Z");

test("/api/contato: guarda nome, telefone, e-mail opcional, data/hora, origem e linha", async () => {
  const banco = bancoFalso();
  const r = await receberContato({ request: pedido({ ...BOM, origem: "pos_compartilhamento", linha: "369" }), env: { CONTATOS: banco }, agora: AGORA });
  assert.equal(r.status, 200);
  assert.deepEqual(banco.guardados[0], [
    "2026-12-04T15:00:00.000Z",
    "Maria Souza",
    "5521999990000",
    null,
    "pos_compartilhamento",
    "369",
    "2026-12-04-painel-rascunho-5",
  ]);
  // E-mail preenchido é guardado em minúsculas; origem desconhecida vira "card_acompanhe"; linha ruim vira nada.
  await receberContato({ request: pedido({ ...BOM, email: "Maria@Example.com", origem: "outra", linha: "<x>" }), env: { CONTATOS: banco }, agora: AGORA });
  assert.deepEqual(banco.guardados[1].slice(3, 6), ["maria@example.com", "card_acompanhe", null]);
});

test("/api/contato: recusa sem consentimento, sem nome, sem telefone, e-mail ruim, origem de fora e corpo inválido", async () => {
  const env = { CONTATOS: bancoFalso() };
  const resposta = async (req) => receberContato({ request: req, env });
  assert.equal((await resposta(pedido({ ...BOM, consentimento: false }))).status, 400);
  for (const [campo, valor] of [["nome", ""], ["telefone", ""], ["telefone", "oi"], ["email", "maria@"]]) {
    const r = await resposta(pedido({ ...BOM, [campo]: valor }));
    assert.equal(r.status, 400, `${campo}=${valor}`);
    assert.deepEqual(await r.json(), { erro: "campo", campo });
  }
  assert.equal((await resposta(pedido(BOM, { origem: "https://outro.test" }))).status, 403);
  assert.equal((await resposta(pedido(BOM, { origem: null }))).status, 403);
  assert.equal((await resposta(pedido("não é json"))).status, 400);
  assert.equal((await resposta(pedido({ ...BOM, extra: "x".repeat(7000) }))).status, 413);
  assert.equal(env.CONTATOS.guardados.length, 0);
});

test("/api/contato: campo-armadilha e envio rápido demais fingem sucesso e não guardam; sem destino responde 503", async () => {
  const banco = bancoFalso();
  const robo = await receberContato({ request: pedido({ ...BOM, site: "http://spam" }), env: { CONTATOS: banco } });
  assert.equal(robo.status, 200);
  const rapido = await receberContato({ request: pedido({ ...BOM, tempoMs: 120 }), env: { CONTATOS: banco } });
  assert.equal(rapido.status, 200);
  assert.equal(banco.guardados.length, 0);
  const gente = await receberContato({ request: pedido({ ...BOM, tempoMs: 6500 }), env: { CONTATOS: banco } });
  assert.equal(gente.status, 200);
  assert.equal(banco.guardados.length, 1);
  assert.equal((await receberContato({ request: pedido(BOM), env: {} })).status, 503);
  // Só uma das duas variáveis da planilha não liga o destino.
  assert.equal((await receberContato({ request: pedido(BOM), env: { SHEETS_URL: "https://script.example/exec" } })).status, 503);
});

test("/api/contato: em produção, sem o segredo do Turnstile, recusa com 503 e não guarda nada", async () => {
  const banco = bancoFalso();
  const naRede = (url) => new Request(`${url}/api/contato`, { method: "POST", headers: { Origin: url, "Content-Type": "application/json" }, body: JSON.stringify(BOM) });
  for (const url of ["https://mapatransportes.com", "https://noponto.rio", "https://previa.painel.pages.dev"]) {
    const r = await receberContato({ request: naRede(url), env: { CONTATOS: banco } });
    assert.equal(r.status, 503, url);
    assert.deepEqual(await r.json(), { erro: "indisponivel" });
  }
  assert.equal(banco.guardados.length, 0);
  // Com o segredo, quem decide é o Turnstile. No computador, sem segredo, o formulário continua funcionando.
  const ok = await receberContato({ request: naRede("https://noponto.rio"), env: { CONTATOS: banco, TURNSTILE_SECRET: "s" }, buscar: async () => Response.json({ success: false }) });
  assert.equal(ok.status, 403);
  assert.equal((await receberContato({ request: naRede("http://localhost:8788"), env: { CONTATOS: banco } })).status, 200);
  assert.equal(banco.guardados.length, 1);
});

test("/api/contato: manda para a planilha do Google com o segredo; fórmulas viram texto; falha de um destino não derruba o outro", async () => {
  const planilha = planilhaFalsa();
  const env = { SHEETS_URL: "https://script.example/exec", SHEETS_SEGREDO: "segredo-de-teste" };
  const r = await receberContato({
    request: pedido({ ...BOM, nome: "Maria Souza", linha: "369", origem: "pos_compartilhamento" }),
    env,
    agora: AGORA,
    buscar: planilha.buscar,
  });
  assert.equal(r.status, 200);
  assert.equal(planilha.envios.length, 1);
  assert.equal(planilha.envios[0].url, "https://script.example/exec");
  assert.deepEqual(planilha.envios[0].corpo, {
    segredo: "segredo-de-teste",
    criado_em: "2026-12-04T15:00:00.000Z",
    nome: "Maria Souza",
    telefone: "5521999990000",
    email: "",
    origem: "pos_compartilhamento",
    linha: "369",
    consentimento_versao: "2026-12-04-painel-rascunho-5",
  });

  // E-mail que começa com = vira texto na planilha (apóstrofo na frente), nunca fórmula.
  const formula = planilhaFalsa();
  await receberContato({ request: pedido({ ...BOM, email: "=x@example.com" }), env, buscar: formula.buscar });
  assert.equal(formula.envios[0].corpo.email, "'=x@example.com");

  // Planilha recusou ou caiu: sem banco ligado, o envio falha (500); com banco, dá certo.
  const recusou = planilhaFalsa({ resposta: { ok: false } });
  assert.equal((await receberContato({ request: pedido(BOM), env, buscar: recusou.buscar })).status, 500);
  const caiu = planilhaFalsa({ ok: false });
  assert.equal((await receberContato({ request: pedido(BOM), env, buscar: caiu.buscar })).status, 500);
  const banco = bancoFalso();
  const comBanco = await receberContato({ request: pedido(BOM), env: { ...env, CONTATOS: banco }, buscar: caiu.buscar });
  assert.equal(comBanco.status, 200);
  assert.equal(banco.guardados.length, 1);
});

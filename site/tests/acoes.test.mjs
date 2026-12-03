// Testes dos textos do compartilhamento e do relatório, da validação do contato e da função
// /api/contato (functions/api/contato.js). Só dados fictícios (@example.com, telefones inventados).
// Rodar: npm --prefix site run testar
import assert from "node:assert/strict";
import { test } from "node:test";

import { lerContato } from "../src/lib/contato.js";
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
  frota: { veiculosDia: 25.4 },
  url: "https://exemplo.test/linha/249/",
};

test("métricas: cada número com a posição ao lado; sem dado, não aparece", () => {
  const m = metricasDaLinha(LINHA);
  assert.deepEqual(m.map((x) => x.chave), ["nota", "ar", "km", "espera", "frota"]);
  assert.equal(m[0].valor, "0,94");
  assert.equal(m[0].posicao, "7º de 423");
  assert.equal(m[3].valor, "−27%");
  assert.equal(m[4].valor, "25");
  assert.equal(m[4].posicao, null);
  const sem = metricasDaLinha({ ...LINHA, nota: null, ar: null, km: null, intervalo: null, frota: null });
  assert.deepEqual(sem, []);
});

test("texto do WhatsApp: humano, com posições e o link da linha no fim", () => {
  const t = textoWhatsAppDaLinha(LINHA);
  assert.match(t, /^Como está a linha 249 \(Água Santa - Carioca\)\?\n\n- Nota da Prefeitura/);
  assert.match(t, /Nota da Prefeitura: 0,94 de 1 \(7º de 423\)/);
  assert.match(t, /Ar-condicionado em 93,4% das viagens \(147º de 400\)/);
  assert.match(t, /Espera entre ônibus 27% menor que a programada \(9º de 310\)/);
  assert.match(t, /25 ônibus rodam nela por dia/);
  assert.ok(t.endsWith("https://exemplo.test/linha/249/"));
  const link = urlWhatsApp(t);
  assert.ok(link.startsWith("https://wa.me/?text="));
  assert.equal(decodeURIComponent(link.split("text=")[1]), t);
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

test("contato: e-mail e WhatsApp com DDD, normalizados", () => {
  assert.deepEqual(lerContato("  Nome@Example.com "), { tipo: "email", valor: "nome@example.com" });
  assert.deepEqual(lerContato("(21) 99999-0000"), { tipo: "whatsapp", valor: "5521999990000" });
  assert.deepEqual(lerContato("+55 21 99999-0000"), { tipo: "whatsapp", valor: "5521999990000" });
  assert.deepEqual(lerContato("21 2222-3333"), { tipo: "whatsapp", valor: "552122223333" });
  for (const ruim of ["", "abc", "nome@", "99999", "(00) 99999-0000", "a@b.c", "x".repeat(130)]) assert.equal(lerContato(ruim), null, ruim);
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
const BOM = { contato: "(21) 99999-0000", consentimento: true, origem: "linha" };

test("/api/contato: guarda com consentimento e origem do próprio site", async () => {
  const banco = bancoFalso();
  const r = await receberContato({ request: pedido(BOM), env: { CONTATOS: banco }, agora: new Date("2026-12-03T12:00:00Z") });
  assert.equal(r.status, 200);
  assert.equal(banco.guardados.length, 1);
  assert.deepEqual(banco.guardados[0].slice(0, 5), ["2026-12-03T12:00:00.000Z", "whatsapp", "5521999990000", "linha", "2026-12-03-painel-rascunho-3"]);
  // Sem origem conhecida, vale "pagina" (bloco no fim da página); nenhuma linha é guardada.
  await receberContato({ request: pedido({ contato: "a@example.com", consentimento: true, linha: "249" }), env: { CONTATOS: banco } });
  assert.equal(banco.guardados[1][3], "pagina");
  assert.ok(!banco.guardados[1].includes("249"));
});

test("/api/contato: recusa sem consentimento, contato ruim, origem de fora e corpo inválido", async () => {
  const env = { CONTATOS: bancoFalso() };
  const status = async (req) => (await receberContato({ request: req, env })).status;
  assert.equal(await status(pedido({ ...BOM, consentimento: false })), 400);
  assert.equal(await status(pedido({ ...BOM, contato: "oi" })), 400);
  assert.equal(await status(pedido(BOM, { origem: "https://outro.test" })), 403);
  assert.equal(await status(pedido(BOM, { origem: null })), 403);
  assert.equal(await status(pedido("não é json")), 400);
  assert.equal(await status(pedido({ ...BOM, extra: "x".repeat(3000) })), 413);
  assert.equal(env.CONTATOS.guardados.length, 0);
});

test("/api/contato: campo-armadilha preenchido finge sucesso e não guarda; sem banco responde 503", async () => {
  const banco = bancoFalso();
  const robo = await receberContato({ request: pedido({ ...BOM, site: "http://spam" }), env: { CONTATOS: banco } });
  assert.equal(robo.status, 200);
  assert.equal(banco.guardados.length, 0);
  const sem = await receberContato({ request: pedido(BOM), env: {} });
  assert.equal(sem.status, 503);
});

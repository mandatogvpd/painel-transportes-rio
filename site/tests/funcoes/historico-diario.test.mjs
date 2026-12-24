// Rodada C (19/12/2026), C3: histórico diário agregado no D1 (HISTORICO), sem dado pessoal e com fallback silencioso.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  RADAR_A_CADA_MS,
  amostrarRadar,
  diaEHoraNoRio,
  registrarAlertasDiario,
  registrarRadarDiario,
  registrarRelatoDiario,
  resumirRetrato,
} from "../../../functions/_lib/historico-diario.js";
import { gravarRelato } from "../../../functions/_lib/relatos.js";
import { responderAvisos } from "../../../functions/_lib/avisos.js";

const ler = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
// 19/12/2026 às 14:30 no Rio (17:30 UTC).
const AGORA = Date.UTC(2026, 11, 19, 17, 30);

/** D1 de mentira: anota cada comando (SQL + valores) e aceita batch. */
function bancoAnotador({ falhar = false } = {}) {
  const comandos = [];
  const prepare = (sql) => ({
    bind: (...valores) => ({
      sql,
      valores,
      run: async () => {
        if (falhar) throw new Error("D1 fora");
        comandos.push({ sql, valores });
      },
    }),
  });
  const batch = async (lista) => {
    if (falhar) throw new Error("D1 fora");
    for (const c of lista) comandos.push({ sql: c.sql, valores: c.valores });
  };
  return { prepare, batch, comandos };
}

const retrato = {
  colunas: ["linha", "sentido", "lat", "lon", "rumo", "idade", "ordem"],
  linhas: ["474", "232"],
  v: [
    [0, 0, -22.9, -43.2, 0, 30, "A"],
    [0, 1, -22.9, -43.2, 0, 400, "B"],
    [1, 0, -22.9, -43.2, 0, 10, "C"],
  ],
};

test("diaEHoraNoRio usa o fuso do Rio", () => {
  assert.deepEqual(diaEHoraNoRio(AGORA), { dia: "2026-12-19", hora: 14 });
  assert.deepEqual(diaEHoraNoRio(Date.UTC(2026, 11, 20, 2, 0)), { dia: "2026-12-19", hora: 23 });
});

test("resumirRetrato conta ônibus com sinal recente e velho por linha", () => {
  assert.deepEqual(resumirRetrato(retrato), [
    { linha: "474", comSinal: 1, sinalVelho: 1 },
    { linha: "232", comSinal: 1, sinalVelho: 0 },
  ]);
  assert.deepEqual(resumirRetrato(null), []);
});

test("ganchos gravam só contagens, sem ordem do ônibus nem posição", async () => {
  const banco = bancoAnotador();
  assert.equal(await registrarRadarDiario(banco, { retrato, agoraMs: AGORA }), true);
  assert.equal(await registrarRelatoDiario(banco, { linha: "474", tipo: "lotado", agoraMs: AGORA }), true);
  assert.equal(await registrarAlertasDiario(banco, { avisos: [{ titulo: "Interdição X", link: "https://cor.rio/x", em: "2026-12-19T12:00:00Z" }], agoraMs: AGORA }), true);
  const valores = banco.comandos.flatMap((c) => c.valores);
  assert.deepEqual(banco.comandos[0].valores, ["2026-12-19", 14, "474", 1, 1]);
  assert.ok(banco.comandos.some((c) => c.sql.includes("relatos_diario") && c.valores.join() === "2026-12-19,474,lotado"));
  for (const proibido of ["A", "B", "C", -22.9, -43.2]) assert.ok(!valores.includes(proibido), String(proibido));
});

test("fallback silencioso: sem banco ou com o banco fora, nada lança erro", async () => {
  assert.equal(await registrarRadarDiario(null, { retrato, agoraMs: AGORA }), false);
  assert.equal(await registrarRelatoDiario(undefined, { linha: "474", tipo: "lotado", agoraMs: AGORA }), false);
  const fora = bancoAnotador({ falhar: true });
  assert.equal(await registrarRadarDiario(fora, { retrato, agoraMs: AGORA }), false);
  assert.equal(await registrarRelatoDiario(fora, { linha: "474", tipo: "lotado", agoraMs: AGORA }), false);
  assert.equal(await registrarAlertasDiario(fora, { avisos: [{ titulo: "t", link: "https://cor.rio/x" }], agoraMs: AGORA }), false);
});

test("amostrarRadar: no máximo uma amostra a cada 5 minutos e o leitor recebe a resposta intacta", async () => {
  const banco = bancoAnotador();
  const memoria = { ultimaMs: 0 };
  const resposta = new Response(JSON.stringify(retrato), { headers: { "Content-Type": "application/json" } });
  assert.equal(await amostrarRadar({ banco, resposta, memoria, agoraMs: AGORA }), true);
  assert.deepEqual(await resposta.json(), retrato, "o corpo original continua legível");
  const outra = new Response(JSON.stringify(retrato));
  assert.equal(await amostrarRadar({ banco, resposta: outra, memoria, agoraMs: AGORA + 60_000 }), false);
  assert.equal(await amostrarRadar({ banco, resposta: outra, memoria, agoraMs: AGORA + RADAR_A_CADA_MS }), true);
  assert.equal(await amostrarRadar({ banco: null, resposta: outra, memoria: { ultimaMs: 0 }, agoraMs: AGORA }), false);
});

test("relatos: com HISTORICO soma o dia; sem ele, o relato grava igual", async () => {
  const relatos = [];
  const RELATOS = {
    prepare: (sql) => ({
      bind: (...a) => ({
        run: async () => {
          if (sql.startsWith("INSERT INTO relatos ")) relatos.push(a);
          return { meta: { changes: 1 } };
        },
        first: async () => null,
      }),
    }),
  };
  const pedido = () => new Request("https://x.test/api/relatos-linha", { method: "POST", headers: { Origin: "https://x.test", "CF-Connecting-IP": "1.1.1.1" }, body: JSON.stringify({ linha: "474", tipo: "lotado" }) });
  const HISTORICO = bancoAnotador();
  assert.equal((await gravarRelato({ request: pedido(), env: { RELATOS, HISTORICO }, agoraMs: AGORA })).status, 200);
  assert.equal(HISTORICO.comandos.length, 1);
  assert.ok(!HISTORICO.comandos[0].valores.some((v) => String(v).length === 16), "sem hash de IP no histórico");
  assert.equal((await gravarRelato({ request: pedido(), env: { RELATOS }, agoraMs: AGORA })).status, 200);
  assert.equal((await gravarRelato({ request: pedido(), env: { RELATOS, HISTORICO: bancoAnotador({ falhar: true }) }, agoraMs: AGORA })).status, 200);
  assert.equal(relatos.length, 3);
});

test("avisos: com HISTORICO guarda os boletins do dia sem mudar a resposta", async () => {
  const hoje = new Date(AGORA - 3600_000).toISOString().slice(0, 19);
  const buscar = async () => new Response(JSON.stringify([{ id: 1, date_gmt: hoje, title: { rendered: "Interdição na Av. Brasil" }, link: "https://cor.rio/interdicao-1/" }]));
  const pendentes = [];
  const cache = { match: async () => null, put: async () => {} };
  const banco = bancoAnotador();
  const r = await responderAvisos({ request: new Request("https://x.test/api/avisos-transito"), cache, buscar, esperar: (p) => pendentes.push(p), agoraMs: AGORA, banco });
  await Promise.all(pendentes);
  assert.equal((await r.json()).avisos.length, 1);
  assert.deepEqual(banco.comandos[0].valores.slice(0, 2), ["2026-12-19", "https://cor.rio/interdicao-1/"]);
});

test("migration e endpoints: sem coluna de dado pessoal, binding HISTORICO opcional", () => {
  const sql = ler("../../../infra/historico-diario.sql");
  for (const t of ["radar_diario", "alertas_diario", "relatos_diario"]) assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS ${t}`));
  const colunas = sql.replace(/--.*$/gm, "");
  assert.doesNotMatch(colunas, /ip_hash|\bip\b|placa|cartao|ordem|lat\b|lon\b/i);
  assert.match(ler("../../../functions/api/vivo.js"), /amostrarRadar\(/);
  assert.match(ler("../../../functions/api/avisos-transito.js"), /HISTORICO/);
  assert.match(ler("../../../functions/_lib/relatos.js"), /registrarRelatoDiario\(env\.HISTORICO/);
});

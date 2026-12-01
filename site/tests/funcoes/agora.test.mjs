// Testes da camada "ônibus agora" (functions/_lib/agora.js) com respostas fictícias da API.
// Rodar: npm --prefix site run testar
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  consultarAgora,
  contarVeiculos,
  minutoUtc,
  normalizarLinha,
  responderAgora,
} from "../../../functions/_lib/agora.js";

const AGORA = Date.parse("2026-01-10T12:00:30Z");

function posicao(id, sentido, segundosAtras, extra = {}) {
  return {
    id_veiculo: id,
    sentido,
    datetime: new Date(AGORA - segundosAtras * 1000).toISOString(),
    latitude: -22.9,
    longitude: -43.2,
    ...extra,
  };
}

/**
 * fetch falso: devolve as páginas de cada minuto e guarda as URLs pedidas. `fornecedores` é a
 * situação dos fornecedores (objeto) ou uma função do minuto que devolve essa situação.
 */
function apiFalsa(paginasPorMinuto, fornecedores = { fornecedor_a: "ok" }) {
  const pedidas = [];
  const buscar = async (url) => {
    pedidas.push(new URL(url));
    const u = new URL(url);
    const minuto = u.searchParams.get("minuto_utc");
    const paginas = paginasPorMinuto[minuto] ?? [[]];
    const i = Number(u.searchParams.get("cursor") ?? 0);
    const corpo = {
      minuto_utc: minuto,
      data: paginas[i] ?? [],
      next_cursor: i + 1 < paginas.length ? String(i + 1) : null,
      providers_status: typeof fornecedores === "function" ? fornecedores(minuto) : fornecedores,
    };
    return new Response(JSON.stringify(corpo), { status: 200 });
  };
  return { buscar, pedidas };
}

function cacheFalso() {
  const guardado = new Map();
  return {
    guardado,
    match: async (req) => guardado.get(req.url)?.clone(),
    put: async (req, resp) => {
      guardado.set(req.url, resp);
    },
  };
}

test("normalizarLinha aceita códigos do GPS e recusa o resto", () => {
  assert.equal(normalizarLinha(" 006 "), "006");
  assert.equal(normalizarLinha("VLT-Linha 1"), "VLT-Linha 1");
  assert.equal(normalizarLinha("LECD126"), "LECD126");
  assert.equal(normalizarLinha(""), null);
  assert.equal(normalizarLinha("<script>"), null);
  assert.equal(normalizarLinha("x".repeat(30)), null);
});

test("minutoUtc corta os segundos", () => {
  assert.equal(minutoUtc(AGORA), "2026-01-10T12:00:00Z");
  assert.equal(minutoUtc(AGORA - 60_000), "2026-01-10T11:59:00Z");
});

test("contarVeiculos usa a posição mais recente e descarta horários fora da janela", () => {
  const { veiculos, total, maisRecente } = contarVeiculos(
    [
      posicao("A", "ida", 200),
      posicao("A", "volta", 20), // mais recente: conta como volta
      posicao("B", "ida", 40),
      posicao("C", "", 30), // sem sentido
      posicao("D", "ida", 6 * 60), // mais de 5 minutos: fora
      posicao("E", "ida", -10 * 60), // 10 minutos no futuro: fora
      posicao("F", "ida", 10, { datetime: "não é data" }),
    ],
    AGORA,
  );
  assert.deepEqual(veiculos, { ida: 1, volta: 1, circular: 0, sem_sentido: 1 });
  assert.equal(total, 3);
  assert.equal(maisRecente, AGORA - 20_000);
});

test("consultarAgora junta os últimos 4 minutos, com paginação", async () => {
  const { buscar, pedidas } = apiFalsa({
    "2026-01-10T11:57:00Z": [[posicao("C", "circular", 190)]],
    "2026-01-10T11:59:00Z": [[posicao("A", "ida", 50)], [posicao("B", "volta", 45)]],
    "2026-01-10T12:00:00Z": [[posicao("A", "ida", 5)]],
  });
  const { status, corpo } = await consultarAgora({ linha: "249", agoraMs: AGORA, buscar });
  assert.equal(status, 200);
  assert.equal(corpo.situacao, "ok");
  assert.equal(corpo.total, 3);
  assert.deepEqual(corpo.veiculos, { ida: 1, volta: 1, circular: 1, sem_sentido: 0 });
  assert.equal(corpo.dado_mais_recente, new Date(AGORA - 5000).toISOString());
  assert.equal(corpo.consultado_em, new Date(AGORA).toISOString());
  assert.ok(pedidas.every((u) => u.searchParams.get("servico") === "249"));
  const minutos = [...new Set(pedidas.map((u) => u.searchParams.get("minuto_utc")))].sort();
  assert.deepEqual(minutos, [
    "2026-01-10T11:57:00Z",
    "2026-01-10T11:58:00Z",
    "2026-01-10T11:59:00Z",
    "2026-01-10T12:00:00Z",
  ]);
  assert.equal(pedidas.length, 5); // 4 minutos, um deles com 2 páginas
  // Nada de posição ou identificação de veículo na resposta.
  const texto = JSON.stringify(corpo);
  for (const proibido of ["latitude", "longitude", "id_veiculo", '"A"', '"B"']) {
    assert.ok(!texto.includes(proibido), `a resposta não pode trazer ${proibido}`);
  }
});

test("sem ônibus: distingue linha parada de fornecedor fora do ar", async () => {
  const tudoOk = apiFalsa({});
  let r = await consultarAgora({ linha: "100", agoraMs: AGORA, buscar: tudoOk.buscar });
  assert.equal(r.corpo.situacao, "sem_onibus");
  const comFalha = apiFalsa({}, { fornecedor_a: "ok", fornecedor_b: "erro" });
  r = await consultarAgora({ linha: "100", agoraMs: AGORA, buscar: comFalha.buscar });
  assert.equal(r.corpo.situacao, "sem_dado");
  assert.deepEqual(r.corpo.fornecedores_com_problema, ["fornecedor_b"]);
});

test("'pending' no minuto em carga não é problema; nunca 'ok' em 4 minutos é", async () => {
  const situacao = (minuto) =>
    minuto === "2026-01-10T12:00:00Z"
      ? { fornecedor_a: "pending", fornecedor_b: "pending" }
      : { fornecedor_a: "ok", fornecedor_b: "erro" };
  const { buscar } = apiFalsa({ "2026-01-10T11:59:00Z": [[posicao("A", "ida", 40)]] }, situacao);
  const r = await consultarAgora({ linha: "100", agoraMs: AGORA, buscar });
  assert.equal(r.corpo.situacao, "ok");
  assert.deepEqual(r.corpo.fornecedores_com_problema, ["fornecedor_b"]);
});

test("posições só antigas viram 'sem dado', não 'sem ônibus'", async () => {
  const { buscar } = apiFalsa({ "2026-01-10T12:00:00Z": [[posicao("A", "ida", 20 * 60)]] });
  const r = await consultarAgora({ linha: "100", agoraMs: AGORA, buscar });
  assert.equal(r.corpo.situacao, "sem_dado");
  assert.equal(r.corpo.total, 0);
});

test("um minuto com falha não derruba a resposta", async () => {
  const { buscar: buscarOk } = apiFalsa({ "2026-01-10T11:59:00Z": [[posicao("A", "ida", 40)]] });
  const buscar = async (url) => {
    if (new URL(url).searchParams.get("minuto_utc") === "2026-01-10T12:00:00Z") {
      return new Response("erro", { status: 500 });
    }
    return buscarOk(url);
  };
  const r = await consultarAgora({ linha: "100", agoraMs: AGORA, buscar });
  assert.equal(r.status, 200);
  assert.equal(r.corpo.total, 1);
});

test("API fora do ar vira 502 com mensagem clara", async () => {
  const erroHttp = async () => new Response("erro", { status: 503 });
  let r = await consultarAgora({ linha: "100", agoraMs: AGORA, buscar: erroHttp });
  assert.equal(r.status, 502);
  assert.equal(r.corpo.situacao, "fonte_fora_do_ar");
  assert.match(r.corpo.mensagem, /não respondeu/);
  const semRede = async () => {
    throw new Error("sem rede");
  };
  r = await consultarAgora({ linha: "100", agoraMs: AGORA, buscar: semRede });
  assert.equal(r.status, 502);
});

test("responderAgora valida a linha, usa o cache e guarda a resposta por 30 s", async () => {
  const cache = cacheFalso();
  const { buscar, pedidas } = apiFalsa({ "2026-01-10T12:00:00Z": [[posicao("A", "ida", 5)]] });
  const promessas = [];
  const chamar = (linha) =>
    responderAgora({
      request: new Request(`https://exemplo.test/api/agora?linha=${encodeURIComponent(linha)}`),
      cache,
      buscar,
      esperar: (p) => promessas.push(p),
      codigosValidos: async () => new Set(["249"]),
      agoraMs: AGORA,
    });

  let resposta = await chamar("<x>");
  assert.equal(resposta.status, 400);
  resposta = await chamar("999");
  assert.equal(resposta.status, 404);
  assert.equal((await resposta.json()).situacao, "linha_desconhecida");
  assert.equal(pedidas.length, 0); // nada chega à API da Prefeitura

  resposta = await chamar("249");
  assert.equal(resposta.status, 200);
  assert.equal(resposta.headers.get("Cache-Control"), "public, max-age=30");
  await Promise.all(promessas);
  const feitas = pedidas.length;
  resposta = await chamar("249"); // segunda vez: sai do cache
  assert.equal((await resposta.json()).total, 1);
  assert.equal(pedidas.length, feitas);
});

test("sem a lista de linhas, vale só a checagem do formato; erro fica 15 s no cache", async () => {
  const cache = cacheFalso();
  const resposta = await responderAgora({
    request: new Request("https://exemplo.test/api/agora?linha=123"),
    cache,
    buscar: async () => new Response("erro", { status: 500 }),
    esperar: () => {},
    codigosValidos: async () => null,
    agoraMs: AGORA,
  });
  assert.equal(resposta.status, 502);
  assert.equal(resposta.headers.get("Cache-Control"), "public, max-age=15");
});

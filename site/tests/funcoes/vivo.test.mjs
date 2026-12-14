// Testes do mapa ao vivo (functions/_lib/gtfsrt.js e vivo.js) com feeds fictícios montados aqui.
// Rodar: npm --prefix site run testar
import assert from "node:assert/strict";
import { test } from "node:test";

import { decodificarFeed } from "../../../functions/_lib/gtfsrt.js";
import {
  COLUNAS,
  anexarAnteriores,
  consultarVivo,
  montarRetrato,
  responderVivo,
} from "../../../functions/_lib/vivo.js";

// --- codificador protobuf mínimo, só para os testes ---------------------------------------------
function varint(n) {
  const bytes = [];
  let r = n;
  while (r >= 128) {
    bytes.push((r % 128) | 0x80);
    r = Math.floor(r / 128);
  }
  bytes.push(r);
  return bytes;
}
const tag = (campo, tipo) => varint(campo * 8 + tipo);
const texto = (campo, s) => {
  const b = [...new TextEncoder().encode(s)];
  return [...tag(campo, 2), ...varint(b.length), ...b];
};
const mensagem = (campo, bytes) => [...tag(campo, 2), ...varint(bytes.length), ...bytes];
const numero = (campo, n) => [...tag(campo, 0), ...varint(n)];
const flutuante = (campo, x) => {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setFloat32(0, x, true);
  return [...tag(campo, 5), ...b];
};

const AGORA = Date.parse("2026-12-08T20:00:00Z");
const AGORA_S = AGORA / 1000;

function veiculo({ rota, sentido, lat, lon, rumo = 90, ts = AGORA_S - 40, placa = "ABC1D23" }) {
  const viagem = [...texto(1, "viagem-secreta"), ...texto(5, rota), ...numero(6, sentido)];
  const posicao = [...flutuante(1, lat), ...flutuante(2, lon), ...flutuante(3, rumo)];
  const descritor = [...texto(1, "ordem-secreta"), ...texto(3, placa)];
  const vp = [
    ...mensagem(1, viagem),
    ...mensagem(2, posicao),
    ...numero(5, ts),
    ...mensagem(8, descritor),
  ];
  return mensagem(2, [...texto(1, "id"), ...mensagem(4, vp)]);
}

function feed(veiculos, timestamp = AGORA_S - 10) {
  const cabecalho = [...texto(1, "2.0"), ...numero(2, 0), ...numero(3, timestamp)];
  return new Uint8Array([...mensagem(1, cabecalho), ...veiculos.flat()]);
}

const ROTAS = { O0636AAA0A: "636", O0006AAA0A: "006", "20000101130": "10" };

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

function buscaFalsa(porUrl) {
  const pedidas = [];
  const buscar = async (url) => {
    pedidas.push(url);
    // O VLT (API Centralizada) responde vazio, salvo se o teste der `vlt` (JSON) ou `vlt: false`.
    if (url.startsWith("https://its.mobilidade.rio/")) {
      if (porUrl.vlt === false || Object.keys(porUrl).length === 0) {
        return new Response("erro", { status: 500 });
      }
      return new Response(porUrl.vlt ?? JSON.stringify({ data: [] }), { status: 200 });
    }
    const corpo = porUrl[url];
    if (!corpo) return new Response("erro", { status: 500 });
    return new Response(corpo, { status: 200 });
  };
  return { buscar, pedidas };
}

const URL_ONIBUS = "https://dados.mobilidade.rio/gtfs/realtime/onibus/vehicle-positions";
const URL_BRT = "https://dados.mobilidade.rio/gtfs/realtime/brt/vehicle-positions";

// --- decodificador ------------------------------------------------------------------------------
test("decodificarFeed lê linha, sentido, posição, rumo e horário", () => {
  const f = decodificarFeed(
    feed([veiculo({ rota: "O0636AAA0A", sentido: 1, lat: -22.9, lon: -43.2, rumo: 270 })]),
  );
  assert.equal(f.timestamp, AGORA_S - 10);
  assert.equal(f.veiculos.length, 1);
  const [v] = f.veiculos;
  assert.equal(v.rota, "O0636AAA0A");
  assert.equal(v.sentido, 1);
  assert.ok(Math.abs(v.lat - -22.9) < 1e-4 && Math.abs(v.lon - -43.2) < 1e-4);
  assert.equal(v.rumo, 270);
  assert.equal(v.ts, AGORA_S - 40);
});

test("decodificarFeed lê o código do veículo, mas não expõe placa nem viagem", () => {
  const f = decodificarFeed(feed([veiculo({ rota: "O0636AAA0A", sentido: 0, lat: -22.9, lon: -43.2 })]));
  assert.equal(f.veiculos[0].ordem, "ordem-secreta");
  const texto = JSON.stringify(f);
  for (const proibido of ["ABC1D23", "viagem-secreta"]) {
    assert.ok(!texto.includes(proibido), `o decodificador não pode devolver ${proibido}`);
  }
});

test("decodificarFeed aceita feed vazio e recusa lixo", () => {
  assert.equal(decodificarFeed(feed([])).veiculos.length, 0);
  assert.throws(() => decodificarFeed(new Uint8Array([0x0b, 0xff])));
});

// --- retrato ------------------------------------------------------------------------------------
test("montarRetrato liga veículos às linhas, arredonda e conta o que ficou de fora", () => {
  const dec = decodificarFeed(
    feed([
      veiculo({ rota: "O0636AAA0A", sentido: 0, lat: -22.123456789, lon: -43.987654321, rumo: 365 }),
      veiculo({ rota: "O0636AAA0A", sentido: 1, lat: -22.2, lon: -43.2 }),
      veiculo({ rota: "O0006AAA0A", sentido: 0, lat: -22.3, lon: -43.3 }),
      veiculo({ rota: "O9999AAA0A", sentido: 0, lat: -22.4, lon: -43.4 }), // sem par no GTFS
      veiculo({ rota: "O0636AAA0A", sentido: 0, lat: -22.5, lon: -43.5, ts: AGORA_S - 6 * 60 }), // velho
      veiculo({ rota: "O0636AAA0A", sentido: 0, lat: -22.6, lon: -43.6, ts: AGORA_S + 10 * 60 }), // futuro
    ]),
  );
  const r = montarRetrato({ feeds: { onibus: dec }, rotas: ROTAS, agoraMs: AGORA });
  assert.deepEqual(r.colunas, COLUNAS);
  assert.deepEqual(r.linhas, ["636", "006"]);
  assert.equal(r.total, 3);
  assert.equal(r.sem_correspondencia, 1);
  assert.equal(r.sinais_antigos_ou_invalidos, 2);
  assert.equal(r.v.length, 3);
  const [linha, sentido, lat, lon, rumo, idade, ordem] = r.v[0];
  assert.equal(linha, 0);
  assert.equal(sentido, 0);
  // O feed grava float32 (~7 dígitos): o esperado parte do valor já reduzido a float32.
  assert.equal(lat, Math.round(Math.fround(-22.123456789) * 1e5) / 1e5);
  assert.equal(lon, Math.round(Math.fround(-43.987654321) * 1e5) / 1e5);
  assert.equal(rumo, 5); // 365 graus vira 5
  assert.equal(idade, 40);
  assert.equal(ordem, "ordem-secreta");
  assert.equal(r.feeds.onibus.veiculos, 6);
});

test("montarRetrato traz o código do veículo, sem placa nem viagem", () => {
  const dec = decodificarFeed(feed([veiculo({ rota: "O0636AAA0A", sentido: 0, lat: -22.9, lon: -43.2 })]));
  const texto = JSON.stringify(montarRetrato({ feeds: { onibus: dec }, rotas: ROTAS, agoraMs: AGORA }));
  assert.ok(texto.includes("ordem-secreta"));
  for (const proibido of ["ABC1D23", "viagem-secreta", "O0636AAA0A"]) {
    assert.ok(!texto.includes(proibido), `o retrato não pode trazer ${proibido}`);
  }
});

// --- consulta e cache ---------------------------------------------------------------------------
test("consultarVivo junta ônibus e BRT", async () => {
  const { buscar } = buscaFalsa({
    [URL_ONIBUS]: feed([veiculo({ rota: "O0636AAA0A", sentido: 0, lat: -22.9, lon: -43.2 })]),
    [URL_BRT]: feed([veiculo({ rota: "20000101130", sentido: 1, lat: -22.8, lon: -43.3 })]),
  });
  const { status, corpo } = await consultarVivo({ rotas: ROTAS, agoraMs: AGORA, buscar });
  assert.equal(status, 200);
  assert.equal(corpo.situacao, "ok");
  assert.equal(corpo.total, 2);
  assert.deepEqual(corpo.linhas.sort(), ["10", "636"]);
  assert.deepEqual(corpo.feeds_fora_do_ar, []);
});

test("consultarVivo segue com um feed só e avisa qual caiu", async () => {
  const { buscar } = buscaFalsa({
    [URL_ONIBUS]: feed([veiculo({ rota: "O0636AAA0A", sentido: 0, lat: -22.9, lon: -43.2 })]),
  });
  const { status, corpo } = await consultarVivo({ rotas: ROTAS, agoraMs: AGORA, buscar });
  assert.equal(status, 200);
  assert.equal(corpo.total, 1);
  assert.deepEqual(corpo.feeds_fora_do_ar, ["brt"]);
  assert.match(corpo.mensagem, /brt/);
});

test("consultarVivo devolve 502 quando todos os feeds falham", async () => {
  const { buscar } = buscaFalsa({});
  const { status, corpo } = await consultarVivo({ rotas: ROTAS, agoraMs: AGORA, buscar });
  assert.equal(status, 502);
  assert.equal(corpo.situacao, "fonte_fora_do_ar");
});

test("responderVivo guarda no cache e a segunda chamada não vai à Prefeitura", async () => {
  const cache = cacheFalso();
  const { buscar, pedidas } = buscaFalsa({
    [URL_ONIBUS]: feed([veiculo({ rota: "O0636AAA0A", sentido: 0, lat: -22.9, lon: -43.2 })]),
    [URL_BRT]: feed([]),
  });
  const esperas = [];
  const opcoes = {
    request: new Request("https://site.test/api/vivo"),
    cache,
    buscar,
    esperar: (p) => esperas.push(p),
    carregarRotas: async () => ROTAS,
    agoraMs: AGORA,
  };
  const primeira = await responderVivo(opcoes);
  await Promise.all(esperas);
  assert.equal(primeira.status, 200);
  assert.equal(primeira.headers.get("Cache-Control"), "public, max-age=4, stale-while-revalidate=10");
  assert.equal((await primeira.json()).total, 1);
  assert.equal(pedidas.length, 4); // 2 feeds GTFS-RT + 2 minutos do VLT

  const segunda = await responderVivo(opcoes);
  assert.equal(segunda.status, 200);
  assert.equal(pedidas.length, 4); // nenhuma chamada nova
  assert.equal(segunda.headers.get("Cache-Control"), "public, max-age=4, stale-while-revalidate=10"); // validade curta no navegador
  assert.equal((await segunda.json()).total, 1);
  // No cache, a resposta guarda o tempo cheio (10 s), sem revalidação velha.
  assert.equal([...cache.guardado.values()][0].headers.get("Cache-Control"), "public, max-age=10");
});

test("responderVivo avisa quando a lista de linhas do GTFS não existe", async () => {
  const resposta = await responderVivo({
    request: new Request("https://site.test/api/vivo"),
    cache: cacheFalso(),
    buscar: async () => {
      throw new Error("não deveria buscar");
    },
    esperar: () => {},
    carregarRotas: async () => null,
    agoraMs: AGORA,
  });
  assert.equal(resposta.status, 503);
  assert.equal((await resposta.json()).situacao, "sem_rotas");
});

// --- retenção do último retrato bom -------------------------------------------------------------
function veiculosEm(n, agoraMs) {
  return Array.from({ length: n }, (_, i) =>
    veiculo({ rota: "O0636AAA0A", sentido: i % 2, lat: -22.9 - i * 1e-4, lon: -43.2, ts: agoraMs / 1000 - 30 }),
  );
}

async function rodada(cache, agoraMs, quantos, { fora = false } = {}) {
  const { buscar } = buscaFalsa(
    fora ? {} : { [URL_ONIBUS]: feed(veiculosEm(quantos, agoraMs), agoraMs / 1000 - 10), [URL_BRT]: feed([]) },
  );
  const esperas = [];
  const r = await responderVivo({
    request: new Request("https://site.test/api/vivo"),
    cache,
    buscar,
    esperar: (p) => esperas.push(p),
    carregarRotas: async () => ROTAS,
    agoraMs,
  });
  await Promise.all(esperas);
  return { status: r.status, corpo: await r.json() };
}

test("queda abrupta do feed mantém o último retrato bom e avisa", async () => {
  const cache = cacheFalso();
  const bom = await rodada(cache, AGORA, 100);
  assert.equal(bom.corpo.total, 100);
  assert.equal(bom.corpo.oscilou, undefined);
  // 60 s depois (o cache de 10 s já expirou no CDN real): o feed vem com 5 veículos.
  cache.guardado.delete("https://site.test/api/vivo");
  const queda = await rodada(cache, AGORA + 60_000, 5);
  assert.equal(queda.status, 200);
  assert.equal(queda.corpo.total, 100);
  assert.equal(queda.corpo.oscilou, true);
  assert.equal(queda.corpo.retrato_de, bom.corpo.gerado_em);
  assert.equal(queda.corpo.leitura_recusada, 5);
  assert.match(queda.corpo.mensagem, /oscilou/);
});

test("variação normal não aciona a retenção", async () => {
  const cache = cacheFalso();
  await rodada(cache, AGORA, 100);
  cache.guardado.delete("https://site.test/api/vivo");
  const r = await rodada(cache, AGORA + 60_000, 70);
  assert.equal(r.corpo.total, 70);
  assert.equal(r.corpo.oscilou, undefined);
});

test("depois da janela de retenção a leitura nova vale, mesmo baixa", async () => {
  const cache = cacheFalso();
  await rodada(cache, AGORA, 100);
  cache.guardado.delete("https://site.test/api/vivo");
  const r = await rodada(cache, AGORA + 11 * 60_000, 5);
  assert.equal(r.corpo.total, 5);
  assert.equal(r.corpo.oscilou, undefined);
});

test("com a Prefeitura fora do ar, serve o último retrato bom; sem ele, dá 502", async () => {
  const cache = cacheFalso();
  const sem = await rodada(cache, AGORA, 0, { fora: true });
  assert.equal(sem.status, 502);
  cache.guardado.delete("https://site.test/api/vivo");
  await rodada(cache, AGORA, 100);
  cache.guardado.delete("https://site.test/api/vivo");
  const com = await rodada(cache, AGORA + 90_000, 0, { fora: true });
  assert.equal(com.status, 200);
  assert.equal(com.corpo.total, 100);
  assert.equal(com.corpo.oscilou, true);
});

test("o VLT entra no retrato com a linha, o sentido e o número do trem, sem duplicar", async () => {
  const dt = (s) => new Date(AGORA - s * 1000).toISOString();
  const trem = (id, servico, sentido, s, lat) => ({
    id_veiculo: id, servico, sentido, latitude: lat, longitude: -43.2, datetime: dt(s), direcao: null,
    id_equipamento: "EQUIP-SECRETO",
  });
  const { buscar } = buscaFalsa({
    [URL_ONIBUS]: feed([]),
    [URL_BRT]: feed([]),
    vlt: JSON.stringify({
      data: [
        trem("114", "VLT-Linha 1", "ida", 50, -22.89),
        trem("114", "VLT-Linha 1", "ida", 10, -22.9),
        trem("130", "VLT-Linha 3", "volta", 20, -22.8),
      ],
    }),
  });
  const { corpo } = await consultarVivo({ rotas: ROTAS, agoraMs: AGORA, buscar });
  assert.equal(corpo.total, 2);
  assert.deepEqual(corpo.linhas.sort(), ["VLT-Linha 1", "VLT-Linha 3"]);
  const linha1 = corpo.v.find((v) => corpo.linhas[v[0]] === "VLT-Linha 1");
  assert.equal(linha1[1], 0);
  assert.equal(linha1[2], -22.9); // a leitura mais nova
  assert.equal(linha1[6], "114");
  assert.ok(!JSON.stringify(corpo).includes("EQUIP-SECRETO"));
  assert.equal(corpo.feeds.vlt.veiculos, 2);
});

test("VLT fora do ar não derruba o mapa e é avisado", async () => {
  const { buscar } = buscaFalsa({
    [URL_ONIBUS]: feed([veiculo({ rota: "O0636AAA0A", sentido: 0, lat: -22.9, lon: -43.2 })]),
    [URL_BRT]: feed([]),
    vlt: false,
  });
  const { status, corpo } = await consultarVivo({ rotas: ROTAS, agoraMs: AGORA, buscar });
  assert.equal(status, 200);
  assert.deepEqual(corpo.feeds_fora_do_ar, ["vlt"]);
});

// --- penúltima leitura real de cada veículo (par "ant" → atual) ----------------------------------
const retratoDe = (agoraMs, linhas) => ({
  linhas: ["636"],
  v: linhas.map(([lat, lon, idade, ordem]) => [0, 0, lat, lon, 90, idade, ordem]),
  agoraMs,
});

test("anexarAnteriores: sem memória não há par; com uma leitura nova e deslocamento real, entra a anterior", () => {
  const t0 = AGORA;
  const primeiro = anexarAnteriores(retratoDe(t0, [[-22.9, -43.2, 20, "A1"]]), null, t0);
  assert.deepEqual(primeiro.ant, []);
  // 30 s depois: o carro andou ~110 m e o GPS leu de novo (idade 5 s).
  const t1 = t0 + 30_000;
  const segundo = anexarAnteriores(retratoDe(t1, [[-22.901, -43.2, 5, "A1"]]), primeiro.memoria, t1);
  assert.equal(segundo.ant.length, 1);
  const [indice, lat, lon, idade] = segundo.ant[0];
  assert.equal(indice, 0);
  assert.equal(lat, -22.9);
  assert.equal(lon, -43.2);
  assert.equal(idade, 20 + 30 - 0); // a leitura antiga tem 20 s no 1º retrato; no 2º já passaram 30 s: 50 s de idade
});

test("anexarAnteriores: leitura repetida mantém o par; parado (< 15 m) não gera par novo; sem código do veículo é ignorado", () => {
  const t0 = AGORA;
  const m0 = anexarAnteriores(retratoDe(t0, [[-22.9, -43.2, 20, "A1"], [-22.8, -43.1, 10, ""]]), null, t0).memoria;
  const t1 = t0 + 30_000;
  const m1 = anexarAnteriores(retratoDe(t1, [[-22.901, -43.2, 5, "A1"]]), m0, t1);
  // Mesma leitura de novo (mesmo instante do GPS: idade cresce junto com o relógio).
  const t2 = t1 + 10_000;
  const repetido = anexarAnteriores(retratoDe(t2, [[-22.901, -43.2, 15, "A1"]]), m1.memoria, t2);
  assert.equal(repetido.ant.length, 1);
  assert.equal(repetido.ant[0][1], -22.9);
  // Leitura nova, mas o carro só tremeu 3 m: o par continua sendo o de antes, com a posição atual.
  const t3 = t2 + 20_000;
  const parado = anexarAnteriores(retratoDe(t3, [[-22.90103, -43.2, 5, "A1"]]), repetido.memoria, t3);
  assert.equal(parado.ant.length, 1);
  assert.equal(parado.ant[0][1], -22.9);
  assert.deepEqual(Object.keys(parado.memoria), ["636|A1"]);
});

test("anexarAnteriores: leitura anterior com mais de 3 minutos não entra", () => {
  const t0 = AGORA;
  const m0 = anexarAnteriores(retratoDe(t0, [[-22.9, -43.2, 0, "A1"]]), null, t0).memoria;
  const t1 = t0 + 200_000;
  const r = anexarAnteriores(retratoDe(t1, [[-22.91, -43.2, 1, "A1"]]), m0, t1);
  assert.deepEqual(r.ant, []);
});

test("responderVivo: o segundo retrato traz o par real (anterior → atual), sem nada além do que a Prefeitura leu", async () => {
  const cache = cacheFalso();
  const rodar = async (agoraMs, lat) => {
    const { buscar } = buscaFalsa({
      [URL_ONIBUS]: feed([veiculo({ rota: "O0636AAA0A", sentido: 0, lat, lon: -43.2, ts: agoraMs / 1000 - 5 })], agoraMs / 1000 - 2),
      [URL_BRT]: feed([]),
    });
    const esperas = [];
    const r = await responderVivo({ request: new Request("https://site.test/api/vivo"), cache, buscar, esperar: (p) => esperas.push(p), carregarRotas: async () => ROTAS, agoraMs });
    await Promise.all(esperas);
    cache.guardado.delete("https://site.test/api/vivo"); // o cache de 10 s da borda expira
    return r.json();
  };
  const um = await rodar(AGORA, -22.9);
  assert.deepEqual(um.ant, []);
  assert.deepEqual(um.colunas_ant, ["v", "lat", "lon", "idade"]);
  const dois = await rodar(AGORA + 30_000, -22.901);
  assert.equal(dois.ant.length, 1);
  const [indice, lat, lon, idade] = dois.ant[0];
  assert.equal(dois.v[indice][2] !== lat, true);
  assert.ok(Math.abs(lat - -22.9) < 1e-4 && lon === -43.2);
  assert.equal(idade, 35);
  // Nenhuma placa nem identificador de viagem no par.
  assert.doesNotMatch(JSON.stringify(dois.ant), /ABC1D23|viagem-secreta/);
});

// Testes do mapa ao vivo (functions/_lib/gtfsrt.js e vivo.js) com feeds fictícios montados aqui.
// Rodar: npm --prefix site run testar
import assert from "node:assert/strict";
import { test } from "node:test";

import { decodificarFeed } from "../../../functions/_lib/gtfsrt.js";
import {
  COLUNAS,
  anexarAnteriores,
  criarEstadoIsolate,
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
  assert.equal(primeira.headers.get("X-Vivo-Cache"), "MISS");
  assert.equal(segunda.headers.get("X-Vivo-Cache"), "HIT");
  // No cache da borda o retrato fica 60 s (pode ser servido velho enquanto o novo chega), mas só vale como novo por 10 s.
  const guardada = cache.guardado.get("https://site.test/api/vivo");
  assert.equal(guardada.headers.get("Cache-Control"), "public, max-age=60");
  assert.equal(guardada.headers.get("X-Cache-Max-Age"), "10");
  assert.equal(guardada.headers.get("X-Vivo-Gerado-Em"), String(AGORA));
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

// --- stale-while-revalidate na borda (HIT / STALE / MISS) ----------------------------------------
/** Cenário com relógio, um ônibus que anda ~110 m a cada leitura nova da Prefeitura e Prefeitura que pode cair. */
function cenario() {
  const cache = cacheFalso();
  const pedidas = [];
  const relogio = { agoraMs: AGORA };
  let lat = -22.9;
  let fora = false;
  let portao = null; // segura as respostas da Prefeitura (para pegar uma busca "em andamento")
  const buscar = async (url) => {
    pedidas.push(url);
    if (portao) await portao.aberto;
    if (fora) return new Response("erro", { status: 500 });
    const agoraS = relogio.agoraMs / 1000;
    if (url === URL_ONIBUS) {
      lat -= 0.001;
      return new Response(feed([veiculo({ rota: "O0636AAA0A", sentido: 0, lat, lon: -43.2, ts: agoraS - 5 })], agoraS - 2), { status: 200 });
    }
    if (url === URL_BRT) return new Response(feed([]), { status: 200 });
    return new Response(JSON.stringify({ data: [] }), { status: 200 });
  };
  const pedir = (agoraMs, estado = criarEstadoIsolate()) => {
    relogio.agoraMs = agoraMs;
    const esperas = [];
    const resposta = responderVivo({
      request: new Request("https://site.test/api/vivo"),
      cache,
      buscar,
      esperar: (p) => esperas.push(p),
      carregarRotas: async () => ROTAS,
      agoraMs,
      estado,
    });
    return { resposta, esperas, terminar: async () => Promise.all(esperas) };
  };
  /** Um pedido completo (resposta + gravações do waitUntil). */
  const rodar = async (agoraMs, estado) => {
    const p = pedir(agoraMs, estado);
    const r = await p.resposta;
    await p.terminar();
    return r;
  };
  const segurar = () => {
    let abrir;
    portao = { aberto: new Promise((ok) => (abrir = ok)) };
    return () => {
      portao = null;
      abrir();
    };
  };
  return { cache, pedidas, pedir, rodar, segurar, derrubar: () => (fora = true) };
}
const CONSULTAS_POR_RETRATO = 4; // 2 feeds GTFS-RT + 2 minutos do VLT

test("HIT: retrato de até 10 s sai do cache da borda, sem ir à Prefeitura", async () => {
  const c = cenario();
  await c.rodar(AGORA);
  const hit = c.pedir(AGORA + 9_000);
  const r = await hit.resposta;
  assert.equal(r.headers.get("X-Vivo-Cache"), "HIT");
  assert.equal(r.headers.get("X-Vivo-Idade"), "9");
  assert.equal(hit.esperas.length, 0);
  assert.equal(c.pedidas.length, CONSULTAS_POR_RETRATO);
});

test("STALE: entre 10 e 60 s devolve na hora o retrato guardado e busca o novo em segundo plano (waitUntil)", async () => {
  const c = cenario();
  const corpoUm = await (await c.rodar(AGORA)).json();
  const velho = c.pedir(AGORA + 30_000);
  const r = await velho.resposta;
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("X-Vivo-Cache"), "STALE");
  assert.equal(r.headers.get("X-Vivo-Idade"), "30");
  assert.equal(r.headers.get("Cache-Control"), "public, max-age=4, stale-while-revalidate=10");
  const corpo = await r.json();
  assert.equal(corpo.gerado_em, corpoUm.gerado_em); // o retrato servido diz de quando é: nada é reescrito nem adiantado
  assert.equal(velho.esperas.length, 1); // a busca nova foi entregue ao waitUntil
  await velho.terminar();
  assert.equal(c.pedidas.length, 2 * CONSULTAS_POR_RETRATO);

  const depois = await c.pedir(AGORA + 31_000).resposta;
  assert.equal(depois.headers.get("X-Vivo-Cache"), "HIT");
  const novo = await depois.json();
  assert.equal(novo.gerado_em, new Date(AGORA + 30_000).toISOString());
  assert.equal(novo.ant.length, 1); // o retrato novo já traz o par real anterior → atual
});

test("STALE: pedidos simultâneos geram UMA consulta (no mesmo isolate e entre isolates do mesmo data center)", async () => {
  const c = cenario();
  await c.rodar(AGORA);
  const isolateA = criarEstadoIsolate();
  const isolateB = criarEstadoIsolate();
  const soltar = c.segurar(); // a Prefeitura demora a responder
  const pedidos = [c.pedir(AGORA + 20_000, isolateA), c.pedir(AGORA + 20_000, isolateA)];
  // O isolate B chega enquanto a busca do A está a caminho: a marca "renovando" já está na Cache API (que não é atômica:
  // no mesmo instante exato dois isolates ainda podem buscar juntos, o que só custa uma consulta a mais).
  await Promise.all(pedidos.map((p) => p.resposta));
  await new Promise((ok) => setTimeout(ok, 5));
  setTimeout(soltar, 5);
  pedidos.push(c.pedir(AGORA + 21_000, isolateB));
  const respostas = await Promise.all(pedidos.map((p) => p.resposta));
  assert.deepEqual(respostas.map((r) => r.headers.get("X-Vivo-Cache")), ["STALE", "STALE", "STALE"]);
  await Promise.all(pedidos.map((p) => p.terminar()));
  assert.equal(c.pedidas.length, 2 * CONSULTAS_POR_RETRATO); // só uma busca nova
});

test("tempo de guarda na borda: retrato 60 s, último bom 10 min, anterior 5 min, erro 15 s", async () => {
  const c = cenario();
  await c.rodar(AGORA);
  const guarda = (chave) => c.cache.guardado.get(`https://site.test${chave}`).headers.get("Cache-Control");
  assert.equal(guarda("/api/vivo"), "public, max-age=60");
  assert.equal(guarda("/api/vivo-bom"), "public, max-age=600");
  assert.equal(guarda("/api/vivo-ant"), "public, max-age=300");
  const erro = cenario();
  erro.derrubar();
  await erro.rodar(AGORA);
  assert.equal(erro.cache.guardado.get("https://site.test/api/vivo").headers.get("Cache-Control"), "public, max-age=15");
});

test("MISS que chega durante uma renovação do mesmo isolate espera a mesma consulta", async () => {
  const c = cenario();
  await c.rodar(AGORA);
  const isolate = criarEstadoIsolate();
  const velho = c.pedir(AGORA + 30_000, isolate); // dispara a renovação em segundo plano
  await velho.resposta;
  c.cache.guardado.delete("https://site.test/api/vivo"); // o retrato some do cache no meio do caminho
  const miss = await c.pedir(AGORA + 30_000, isolate).resposta;
  assert.equal(miss.headers.get("X-Vivo-Cache"), "MISS");
  await velho.terminar();
  assert.equal(c.pedidas.length, 2 * CONSULTAS_POR_RETRATO);
  assert.equal((await miss.json()).gerado_em, new Date(AGORA + 30_000).toISOString());
});

test("MISS: sem retrato com menos de 60 s, espera a Prefeitura", async () => {
  const c = cenario();
  await c.rodar(AGORA);
  const r = await c.pedir(AGORA + 61_000).resposta;
  assert.equal(r.headers.get("X-Vivo-Cache"), "MISS");
  assert.equal(c.pedidas.length, 2 * CONSULTAS_POR_RETRATO);
  assert.equal((await r.json()).gerado_em, new Date(AGORA + 61_000).toISOString());
});

test("STALE com a Prefeitura fora do ar: o erro não toma o lugar do retrato bom", async () => {
  const c = cenario();
  await c.rodar(AGORA);
  c.derrubar();
  const velho = await c.rodar(AGORA + 20_000);
  assert.equal(velho.headers.get("X-Vivo-Cache"), "STALE");
  const depois = await c.pedir(AGORA + 21_000).resposta;
  assert.equal(depois.status, 200);
  const corpo = await depois.json();
  assert.equal(corpo.total, 1);
  assert.equal(corpo.oscilou, true); // a última leitura completa, avisando que é retida
});

test("erro guardado não é servido velho: depois da validade, volta a consultar", async () => {
  const c = cenario();
  c.derrubar();
  assert.equal((await c.rodar(AGORA)).status, 502);
  assert.equal((await c.pedir(AGORA + 5_000).resposta).headers.get("X-Vivo-Cache"), "HIT");
  assert.equal((await c.pedir(AGORA + 20_000).resposta).headers.get("X-Vivo-Cache"), "MISS");
});

test("ant: isolate novo (memória vazia, como num cold start) recupera o anterior pela Cache API", async () => {
  const c = cenario();
  assert.deepEqual((await (await c.rodar(AGORA, criarEstadoIsolate())).json()).ant, []);
  c.cache.guardado.delete("https://site.test/api/vivo"); // retrato expirado: força um retrato novo
  const novoIsolate = criarEstadoIsolate();
  assert.equal(novoIsolate.anterior, null);
  const corpo = await (await c.rodar(AGORA + 30_000, novoIsolate)).json();
  assert.equal(corpo.ant.length, 1);
  assert.ok(Math.abs(corpo.ant[0][1] - -22.901) < 1e-4); // a posição REAL lida antes
  assert.equal(corpo.ant[0][3], 35); // 5 s de idade no 1º retrato + 30 s
  // O isolate passa a ter a cópia rápida, e a da Cache API guarda a hora em que foi gravada (TTL de 5 min).
  assert.ok(novoIsolate.anterior?.memoria);
  const naBorda = c.cache.guardado.get("https://site.test/api/vivo-ant");
  assert.equal(naBorda.headers.get("Cache-Control"), "public, max-age=300");
  assert.equal((await naBorda.clone().json()).gravada_em, AGORA + 30_000);
});

test("ant: sem a cópia na Cache API, a memória do próprio isolate basta", async () => {
  const c = cenario();
  const isolate = criarEstadoIsolate();
  await c.rodar(AGORA, isolate);
  c.cache.guardado.delete("https://site.test/api/vivo");
  c.cache.guardado.delete("https://site.test/api/vivo-ant");
  const corpo = await (await c.rodar(AGORA + 20_000, isolate)).json();
  assert.equal(corpo.ant.length, 1);
});

test("ant: memória com mais de 3 minutos não forma par (nada de leitura velha como ponto de partida)", async () => {
  const c = cenario();
  await c.rodar(AGORA);
  c.cache.guardado.delete("https://site.test/api/vivo");
  const corpo = await (await c.rodar(AGORA + 200_000)).json();
  assert.deepEqual(corpo.ant, []);
});

test("ant: cópia antiga na Cache API (formato sem a hora) ainda é lida", async () => {
  const c = cenario();
  await c.rodar(AGORA);
  const atual = await c.cache.guardado.get("https://site.test/api/vivo-ant").clone().json();
  c.cache.guardado.set("https://site.test/api/vivo-ant", new Response(JSON.stringify(atual.memoria)));
  c.cache.guardado.delete("https://site.test/api/vivo");
  const corpo = await (await c.rodar(AGORA + 20_000)).json();
  assert.equal(corpo.ant.length, 1);
});

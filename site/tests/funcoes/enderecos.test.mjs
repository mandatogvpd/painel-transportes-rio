import { test } from "node:test";
import assert from "node:assert/strict";
import { interpretar, buscarEnderecos, responderEnderecos, normalizarTermo, chaveDoTermo } from "../../../functions/_lib/enderecos.js";

test("interpreta rua com número, abreviações e CEP", () => {
  assert.deepEqual(
    (({ tipo, rua, numero }) => ({ tipo, rua, numero }))(interpretar("Av. Nossa Senhora de Copacabana, 600")),
    { tipo: "endereco", rua: "Avenida Nossa Senhora de Copacabana", numero: "600" },
  );
  assert.equal(interpretar("Rua Barata Ribeiro 200").numero, "200");
  assert.equal(interpretar("Rua Conde de Bonfim nº 400").numero, "400");
  assert.deepEqual(
    (({ tipo, cep, numero }) => ({ tipo, cep, numero }))(interpretar("21810-000, 120")),
    { tipo: "cep", cep: "21810000", numero: "120" },
  );
  assert.equal(interpretar("Maracanã").tipo, "lugar");
  assert.equal(interpretar("ab").tipo, "curto");
});

const ipp = (tipo, nome, lat, lon, bairro = "") => ({ address: nome, score: 100, location: { x: lon, y: lat }, attributes: { Addr_type: tipo, Neighborhood: bairro } });

function falso(respostas) {
  const chamadas = [];
  const f = async (url) => {
    chamadas.push(String(url));
    for (const [trecho, corpo] of respostas) if (String(url).includes(trecho)) return { ok: true, json: async () => corpo };
    return { ok: false, json: async () => ({}) };
  };
  f.chamadas = chamadas;
  return f;
}

test("endereço com número vem da base oficial (IPP), exato primeiro", async () => {
  const f = falso([["Geocode_composto_SIURB", { candidates: [ipp("StreetName", "Rua Conde de Bonfim", -22.93, -43.24), ipp("StreetAddress", "400 Rua Conde de Bonfim", -22.9248, -43.2337)] }]]);
  const { resultados, origem } = await buscarEnderecos("Rua Conde de Bonfim, 400", f);
  assert.equal(resultados[0].precisao, "numero");
  assert.equal(resultados[0].nome, "Rua Conde de Bonfim, 400");
  assert.equal(resultados[1].precisao, "rua");
  assert.match(origem, /Prefeitura/);
  assert.ok(!f.chamadas.some((u) => u.includes("nominatim")), "Nominatim só entra como último recurso");
  assert.ok(resultados.every((x) => /Prefeitura/.test(x.fonte)), "a reserva (Photon) sai em paralelo, mas não entra quando o IPP trouxe a porta");
});

test("CEP resolve a rua pelo ViaCEP e geocodifica o número", async () => {
  const f = falso([
    ["viacep.com.br", { logradouro: "Rua Oliveira Ribeiro", bairro: "Padre Miguel", localidade: "Rio de Janeiro" }],
    ["Geocode_composto_SIURB", { candidates: [ipp("StreetAddress", "120 Rua Oliveira Ribeiro", -22.8824, -43.4535)] }],
  ]);
  const { resultados } = await buscarEnderecos("21810-000, 120", f);
  assert.equal(resultados[0].nome, "Rua Oliveira Ribeiro, 120");
  assert.equal(resultados[0].detalhe, "Padre Miguel");
});

test("sem resultado oficial, cai para o OpenStreetMap e descarta o que está fora do Rio", async () => {
  const f = falso([
    ["photon.komoot.io", { features: [
      { geometry: { coordinates: [-43.2312, -22.9122] }, properties: { name: "Maracanã", district: "Maracanã" } },
      { geometry: { coordinates: [-43.0, -22.88] }, properties: { name: "Maracanã Niterói" } },
    ] }],
  ]);
  const { resultados } = await buscarEnderecos("Maracanã", f);
  assert.equal(resultados.length, 1);
  assert.equal(resultados[0].precisao, "aproximado");
});

test("API: texto curto é inválido; resultado fica no cache e a segunda busca não vai às fontes", async () => {
  const guardado = new Map();
  const cache = { match: async (k) => guardado.get(k.url)?.clone(), put: async (k, r) => void guardado.set(k.url, r) };
  const f = falso([["Geocode_composto_SIURB", { candidates: [ipp("StreetAddress", "400 Rua Conde de Bonfim", -22.9248, -43.2337)] }]]);
  const pedido = (q) => new Request(`https://x.test/api/enderecos?q=${encodeURIComponent(q)}`);
  const curto = await (await responderEnderecos({ request: pedido("a"), cache, buscar: f, esperar: () => {} })).json();
  assert.equal(curto.situacao, "invalido");
  const esperas = [];
  const a = await (await responderEnderecos({ request: pedido("Rua Conde de Bonfim, 400"), cache, buscar: f, esperar: (p) => esperas.push(p) })).json();
  await Promise.all(esperas);
  assert.equal(a.situacao, "ok");
  const antes = f.chamadas.length;
  const b = await (await responderEnderecos({ request: pedido("rua conde de bonfim, 400"), cache, buscar: f, esperar: () => {} })).json();
  assert.equal(b.situacao, "ok");
  assert.equal(f.chamadas.length, antes);
});

// ---------------------------------------------------------------------------------------------------------------------
// Paralelismo, prazos, prioridade do IPP e cache de borda (rodada de 11/12/2026).

/** fetch falso com atraso por fonte; respeita o AbortSignal (como o fetch de verdade) e registra o instante de cada chamada. */
function lento(tabela, { ignorarSinal = false } = {}) {
  const t0 = Date.now();
  const chamadas = [];
  const f = (url, opcoes = {}) => {
    const u = String(url);
    chamadas.push({ url: u, em: Date.now() - t0, abortada: false });
    const registro = chamadas[chamadas.length - 1];
    const regra = tabela.find(([trecho]) => u.includes(trecho));
    return new Promise((resolver, rejeitar) => {
      if (!regra) return resolver({ ok: false, json: async () => ({}) });
      const { ms = 0, corpo = {}, falha = false, nunca = false } = regra[1];
      if (nunca) {
        if (!ignorarSinal) opcoes.signal?.addEventListener("abort", () => { registro.abortada = true; rejeitar(new Error("abortada")); });
        return;
      }
      const relogio = setTimeout(() => (falha ? rejeitar(new Error("rede")) : resolver({ ok: true, json: async () => corpo })), ms);
      opcoes.signal?.addEventListener("abort", () => { registro.abortada = true; clearTimeout(relogio); rejeitar(new Error("abortada")); });
    });
  };
  f.chamadas = chamadas;
  f.de = (trecho) => chamadas.filter((c) => c.url.includes(trecho));
  return f;
}
const photon = (nome, lon, lat, extra = {}) => ({ features: [{ geometry: { coordinates: [lon, lat] }, properties: { name: nome, ...extra } }] });
const RAPIDO = { ipp: 120, cep: 120, reserva: 120, gracaIpp: 40, coberturaIpp: 25 };

test("paralelo: IPP e Photon saem juntos, e a porta do OpenStreetMap vence um IPP que só tem a rua", async () => {
  const f = lento([
    ["Geocode_composto_SIURB", { ms: 60, corpo: { candidates: [ipp("StreetName", "Rua Alfa", -22.9, -43.2)] } }],
    ["Geocode_Logradouros_WGS84", { ms: 10, corpo: { candidates: [] } }],
    ["photon.komoot.io", { ms: 60, corpo: photon("Rua Alfa, 50", -43.2001, -22.9001, { street: "Rua Alfa", housenumber: "50" }) }],
  ]);
  const { resultados, completo } = await buscarEnderecos("Rua Alfa, 50", f, RAPIDO);
  const [composto] = f.de("Geocode_composto_SIURB");
  const [reserva] = f.de("photon.komoot.io");
  assert.ok(Math.abs(reserva.em - composto.em) < 40, "Photon sai junto com o IPP, sem esperar a resposta dele");
  assert.equal(resultados[0].precisao, "numero", "porta do OSM antes da rua do IPP (critério b)");
  assert.match(resultados[0].fonte, /OpenStreetMap/);
  assert.equal(resultados[1].precisao, "rua");
  assert.match(resultados[1].fonte, /Prefeitura/);
  assert.equal(completo, true);
});

test("IPP com número de porta vence sozinho mesmo quando a reserva responde antes, e cancela o que sobrou", async () => {
  const f = lento([
    ["Geocode_composto_SIURB", { ms: 40, corpo: { candidates: [ipp("StreetAddress", "400 Rua Conde de Bonfim", -22.9248, -43.2337)] } }],
    ["photon.komoot.io", { ms: 5, corpo: photon("Outro lugar com porta", -43.23, -22.92, { housenumber: "400", street: "Rua Conde de Bonfim" }) }],
  ]);
  const { resultados } = await buscarEnderecos("Rua Conde de Bonfim, 400", f, { ...RAPIDO, coberturaIpp: 300 });
  assert.equal(resultados.length, 1);
  assert.match(resultados[0].fonte, /Prefeitura/);
  assert.equal(f.de("Geocode_Logradouros_WGS84").length, 0, "composto exato dispensa o logradouros (a cobertura só dispara se o composto demorar mais que coberturaIpp)");
});

test("IPP lento: depois da folga, vale a reserva; o pedido do IPP é abortado e a resposta é marcada como incompleta", async () => {
  const f = lento([
    ["Geocode_composto_SIURB", { nunca: true }],
    ["Geocode_Logradouros_WGS84", { nunca: true }],
    ["photon.komoot.io", { ms: 5, corpo: photon("Maracanã", -43.2302, -22.9121, { district: "Maracanã" }) }],
  ]);
  const t0 = Date.now();
  const { resultados, completo } = await buscarEnderecos("Maracanã", f, RAPIDO);
  assert.ok(Date.now() - t0 < 110, "não espera o prazo inteiro do IPP: só a folga");
  assert.equal(resultados.length, 1);
  assert.equal(completo, false);
  assert.ok(f.de("Geocode_composto_SIURB")[0].abortada);
});

test("sem nada da reserva, o IPP ainda tem o prazo dele; e o prazo vale mesmo com um fetch que ignora o sinal", async () => {
  const f = lento([["Geocode_composto_SIURB", { ms: 70, corpo: { candidates: [ipp("StreetAddress", "7 Rua Beta", -22.9, -43.2)] } }]]);
  const { resultados } = await buscarEnderecos("Rua Beta, 7", f, RAPIDO);
  assert.equal(resultados[0].nome, "Rua Beta, 7", "reserva vazia não corta o IPP na folga");
  const surdo = lento([["", { nunca: true }]], { ignorarSinal: true });
  const t0 = Date.now();
  const vazio = await buscarEnderecos("Rua Gama, 9", surdo, { ...RAPIDO, ipp: 60, reserva: 60 });
  assert.deepEqual(vazio.resultados, []);
  assert.ok(Date.now() - t0 < 400, "terminou pelos prazos curtos, não ficou pendurado");
});

test("falha de uma fonte não derruba a outra", async () => {
  const soIpp = lento([
    ["Geocode_composto_SIURB", { ms: 5, corpo: { candidates: [ipp("StreetAddress", "10 Rua Delta", -22.9, -43.2)] } }],
    ["photon.komoot.io", { falha: true }],
  ]);
  assert.equal((await buscarEnderecos("Rua Delta, 10", soIpp, RAPIDO)).resultados[0].nome, "Rua Delta, 10");
  const soReserva = lento([
    ["Geocode_composto_SIURB", { falha: true }],
    ["Geocode_Logradouros_WGS84", { falha: true }],
    ["photon.komoot.io", { ms: 5, corpo: photon("Rua Delta, 10", -43.2, -22.9, { street: "Rua Delta", housenumber: "10" }) }],
  ]);
  const r = await buscarEnderecos("Rua Delta, 10", soReserva, RAPIDO);
  assert.equal(r.resultados.length, 1);
  assert.equal(r.completo, false);
});

test("logradouros sai junto quando o composto demora e sem porta; Nominatim só como último recurso", async () => {
  const f = lento([
    ["Geocode_composto_SIURB", { ms: 80, corpo: { candidates: [] } }],
    ["Geocode_Logradouros_WGS84", { ms: 5, corpo: { candidates: [ipp("StreetName", "Rua Épsilon", -22.9, -43.2)] } }],
    ["photon.komoot.io", { ms: 5, corpo: { features: [] } }],
  ]);
  const { resultados } = await buscarEnderecos("Rua Épsilon, 3", f, { ...RAPIDO, ipp: 200, reserva: 200, coberturaIpp: 20 });
  const [composto] = f.de("Geocode_composto_SIURB");
  const [logr] = f.de("Geocode_Logradouros_WGS84");
  assert.ok(logr.em - composto.em < 60, "composto demorou: o logradouros saiu em paralelo, sem esperar o fim dele");
  assert.equal(resultados[0].precisao, "rua");
  assert.equal(f.de("nominatim").length, 0);
  const nada = lento([]);
  await buscarEnderecos("Rua Zeta, 1", nada, RAPIDO);
  assert.equal(nada.de("nominatim").length, 1, "tudo vazio: aí sim o Nominatim");
});

test("CEP: ViaCEP e Geocode_CEP saem juntos", async () => {
  const f = lento([
    ["viacep.com.br", { ms: 50, corpo: { logradouro: "Rua Teta", bairro: "Centro", localidade: "Rio de Janeiro" } }],
    ["Geocode_CEP", { ms: 50, corpo: { candidates: [ipp("PostalLoc", "20000000", -22.9, -43.18)] } }],
  ]);
  const { resultados } = await buscarEnderecos("20000-000", f, RAPIDO);
  const [a] = f.de("viacep.com.br");
  const [b] = f.de("Geocode_CEP");
  assert.ok(Math.abs(a.em - b.em) < 30);
  assert.equal(resultados[0].nome, "Rua Teta");
  assert.equal(resultados[0].precisao, "rua");
});

test("normalização da chave: minúsculas, sem acento, espaços colapsados; CEP com e sem hífen é a mesma chave", () => {
  assert.equal(normalizarTermo("  Praça   MAUÁ "), "praca maua");
  assert.equal(chaveDoTermo(interpretar("21810-000")), chaveDoTermo(interpretar("21810000")));
  assert.equal(chaveDoTermo(interpretar("Av.  Brasil, 500")), chaveDoTermo(interpretar("av. brasil, 500")));
});

function cacheFalso() {
  const guardado = new Map();
  return { guardado, match: async (k) => guardado.get(k.url)?.clone(), put: async (k, r) => void guardado.set(k.url, r) };
}
const pedidoDe = (q) => new Request(`https://x.test/api/enderecos?q=${encodeURIComponent(q)}`);

test("borda: Cache-Control, MISS depois HIT (termo normalizado, sem acento) e nada de dado da pessoa na chave", async () => {
  const cache = cacheFalso();
  const fonte = () => lento([["photon.komoot.io", { ms: 1, corpo: photon("Praça Mauá", -43.1799, -22.8966, { district: "Centro" }) }], ["Geocode_composto_SIURB", { ms: 1, corpo: { candidates: [ipp("StreetName", "Praça Mauá", -22.8966, -43.1799)] } }]]);
  const f1 = fonte();
  const esperas = [];
  const a = await responderEnderecos({ request: pedidoDe("Praça Mauá"), cache, buscar: f1, esperar: (p) => esperas.push(p), limites: RAPIDO });
  await Promise.all(esperas);
  assert.equal(a.headers.get("X-Cache-Enderecos"), "MISS");
  assert.equal(a.headers.get("Cache-Control"), "public, max-age=300, s-maxage=86400, stale-while-revalidate=3600");
  assert.deepEqual([...cache.guardado.keys()], ["https://enderecos.invalid/v2/praca%20maua"]);
  const f2 = fonte();
  const b = await responderEnderecos({ request: pedidoDe("  praca   MAUA "), cache, buscar: f2, esperar: () => {}, limites: RAPIDO });
  assert.equal(b.headers.get("X-Cache-Enderecos"), "HIT");
  assert.equal(f2.chamadas.length, 0, "cache hit não vai às fontes");
  assert.equal((await b.json()).situacao, "ok");
});

test("borda: resposta sem o IPP e resposta vazia ficam pouco tempo no cache", async () => {
  const cache = cacheFalso();
  const soReserva = lento([["photon.komoot.io", { ms: 1, corpo: photon("Lugar X", -43.2, -22.9) }]]);
  const a = await responderEnderecos({ request: pedidoDe("Lugar X"), cache, buscar: soReserva, esperar: () => {}, limites: RAPIDO });
  assert.equal(a.headers.get("Cache-Control"), "public, max-age=60, s-maxage=300, stale-while-revalidate=60");
  const vazio = await responderEnderecos({ request: pedidoDe("Lugar inexistente"), cache, buscar: lento([]), esperar: () => {}, limites: RAPIDO });
  assert.equal((await vazio.json()).situacao, "vazio");
  assert.equal(vazio.headers.get("Cache-Control"), "public, max-age=60, s-maxage=60, stale-while-revalidate=0");
  assert.equal(cache.guardado.has("https://enderecos.invalid/v2/lugar%20inexistente"), false, "vazio não vai para o cache de borda");
});

test("borda: sem Cache API (ambiente de teste em Node) a busca funciona igual, sem cache", async () => {
  const f = lento([["Geocode_composto_SIURB", { ms: 1, corpo: { candidates: [ipp("StreetAddress", "400 Rua Conde de Bonfim", -22.9248, -43.2337)] } }]]);
  const r = await responderEnderecos({ request: pedidoDe("Rua Conde de Bonfim, 400"), cache: null, buscar: f, limites: RAPIDO });
  assert.equal((await r.json()).situacao, "ok");
  const n = f.chamadas.length;
  await responderEnderecos({ request: pedidoDe("Rua Conde de Bonfim, 400"), cache: undefined, buscar: f, limites: RAPIDO });
  assert.ok(f.chamadas.length > n, "sem cache, consulta de novo");
});

test("API: termo acima de 120 caracteres é inválido, sem consultar fonte nenhuma", async () => {
  const f = falso([]);
  const r = await responderEnderecos({ request: new Request(`https://x.test/api/enderecos?q=${"a".repeat(121)}`), cache: null, buscar: f, esperar: () => {} });
  assert.equal((await r.json()).situacao, "invalido");
  assert.equal(f.chamadas.length, 0);
});

test("API: limite por IP (429 + Retry-After) só vale para busca que vai às fontes; resposta em cache não gasta o limite", async () => {
  const { contarTentativa } = await import("../../../functions/_lib/limite.js");
  const { LIMITE_BUSCAS } = await import("../../../functions/_lib/enderecos.js");
  const guardado = new Map();
  const cache = { match: async (k) => guardado.get(k.url)?.clone(), put: async (k, r) => void guardado.set(k.url, r) };
  const f = falso([["Geocode_composto_SIURB", { candidates: [ipp("StreetAddress", "400 Rua Conde de Bonfim", -22.9248, -43.2337)] }]]);
  const t0 = Date.now();
  const contar = (ip) => contarTentativa(ip, { cache, agoraMs: t0, ...LIMITE_BUSCAS });
  const pedido = (q) => new Request(`https://x.test/api/enderecos?q=${encodeURIComponent(q)}`);
  const buscar = (q, ip = "9.9.9.9") => responderEnderecos({ request: pedido(q), cache: null, buscar: f, esperar: () => {}, ip, contar });
  for (let i = 0; i < LIMITE_BUSCAS.maximo; i++) assert.equal((await buscar(`Rua Conde de Bonfim, ${400 + i}`)).status, 200);
  const barrada = await buscar("Rua Conde de Bonfim, 999");
  assert.equal(barrada.status, 429);
  assert.ok(Number(barrada.headers.get("Retry-After")) >= 1);
  assert.equal((await barrada.json()).situacao, "limitado");
  assert.equal((await buscar("Rua Conde de Bonfim, 998", "8.8.8.8")).status, 200, "outro IP tem o contador dele");
  // com o resultado já no cache da borda, mesmo o IP barrado recebe a resposta (e nada é contado)
  const comCache = { match: async () => new Response(JSON.stringify({ situacao: "ok", resultados: [] }), { headers: { "Content-Type": "application/json" } }), put: async () => {} };
  const r = await responderEnderecos({ request: pedido("Rua Conde de Bonfim, 400"), cache: comCache, buscar: f, esperar: () => {}, ip: "9.9.9.9", contar });
  assert.equal(r.status, 200);
});

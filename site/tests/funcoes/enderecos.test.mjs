import { test } from "node:test";
import assert from "node:assert/strict";
import { interpretar, buscarEnderecos, responderEnderecos } from "../../../functions/_lib/enderecos.js";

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
  assert.ok(!f.chamadas.some((u) => u.includes("photon") || u.includes("nominatim")), "não precisa da reserva");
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

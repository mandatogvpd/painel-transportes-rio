import test from "node:test";
import assert from "node:assert/strict";
import { buscarEndereco, dentroDoRio, pareceEndereco, sugestoesLocais } from "../src/lib/mapa-endereco.js";

test("reconhece endereço com número", () => {
  assert.equal(pareceEndereco("Rua Voluntários da Pátria, 120"), true);
  assert.equal(pareceEndereco("Botafogo"), false);
  assert.equal(pareceEndereco("12"), false);
});

test("sugestões locais: bairro e estação, sem rede", () => {
  const r = sugestoesLocais("bota", { bairros: [{ nome: "Botafogo", centro: [-43.18, -22.95] }], estacoes: [{ nome: "Botafogo", modo: "metro", centro: [-43.18, -22.951] }] });
  assert.deepEqual(r.map((x) => x.tipo), ["bairro", "estacao"]);
  assert.deepEqual(sugestoesLocais("b", {}), []);
});

test("busca pelo /api/enderecos, só dentro do Rio, com a precisão informada", async () => {
  let url;
  const falso = async (u) => {
    url = u;
    return { ok: true, json: async () => ({ situacao: "ok", resultados: [
      { nome: "Rua X, 1", detalhe: "Centro", lat: -22.9, lon: -43.17, precisao: "numero" },
      { nome: "Rua X, Niterói", lat: -22.88, lon: -43.0, precisao: "numero" },
      { nome: "Rua Y", lat: -22.91, lon: -43.2, precisao: "esquisita" },
    ] }) };
  };
  const r = await buscarEndereco("Rua X, 1", falso);
  assert.equal(r.length, 2);
  assert.equal(r[0].precisao, "numero");
  assert.equal(r[1].precisao, "aproximado");
  assert.match(decodeURIComponent(url.replace(/\+/g, " ")), /^\/api\/enderecos\?q=Rua X, 1$/);
  assert.equal(dentroDoRio(-22.9, -43.17), true);
});

test("CEP também conta como endereço completo", () => {
  assert.equal(pareceEndereco("21810-000"), true);
  assert.equal(pareceEndereco("Rua"), false);
});

test("sugestões locais toleram índices ainda não carregados (null)", () => {
  assert.deepEqual(sugestoesLocais("bota", { bairros: null, estacoes: null }), []);
});

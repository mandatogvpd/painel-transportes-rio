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

test("geocodifica só dentro do Rio e usa o texto digitado", async () => {
  let url;
  const falso = async (u) => {
    url = u;
    return { ok: true, json: async () => [
      { display_name: "Rua X, 1, Centro, Rio", lat: "-22.9", lon: "-43.17" },
      { display_name: "Rua X, Niterói", lat: "-22.88", lon: "-43.0" },
    ] };
  };
  const r = await buscarEndereco("Rua X, 1", falso);
  assert.equal(r.length, 1);
  assert.match(decodeURIComponent(url.replace(/\+/g, " ")), /q=Rua X, 1, Rio de Janeiro/);
  assert.equal(dentroDoRio(-22.9, -43.17), true);
});

test("sugestões locais toleram índices ainda não carregados (null)", () => {
  assert.deepEqual(sugestoesLocais("bota", { bairros: null, estacoes: null }), []);
});

import test from "node:test";
import assert from "node:assert/strict";
import { buscarEndereco, chaveDeBusca, criarBuscadorEnderecos, criarCacheLimitado, dentroDoRio, deveBuscarRemoto, pareceEndereco, sugestoesLocais } from "../src/lib/mapa-endereco.js";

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

test("sugestões locais incluem lugares conhecidos e nomes de ruas dos pontos, sem repetir nome de bairro", () => {
  const fontes = {
    bairros: [{ nome: "Tijuca", centro: [-43.24, -22.93] }],
    destinos: [{ nome: "Maracanã", lat: -22.9121, lon: -43.2302 }],
    logradouros: [
      { nome: "Tijuca", chave: "tijuca", lat: -22.93, lon: -43.24 },
      { nome: "Conde de Bonfim", chave: "conde de bonfim", lat: -22.9248, lon: -43.2337 },
    ],
  };
  assert.deepEqual(sugestoesLocais("mara", fontes).map((x) => [x.tipo, x.nome]), [["destino", "Maracanã"]]);
  assert.deepEqual(sugestoesLocais("tij", fontes).map((x) => x.tipo), ["bairro"], "rua com o mesmo nome do bairro não duplica");
  const rua = sugestoesLocais("bonf", fontes);
  assert.equal(rua[0].tipo, "logradouro");
  assert.equal(rua[0].precisao, "aproximado");
});

test("quando vale buscar sozinho no servidor", () => {
  assert.equal(deveBuscarRemoto("Rua Conde de Bonfim, 400"), true);
  assert.equal(deveBuscarRemoto("21810-000"), true);
  assert.equal(deveBuscarRemoto("Av. Brasil"), true);
  assert.equal(deveBuscarRemoto("Rua"), false);
  assert.equal(deveBuscarRemoto("Botafogo"), false);
  assert.equal(deveBuscarRemoto("Maracanã"), false);
});

test("chave do cache da sessão: sem acento, minúsculas, espaços colapsados, CEP sem hífen", () => {
  assert.equal(chaveDeBusca("  Rua   São José, 10 "), "rua sao jose, 10");
  assert.equal(chaveDeBusca("21810-000"), chaveDeBusca("21810000"));
});

test("cache limitado: passa do limite e sai o menos usado", () => {
  const c = criarCacheLimitado(2);
  c.set("a", 1);
  c.set("b", 2);
  assert.equal(c.get("a"), 1); // "a" fica como o mais recente
  c.set("c", 3);
  assert.equal(c.has("b"), false);
  assert.equal(c.has("a"), true);
  assert.equal(c.size, 2);
});

/** Relógio e rede falsos: nada de esperar de verdade. */
function ambiente() {
  const agenda = new Map();
  let proximo = 1;
  const pedidos = [];
  const consultar = (texto, _buscar, { signal }) =>
    new Promise((resolver, rejeitar) => {
      const pedido = { texto, signal, resolver: (lista) => resolver(lista) };
      signal.addEventListener("abort", () => rejeitar(Object.assign(new Error("abortado"), { name: "AbortError" })));
      pedidos.push(pedido);
    });
  return {
    pedidos,
    agenda,
    opcoes: {
      consultar,
      cache: criarCacheLimitado(10),
      debounceMs: 240,
      agendar: (fn, ms) => {
        const id = proximo++;
        agenda.set(id, { fn, ms });
        return id;
      },
      desagendar: (id) => agenda.delete(id),
    },
    disparar: () => {
      for (const [id, { fn }] of [...agenda]) {
        agenda.delete(id);
        fn();
      }
    },
  };
}
const esperarMicrotarefas = () => new Promise((r) => setImmediate(r));

test("buscador: pausa de 240 ms, uma só busca para várias teclas, e o pedido anterior é cancelado", async () => {
  const amb = ambiente();
  const b = criarBuscadorEnderecos(amb.opcoes);
  const recebido = [];
  const cb = { aoCarregar: (x) => recebido.push(["carregando", x]), aoResultado: (l) => recebido.push(["resultado", l]) };
  b.pedir("Rua A, 1", cb);
  b.pedir("Rua A, 12", cb);
  b.pedir("Rua A, 123", cb);
  assert.equal(amb.agenda.size, 1, "cada tecla troca a pausa anterior");
  assert.equal([...amb.agenda.values()][0].ms, 240);
  assert.equal(amb.pedidos.length, 0, "ainda não foi à rede");
  amb.disparar();
  assert.equal(amb.pedidos.length, 1);
  assert.equal(amb.pedidos[0].texto, "Rua A, 123");
  b.pedir("Rua A, 1234", cb); // chega tecla nova com a anterior em voo
  assert.equal(amb.pedidos[0].signal.aborted, true, "pedido em voo é abortado (AbortController)");
  amb.disparar();
  amb.pedidos[1].resolver([{ nome: "Rua A, 1234" }]);
  await esperarMicrotarefas();
  assert.deepEqual(recebido.filter(([t]) => t === "resultado"), [["resultado", [{ nome: "Rua A, 1234" }]]]);
});

test("buscador: resposta antiga nunca sobrescreve a nova (mesmo se a rede ignorar o cancelamento)", async () => {
  const amb = ambiente();
  // Esta rede finge não perceber o cancelamento: a resposta velha chega mesmo assim.
  const velhas = [];
  amb.opcoes.consultar = (texto) => new Promise((resolver) => velhas.push({ texto, resolver }));
  const b = criarBuscadorEnderecos(amb.opcoes);
  const vistos = [];
  const cb = { aoResultado: (l) => vistos.push(l.map((x) => x.nome)) };
  b.pedir("Rua B, 1", { ...cb, imediato: true });
  b.pedir("Rua B, 2", { ...cb, imediato: true });
  velhas[1].resolver([{ nome: "novo" }]);
  await esperarMicrotarefas();
  velhas[0].resolver([{ nome: "velho" }]);
  await esperarMicrotarefas();
  assert.deepEqual(vistos, [["novo"]]);
  // Mas a resposta velha fica no cache pelo termo dela: digitar "Rua B, 1" de novo responde na hora.
  b.pedir("rua b, 1", cb);
  assert.deepEqual(vistos, [["novo"], ["velho"]]);
});

test("buscador: cache por termo normalizado responde na hora, sem pausa e sem rede", async () => {
  const amb = ambiente();
  const b = criarBuscadorEnderecos(amb.opcoes);
  const vistos = [];
  const cb = { aoResultado: (l, info) => vistos.push([l.length, info.cache]) };
  b.pedir("Praça Mauá, 1", { ...cb, imediato: true });
  amb.pedidos[0].resolver([{ nome: "x" }]);
  await esperarMicrotarefas();
  b.pedir("  praca   maua, 1 ", cb);
  assert.deepEqual(vistos, [[1, false], [1, true]]);
  assert.equal(amb.pedidos.length, 1, "segunda vez não foi à rede");
  assert.equal(amb.agenda.size, 0, "e nem esperou a pausa");
});

test("buscador: erro chega a aoErro; cancelar() silencia tudo; abortado não vira erro", async () => {
  const amb = ambiente();
  const b = criarBuscadorEnderecos(amb.opcoes);
  const eventos = [];
  const cb = { aoCarregar: (x) => eventos.push(["carregando", x]), aoResultado: () => eventos.push(["resultado"]), aoErro: () => eventos.push(["erro"]) };
  b.pedir("Rua C, 1", { ...cb, imediato: true });
  b.cancelar();
  await esperarMicrotarefas();
  assert.deepEqual(eventos, [["carregando", true]], "cancelado: nada de erro nem resultado");
  eventos.length = 0;
  amb.opcoes.consultar = async () => {
    throw new Error("HTTP 500");
  };
  const b2 = criarBuscadorEnderecos(amb.opcoes);
  b2.pedir("Rua C, 2", { ...cb, imediato: true });
  await esperarMicrotarefas();
  assert.deepEqual(eventos, [["carregando", true], ["carregando", false], ["erro"]]);
});

test("buscarEndereco repassa o AbortSignal ao fetch", async () => {
  const c = new AbortController();
  let recebido;
  await buscarEndereco("Rua D, 1", async (_u, o) => ((recebido = o.signal), { ok: true, json: async () => ({ resultados: [] }) }), { signal: c.signal });
  assert.equal(recebido, c.signal);
});

test("termo fora de 3 a 120 caracteres nem chega ao servidor", async () => {
  let chamadas = 0;
  const falso = async () => {
    chamadas += 1;
    return { ok: true, json: async () => ({ resultados: [] }) };
  };
  assert.deepEqual(await buscarEndereco("ab", falso), []);
  assert.deepEqual(await buscarEndereco("a".repeat(121), falso), []);
  assert.equal(chamadas, 0);
});

test("limite por IP (429): sem erro na tela, sem guardar no cache; a busca local segue", async () => {
  const cache = criarCacheLimitado();
  const agenda = [];
  const b = criarBuscadorEnderecos({
    cache,
    debounceMs: 0,
    agendar: (fn) => (agenda.push(fn), agenda.length),
    desagendar: () => {},
    buscar: async () => ({ ok: false, status: 429, json: async () => ({}) }),
  });
  const visto = [];
  b.pedir("Rua A, 1", { aoCarregar: (x) => visto.push(["carregando", x]), aoResultado: (l, meta) => visto.push(["resultado", l.length, meta.limitado]), aoErro: () => visto.push(["erro"]) });
  agenda.shift()();
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(visto, [["carregando", true], ["carregando", false], ["resultado", 0, true]]);
  assert.equal(cache.has(chaveDeBusca("Rua A, 1")), false, "o termo pode ser tentado de novo depois");
});

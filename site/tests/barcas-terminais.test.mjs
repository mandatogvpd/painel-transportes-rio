// Barcas (4 trajetos curvilíneos sobre a Baía de Guanabara) e terminais de metrô e trem (marcador próprio).
// Peças puras, sem navegador: a conferência "cada ponto do trajeto está na água" é feita no Chrome (docs/OPERACAO.md).
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { ESTACOES_DAS_BARCAS, ROTAS_DAS_BARCAS, rotasDasBarcas, suavizarRota } from "../src/lib/barcas-rotas.js";
import { TERMINAIS, ehTerminal, termoDoTerminal } from "../src/lib/trilhos-id.js";
import { ID_CAMADAS_TERMINAIS, ZOOM_NOME_TERMINAL, ZOOM_TERMINAL, instalarTerminais } from "../src/lib/mapa-terminais.js";

const KX = 102610; // metros por grau de longitude (perto do Rio)
const KY = 110950; // metros por grau de latitude
const metros = (a, b) => Math.hypot((b[0] - a[0]) * KX, (b[1] - a[1]) * KY);
/** Maior distância (m) de um ponto do trajeto à reta entre as pontas. */
function desvioMaximo(cs) {
  const [a, b] = [cs[0], cs.at(-1)];
  const dx = (b[0] - a[0]) * KX;
  const dy = (b[1] - a[1]) * KY;
  const corda = Math.hypot(dx, dy);
  return Math.max(...cs.map((c) => Math.abs((c[0] - a[0]) * KX * dy - (c[1] - a[1]) * KY * dx) / corda));
}
const comprimento = (cs) => cs.slice(1).reduce((s, c, i) => s + metros(cs[i], c), 0);

const ESTACAO = (nome, coordinates) => ({ type: "Feature", geometry: { type: "Point", coordinates }, properties: { modo: "barcas", nome } });
const DA_CAMADA = [ESTACAO("Praça XV", [-43.172006, -22.902482]), ESTACAO("Cocotá", [-43.178481, -22.804139]), ESTACAO("Ilha de Paquetá", [-43.107105, -22.762156])];
const { linhas: ROTAS, estacoes: ESTACOES_NOVAS } = rotasDasBarcas(DA_CAMADA);
const porLinha = Object.fromEntries(ROTAS.map((r) => [r.properties.linha, r]));
const DESTINO = { "barcas-praca-arariboia": "praca-arariboia", "barcas-charitas": "charitas", "barcas-cocota": "cocota", "barcas-ilha-de-paqueta": "paqueta" };

test("barcas: as 4 rotas existem, saem da Praça XV e chegam na estação certa", () => {
  assert.deepEqual(Object.keys(porLinha).sort(), Object.keys(DESTINO).sort());
  assert.equal(ROTAS_DAS_BARCAS.length, 4);
  for (const [linha, chave] of Object.entries(DESTINO)) {
    const cs = porLinha[linha].geometry.coordinates;
    assert.equal(porLinha[linha].geometry.type, "LineString");
    assert.ok(metros(cs[0], DA_CAMADA[0].geometry.coordinates) < 5, `${linha}: tem de começar na Praça XV`);
    assert.ok(metros(cs.at(-1), ESTACOES_DAS_BARCAS[chave].coordenadas) < 5, `${linha}: tem de terminar em ${ESTACOES_DAS_BARCAS[chave].nome}`);
    assert.equal(porLinha[linha].properties.modo, "barcas");
    assert.equal(porLinha[linha].properties.aproximado, true);
    assert.match(porLinha[linha].properties.nome, /^Barcas, Praça XV a /);
  }
  assert.equal(porLinha["barcas-praca-arariboia"].properties.nome, "Barcas, Praça XV a Praça Araribóia");
});

test("barcas: Praça Araribóia e Charitas entram como estações extras (a camada do Rio não cobre Niterói)", () => {
  assert.deepEqual(ESTACOES_NOVAS.map((e) => e.properties.nome).sort(), ["Charitas", "Praça Araribóia"]);
  assert.ok(ESTACOES_NOVAS.every((e) => e.properties.modo === "barcas" && e.geometry.type === "Point"));
  // Nenhuma das 5 está marcada como "da camada" por engano: só Praça XV, Cocotá e Paquetá vêm da Prefeitura.
  assert.deepEqual(Object.entries(ESTACOES_DAS_BARCAS).filter(([, e]) => e.daCamada).map(([k]) => k).sort(), ["cocota", "paqueta", "praca-xv"]);
});

test("barcas: nenhuma rota é reta (muitos vértices, desvio da reta e comprimento maior que a corda)", () => {
  for (const [linha, r] of Object.entries(porLinha)) {
    const cs = r.geometry.coordinates;
    assert.ok(cs.length >= 40, `${linha}: só ${cs.length} vértices`);
    assert.ok(desvioMaximo(cs) >= 100, `${linha}: desvio máximo da reta de só ${desvioMaximo(cs).toFixed(0)} m`);
    assert.ok(comprimento(cs) > metros(cs[0], cs.at(-1)) * 1.003, `${linha}: quase do tamanho da reta`);
  }
  // Cocotá e Paquetá contornam a Ilha Fiscal e a Ilha do Governador: a volta é bem grande.
  assert.ok(desvioMaximo(porLinha["barcas-cocota"].geometry.coordinates) > 1500);
  assert.ok(desvioMaximo(porLinha["barcas-ilha-de-paqueta"].geometry.coordinates) > 800);
});

test("barcas: curva suave (vértices a menos de 150 m um do outro e sem quinas)", () => {
  for (const [linha, r] of Object.entries(porLinha)) {
    const cs = r.geometry.coordinates;
    for (let i = 1; i < cs.length; i++) {
      const passo = metros(cs[i - 1], cs[i]);
      assert.ok(passo > 0 && passo < 150, `${linha}: passo de ${passo.toFixed(0)} m no vértice ${i}`);
      if (i >= 2) {
        const a = Math.atan2((cs[i - 1][1] - cs[i - 2][1]) * KY, (cs[i - 1][0] - cs[i - 2][0]) * KX);
        const b = Math.atan2((cs[i][1] - cs[i - 1][1]) * KY, (cs[i][0] - cs[i - 1][0]) * KX);
        const giro = Math.abs(((b - a + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) * (180 / Math.PI);
        assert.ok(giro < 35, `${linha}: giro de ${giro.toFixed(0)} graus no vértice ${i}`);
      }
    }
  }
});

test("barcas: tudo dentro de uma caixa que cobre só a Baía de Guanabara", () => {
  const [oeste, sul, leste, norte] = [-43.2, -22.94, -43.08, -22.75];
  for (const [linha, r] of Object.entries(porLinha)) {
    for (const [lon, lat] of r.geometry.coordinates) assert.ok(lon > oeste && lon < leste && lat > sul && lat < norte, `${linha}: ponto fora da baía [${lon}, ${lat}]`);
  }
  for (const e of Object.values(ESTACOES_DAS_BARCAS)) assert.ok(e.coordenadas[0] > oeste && e.coordenadas[0] < leste && e.coordenadas[1] > sul && e.coordenadas[1] < norte, e.nome);
});

test("barcas: Cocotá e Paquetá passam sob o vão central da Ponte Rio–Niterói; nenhuma corta a Ilha Fiscal", () => {
  // O vão central da ponte (trecho de ~430 m mapeado à parte no OpenStreetMap) fica entre as longitudes abaixo, na latitude -22,871.
  for (const linha of ["barcas-cocota", "barcas-ilha-de-paqueta"]) {
    const cs = porLinha[linha].geometry.coordinates;
    const k = cs.findIndex((c, i) => i > 0 && (cs[i - 1][1] - -22.871) * (c[1] - -22.871) <= 0);
    assert.ok(k > 0, `${linha} precisa cruzar a ponte`);
    const t = (-22.871 - cs[k - 1][1]) / (cs[k][1] - cs[k - 1][1]);
    const lon = cs[k - 1][0] + t * (cs[k][0] - cs[k - 1][0]);
    assert.ok(lon > -43.1582 && lon < -43.154, `${linha}: cruza a ponte em ${lon.toFixed(4)}, fora do vão central`);
  }
  // Ilha Fiscal fica em -43,1669; -22,8976. Passar a menos de 200 m seria cortar a ilha ou o cais dela.
  for (const [linha, r] of Object.entries(porLinha)) {
    const menor = Math.min(...r.geometry.coordinates.map((c) => metros(c, [-43.1669, -22.8976])));
    assert.ok(menor > 200, `${linha}: passa a ${menor.toFixed(0)} m da Ilha Fiscal`);
  }
});

test("barcas: com a camada da Prefeitura fora do ar, as 4 rotas saem do mesmo jeito (coordenadas de reserva)", () => {
  const reserva = rotasDasBarcas([]);
  assert.equal(reserva.linhas.length, 4);
  assert.equal(reserva.estacoes.length, 5);
  assert.deepEqual(reserva.linhas.map((r) => r.properties.linha).sort(), Object.keys(DESTINO).sort());
  // Sem argumento nenhum também não quebra.
  assert.equal(rotasDasBarcas().linhas.length, 4);
});

test("barcas: usa a coordenada da camada quando ela existe e ignora um valor absurdo", () => {
  const deslocada = [ESTACAO("Praça XV", [-43.1722, -22.9026])];
  const { linhas } = rotasDasBarcas(deslocada);
  assert.deepEqual(linhas[0].geometry.coordinates[0], [-43.1722, -22.9026]);
  const absurda = [ESTACAO("Praça XV", [-43.5, -22.5])];
  const reserva = rotasDasBarcas(absurda);
  assert.ok(metros(reserva.linhas[0].geometry.coordinates[0], ESTACOES_DAS_BARCAS["praca-xv"].coordenadas) < 5);
  // Estação de outro modal com nome parecido não conta.
  const metro = [{ type: "Feature", geometry: { type: "Point", coordinates: [-43.1, -22.9] }, properties: { modo: "metro", nome: "Praça XV" } }];
  assert.equal(rotasDasBarcas(metro).estacoes.length, 5);
});

test("barcas: suavizarRota passa por todos os pontos de passagem", () => {
  const via = [[-43.17, -22.9], [-43.16, -22.89], [-43.15, -22.9], [-43.14, -22.89]];
  const curva = suavizarRota(via, 100);
  for (const p of via) assert.ok(Math.min(...curva.map((c) => metros(c, p))) < 2, `não passa por ${p}`);
  assert.deepEqual(curva[0], via[0]);
  assert.deepEqual(curva.at(-1), via.at(-1));
  assert.equal(suavizarRota(via.slice(0, 2)).length, 2); // com 2 pontos não há o que curvar
});

test("terminais: lista de referência do gabinete (e Deodoro e General Osório, que são pontas nos dados)", () => {
  const metro = ["Uruguai", "Jardim Oceânico", "Pavuna", "Botafogo", "Ipanema / General Osório"];
  const trem = ["Central do Brasil (antiga Dom Pedro II )", "Santa Cruz", "Japeri", "Belford Roxo", "Saracuruna", "Paracambi", "Vila Inhomirim", "Guapimirim", "Deodoro"];
  for (const n of metro) assert.ok(ehTerminal("metro", n), `metrô ${n}`);
  for (const n of trem) assert.ok(ehTerminal("trem", n), `trem ${n}`);
  assert.equal(Object.values(TERMINAIS).flat().length, metro.length + trem.length);
});

test("terminais: estação comum, nome parecido, outro modal e nome vazio não são terminais", () => {
  assert.equal(ehTerminal("metro", "Uruguaiana"), false);
  assert.equal(ehTerminal("metro", "Estácio"), false);
  assert.equal(ehTerminal("metro", "Acari / Fazenda Botafogo"), false);
  assert.equal(ehTerminal("metro", "Central"), false);
  assert.equal(ehTerminal("trem", "Jardim Guapimirim"), false);
  assert.equal(ehTerminal("trem", "Pavuna"), false); // no trem a Pavuna é passagem; no metrô é ponta
  assert.equal(ehTerminal("metro", "Pavuna"), true);
  assert.equal(ehTerminal("vlt", "Central"), false);
  assert.equal(ehTerminal("barcas", "Cocotá"), false);
  assert.equal(ehTerminal("metro", ""), false);
  assert.equal(ehTerminal("metro", undefined), false);
  assert.equal(termoDoTerminal("trem", "Central do Brasil (antiga Dom Pedro II )"), "central-do-brasil");
});

test("terminais: no trilhos.json gerado, só estações de metrô e trem têm `terminal` e são 14", { skip: !existsSync(fileURLToPath(new URL("../public/dados/vivo/trilhos.json", import.meta.url))) }, () => {
  const d = JSON.parse(readFileSync(new URL("../public/dados/vivo/trilhos.json", import.meta.url), "utf8"));
  const marcadas = d.estacoes.features.filter((f) => f.properties.terminal === 1);
  if (!d.estacoes.features.some((f) => f.properties.modo === "metro")) return; // gerado sem a Prefeitura: não há o que conferir
  assert.ok(marcadas.every((f) => f.properties.modo === "metro" || f.properties.modo === "trem"));
  assert.equal(marcadas.filter((f) => f.properties.modo === "metro").length, 5);
  assert.equal(marcadas.filter((f) => f.properties.modo === "trem").length, 9);
  // As 4 rotas de barcas e as duas estações de Niterói também estão no arquivo.
  assert.equal(d.linhas.features.filter((f) => f.properties.modo === "barcas" && f.properties.aproximado === true).length, 4);
  const nomes = d.estacoes.features.filter((f) => f.properties.modo === "barcas").map((f) => f.properties.nome);
  assert.ok(nomes.includes("Praça Araribóia") && nomes.includes("Charitas"));
});

// ---------- instalarTerminais (com um mapa de mentira) ----------
function mapaDeMentira({ comTril = true } = {}) {
  const camadas = [{ id: "tril-l" }, { id: "tril-e" }, { id: "tril-e-nome" }, { id: "trac-sel" }];
  const filtros = {};
  return {
    camadas,
    filtros,
    getSource: (id) => (id === "tril" && comTril ? {} : undefined),
    getStyle: () => ({ layers: camadas }),
    setFilter: (id, f) => {
      filtros[id] = f;
    },
    addLayer: (camada, antes) => {
      const i = antes ? camadas.findIndex((c) => c.id === antes) : camadas.length;
      camadas.splice(i, 0, camada);
    },
  };
}
const CORES = { tema: "claro", aro: "#ffffff", neutro: "#5f6e80", modos: { metro: "#ff6b00", trem: "#2563eb", vlt: "#2f9a4b", barcas: "#0a6cff" } };

test("instalarTerminais: anel duplo na fonte `tril`, acima dos nomes das estações e abaixo do resto, e é idempotente", () => {
  const m = mapaDeMentira();
  assert.equal(instalarTerminais(m, CORES), true);
  assert.deepEqual(m.camadas.map((c) => c.id), ["tril-l", "tril-e", "tril-e-nome", "term-halo", "term-aro", "term-miolo", "term-nome", "trac-sel"]);
  const novas = m.camadas.filter((c) => c.id.startsWith("term-"));
  assert.ok(novas.every((c) => c.source === "tril" && JSON.stringify(c.filter) === JSON.stringify(["all", ["==", ["geometry-type"], "Point"], ["==", ["get", "terminal"], 1]])));
  assert.deepEqual(ID_CAMADAS_TERMINAIS.slice().sort(), novas.map((c) => c.id).sort());
  // O terminal sai das estações comuns (para não desenhar em dobro).
  assert.deepEqual(m.filtros["tril-e"], ["all", ["==", ["geometry-type"], "Point"], ["!=", ["get", "terminal"], 1]]);
  assert.deepEqual(m.filtros["tril-e-nome"], m.filtros["tril-e"]);
  // Visível desde o zoom 10; o nome só desde o 11,5, em negrito.
  assert.equal(ZOOM_TERMINAL, 10);
  assert.equal(ZOOM_NOME_TERMINAL, 11.5);
  for (const id of ["term-halo", "term-aro", "term-miolo"]) assert.equal(novas.find((c) => c.id === id).minzoom, 10);
  const nome = novas.find((c) => c.id === "term-nome");
  assert.equal(nome.minzoom, 11.5);
  assert.deepEqual(nome.layout["text-font"], ["Noto Sans Bold"]);
  // Anel na cor do modal e círculo claro/escuro do tema.
  const aro = novas.find((c) => c.id === "term-aro");
  assert.equal(aro.paint["circle-color"], "#ffffff");
  assert.deepEqual(aro.paint["circle-stroke-color"], ["match", ["get", "modo"], "metro", "#ff6b00", "trem", "#2563eb", "#5f6e80"]);
  // Maior que as estações comuns (tril-e: raio de 2,5 a 5 px).
  const raioNoZoom16 = aro.paint["circle-radius"][aro.paint["circle-radius"].indexOf(16) + 1];
  assert.ok(raioNoZoom16 > 5 + 3, `raio ${raioNoZoom16} não é maior que o das estações comuns`);
  // Segunda chamada (o "style.load" repete): não duplica nada.
  assert.equal(instalarTerminais(m, CORES), false);
  assert.equal(m.camadas.filter((c) => c.id.startsWith("term-")).length, 4);
});

test("instalarTerminais: sem a fonte `tril` não faz nada e não quebra; funciona sem as camadas das estações comuns", () => {
  const sem = mapaDeMentira({ comTril: false });
  assert.equal(instalarTerminais(sem, CORES), false);
  assert.equal(sem.camadas.length, 4);
  const poucas = { ...mapaDeMentira(), getStyle: () => ({ layers: [{ id: "x" }] }) };
  assert.equal(instalarTerminais(poucas, { ...CORES, tema: "escuro", aro: "#0b1628" }), true);
});

// Rodada B (18/12/2026), "O meu ponto": estimativa "a X min daqui", pontos favoritos, "Tô no ponto!" (ponto mais perto), aviso de
// todas as linhas do ponto, busca de pontos pelo nome e "digito a linha, depois o ponto dela". Rodar: npm --prefix site run testar
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { IDADE_MAXIMA_S, METROS_CHEGANDO, MINUTOS_MAXIMOS, chegadasNoPontoDaLinha, minutosAteOPonto, minutosDaChegada, textoMinutos, velocidadeProgramada } from "../src/lib/mapa-estimativa.js";
import { MAX_PONTOS_FAVORITOS, alternarPontoFavorito, ehPontoFavorito, lerPontosFavoritos, pontoMaisPerto } from "../src/lib/mapa-pontos.js";
import { TODAS_AS_LINHAS, alertaDoPonto, alternarAlerta, chaveDoAlerta, conferirProximidade, ehAlertaDoPonto, nomeDoAlerta, textoDoAviso } from "../src/lib/mapa-sino.js";
import { buscarPontos, montarIndiceDePontos } from "../src/lib/mapa-busca-pontos.js";
import { PONTO_ESCOLHIDO } from "../src/components/ilhas/mapa-estilo.js";
import { contraste, lerNomeDaImagem } from "../src/lib/mapa-pilula.js";
import { FUNDO_DO_MAPA } from "../src/lib/mapa-tracado.js";

const ler = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const rio = (iso) => Date.parse(`${iso}-03:00`); // 18/12/2026, sexta (dia útil)
// Duração da viagem-modelo do GTFS: 55 min no sentido 0 às 06:30 (média pesada das duas variantes, como em mapa-previsto.test).
const previsto = { u: [[0, 360, 480, 120, 58], [0, 360, 420, 600, 40]] };
const T = rio("2026-12-18T06:30:00");

test("velocidade programada: comprimento do traçado ÷ duração do GTFS agora; fora do plausível ou sem faixa, null", () => {
  assert.equal(velocidadeProgramada(previsto, 0, 16_500, T), 5); // 16,5 km em 55 min = 18 km/h
  assert.equal(velocidadeProgramada(previsto, 0, 16_500, rio("2026-12-18T03:00:00")), null, "madrugada sem faixa");
  assert.equal(velocidadeProgramada(previsto, 1, 16_500, T), null, "sentido sem faixa");
  assert.equal(velocidadeProgramada(previsto, 0, 2_000, T), null, "2 km em 55 min = 2 km/h: duração errada, não estima");
  assert.equal(velocidadeProgramada(previsto, 0, 60_000, T), null, "65 km/h: idem");
  assert.equal(velocidadeProgramada(null, 0, 16_500, T), null);
});

test("minutos: distância pelo traçado ÷ velocidade, menos a idade do sinal; arredonda para cima; nunca crava sem o mínimo", () => {
  assert.equal(minutosAteOPonto({ metros: 3000, idadeS: 0, velocidadeMs: 5 }), 10);
  assert.equal(minutosAteOPonto({ metros: 3000, idadeS: 60, velocidadeMs: 5 }), 9, "andou 300 m desde a leitura");
  assert.equal(minutosAteOPonto({ metros: 3001, idadeS: 0, velocidadeMs: 5 }), 11, "arredonda para cima");
  assert.equal(minutosAteOPonto({ metros: METROS_CHEGANDO, idadeS: 0, velocidadeMs: 5 }), 0, "chegando");
  assert.equal(minutosAteOPonto({ metros: 3000, idadeS: IDADE_MAXIMA_S + 1, velocidadeMs: 5 }), null, "sinal velho");
  assert.equal(minutosAteOPonto({ metros: (MINUTOS_MAXIMOS + 1) * 60 * 5, idadeS: 0, velocidadeMs: 5 }), null, "espera longa demais");
  assert.equal(minutosAteOPonto({ metros: 3000, idadeS: 0, velocidadeMs: null }), null, "sem velocidade");
  assert.equal(minutosDaChegada({ metros: 3000, idade: 0 }, { previsto, sentido: 0, tracado: { total: 16_500 }, agoraMs: T }), 10);
  // pente-fino 18/12/2026: sem faixa do GTFS na hora (madrugada), vale a faixa mais próxima do mesmo tipo de dia (16,5 km em 58 min)
  assert.equal(minutosDaChegada({ metros: 3000, idade: 0 }, { previsto, sentido: 0, tracado: { total: 16_500 }, agoraMs: rio("2026-12-18T03:00:00") }), 11);
  assert.equal(textoMinutos(7), "a 7 min daqui (estimativa)");
  assert.equal(textoMinutos(0), "chegando (estimativa)");
  assert.equal(textoMinutos(null), "", "sem estimativa, sem texto");
});

// Polyline codificada (precisão 5), como no arquivo da linha.
function codificar(coords) {
  let [plat, plon] = [0, 0];
  let saida = "";
  const num = (v) => {
    let x = v < 0 ? ~(v << 1) : v << 1;
    let s = "";
    while (x >= 0x20) {
      s += String.fromCharCode((0x20 | (x & 0x1f)) + 63);
      x >>= 5;
    }
    return s + String.fromCharCode(x + 63);
  };
  for (const [lon, lat] of coords) {
    const [a, b] = [Math.round(lat * 1e5), Math.round(lon * 1e5)];
    saida += num(a - plat) + num(b - plon);
    [plat, plon] = [a, b];
  }
  return saida;
}

test("digito a linha, depois o ponto: os ônibus da linha no sentido que ainda vão passar no ponto, com minutos estimados", () => {
  // Traçado reto de oeste para leste na latitude -22.9, ~16 km; paradas a 0, 8 e 16 km.
  const coords = Array.from({ length: 17 }, (_, k) => [-43.3 + k * 0.00975, -22.9]);
  const pontos = [0, 8, 16].map((k, i) => ({ id: `P${i}`, nome: `Parada ${i}`, lat: -22.9, lon: coords[k][0] }));
  const dadosLinha = { sentidos: [{ id: 0, destino: "Leste", tracado: codificar(coords), pontos: pontos.map((p) => p.id) }], pontos, previsto };
  const vivo = {
    linhas: ["232", "10"],
    v: [
      [0, 0, -22.9, -43.3 + 2 * 0.00975, 0, 30, "A1"], // ~2 km depois do início: falta ~6 km até a parada 2 (do meio)
      [0, 0, -22.9, -43.3 + 12 * 0.00975, 0, 10, "A2"], // já passou da parada do meio
      [0, 1, -22.9, -43.3, 0, 10, "VOLTA"], // outro sentido
      [1, 0, -22.9, -43.3, 0, 10, "OUTRA"], // outra linha
    ],
  };
  const c = chegadasNoPontoDaLinha({ dadosLinha, sentidoId: 0, ordemPonto: 2, linha: "232", vivo, agoraMs: T });
  assert.equal(c.length, 1);
  assert.equal(c[0].ordem, "A1");
  assert.equal(c[0].pontosAteAqui, 1);
  assert.ok(Math.abs(c[0].metros - 6000) < 150, `metros ${c[0].metros}`);
  assert.ok(c[0].min >= 19 && c[0].min <= 21, `min ${c[0].min}`); // ~6 km a ~4,8 m/s, menos 30 s
  assert.deepEqual(chegadasNoPontoDaLinha({ dadosLinha, sentidoId: 0, ordemPonto: 9, linha: "232", vivo }), [], "parada que não existe");
  assert.deepEqual(chegadasNoPontoDaLinha({ dadosLinha, sentidoId: 0, ordemPonto: 2, linha: "999", vivo }), []);
});

test("pontos favoritos: guardados só no aparelho, sem repetir, o mais recente primeiro, no máximo 12", () => {
  for (const p of lerPontosFavoritos()) alternarPontoFavorito(p);
  assert.deepEqual(lerPontosFavoritos(), []);
  let lista = alternarPontoFavorito({ id: "P1", cel: "88a8a0", nome: "Uruguai", lat: -22.9, extra: "não guarda" });
  assert.deepEqual(lista, [{ id: "P1", cel: "88a8a0", nome: "Uruguai" }]);
  lista = alternarPontoFavorito({ id: "P2", cel: "88a8a1", nome: "Saens Peña" });
  assert.deepEqual(lista.map((p) => p.id), ["P2", "P1"]);
  assert.ok(ehPontoFavorito(lista, "P1"));
  lista = alternarPontoFavorito({ id: "P1", cel: "88a8a0", nome: "Uruguai" });
  assert.deepEqual(lerPontosFavoritos().map((p) => p.id), ["P2"], "segundo toque tira");
  for (let k = 0; k < 20; k++) alternarPontoFavorito({ id: `X${k}`, cel: "c", nome: `Ponto ${k}` });
  assert.equal(lerPontosFavoritos().length, MAX_PONTOS_FAVORITOS);
  for (const p of lerPontosFavoritos()) alternarPontoFavorito(p);
});

test("Tô no ponto!: o ponto mais perto dentro do limite; longe demais, nenhum", () => {
  const pontos = [
    { id: "A", lat: -22.9, lon: -43.2 },
    { id: "B", lat: -22.9005, lon: -43.2 },
    { id: "C", lat: -22.95, lon: -43.2 },
  ];
  const p = pontoMaisPerto(pontos, -22.9006, -43.2);
  assert.equal(p.id, "B");
  assert.ok(p.dist < 20);
  assert.equal(pontoMaisPerto(pontos, -22.8, -43.2), null, "11 km: fora dos 600 m");
  assert.equal(pontoMaisPerto([], -22.9, -43.2), null);
});

test("aviso de todas as linhas do ponto: um alerta só, cada linha no seu sentido, avisa a linha certa e cala por 10 min", () => {
  const ponto = { id: "P9", nome: "Uruguai", lat: -22.9, lon: -43.2 };
  const a = alertaDoPonto(ponto, [{ codigo: "232", sentido: 0 }, { codigo: "232", sentido: 0 }, { codigo: "10", sentido: 1 }]);
  assert.ok(ehAlertaDoPonto(a));
  assert.equal(a.linha, TODAS_AS_LINHAS);
  assert.deepEqual(a.linhas, [["232", 0], ["10", 1]], "sem repetição");
  assert.equal(nomeDoAlerta(a), "Todas as linhas (2)");
  assert.equal(nomeDoAlerta(alertaDoPonto(ponto, [{ codigo: "638", sentido: 0 }, { codigo: "638", sentido: 1 }])), "Todas as linhas (1)", "a mesma linha nos dois sentidos conta uma vez");
  // Ocupa uma vaga só entre os 8 alertas; o segundo toque desliga.
  let lista = alternarAlerta([], a);
  assert.equal(lista.length, 1);
  assert.equal(chaveDoAlerta(lista[0]), "*@P9");
  const vivo = {
    linhas: ["232", "10", "474"],
    v: [
      [0, 0, -22.902, -43.2, 0, 10, "X1"], // 232 no sentido certo, a ~220 m: avisa
      [1, 0, -22.901, -43.2, 0, 10, "Y1"], // 10 no sentido errado: não
      [2, 0, -22.901, -43.2, 0, 10, "Z1"], // 474 não passa no ponto: não
    ],
  };
  const memoria = new Map();
  const avisos = conferirProximidade(vivo, lista, memoria, { agoraMs: 1_000 });
  assert.deepEqual(avisos.map((x) => [x.linha, x.ordem]), [["232", "X1"]]);
  assert.equal(textoDoAviso(avisos[0].alerta, avisos[0].metros, avisos[0].linha), "Linha 232 chegando perto - a 220 m de Uruguai");
  assert.equal(conferirProximidade(vivo, lista, memoria, { agoraMs: 60_000 }).length, 0, "o mesmo ônibus não repete");
  lista = alternarAlerta(lista, a);
  assert.deepEqual(lista, []);
  // O alerta de uma linha só continua igual.
  const uma = { linha: "232", sentido: 0, alvoId: "P9", alvoNome: "Uruguai", lat: -22.9, lon: -43.2 };
  assert.equal(conferirProximidade(vivo, [uma], new Map(), { agoraMs: 1_000 })[0].linha, "232");
  assert.equal(textoDoAviso(uma, 220), "Linha 232 chegando perto - a 220 m do ponto");
});

test("busca de pontos pelo nome: sem acento, quem começa vem antes, bairro distingue e casa junto com o nome", () => {
  const celulas = new Map([
    ["c1", { celula: "c1", pontos: [["P1", "Rua Uruguai", -22.92, -43.24, []], ["P2", "Praça Saens Peña", -22.924, -43.232, []]] }],
    ["c2", { celula: "c2", pontos: [["P3", "Uruguai", -22.93, -43.25, []], ["P1", "Rua Uruguai", -22.92, -43.24, []]] }],
  ]);
  const bairros = [{ id: "7", nome: "Tijuca", poligonos: [[[-43.3, -22.95], [-43.2, -22.95], [-43.2, -22.9], [-43.3, -22.9], [-43.3, -22.95]]] }];
  const indice = montarIndiceDePontos(celulas, bairros);
  assert.equal(indice.pontos.length, 3, "ponto repetido entre células entra uma vez");
  assert.deepEqual(indice.bairros, ["Tijuca"]);
  const r = buscarPontos(indice, "urug");
  assert.deepEqual(r.map((p) => p.id), ["P3", "P1"], "começa com o termo vem antes");
  assert.deepEqual(r[0], { id: "P3", nome: "Uruguai", cel: "c2", bairro: "Tijuca" });
  assert.deepEqual(buscarPontos(indice, "saens pena").map((p) => p.id), ["P2"], "sem acento");
  assert.deepEqual(buscarPontos(indice, "uruguai tijuca").map((p) => p.id).sort(), ["P1", "P3"], "nome + bairro");
  assert.deepEqual(buscarPontos(indice, "ur"), [], "menos de 3 letras");
  assert.deepEqual(buscarPontos(null, "uruguai"), []);
});

test("ponto escolhido: disco amarelo com ícone marinho, visível no mapa dos dois temas e acima das pílulas", () => {
  for (const t of ["claro", "escuro"]) {
    assert.equal(PONTO_ESCOLHIDO[t].fundo, "#ffda00");
    assert.ok(contraste(PONTO_ESCOLHIDO[t].icone, PONTO_ESCOLHIDO[t].fundo) >= 4.5, `${t}: ícone no amarelo`);
  }
  assert.ok(contraste(PONTO_ESCOLHIDO.claro.contorno, FUNDO_DO_MAPA.claro) >= 4.5, "no claro, o contorno separa o disco do mapa");
  assert.ok(contraste(PONTO_ESCOLHIDO.escuro.fundo, FUNDO_DO_MAPA.escuro) >= 4.5, "no escuro, o próprio amarelo aparece");
  assert.deepEqual(lerNomeDaImagem("psel|escuro"), { tipo: "psel", tema: "escuro" });
  const estilo = ler("../src/components/ilhas/mapa-estilo.js");
  assert.ok(estilo.indexOf("id: 'perto-sel'") > estilo.indexOf("destaque('v-dest-hover'"), "o ponto escolhido fica por cima das pílulas");
});

test("mapa: busca acha ponto e endereço, Tô no ponto liga o aviso de todas as linhas, cartão do ponto com ★ e minutos rotulados", () => {
  const mapa = ler("../src/components/ilhas/MapaVivo.jsx");
  assert.match(mapa, /placeholder="Linha, ponto ou endereço"/);
  assert.match(mapa, /fetch\('\/dados\/vivo\/pontos-busca\.json'\)/);
  assert.match(mapa, /criarBuscadorEnderecos\(\)/);
  assert.match(mapa, /<strong>Tô no ponto!<\/strong>/);
  assert.match(mapa, /setAvisarTodasAoAbrir\(achado\.id\)/);
  assert.match(mapa, /aria-label="Seus pontos"/);
  const perto = ler("../src/components/ilhas/PertoDeMim.jsx");
  assert.match(perto, /textoMinutos\(c\.min\)/);
  assert.match(perto, /Avisar todas as linhas/);
  assert.doesNotMatch(perto, /não estima minutos/, "a regra antiga foi superada pela decisão de 17/12");
  const cartao = ler("../src/components/ilhas/CartaoLinha.jsx");
  assert.match(cartao, /Qual é o seu ponto nesta linha\?/);
});

// Rodada B (18/12/2026), Commit B2: busca da landing com duas ações e lugares, esboço do traçado na página da linha, "11ª linha"
// dos rankings (mapa, /linha/ e /rankings/) e linhas parecidas. Rodar: npm --prefix site run testar
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { montarRankingEspera, montarRankingQualidade, suaLinhaNoRanking } from "../src/lib/mapa-rankings.js";
import { recortarRanking, suaLinhaNoRecorte } from "../src/lib/landing-comum.js";
import { calcularParecidas, celulasDoTracado, motivoDaParecida, resumoDaLinha } from "../src/lib/linhas-parecidas.js";
import { esbocoDoTracado, rarear } from "../src/lib/linha-esboco.js";
import { lerEstacaoDoEndereco } from "../src/lib/mapa-vivo.js";

const ler = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const CRITERIOS = { dias: 28, dias_minimos: 14, intervalos_minimos: 20, intervalo_planejado_maximo_min: 30, pico_manha: [6, 9], pico_tarde: [15, 18] };
const linha = (codigo, nota, dias = 28) => ({
  codigo,
  nome: `Linha ${codigo}`,
  consorcio: "A",
  km: { pct: 0.9, km_planejada: 1000, km_rodada_limitada: 900, dias, faixas: 100, faixas_abaixo_60: 1 },
  nota: nota === null ? null : { trimestre: "2026T3", nota },
  intervalo: { ida: { registrado_min: 10 + nota * 10, planejado_min: 10, intervalos: 50 }, razao: 1 + nota },
});
// 30 linhas com nota 0,30 a 0,59 (L00 é a pior), mais uma sem dias suficientes e uma sem nota.
const dados = {
  periodos: { intervalo: { inicio: "2026-10-27", fim: "2026-11-23" }, nota: "2026T3" },
  criterios: CRITERIOS,
  linhas: Object.fromEntries(
    [...Array.from({ length: 30 }, (_, i) => linha(`L${String(i).padStart(2, "0")}`, 0.3 + i / 100)), linha("POUCO", 0.1, 3), { ...linha("SEM", 0.5), nota: null, intervalo: null }].map((l) => [l.codigo, l]),
  ),
};

test("ranking do mapa: a linha aberta entre as 10 fica marcada; fora, a posição real à parte; sem amostra, sem posição", () => {
  const dentro = montarRankingQualidade(dados, { linhaAtual: "L03" });
  assert.equal(dentro.itens.length, 10);
  assert.deepEqual(dentro.itens.filter((i) => i.atual).map((i) => i.posicao), [4]);
  assert.equal(dentro.suaLinha, null);

  const fora = montarRankingQualidade(dados, { linhaAtual: "L22" });
  assert.equal(fora.itens.some((i) => i.atual), false);
  assert.equal(fora.suaLinha.posicao, 23, "posição real na mesma ordem");
  assert.equal(fora.suaLinha.foraDoTopo, true);
  assert.equal(fora.suaLinha.notaTexto, "0,52");
  assert.equal(montarRankingQualidade(dados, { lado: "melhores", linhaAtual: "L22" }).itens[7].atual, true, "nas melhores, a L22 é a 8ª");

  assert.deepEqual(montarRankingQualidade(dados, { linhaAtual: "POUCO" }).suaLinha, { codigo: "POUCO", semPosicao: true }, "menos de 14 dias: nunca inventa posição");
  assert.equal(montarRankingQualidade(dados, { linhaAtual: "POUCO", soComDadosSuficientes: false }).itens[0].atual, true);
  assert.deepEqual(montarRankingQualidade(dados, { linhaAtual: "SEM" }).suaLinha, { codigo: "SEM", semPosicao: true });
  assert.equal(montarRankingQualidade(dados, { linhaAtual: "NAO-EXISTE" }).suaLinha, null);
  assert.equal(montarRankingQualidade(dados).suaLinha, null, "sem linha aberta, nada");

  const espera = montarRankingEspera(dados, { linhaAtual: "L05" });
  assert.equal(espera.suaLinha.posicao, 25, "mais espera: a L29 (razão 1,59) é a 1ª e a L05 (1,35) a 25ª");
  assert.equal(espera.suaLinha.codigo, "L05");
  assert.deepEqual(montarRankingEspera(dados, { linhaAtual: "SEM" }).suaLinha, { codigo: "SEM", semPosicao: true });
  assert.equal(suaLinhaNoRanking([{ c: "A" }], "A", 10, (x, i) => ({ posicao: i + 1 }), (x) => x.c), null);
});

test("ranking da landing e /rankings/: a linha fora das listas vai para a metade em que está, com a posição real", () => {
  const ordem = Array.from({ length: 40 }, (_, i) => [i + 1, `C${i + 1}`, `Nome ${i + 1}`, "A", i / 100]);
  const recorte = recortarRanking(ordem, 10);
  assert.equal(suaLinhaNoRecorte(ordem, recorte, "C3"), null, "dentro das 10 melhores: só destaca");
  assert.equal(suaLinhaNoRecorte(ordem, recorte, "C38"), null, "dentro das 10 piores: só destaca");
  assert.deepEqual(suaLinhaNoRecorte(ordem, recorte, "C12"), { lado: "melhores", linha: ordem[11] });
  assert.deepEqual(suaLinhaNoRecorte(ordem, recorte, "C27"), { lado: "piores", linha: ordem[26] });
  assert.deepEqual(suaLinhaNoRecorte(ordem, recorte, "X"), { semPosicao: true });
  assert.equal(suaLinhaNoRecorte(ordem, recorte, null), null);
  // Empate: a posição é a do ranking oficial (o primeiro campo), não o índice.
  const empatada = ordem.map((l, i) => (i >= 20 && i <= 22 ? [21, ...l.slice(1)] : l));
  assert.equal(suaLinhaNoRecorte(empatada, recortarRanking(empatada, 10), "C23").linha[0], 21);

  const lista = ler("../src/components/landing/ListaRanking.astro");
  assert.match(lista, /class="ranking__sua-sep" aria-hidden="true">⋯</);
  assert.match(lista, /<span>sua linha<\/span>/);
  const passos = ler("../src/components/landing/RankingsPassos.astro");
  assert.match(passos, /suaLinhaNoRecorte\(r\.ordem, recorte, linhaAtual\)/);
  assert.match(passos, /não entrou neste ranking: poucos dados/, "sem amostra, o texto de sempre, sem posição");
  const pagina = ler("../src/components/ilhas/RankingsLinhas.jsx");
  assert.match(pagina, /get\('linha'\)/);
  const mapa = ler("../src/components/ilhas/MapaVivo.jsx");
  assert.match(mapa, /setLinhaDoRanking\(linha\)/);
  assert.match(mapa, /linhaAtual=\{linhaDoRanking\}/);
});

// Linha reta de oeste para leste, com paradas nomeadas.
function linhaDeTeste(codigo, { lat = -22.9, lon0 = -43.3, km = 5, ids }) {
  const passo = km / 100 / 0.92 / 5;
  const coords = Array.from({ length: 6 }, (_, k) => [lon0 + k * passo, lat]);
  const enc = (v) => {
    let x = v < 0 ? ~(v << 1) : v << 1;
    let s = "";
    while (x >= 0x20) {
      s += String.fromCharCode((0x20 | (x & 0x1f)) + 63);
      x >>= 5;
    }
    return s + String.fromCharCode(x + 63);
  };
  let [pa, pb] = [0, 0];
  let tracado = "";
  for (const [lon, la] of coords) {
    const [a, b] = [Math.round(la * 1e5), Math.round(lon * 1e5)];
    tracado += enc(a - pa) + enc(b - pb);
    [pa, pb] = [a, b];
  }
  const pontos = ids.map((id, k) => ({ id, nome: `Parada ${id}`, lat, lon: lon0 + (k * (coords[5][0] - lon0)) / (ids.length - 1) }));
  return { codigo, nome: `Linha ${codigo}`, sentidos: [{ id: 0, tracado, pontos: ids }, { id: 1, tracado: "", pontos: [] }], pontos };
}

test("linhas parecidas: pontos, trajeto e terminal em comum; o mínimo de 3 pontos e 20%; no máximo 5, da mais parecida", () => {
  const ids = Array.from({ length: 10 }, (_, k) => `P${k}`);
  const A = linhaDeTeste("A", { ids });
  const B = linhaDeTeste("B", { ids: ids.slice(0, 8).concat(["Q1", "Q2"]) }); // mesmo trajeto e terminal, 8 pontos
  const C = linhaDeTeste("C", { ids: ["P0", "P1", "P2", "Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7"], lat: -22.95 }); // 3 pontos, outro trajeto
  const D = linhaDeTeste("D", { ids: ["P0", "P1", "W1", "W2"], lat: -22.97 }); // só 2 pontos: fica de fora
  const r = calcularParecidas([A, B, C, D].map(resumoDaLinha));
  assert.deepEqual(r.A.map((p) => p[0]), ["B", "C"]);
  assert.deepEqual(r.A[0], ["B", 8, 80, 100, 1]);
  assert.equal(r.A[1][1], 3);
  assert.equal(r.A[1][4], 0, "terminal de C está a mais de 300 m");
  assert.equal(motivoDaParecida(r.A[0]), "Divide 8 pontos (80%) · 100% do trajeto em comum · mesmo terminal");
  assert.equal(motivoDaParecida(["X", 4, 25, 10, 0]), "Divide 4 pontos (25%)");
  assert.equal(r.D, undefined, "D não tem parecida");
  const muitas = Array.from({ length: 8 }, (_, k) => linhaDeTeste(`M${k}`, { ids }));
  assert.equal(calcularParecidas([A, ...muitas].map(resumoDaLinha)).A.length, 5);
  assert.ok(celulasDoTracado([[-43.3, -22.9], [-43.2, -22.9]]).size >= 60, "segmento longo é preenchido");
});

test("esboço do traçado: SVG leve com os dois sentidos, origem e destino do sentido de ida, sem passar de 180 pontos", () => {
  const A = linhaDeTeste("A", { ids: ["P0", "P1", "P2"] });
  A.sentidos[1] = { ...A.sentidos[0], id: 1, pontos: ["P2", "P1", "P0"] };
  const e = esbocoDoTracado(A, { largura: 600, altura: 200, margem: 20 });
  assert.equal(e.caminhos.length, 2);
  assert.match(e.caminhos[0].d, /^M[\d.]+,[\d.]+(L[\d.]+,[\d.]+)+$/);
  assert.equal(e.origem.nome, "Parada P0");
  assert.equal(e.destino.nome, "Parada P2");
  assert.ok(e.origem.x < e.destino.x, "oeste à esquerda");
  for (const p of [e.origem, e.destino]) assert.ok(p.x >= 20 && p.x <= 580 && p.y >= 20 && p.y <= 180);
  assert.equal(esbocoDoTracado({ sentidos: [] }), null);
  assert.equal(rarear(Array.from({ length: 1000 }, (_, i) => i), 180).length, 180);
  assert.deepEqual(rarear([1, 2, 3, 4, 5], 3), [1, 3, 5]);
  // Na página real (dados do build), o SVG de uma linha cabe em poucos KB.
  const arq = new URL("../public/dados/vivo/linhas/232.json", import.meta.url);
  if (existsSync(arq)) {
    const real = esbocoDoTracado(JSON.parse(readFileSync(arq, "utf8")));
    assert.ok(real.caminhos.map((c) => c.d).join("").length < 9000);
  }
  const pagina = ler("../src/pages/linha/[codigo].astro");
  assert.match(pagina, /<EsbocoLinha codigo=\{linha\.codigo\} \/>/);
  assert.match(pagina, /<LinhasParecidas codigo=\{linha\.codigo\}/);
  assert.match(ler("../src/components/landing/EsbocoLinha.astro"), /Abrir no mapa ao vivo/);
  assert.match(ler("../src/components/ilhas/CartaoLinha.jsx"), /fetch\('\/dados\/mapa\/parecidas\.json'\)/);
  assert.match(ler("../../scripts/construir-site.sh"), /node scripts\/gerar-linhas-parecidas\.mjs/);
});

test("busca da landing: escolher a linha mostra as duas ações; ponto e estação levam ao mapa naquele lugar", async () => {
  const fonte = ler("../src/components/ilhas/BuscaLinha.jsx");
  assert.match(fonte, /Ver no mapa ao vivo/);
  assert.match(fonte, /Ver como está a linha/);
  assert.match(fonte, /href=\{`\/mapa\/\?linha=\$\{encodeURIComponent\(escolhida\.valor\)\}`\}/);
  assert.match(ler("../src/components/landing/Pergunta.astro"), /<BuscaLinha\s+client:load\s+acoes/);
  // As funções puras da busca de lugares (o componente importa React; aqui só o texto do módulo é conferido).
  assert.match(fonte, /return `\/mapa\/\?ponto=\$\{encodeURIComponent\(id\)\}&cel=\$\{encodeURIComponent\(cel\)\}`;/);
  assert.match(fonte, /return `\/mapa\/\?estacao=\$\{encodeURIComponent\(valor\.slice\(2\)\)\}`;/);
  assert.equal(lerEstacaoDoEndereco("?estacao=Saens%20Pe%C3%B1a"), "Saens Peña");
  assert.equal(lerEstacaoDoEndereco("?estacao=Central%20do%20Brasil%20(Trem)"), "Central do Brasil (Trem)");
  assert.equal(lerEstacaoDoEndereco("?estacao=%3Cscript%3E"), null);
  assert.equal(lerEstacaoDoEndereco("?estacao=" + "a".repeat(81)), null);
  assert.equal(lerEstacaoDoEndereco(""), null);
});

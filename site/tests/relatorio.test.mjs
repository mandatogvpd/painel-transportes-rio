// Testes dos textos do relatório executivo (lib/relatorio-textos.js). Só dados fictícios: o que se confere é
// que o texto escolhe e escreve os números que recebe, na ordem certa, e que o que não tem dado não aparece.
// Rodar: npm --prefix site run testar
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  achadosDaCidade,
  achadosDaLinha,
  fontesDaCidade,
  fontesDaLinha,
  sentidosDaLinha,
  situacaoDaLinha,
  sumarioDaCidade,
  sumarioDaLinha,
} from "../src/lib/relatorio-textos.js";

const texto = (partes) => partes.map((p) => (typeof p === "string" ? p : p.b)).join("");
const negritos = (partes) => partes.filter((p) => typeof p !== "string").map((p) => p.b);
const PERIODOS = {
  km: { inicio: "2026-10-26", fim: "2026-11-22" },
  ar: { inicio: "2026-10-26", fim: "2026-11-22" },
  intervalo: { inicio: "2026-10-27", fim: "2026-11-23" },
  movimento: { inicio: "2026-11-05", fim: "2026-12-02" },
  nota: "2026T3",
};
const LINHA = {
  codigo: "249",
  nome: "Água Santa - Carioca",
  nota: { trimestre: "2026T3", nota: 0.94 },
  km: { pct: 0.949, km_planejada: 105308, km_rodada_limitada: 99904, faixas: 596, faixas_abaixo_60: 48, dias: 28 },
  ar: { viagens: 7879, com_ar: 7359, ar_com_problema: 167, sem_ar: 0, outros: 353, pct_com_ar: 0.934 },
  intervalo: {
    razao: 0.73,
    ida: { registrado_min: 3.9, planejado_min: 4.9, pct_acima_do_dobro: 0.04, intervalos: 800 },
    volta: { registrado_min: 4.3, planejado_min: 6.4, pct_acima_do_dobro: 0.03, intervalos: 790 },
  },
};
// Pico da tarde (15h às 17h59): mesma estrutura do da manhã, sem posição no ranking.
const TARDE = {
  razao: 1.12,
  ida: { registrado_min: 5.2, planejado_min: 4.6, pct_acima_do_dobro: 0.06, intervalos: 600 },
  volta: { registrado_min: 5.5, planejado_min: 5, pct_acima_do_dobro: 0.05, intervalos: 580 },
};
const COM_TARDE = { ...LINHA, intervalo_tarde: TARDE };
const SO_TARDE = { ...LINHA, intervalo: null, intervalo_tarde: TARDE };
const POSICOES = {
  nota: { posicao: 7, total: 423 },
  km: { posicao: 55, total: 405 },
  ar: { posicao: 147, total: 400 },
  intervalo: { posicao: 9, total: 310 },
};
const FROTA = { veiculosDia: 25.4, viagensDia: 292.3, dias: 28, periodo: { inicio: "2026-10-27", fim: "2026-11-23" } };
const SEM_NADA = { codigo: "SV1", nome: null, nota: null, km: null, ar: null, intervalo: null };
const SEM_POSICOES = { nota: null, km: null, ar: null, intervalo: null };

test("sumário da linha: quem é, o que os números dizem e as posições, com os números em negrito", () => {
  const s = sumarioDaLinha({ linha: LINHA, posicoes: POSICOES, frota: FROTA });
  const t = texto(s);
  assert.match(t, /^A linha 249 \(Água Santa - Carioca\) tem nota 0,94 da Prefeitura, 7º lugar entre 423 linhas com nota\./);
  assert.match(
    t,
    /Rodou 94,9% do trajeto previsto, 93,4% das viagens foram em ônibus com ar-condicionado funcionando e o tempo entre ônibus, de manhã, ficou 27% abaixo do programado\./,
  );
  assert.match(t, /Em média, 25 ônibus diferentes fizeram viagens na linha por dia\.$/);
  assert.deepEqual(negritos(s), ["0,94", "7º lugar", "94,9%", "93,4%", "27% abaixo do programado", "25 ônibus"]);
});

test("sumário da linha: o tempo entre ônibus de manhã, à tarde ou nos dois, sempre dito pelo período", () => {
  const dois = sumarioDaLinha({ linha: COM_TARDE, posicoes: POSICOES, frota: null });
  assert.match(
    texto(dois),
    /e o tempo entre ônibus ficou 27% abaixo do programado de manhã e 12% acima do programado à tarde\.$/,
  );
  assert.deepEqual(negritos(dois).slice(-2), ["27% abaixo do programado", "12% acima do programado"]);
  const soTarde = texto(sumarioDaLinha({ linha: SO_TARDE, posicoes: POSICOES, frota: null }));
  assert.match(soTarde, /e o tempo entre ônibus, à tarde, ficou 12% acima do programado\.$/);
  assert.ok(!/de manhã/.test(soTarde));
});

test("sumário da linha: sem nota, sem indicador ou sem tudo, nada é inventado", () => {
  const semNota = texto(sumarioDaLinha({ linha: { ...LINHA, nota: null }, posicoes: SEM_POSICOES, frota: null }));
  assert.match(semNota, /^A linha 249 \(Água Santa - Carioca\) rodou 94,9% do trajeto previsto, /);
  assert.ok(!/nota/.test(semNota));
  const soFrota = texto(sumarioDaLinha({ linha: SEM_NADA, posicoes: SEM_POSICOES, frota: FROTA }));
  assert.equal(soFrota, "A linha SV1 ainda não tem indicadores publicados. Em média, 25 ônibus diferentes fizeram viagens na linha por dia.");
  const nada = texto(sumarioDaLinha({ linha: SEM_NADA, posicoes: SEM_POSICOES, frota: null }));
  assert.equal(nada, "Esta linha ainda não tem indicadores publicados nos dados abertos.");
});

test("pontos do sumário: um por indicador com dado, na ordem, com a posição quando há", () => {
  const a = achadosDaLinha({ linha: LINHA, posicoes: POSICOES, frota: FROTA });
  assert.deepEqual(a.map((x) => x.lead), ["Tempo entre ônibus.", "Trajeto rodado.", "Ar-condicionado.", "Nota da Prefeitura.", "Ônibus por dia."]);
  const t = a.map((x) => texto(x.partes));
  assert.match(t[0], /ficou 27% abaixo do programado \(9º de 310 linhas\)\. Demorou mais que o dobro do programado em 4% das vezes na ida e 3% na volta\./);
  assert.match(t[1], /Foram previstos 105\.308 km e rodados 99\.904 km, 94,9% do previsto \(55º de 405 linhas\)\. Em cerca de 1 de cada 12 períodos do dia \(48 de 596\), a linha rodou menos de 60% do previsto: nessas horas, passaram bem menos ônibus\.$/);
  assert.match(t[2], /^93,4% das viagens em ônibus com ar funcionando \(147º de 400 linhas\); 2,1% com ar quebrado ou multado e 0,0% sem ar\.$/);
  assert.match(t[3], /^Nota 0,94 de 1 no 3º trimestre de 2026, 7º lugar entre 423 linhas com nota\.$/);
  assert.match(t[4], /25 ônibus diferentes .* cerca de 292 viagens diárias\. Não é a frota cadastrada/);
  // sem posições e sem frota: os pontos continuam, só que sem "(Nº de N linhas)" e sem o último
  const sem = achadosDaLinha({ linha: LINHA, posicoes: SEM_POSICOES, frota: null });
  assert.equal(sem.length, 4);
  assert.ok(sem.every((x) => !/linhas\)/.test(texto(x.partes))));
  assert.deepEqual(achadosDaLinha({ linha: SEM_NADA, posicoes: SEM_POSICOES, frota: null }), []);
});

test("pontos do sumário: a tarde entra no mesmo ponto do tempo entre ônibus, sem posição no ranking", () => {
  const dois = achadosDaLinha({ linha: COM_TARDE, posicoes: POSICOES, frota: FROTA });
  assert.deepEqual(dois.map((x) => x.lead), ["Tempo entre ônibus.", "Trajeto rodado.", "Ar-condicionado.", "Nota da Prefeitura.", "Ônibus por dia."]);
  assert.equal(
    texto(dois[0].partes),
    "De manhã, nos dias úteis, o tempo entre um ônibus e o seguinte ficou 27% abaixo do programado (9º de 310 linhas). " +
      "Demorou mais que o dobro do programado em 4% das vezes na ida e 3% na volta. " +
      "À tarde, ficou 12% acima do programado e demorou mais que o dobro em 6% das vezes na ida e 5% na volta.",
  );
  // Só a tarde (linha sem a amostra da manhã): conta a história inteira, sem posição.
  const soTarde = achadosDaLinha({ linha: SO_TARDE, posicoes: SEM_POSICOES, frota: null });
  assert.equal(
    texto(soTarde[0].partes),
    "À tarde, nos dias úteis, o tempo entre um ônibus e o seguinte ficou 12% acima do programado. " +
      "Demorou mais que o dobro do programado em 6% das vezes na ida e 5% na volta.",
  );
});

test("sentidos do intervalo: só os que têm dado, na ordem ida, volta, circular", () => {
  assert.deepEqual(sentidosDaLinha(LINHA).map((s) => s.rotulo), ["ida", "volta"]);
  // O pico da tarde é pedido à parte; a manhã segue sendo o padrão.
  assert.deepEqual(sentidosDaLinha(COM_TARDE, "tarde").map((s) => [s.rotulo, s.registrado_min]), [["ida", 5.2], ["volta", 5.5]]);
  assert.deepEqual(sentidosDaLinha(COM_TARDE).map((s) => s.registrado_min), [3.9, 4.3]);
  assert.deepEqual(sentidosDaLinha(LINHA, "tarde"), []);
  assert.deepEqual(sentidosDaLinha(SO_TARDE), []);
  const circular = { intervalo: { razao: 1, circular: { registrado_min: 10, planejado_min: 10, pct_acima_do_dobro: 0, intervalos: 90 } } };
  assert.deepEqual(sentidosDaLinha(circular).map((s) => s.chave), ["circular"]);
  assert.deepEqual(sentidosDaLinha(SEM_NADA), []);
});

test("situação: destaques positivos e pontos de atenção no singular e no plural", () => {
  assert.equal(situacaoDaLinha({ positivos: ["a", "b"], atencao: [] }), "2 destaques positivos");
  assert.equal(situacaoDaLinha({ positivos: ["a"], atencao: ["b"] }), "1 destaque positivo e 1 ponto de atenção");
  assert.equal(situacaoDaLinha({ positivos: [], atencao: ["a", "b", "c"] }), "3 pontos de atenção");
  assert.equal(situacaoDaLinha({ positivos: [], atencao: [] }), "Sem destaques nos rankings");
});

test("fontes da linha: uma linha por indicador com dado, com o período de cada um", () => {
  const f = fontesDaLinha({ linha: LINHA, periodos: PERIODOS, frota: FROTA });
  assert.deepEqual(f.map((x) => x[0]), ["Nota da Prefeitura", "Trajeto rodado", "Tempo entre ônibus", "Ar-condicionado", "Ônibus por dia"]);
  assert.equal(f[0][1], "3º trimestre de 2026");
  assert.match(f[1][1], /26\/10 a 22\/11\/2026/);
  assert.match(f[2][1], /27\/10 a 23\/11\/2026/);
  assert.ok(f.every((x) => x.length === 3 && x.every((c) => typeof c === "string" && c.length > 0)));
  assert.deepEqual(fontesDaLinha({ linha: SEM_NADA, periodos: PERIODOS, frota: null }), []);
  // Só a tarde também conta como tempo entre ônibus.
  const soTarde = fontesDaLinha({ linha: SO_TARDE, periodos: PERIODOS, frota: null }).map((x) => x[0]);
  assert.ok(soTarde.includes("Tempo entre ônibus"));
});

const CIDADE = {
  total_de_linhas: 433,
  km_pct: 0.9,
  ar_pct_com_ar: 0.913,
  nota_media_ponderada_km: 0.83,
  intervalo_pico: { pct_acima_do_dobro: 0.09, acima_do_dobro: 10996, intervalos: 122723 },
  km_faixas: { pct_abaixo_60: 0.091, abaixo_60: 14764, faixas: 162072 },
  ar_viagens: { viagens: 924083, ar_com_problema: 32581 },
  embarques_por_dia_onibus: { dia_util: 2300000, sabado: 1200000, domingo: 897000 },
  periodos: PERIODOS,
};
const FORMATO = {
  inteiro: (v) => new Intl.NumberFormat("pt-BR").format(v),
  compacto: (v) => (v >= 1e6 ? `${(v / 1e6).toFixed(1).replace(".", ",")} mi` : `${Math.round(v / 1e3)} mil`),
};

test("relatório da cidade: sumário, pontos e fontes só com o que tem dado", () => {
  const s = texto(sumarioDaCidade(CIDADE));
  assert.match(s, /^Os ônibus rodaram 90,0% do trajeto previsto, 91,3% das viagens foram em ônibus com ar-condicionado funcionando e no pico da manhã, 9,0% dos intervalos passaram do dobro do programado\./);
  assert.match(s, /A nota média da Prefeitura é 0,83 de 1, com mais peso para as linhas que mais rodam\.$/);

  const a = achadosDaCidade(CIDADE, FORMATO);
  assert.deepEqual(a.map((x) => x.lead), ["Trajeto rodado.", "Ar-condicionado.", "Tempo entre ônibus.", "Embarques.", "Nota da Prefeitura."]);
  assert.match(texto(a[0].partes), /9,1% das horas de serviço tiveram menos de 60% do previsto \(14\.764 de 162\.072 períodos do dia, /);
  assert.match(texto(a[3].partes), /Cerca de 2,3 mi num dia útil, 1,2 mi num sábado e 897 mil num domingo/);

  const f = fontesDaCidade(CIDADE);
  assert.deepEqual(f.map((x) => x[0]), ["Nota da Prefeitura", "Trajeto rodado", "Tempo entre ônibus", "Ar-condicionado", "Embarques em ônibus"]);

  const vazia = { total_de_linhas: 0, periodos: PERIODOS };
  assert.deepEqual(sumarioDaCidade(vazia), ["Os indicadores da cidade ainda não foram publicados."]);
  assert.deepEqual(achadosDaCidade(vazia, FORMATO), []);
  assert.deepEqual(fontesDaCidade(vazia), []);
});

test("nenhum texto do relatório sai com undefined, NaN ou null, mesmo com dados faltando", () => {
  const casos = [
    sumarioDaLinha({ linha: LINHA, posicoes: POSICOES, frota: FROTA }),
    sumarioDaLinha({ linha: { ...LINHA, ar: null, intervalo: null }, posicoes: SEM_POSICOES, frota: null }),
    sumarioDaLinha({ linha: COM_TARDE, posicoes: POSICOES, frota: FROTA }),
    sumarioDaLinha({ linha: SO_TARDE, posicoes: SEM_POSICOES, frota: null }),
    ...achadosDaLinha({ linha: { ...LINHA, km: null }, posicoes: POSICOES, frota: FROTA }).map((x) => x.partes),
    ...achadosDaLinha({ linha: COM_TARDE, posicoes: POSICOES, frota: FROTA }).map((x) => x.partes),
    ...achadosDaLinha({ linha: SO_TARDE, posicoes: SEM_POSICOES, frota: null }).map((x) => x.partes),
    sumarioDaCidade({ ...CIDADE, intervalo_pico: null, km_pct: null }),
    ...achadosDaCidade({ ...CIDADE, embarques_por_dia_onibus: { dia_util: 10 } }, FORMATO).map((x) => x.partes),
  ];
  for (const partes of casos) assert.ok(!/undefined|NaN|null/.test(texto(partes)), texto(partes));
});

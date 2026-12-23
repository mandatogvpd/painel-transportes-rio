// Previsto × real e ônibus previstos (Rodada A, 18/12/2026): intervalo do quadro oficial, duração do GTFS, ônibus previstos ao longo do
// traçado e nada inventado sem quadro. Rodar: npm --prefix site run testar
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { COR_DO_PREVISTO, MAXIMO_DE_PREVISTOS, ROTULO_PREVISTO, duracaoAgora, fracoesPrevistas, minutoExato, previstoAgora, previstosGeoJson, textoIntervalo } from "../src/lib/mapa-previsto.js";
import { FUNDO_DO_MAPA } from "../src/lib/mapa-tracado.js";
import { contraste } from "../src/lib/mapa-pilula.js";
import { prepararTracado } from "../src/lib/mapa-pontos.js";
import { pontoNoTracado } from "../src/lib/mapa-movimento.js";

const ler = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const rio = (iso) => Date.parse(`${iso}-03:00`); // 18/12/2026 é sexta (dia útil); 19/12 sábado
const linha = {
  sentidos: [{ id: 0 }, { id: 1 }],
  cartao: {
    planejado: {
      dia_util: { ida: [["06:00", "08:59", 60], ["22:00", "00:59", 6]], volta: [["06:00", "08:59", 30]] },
      sabado: { ida: [["09:00", "11:59", 15]] },
    },
  },
  // [sentido, início, fim, intervalo_s, duração_min]
  previsto: {
    u: [[0, 360, 480, 120, 58], [0, 360, 420, 600, 40], [0, 480, 540, 240, 68], [1, 360, 540, 180, 45], [0, 1320, 1500, 1800, 46]],
    s: [[0, 540, 720, 720, 53]],
  },
};

test("intervalo vem do quadro oficial; duração do GTFS; previstos = duração ÷ intervalo", () => {
  const t = rio("2026-12-18T06:30:00");
  const p = previstoAgora(linha, 0, t);
  assert.equal(p.fonte, "quadro");
  assert.equal(p.intervaloMin, 3); // 180 min ÷ 60 saídas
  assert.equal(p.partidas, 60);
  assert.deepEqual(p.faixa, { inicio: "06:00", fim: "08:59", minIni: 360, minFim: 540 });
  // Duas variantes agora (58 min a cada 2 min e 40 min a cada 10 min): média pesada pela frequência = (58/120 + 40/600) / (1/120 + 1/600) = 55.
  assert.equal(duracaoAgora(linha.previsto, 0, t), 55);
  assert.equal(p.duracaoMin, 55);
  assert.equal(p.previstos, Math.round(55 / 3));
  assert.equal(textoIntervalo(p.intervaloMin), "a cada 3 minutos");
  assert.equal(previstoAgora(linha, 1, t).intervaloMin, 6);
});

test("sem quadro para o horário (madrugada, fim de semana sem faixa): null, nada inventado", () => {
  assert.equal(previstoAgora(linha, 0, rio("2026-12-18T03:00:00")), null);
  assert.equal(previstoAgora(linha, 1, rio("2026-12-19T10:00:00")), null, "sábado sem volta no quadro");
  assert.equal(previstoAgora(null, 0, rio("2026-12-18T07:00:00")), null);
  assert.equal(previstoAgora(linha, null, rio("2026-12-18T07:00:00")), null);
  // Quadro com faixa mas GTFS sem duração: mostra o intervalo e não estima previstos.
  const semGtfs = previstoAgora({ ...linha, previsto: null }, 0, rio("2026-12-18T07:30:00"));
  assert.equal(semGtfs.intervaloMin, 3);
  assert.equal(semGtfs.previstos, null);
  assert.deepEqual(fracoesPrevistas(semGtfs, rio("2026-12-18T07:30:00")), []);
});

test("faixa que passa da meia-noite e linha sem quadro oficial (cai no intervalo do GTFS)", () => {
  const t = rio("2026-12-19T00:30:00"); // sábado 00:30: faixa de sexta 22:00 às 00:59 do quadro não vale (o quadro é do dia); GTFS de sexta vai até 25:00
  const semQuadro = { ...linha, cartao: null };
  const p = previstoAgora(semQuadro, 0, t);
  assert.equal(p.fonte, "gtfs");
  assert.equal(p.intervaloMin, 30);
  assert.equal(p.duracaoMin, 46);
  const q = previstoAgora(linha, 0, rio("2026-12-18T23:30:00"));
  assert.equal(q.intervaloMin, 30); // 180 min ÷ 6
  assert.equal(q.faixa.minFim, 1500);
});

test("ônibus previstos: espaçados pelo intervalo, do mais novo ao mais antigo, e avançam com o relógio", () => {
  const t = rio("2026-12-18T06:30:00");
  const p = previstoAgora(linha, 0, t);
  const f = fracoesPrevistas(p, t);
  assert.ok(f.length >= Math.floor(55 / 3) && f.length <= Math.ceil(55 / 3));
  for (let i = 1; i < f.length; i++) assert.ok(Math.abs(f[i] - f[i - 1] - 3 / 55) < 1e-9);
  assert.ok(f.every((x) => x >= 0 && x < 1));
  const depois = fracoesPrevistas(p, t + 30_000);
  assert.ok(Math.abs(depois[1] - f[1] - 0.5 / 55) < 1e-9, "meio minuto depois, meio minuto mais à frente");
  assert.ok(fracoesPrevistas({ ...p, intervaloMin: 0.01 }, t).length <= MAXIMO_DE_PREVISTOS);
  assert.equal(minutoExato(rio("2026-12-18T07:30:30")), 450.5);
});

test("GeoJSON dos previstos fica sobre o traçado", () => {
  const tracado = prepararTracado([[-43.2, -22.9], [-43.19, -22.9], [-43.18, -22.91]]);
  const t = rio("2026-12-18T07:30:00");
  const g = previstosGeoJson(previstoAgora(linha, 0, t), tracado, t, pontoNoTracado);
  assert.ok(g.features.length > 10);
  for (const ft of g.features) {
    const [lon, lat] = ft.geometry.coordinates;
    assert.ok(lon >= -43.2 && lon <= -43.18 && lat >= -22.91 && lat <= -22.9);
  }
  assert.deepEqual(previstosGeoJson(null, tracado, t, pontoNoTracado).features, []);
});

test("visual dos previstos: anel e rótulo com contraste AA nos dois temas; rótulo de estimativa no cartão", () => {
  for (const tema of ["claro", "escuro"]) {
    const c = COR_DO_PREVISTO[tema];
    assert.ok(contraste(c.anel, FUNDO_DO_MAPA[tema]) >= 3, `${tema}: anel x fundo`);
    assert.ok(contraste(c.anel, c.halo) >= 3, `${tema}: anel x halo`);
    assert.ok(contraste(c.texto, c.halo) >= 4.5, `${tema}: rótulo x halo`);
  }
  assert.equal(ROTULO_PREVISTO, "Posição prevista · estimativa pelo quadro oficial da Prefeitura");
  const cartao = ler("../src/components/ilhas/CartaoLinha.jsx");
  assert.match(cartao, /Mostrar onde deveriam estar no mapa \(estimativa\)/);
  assert.match(cartao, /Sem quadro agora/);
  assert.match(cartao, /disabled=\{!previsto\?\.previstos\}/);
  assert.match(cartao, /<dt>No GPS agora<\/dt>/);
  assert.match(cartao, /Duração do trajeto: <span className=\"mvl-ritmo__hora\">~\{numero\(previsto\.duracaoMin\)\} min/, "embaixo do previsto vai o tempo de viagem");
  assert.doesNotMatch(cartao, /Sem medição nesta hora/, "nada de quadro vazio de \"sem medição\" no placar (ajuste de 19/12/2026)");
  const mapa = ler("../src/components/ilhas/MapaVivo.jsx");
  assert.match(mapa, /useState\(false\);\n|const \[previstosLigados, setPrevistosLigados\] = useState\(false\)/);
  assert.match(mapa, /semMovimento\(\) \? 30_000 : 1000/);
  assert.match(mapa, /if \(document\.hidden\) return;/);
  const estilo = ler("../src/components/ilhas/mapa-estilo.js");
  const ordem = ["trac-setas", "v-prev", "frente-contorno"].map((id) => estilo.indexOf(`id: '${id}'`));
  assert.deepEqual([...ordem].sort((a, b) => a - b), ordem, "previstos por cima do traçado e por baixo dos ônibus reais");
});

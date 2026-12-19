// Rodada C (19/12/2026), C2: comboio ao vivo, faixa 9h–12h no "Como costuma ser", subsídio × desempenho e gancho da lotação.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { prepararTracado } from '../src/lib/mapa-pontos.js';
import { detectarComboio, textoComboio, comboioDaLinha, COMBOIO_DISTANCIA_M } from '../src/lib/mapa-comboio.js';
import { comoCostumaSer } from '../src/lib/mapa-linha.js';
import { lotacaoLigada, nivelDaLotacao, lotadosNaUltimaHora, lotacaoTipica, textoLotacao, EXIBIR_LOTACAO } from '../src/lib/mapa-lotacao.js';

const ler = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

// Traçado reto de oeste para leste, ~10,3 km na latitude do Rio.
const coords = [];
for (let i = 0; i <= 100; i++) coords.push([-43.3 + i * 0.001, -22.9]);
const tracado = prepararTracado(coords);
const metrosPorGrau = tracado.total / 0.1;
const onibusEm = (metros, ordem, idade = 30) => ({ lat: -22.9, lon: -43.3 + metros / metrosPorGrau, idade, ordem });
const previsto = { intervaloMin: 10, duracaoMin: 60 };

test('detectarComboio: dois ônibus colados no meio do trajeto formam um grupo', () => {
  const c = detectarComboio({ sentido: { tracado }, veiculos: [onibusEm(3000, 'A'), onibusEm(3200, 'B'), onibusEm(7000, 'C')], previsto });
  assert.ok(c);
  assert.equal(c.onibus, 2);
  assert.deepEqual(c.grupos[0].ordens, ['A', 'B']);
  assert.ok(c.limiteM <= COMBOIO_DISTANCIA_M);
  assert.equal(textoComboio(c), 'Possível comboio: 2 ônibus juntos neste sentido');
});

test('detectarComboio: espaçados, nas pontas, com sinal velho ou intervalo curto não é comboio', () => {
  assert.equal(detectarComboio({ sentido: { tracado }, veiculos: [onibusEm(2000, 'A'), onibusEm(5000, 'B')], previsto }), null);
  assert.equal(detectarComboio({ sentido: { tracado }, veiculos: [onibusEm(100, 'A'), onibusEm(200, 'B')], previsto }), null, 'terminal');
  assert.equal(detectarComboio({ sentido: { tracado }, veiculos: [onibusEm(3000, 'A'), onibusEm(3100, 'B', 600)], previsto }), null, 'sinal velho');
  assert.equal(detectarComboio({ sentido: { tracado }, veiculos: [onibusEm(3000, 'A'), onibusEm(3100, 'B')], previsto: { intervaloMin: 3, duracaoMin: 60 } }), null);
  assert.equal(detectarComboio({ sentido: { tracado }, veiculos: [onibusEm(3000, 'A'), onibusEm(3100, 'B')], previsto: null }), null);
  assert.equal(textoComboio(null), '');
});

test('detectarComboio: corrente de três e dois grupos', () => {
  const c = detectarComboio({
    sentido: { tracado },
    veiculos: [onibusEm(2000, 'A'), onibusEm(2250, 'B'), onibusEm(2500, 'C'), onibusEm(6000, 'D'), onibusEm(6100, 'E')],
    previsto,
  });
  assert.equal(c.onibus, 5);
  assert.equal(c.grupos.length, 2);
  assert.match(textoComboio(c), /5 ônibus juntos neste sentido, em 2 grupos/);
});

test('comboioDaLinha (Radar): escolhe o sentido com ônibus juntos', () => {
  const v = (s, m, o) => { const b = onibusEm(m, o); return [0, s, b.lat, b.lon, 0, b.idade, o]; };
  const vivo = { linhas: ['474'], v: [v(0, 2000, 'A'), v(0, 6000, 'B'), v(1, 4000, 'C'), v(1, 4150, 'D')] };
  const c = comboioDaLinha({ vivo, linha: '474', tracados: [tracado, tracado], previstoDe: () => previsto });
  assert.equal(c.sentido, 1);
  assert.equal(c.onibus, 2);
  assert.equal(comboioDaLinha({ vivo, linha: '999', tracados: [tracado, tracado], previstoDe: () => previsto }), null);
  // Sem 2 ônibus com sinal no sentido, nem calcula o previsto (o Radar chama isto a cada segundo para muitas linhas).
  let chamadas = 0;
  const sozinho = { linhas: ['474'], v: [v(0, 2000, 'A'), v(1, 4000, 'C')] };
  assert.equal(comboioDaLinha({ vivo: sozinho, linha: '474', tracados: [tracado, tracado], previstoDe: () => (chamadas += 1, previsto) }), null);
  assert.equal(chamadas, 0);
});

test('comoCostumaSer: pós-pico 9h–12h só em dia útil', () => {
  const cartao = {
    intervalo: { ida: { registrado_min: 12.4, planejado_min: 10 } },
    intervalo_pos_pico: { ida: { registrado_min: 18.6, planejado_min: 15 }, volta: { registrado_min: 20, planejado_min: 15 } },
  };
  const util = comoCostumaSer(cartao, 'dia_util');
  assert.deepEqual(util.esperaPosPico, [{ sentido: 'ida', praticaMin: 19, previstoMin: 15 }, { sentido: 'volta', praticaMin: 20, previstoMin: 15 }]);
  assert.equal(comoCostumaSer(cartao, 'sabado').esperaPosPico, null);
  assert.equal(comoCostumaSer({ intervalo: cartao.intervalo }, 'dia_util').esperaPosPico, null);
});

test('lotação: flag desligada por padrão e só liga com "1"', () => {
  assert.equal(EXIBIR_LOTACAO, false);
  for (const v of [undefined, '', '0', 'false', 'sim']) assert.equal(lotacaoLigada(v), false, String(v));
  assert.equal(lotacaoLigada('1'), true);
  assert.equal(lotacaoLigada(' TRUE '), true);
});

test('lotação: níveis, relatos "Lotado" da última hora e rótulo de estimativa', () => {
  assert.equal(nivelDaLotacao(0.3), 'Baixa');
  assert.equal(nivelDaLotacao(0.5), 'Média');
  assert.equal(nivelDaLotacao(1.0), 'Média');
  assert.equal(nivelDaLotacao(1.2), 'Alta');
  assert.equal(nivelDaLotacao(null), null);
  assert.equal(lotadosNaUltimaHora({ porTipo: { lotado: 3, atrasado: 1 } }), 3);
  assert.equal(lotadosNaUltimaHora(null), 0);
  const tipica = lotacaoTipica({ horas: { 7: 1.4 } }, 7);
  assert.deepEqual(tipica, { hora: 7, indice: 1.4, nivel: 'Alta' });
  assert.equal(lotacaoTipica({ horas: {} }, 7), null);
  const t = textoLotacao({ tipica, lotados: 1 });
  assert.match(t, /lotação alta às 7h/);
  assert.match(t, /1 relato de "Lotado" na última hora/);
  assert.match(t, /\(estimativa experimental\)$/);
  assert.equal(textoLotacao({ tipica: null, lotados: 0 }), '');
});

test('lotação: CartaoLinha só baixa o componente com a flag; workflow repassa a variável', () => {
  const cartao = ler('../src/components/ilhas/CartaoLinha.jsx');
  assert.match(cartao, /EXIBIR_LOTACAO \? lazy\(\(\) => import\('\.\/LotacaoLinha\.jsx'\)\) : null/);
  assert.doesNotMatch(cartao, /^import LotacaoLinha/m);
  assert.match(ler('../../.github/workflows/publicar.yml'), /PUBLIC_EXIBIR_LOTACAO: \$\{\{ vars\.PUBLIC_EXIBIR_LOTACAO \}\}/);
  const estudo = ler('../../docs/ESTUDO-LOTACAO.md');
  assert.match(estudo, /estimativa experimental/);
  assert.match(estudo, /PUBLIC_EXIBIR_LOTACAO=0/);
});

test('comboio ao vivo no cartão e no Radar; critério documentado', () => {
  assert.match(ler('../src/components/ilhas/CartaoLinha.jsx'), /detectarComboio\(/);
  assert.match(ler('../src/lib/mapa-radar.js'), /comboioDaLinha\(/);
  // Fora da abertura do mapa: o Radar baixa o detector só quando liga, e o mapa-radar não o importa direto.
  assert.match(ler('../src/components/ilhas/useRadar.js'), /import\('\.\.\/\.\.\/lib\/mapa-comboio\.js'\)/);
  assert.doesNotMatch(ler('../src/lib/mapa-radar.js'), /from "\.\/mapa-comboio\.js"/);
  assert.match(ler('../src/components/ilhas/RadarMapa.jsx'), /Possível comboio/);
  const metodo = ler('../../docs/METODOLOGIA-MAPA.md');
  assert.match(metodo, /## Comboio/);
  assert.match(metodo, /400 m/);
});

test('subsídio × desempenho e 9h–12h nas páginas', () => {
  const pagina = ler('../src/pages/linha/[codigo].astro');
  assert.match(pagina, /<SubsidioLinha /);
  const bloco = ler('../src/components/landing/SubsidioLinha.astro');
  assert.match(bloco, /dados até/i);
  assert.match(bloco, /fonte/i);
  assert.match(ler('../src/components/ilhas/IntervaloLinha.jsx'), /9h às 12h/);
  assert.match(ler('../src/pages/qualidade.astro'), /pós-pico/);
  assert.match(ler('../src/pages/subsidio.astro'), /lerSubsidioDesempenho/);
});

// ---- polimento da Rodada C: o aviso de comboio no formato dos "Avisos da linha" ----
import { avisoDeComboio } from "../src/lib/mapa-comboio.js";
test("aviso de comboio: título curto, frase de passageiro e método em letra menor", () => {
  assert.equal(avisoDeComboio(null), null);
  const a = avisoDeComboio({ onibus: 3, grupos: [1], limiteM: 400, intervaloMin: 12 }, (m) => `a cada ${m} minutos`);
  assert.equal(a.titulo, "Possível comboio");
  assert.equal(a.linha, "3 ônibus juntos neste sentido: depois deles, a espera costuma ser maior");
  assert.match(a.detalhe, /^A menos de 400 m um do outro pelo traçado oficial · programado agora: um ônibus a cada 12 minutos · não indica a causa$/);
});

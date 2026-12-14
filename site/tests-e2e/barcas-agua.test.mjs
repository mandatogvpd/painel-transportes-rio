// Conferência no Chrome de que cada rota de barcas fica SÓ na água do mapa-base (OpenFreeMap).
// Método: lê as rotas de /dados/vivo/trilhos.json, amostra um ponto a cada 50 m e, com o mapa em zoom 13 sobre cada trecho,
// pergunta (queryRenderedFeatures) se o ponto cai dentro de um polígono da camada `water` e fora de qualquer camada de terra
// (prédio, parque, uso do solo, píer). As 3 primeiras e as 3 últimas amostras de cada rota (o cais, nas estações) ficam de fora.
// Uso: BASE_URL=http://127.0.0.1:4402 API_URL=http://127.0.0.1:8788 node --test tests-e2e/barcas-agua.test.mjs
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { abrirNavegador, redirecionarApi, BASE } from './ajudas.mjs';

const ZOOM = 13;
const PASSO_M = 50;
let navegador;
let pagina;

before(async () => {
  navegador = await abrirNavegador();
  const ctx = await navegador.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
  pagina = await ctx.newPage();
  await redirecionarApi(pagina);
  await pagina.goto(`${BASE}/mapa/`, { waitUntil: 'domcontentloaded' });
  await pagina.waitForFunction(() => {
    const m = document.querySelector('.mv__mapa')?.__mapa;
    return m?.getSource?.('tril') && m.isStyleLoaded();
  }, null, { timeout: 90_000 });
});
after(async () => {
  await navegador?.close();
});

test('as 4 rotas de barcas ficam só na água (todas as amostras de 50 m, fora o cais das pontas)', { timeout: 230_000 }, async () => {
  const trilhos = await pagina.evaluate(async () => (await fetch('/dados/vivo/trilhos.json')).json());
  const rotas = trilhos.linhas.features.filter((f) => f.properties.modo === 'barcas');
  assert.equal(rotas.length, 4, 'esperava 4 rotas de barcas no trilhos.json');
  const relatorio = await pagina.evaluate(async ({ rotas, ZOOM, PASSO_M }) => {
    const m = document.querySelector('.mv__mapa').__mapa;
    const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
    const doEstilo = m.getStyle().layers.filter((l) => l.source === 'openmaptiles' && l.type === 'fill').map((l) => l.id);
    const agua = doEstilo.filter((id) => /^water/.test(id));
    const terra = doEstilo.filter((id) => !/^water/.test(id));
    const KX = 102610;
    const KY = 110950;
    const amostrar = (cs) => {
      const saida = [cs[0]];
      let falta = PASSO_M;
      for (let i = 0; i < cs.length - 1; i++) {
        const [a, b] = [cs[i], cs[i + 1]];
        const d = Math.hypot((b[0] - a[0]) * KX, (b[1] - a[1]) * KY);
        let pos = 0;
        while (d - pos >= falta) {
          pos += falta;
          falta = PASSO_M;
          saida.push([a[0] + ((b[0] - a[0]) * pos) / d, a[1] + ((b[1] - a[1]) * pos) / d]);
        }
        falta -= d - pos;
      }
      saida.push(cs.at(-1));
      return saida;
    };
    const resultado = {};
    for (const rota of rotas) {
      const pts = amostrar(rota.geometry.coordinates).map((p, i, a) => ({ p, cais: i < 3 || i >= a.length - 3, feito: false, ok: false }));
      for (let janela = 0; janela < 40 && pts.some((x) => !x.feito); janela++) {
        const alvo = pts.find((x) => !x.feito);
        for (let tentativa = 0; tentativa < 4; tentativa++) {
          m.jumpTo({ center: alvo.p, zoom: ZOOM, bearing: 0, pitch: 0 });
          await Promise.race([new Promise((r) => m.once('idle', r)), esperar(1500)]);
          for (let k = 0; k < 30 && !m.isSourceLoaded('openmaptiles'); k++) await esperar(200);
          await esperar(400);
          if (m.isSourceLoaded('openmaptiles') && m.queryRenderedFeatures({ layers: ['water'] }).length > 0) break;
        }
        const caixa = m.getContainer().getBoundingClientRect();
        for (const x of pts) {
          if (x.feito) continue;
          const px = m.project(x.p);
          if (px.x < 70 || px.y < 70 || px.x > caixa.width - 70 || px.y > caixa.height - 70) continue;
          x.ok = m.queryRenderedFeatures([px.x, px.y], { layers: agua }).length > 0 && m.queryRenderedFeatures([px.x, px.y], { layers: terra }).length === 0;
          x.feito = true;
        }
      }
      const meio = pts.filter((x) => !x.cais);
      resultado[rota.properties.linha] = {
        amostras: pts.length,
        semMedir: pts.filter((x) => !x.feito).length,
        falhas: meio.filter((x) => !x.ok).map((x) => x.p.map((v) => +v.toFixed(5))),
        pontasNaAgua: pts.filter((x) => x.cais && x.ok).length,
      };
    }
    return resultado;
  }, { rotas, ZOOM, PASSO_M });
  for (const [linha, r] of Object.entries(relatorio)) {
    assert.equal(r.semMedir, 0, `${linha}: ${r.semMedir} amostras sem medir`);
    assert.deepEqual(r.falhas, [], `${linha}: pontos fora da água: ${JSON.stringify(r.falhas.slice(0, 5))}`);
  }
});

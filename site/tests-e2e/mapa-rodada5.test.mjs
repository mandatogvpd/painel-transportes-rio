// Testes de navegador da rodada de 11/12/2026 (5): radar nativo preso às coordenadas, gaveta do celular por cima dos marcadores,
// sem botão de CSV nem "Painel de ponto (tela cheia)", texto branco nos agrupamentos do modo escuro e barras do topo unificadas.
// Rodar:  npm run e2e   (BASE_URL padrão http://127.0.0.1:8788 = wrangler pages dev site/dist)
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { BASE, abrirMapa, abrirNavegador, controlarVivo, linhasParaRadar } from './ajudas.mjs';

let navegador;
before(async () => {
  navegador = await abrirNavegador();
});
after(async () => {
  await navegador?.close();
});

const painel = (pagina) => pagina.getByRole('region', { name: 'Painel do mapa' });
const mapaPronto = (pagina) =>
  pagina.waitForFunction(() => document.querySelector('.mv__mapa')?.__mapa?.querySourceFeatures('v-cidade').length > 20, null, { timeout: 60_000 });
const rgbDe = (css) => css.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);

// --- radar: pontos presos às coordenadas no zoom e no arrastar ---------------------------------------------------
test('Radar: o ponto de retenção continua exatamente sobre a coordenada ao aproximar, afastar e arrastar o mapa', async () => {
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 800 } });
  const pagina = await ctx.newPage();
  const controle = await controlarVivo(pagina);
  try {
    await pagina.goto(BASE + '/mapa/');
    await mapaPronto(pagina);
    const real = await controle.real();
    const T0 = Date.parse(real.gerado_em);
    const doRadar = await linhasParaRadar(real, 3, [-43.2, -22.9]);
    const retrato = (deslocamento, extra) => ({
      ...real,
      ant: [], // o 'ant' do retrato real aponta para outros veículos: estes são fictícios
      oscilou: undefined, // nem a marca de leitura retida (a Prefeitura pode ter oscilado na hora do teste)
      retrato_de: undefined,
      leitura_recusada: undefined,
      gerado_em: new Date(T0 + extra).toISOString(),
      v: [0, 1, 2, 3, 4, 5].map((k) => [doRadar[k % 3], k % 2, -22.9 + (k * 8) / 110540 + deslocamento / 110540, -43.2, 0, 5, `RADAR${k}`]),
    });
    // Etapa 5 (18/12/2026): com o Radar desligado o mapa pede só clusters ou a caixa da tela; o Radar mede a cidade inteira a partir
    // do momento em que é ligado. Por isso ele é ligado antes das três leituras.
    await pagina.locator('button.mv-controle--radar').click();
    for (const [desl, ms] of [[0, 0], [4, 60_000], [8, 120_000]]) {
      controle.definir(retrato(desl, ms));
      await controle.buscar();
      await controle.chegouInteiro(); // o Radar registra cada leitura antes da próxima
    }
    // Com a máquina ocupada (teste completo) a última leitura pode demorar a ser registrada: repete a busca, como em mapa-rodada.test.mjs.
    const parados = pagina.getByRole('region', { name: 'Radar de trânsito' }).getByText(/6 ônibus quase parados/);
    for (let tentativa = 0; tentativa < 5; tentativa++) {
      if (await parados.isVisible()) break;
      await parados.waitFor({ timeout: 6_000 }).catch(() => controle.buscar());
    }
    await pagina.getByRole('region', { name: 'Radar de trânsito' }).getByText(/6 ônibus quase parados/).waitFor({ timeout: 30_000 });
    await pagina.evaluate(() => document.querySelector('.mv__mapa').__mapa.jumpTo({ center: [-43.2, -22.9], zoom: 15 }));
    await pagina.waitForFunction(() => document.querySelector('.mv__mapa').__mapa.queryRenderedFeatures({ layers: ['radar-nucleo'] }).length > 0, null, { timeout: 10_000 });
    // a coordenada do ponto vem da própria fonte; depois de cada movimento ela precisa estar sob o ponto desenhado
    const resultado = await pagina.evaluate(async () => {
      const mapa = document.querySelector('.mv__mapa').__mapa;
      const alvo = mapa.queryRenderedFeatures({ layers: ['radar-nucleo'] }).find((f) => f.properties.tipo === 'retencao');
      const { lon, lat } = alvo.properties; // a coordenada que o ponto precisa manter
      const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
      const parado = () => Promise.race([new Promise((r) => mapa.once('idle', r)), new Promise((r) => setTimeout(r, 1500))]);
      const noLugar = () => {
        const p = mapa.project([lon, lat]);
        const dentro = mapa.queryRenderedFeatures([[p.x - 3, p.y - 3], [p.x + 3, p.y + 3]], { layers: ['radar-nucleo'] });
        const marcadoresHtml = document.querySelectorAll('.mv-rd').length;
        return { achou: dentro.some((f) => f.properties.tipo === 'retencao'), marcadoresHtml, x: Math.round(p.x), y: Math.round(p.y) };
      };
      const passos = [];
      const medir = async (nome, acao) => {
        acao();
        await parado();
        await esperar(300);
        passos.push({ nome, ...noLugar() });
      };
      await medir('zoom 15', () => mapa.jumpTo({ center: [lon, lat], zoom: 15 }));
      await medir('zoom 17,5', () => mapa.jumpTo({ zoom: 17.5 }));
      await medir('zoom 12', () => mapa.jumpTo({ zoom: 12 }));
      await medir('arrastar', () => mapa.jumpTo({ center: [lon + 0.01, lat + 0.006], zoom: 14 }));
      await medir('voltar', () => mapa.jumpTo({ center: [lon, lat], zoom: 16 }));
      return passos;
    });
    for (const p of resultado) {
      assert.equal(p.achou, true, `o ponto de retenção está sobre a coordenada (${p.nome}, em ${p.x},${p.y})`);
      assert.equal(p.marcadoresHtml, 0, `nenhum marcador HTML de radar (${p.nome})`);
    }
  } finally {
    await ctx.close();
  }
});

// --- gaveta do celular por cima de qualquer marcador --------------------------------------------------------------
test('Celular 390: a gaveta de busca fica por cima dos marcadores de Casa, Trabalho e da localização', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 390, altura: 844, toque: true });
  try {
    await pagina.evaluate(() => localStorage.setItem('painel-mapa-lugares', JSON.stringify({ v: 1, casa: { lat: -22.9068, lon: -43.1729 }, trabalho: { lat: -22.9071, lon: -43.1731 } })));
    await pagina.reload({ waitUntil: 'domcontentloaded' });
    await mapaPronto(pagina);
    // Casa só aparece no mapa depois de escolhida (toque no atalho); Trabalho também
    for (const nome of [/perto de Casa|^Casa/, /perto de Trabalho|^Trabalho/]) await painel(pagina).getByRole('button', { name: nome }).dispatchEvent('click');
    await pagina.locator('.mv-eu--lugar').first().waitFor({ state: 'attached', timeout: 15_000 });
    // põe os marcadores debaixo da gaveta: Casa vai para a área do painel (a gaveta começa em ~y 420 de 844)
    const pos = await pagina.evaluate(async () => {
      const mapa = document.querySelector('.mv__mapa').__mapa;
      mapa.jumpTo({ center: [-43.1729, -22.9068], zoom: 16 });
      await Promise.race([new Promise((r) => mapa.once('idle', r)), new Promise((r) => setTimeout(r, 1500))]); // com os ônibus em movimento o mapa quase nunca fica ocioso: espera limitada
      const p = mapa.project([-43.1729, -22.9068]);
      mapa.panBy([0, p.y - 650], { duration: 0 });
      await Promise.race([new Promise((r) => mapa.once('idle', r)), new Promise((r) => setTimeout(r, 1500))]); // com os ônibus em movimento o mapa quase nunca fica ocioso: espera limitada
      await new Promise((r) => setTimeout(r, 400));
      const caixa = document.querySelector('#mv-painel').getBoundingClientRect();
      const casa = document.querySelector('.mv-eu--lugar .mv-eu__ponto').getBoundingClientRect();
      return { x: casa.x + casa.width / 2, y: casa.y + casa.height / 2, painelTopo: caixa.top };
    });
    assert.ok(pos.y > pos.painelTopo + 8, `o marcador está debaixo da gaveta (y=${Math.round(pos.y)}, topo da gaveta=${Math.round(pos.painelTopo)})`);
    const quemEstaPorCima = await pagina.evaluate(({ x, y }) => {
      const e = document.elementFromPoint(x, y);
      return { dentroDoPainel: !!e?.closest('.mv-painel'), marcador: !!e?.closest('.maplibregl-marker'), classe: e?.className?.toString?.() ?? '' };
    }, pos);
    assert.equal(quemEstaPorCima.dentroDoPainel, true, `a gaveta recebe o toque (elemento: ${quemEstaPorCima.classe})`);
    assert.equal(quemEstaPorCima.marcador, false, 'o marcador do mapa não fica por cima');
    // a escala de camadas: mapa < gaveta < modais
    const z = await pagina.evaluate(() => ({
      mapa: getComputedStyle(document.querySelector('.mv__mapa')).zIndex,
      painel: getComputedStyle(document.querySelector('.mv-painel')).zIndex,
      isolado: getComputedStyle(document.querySelector('.mv__mapa')).isolation,
    }));
    assert.equal(z.isolado, 'isolate', 'o mapa e os marcadores dele vivem numa camada isolada');
    assert.ok(Number(z.painel) > Number(z.mapa), `gaveta (${z.painel}) acima do mapa (${z.mapa})`);
  } finally {
    await ctx.close();
  }
});

test('Celular 390: a gaveta desce com translate3d (curva suave, 200 ms) e não anima com "reduzir movimento"', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 390, altura: 844, toque: true });
  try {
    const gaveta = pagina.locator('#mv-painel');
    const alca = gaveta.locator('.mv-painel__alternar');
    await alca.waitFor({ state: 'visible' });
    const transicao = await gaveta.evaluate((e) => ({ curva: getComputedStyle(e).transitionTimingFunction, duracao: getComputedStyle(e).transitionDuration }));
    assert.match(transicao.curva, /cubic-bezier\(0\.22, 1, 0\.36, 1\)/, 'curva suave de saída');
    assert.match(transicao.duracao, /^0\.2\d*s/, `200 ms (${transicao.duracao})`);
    // arrasta a alça para baixo: a gaveta recolhe, e o recolhimento é um translate (não muda altura nem posição)
    const caixa = await alca.boundingBox();
    await pagina.mouse.move(caixa.x + caixa.width / 2, caixa.y + caixa.height / 2);
    await pagina.mouse.down();
    await pagina.mouse.move(caixa.x + caixa.width / 2, caixa.y + caixa.height / 2 + 90, { steps: 6 });
    await pagina.mouse.up();
    await pagina.waitForFunction(() => document.querySelector('#mv-painel').classList.contains('mv-painel--recolhido'), null, { timeout: 5000 });
    await pagina.waitForTimeout(450);
    const recolhida = await gaveta.evaluate((e) => ({ transform: getComputedStyle(e).transform, topo: e.getBoundingClientRect().top }));
    assert.notEqual(recolhida.transform, 'none', 'recolhe por transform');
    assert.ok(recolhida.topo > 844 - 80, `só a alça fica à vista (topo em ${Math.round(recolhida.topo)} px)`);
    // com "reduzir movimento" não há transição
    await pagina.emulateMedia({ reducedMotion: 'reduce' });
    const reduzido = await gaveta.evaluate((e) => getComputedStyle(e).transitionDuration);
    assert.match(reduzido, /^0s(, 0s)*$/, `sem transição com "reduzir movimento" (${reduzido})`);
  } finally {
    await ctx.close();
  }
});

// --- sem CSV nem "Painel de ponto (tela cheia)" -------------------------------------------------------------------
test('Mapa: sem botão de CSV, sem prévia de dados e sem "Painel de ponto (tela cheia)"', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 900 });
  try {
    assert.equal(await pagina.getByRole('button', { name: /csv|ver dados/i }).count(), 0);
    // abre um ponto de parada: só o LED compacto no cartão, nada de tela cheia
    await pagina.evaluate(async () => {
      const mapa = document.querySelector('.mv__mapa').__mapa;
      mapa.jumpTo({ center: [-43.1835, -22.9055], zoom: 16.5 });
      await Promise.race([new Promise((r) => mapa.once('idle', r)), new Promise((r) => setTimeout(r, 1500))]); // com os ônibus em movimento o mapa quase nunca fica ocioso: espera limitada
    });
    const caixa = await pagina.locator('.mv__mapa').boundingBox();
    const ponto = await pagina.evaluate(async () => {
      const mapa = document.querySelector('.mv__mapa').__mapa;
      for (let i = 0; i < 30; i++) {
        const f = mapa.queryRenderedFeatures({ layers: ['pts-todos'] }).concat(mapa.queryRenderedFeatures({ layers: ['pts'] }))[0];
        if (f) {
          const p = mapa.project(f.geometry.coordinates);
          return { x: p.x, y: p.y };
        }
        await new Promise((r) => setTimeout(r, 250));
      }
      return null;
    });
    if (ponto) {
      await pagina.mouse.click(caixa.x + ponto.x, caixa.y + ponto.y);
      await pagina.waitForTimeout(800);
    }
    assert.equal(await pagina.getByRole('button', { name: /tela cheia/i }).count(), 0, 'nenhum botão de tela cheia');
    assert.equal(await pagina.locator('.mv-painel-ponto').count(), 0, 'nenhuma tela azul de painel de ponto');
  } finally {
    await ctx.close();
  }
});

// --- agrupamentos: texto branco no escuro, e só desagrupam mais perto --------------------------------------------
test('Modo escuro: número dos agrupamentos em branco puro; zoom máximo 19,5 (o contraste AA está no teste de unidade)', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 800, tema: 'escuro' });
  try {
    const info = await pagina.evaluate(() => {
      const mapa = document.querySelector('.mv__mapa').__mapa;
      return {
        texto: mapa.getPaintProperty('v-cluster-n', 'text-color'),
        maxZoom: mapa.getMaxZoom(),
      };
    });
    assert.match(String(info.texto), /^#fff(fff)?$/i, `texto dos agrupamentos: ${info.texto}`);
    assert.ok(info.maxZoom >= 19.5, `zoom máximo ${info.maxZoom}`);
  } finally {
    await ctx.close();
  }
});

// --- barras do topo unificadas -----------------------------------------------------------------------------------
for (const tema of ['claro', 'escuro']) {
  test(`Barra do topo (${tema}): mapa e landing têm a mesma altura, a logo vem primeiro e o botão de tema fica alinhado`, async () => {
    const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 800, tema });
    try {
      const medir = (seletorTopo, seletorTema) =>
        pagina.evaluate(
          ([topo, tema]) => {
            const t = document.querySelector(topo).getBoundingClientRect();
            const b = document.querySelector(tema).getBoundingClientRect();
            const estilo = getComputedStyle(document.querySelector(tema));
            return { altura: Math.round(t.height), larguraTema: Math.round(b.width), alturaTema: Math.round(b.height), centro: Math.round(b.top + b.height / 2 - t.top), borda: estilo.borderTopWidth };
          },
          [seletorTopo, seletorTema],
        );
      const mapa = await medir('.mapa-topo', '.mapa-topo [data-alternar-tema]');
      await pagina.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
      await pagina.waitForSelector('.lp-topo [data-alternar-tema]');
      const landing = await medir('.lp-topo', '.lp-topo [data-alternar-tema]');
      assert.ok(Math.abs(mapa.altura - landing.altura) <= 1, `altura da barra: mapa ${mapa.altura} px, landing ${landing.altura} px`);
      assert.equal(mapa.larguraTema, landing.larguraTema, 'o botão de tema tem o mesmo tamanho');
      assert.equal(mapa.alturaTema, landing.alturaTema);
      assert.equal(mapa.borda, landing.borda, 'a mesma borda fina');
      assert.ok(Math.abs(mapa.centro - landing.centro) <= 1, `o botão de tema fica na mesma altura (${mapa.centro} x ${landing.centro})`);
      // a landing também tem a logo primeiro, e o painel de dados usa a mesma altura
      await pagina.goto(BASE + '/painel/', { waitUntil: 'domcontentloaded' });
      const alturaPainel = await pagina.evaluate(() => Math.round(document.querySelector('.barra-topo')?.getBoundingClientRect().height ?? 0));
      assert.ok(Math.abs(alturaPainel - landing.altura) <= 1, `o painel de dados usa a mesma altura (${alturaPainel} px)`);
    } finally {
      await ctx.close();
    }
  });
}

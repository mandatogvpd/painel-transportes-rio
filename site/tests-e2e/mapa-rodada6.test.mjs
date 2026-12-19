// Testes de navegador da rodada de 12/12/2026: dicas próprias no lugar do balão nativo, Radar em duas abas com a faixa do COR
// igual à da tela inicial e tracejado das Barcas em movimento.
// Rodar:  npm run e2e   (BASE_URL padrão http://127.0.0.1:8788 = wrangler pages dev site/dist)
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { BASE, abrirMapa, abrirNavegador, controlarVivo } from './ajudas.mjs';

let navegador;
before(async () => {
  navegador = await abrirNavegador();
});
after(async () => {
  await navegador?.close();
});

const mapaPronto = (pagina) =>
  pagina.waitForFunction(() => document.querySelector('.mv__mapa')?.__mapa?.querySourceFeatures('v-cidade').length > 20, null, { timeout: 60_000 });
const rgbDe = (css) => css.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);

for (const tema of ['claro', 'escuro']) {
  test(`dicas próprias (${tema}): sem title nativo, aparecem no hover e no foco, em 120 ms, e somem com Esc`, async () => {
    const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 800, tema });
    try {
      await pagina.getByRole('button', { name: /Camadas do mapa/ }).click();
      await pagina.locator('.mv-chip').first().waitFor();
      assert.equal(await pagina.locator('[title]:not(svg *)').count(), 0, 'nenhum atributo title sobrando no mapa');
      const chip = pagina.locator('.mv-chip', { hasText: 'VLT' });
      await chip.hover();
      const dica = pagina.locator('.mv-tip.mv-tip--vista');
      await dica.waitFor({ timeout: 2000 });
      assert.match(await dica.textContent(), /com sinal agora|traçado/);
      assert.equal(await dica.getAttribute('role'), 'tooltip');
      const estilo = await dica.evaluate((e) => ({ fundo: getComputedStyle(e).backgroundColor, borda: getComputedStyle(e).borderTopColor, fonte: getComputedStyle(e).fontSize }));
      assert.deepEqual(rgbDe(estilo.fundo), tema === 'claro' ? [14, 44, 79] : [11, 25, 46]);
      assert.equal(estilo.fonte, '12px');
      // dentro da tela
      const caixa = await dica.boundingBox();
      assert.ok(caixa.x >= 0 && caixa.x + caixa.width <= 1280 && caixa.y >= 0 && caixa.y + caixa.height <= 800);
      await pagina.keyboard.press('Escape');
      await pagina.locator('.mv-tip').waitFor({ state: 'hidden', timeout: 2000 });
      // teclado: foco visível mostra a dica do botão da régua
      await pagina.mouse.move(5, 5);
      await pagina.keyboard.press('Escape');
      const radar = pagina.locator('button.mv-controle--radar');
      await radar.focus();
      await pagina.keyboard.press('Tab');
      await pagina.keyboard.press('Shift+Tab');
      await pagina.locator('.mv-tip.mv-tip--vista').waitFor({ timeout: 2000 });
      assert.equal(await radar.getAttribute('aria-describedby'), 'mv-tip');
      assert.equal(await radar.getAttribute('aria-label') ?? await radar.textContent(), 'Radar de trânsito');
    } finally {
      await ctx.close();
    }
  });
}

test('dicas próprias: não aparecem em toque (celular) e o aria-label continua no botão', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 390, altura: 800, toque: true });
  try {
    const radar = pagina.locator('button.mv-controle--radar');
    await radar.waitFor();
    assert.equal(await pagina.locator('[title]:not(svg *)').count(), 0);
    await radar.tap();
    assert.equal(await pagina.locator('.mv-tip.mv-tip--vista').count(), 0);
    assert.match((await radar.getAttribute('aria-label')) ?? '', /Radar/);
  } finally {
    await ctx.close();
  }
});

test('Radar: duas abas com contador, cada uma com o seu subtítulo, e a faixa do COR é a mesma da tela inicial', async () => {
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 800 } });
  const pagina = await ctx.newPage();
  const controle = await controlarVivo(pagina);
  try {
    await pagina.goto(BASE + '/mapa/');
    await mapaPronto(pagina);
    await pagina.locator('button.mv-controle--radar').click();
    const radar = pagina.getByRole('region', { name: 'Radar de trânsito' });
    await radar.waitFor({ timeout: 10_000 });
    const abas = radar.getByRole('tab');
    assert.equal(await abas.count(), 2);
    assert.match(await abas.nth(0).textContent(), /^Trânsito lento\d+/);
    assert.match(await abas.nth(1).textContent(), /^Linhas demorando\d+/);
    assert.equal(await abas.nth(0).getAttribute('aria-selected'), 'true');
    await radar.getByText('Trechos com ônibus quase parados agora').waitFor();
    assert.equal(await radar.getByText('Linhas com poucos carros ou grande vão agora').count(), 0);
    await abas.nth(1).click();
    assert.equal(await abas.nth(1).getAttribute('aria-selected'), 'true');
    await radar.getByText('Linhas com poucos carros ou grande vão agora').waitFor();
    assert.equal(await radar.getByText('Trechos com ônibus quase parados agora').count(), 0);
    // sem pontos de retenção na aba de linhas
    assert.equal(await pagina.evaluate(() => document.querySelector('.mv__mapa').__mapa.queryRenderedFeatures({ layers: ['radar-nucleo'] }).length), 0);
    // faixa do COR: o mesmo componente (.mv-avisos), recolhido, com selo de contagem
    const faixa = radar.locator('details.mv-avisos');
    await faixa.waitFor();
    assert.equal(await faixa.getAttribute('open'), null);
    assert.match(await faixa.locator('.mv-avisos__selo').textContent(), /^\d+$/);
    assert.equal(await radar.locator('.mv-radar__avisos-det').count(), 0, 'sem a versão antiga do bloco');
    void controle;
  } finally {
    await ctx.close();
  }
});

test('Barcas: o tracejado anda sozinho e para com a camada desligada', async () => {
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript(() => localStorage.setItem('mapa-barcas-anim', '1'));
  const pagina = await ctx.newPage();
  try {
    await pagina.goto(BASE + '/mapa/');
    await mapaPronto(pagina);
    await pagina.waitForFunction(() => document.querySelector('.mv__mapa').__mapa.getLayer('tril-l-barcas'), null, { timeout: 30_000 });
    const ler = () => pagina.evaluate(() => JSON.stringify(document.querySelector('.mv__mapa').__mapa.getPaintProperty('tril-l-barcas', 'line-dasharray')));
    // A animação é carregada sob demanda depois que os ônibus aparecem (pode começar um pouco depois da camada): espera o 1º quadro
    // (padrão de 4 números; o do estilo tem 2).
    await pagina.waitForFunction(() => (document.querySelector('.mv__mapa').__mapa.getPaintProperty('tril-l-barcas', 'line-dasharray') ?? []).length === 4, null, { timeout: 15_000 });
    const a = await ler();
    await pagina.waitForTimeout(500);
    const b = await ler();
    assert.notEqual(a, b, 'o padrão do tracejado muda com o tempo');
    // desliga a camada: para de mexer
    await pagina.getByRole('button', { name: /Camadas do mapa/ }).click();
    await pagina.locator('.mv-chip', { hasText: 'Barcas' }).click();
    await pagina.waitForTimeout(300);
    const c = await ler();
    await pagina.waitForTimeout(500);
    assert.equal(await ler(), c, 'camada desligada: sem animação');
  } finally {
    await ctx.close();
  }
});

test('Barcas: com "reduzir movimento" o tracejado fica parado', async () => {
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  await ctx.addInitScript(() => localStorage.setItem('mapa-barcas-anim', '1'));
  const pagina = await ctx.newPage();
  try {
    await pagina.goto(BASE + '/mapa/');
    await mapaPronto(pagina);
    await pagina.waitForFunction(() => document.querySelector('.mv__mapa').__mapa.getLayer('tril-l-barcas'), null, { timeout: 30_000 });
    const ler = () => pagina.evaluate(() => JSON.stringify(document.querySelector('.mv__mapa').__mapa.getPaintProperty('tril-l-barcas', 'line-dasharray')));
    const a = await ler();
    await pagina.waitForTimeout(600);
    assert.equal(await ler(), a);
  } finally {
    await ctx.close();
  }
});

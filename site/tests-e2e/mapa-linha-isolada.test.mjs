// Linha escolhida (18/12/2026): o mapa fica só com o traçado dela, em cor viva com contorno, e as camadas voltam ao fechar.
// Rodar:  npm run e2e   (BASE_URL padrão http://127.0.0.1:8788 = wrangler pages dev site/dist)
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { abrirMapa, abrirNavegador } from './ajudas.mjs';

let navegador;
before(async () => {
  navegador = await abrirNavegador();
});
after(async () => {
  await navegador?.close();
});

// Feições gravadas na fonte (o dado inteiro, não só o que está na tela: abrir a linha leva o mapa até ela).
const contar = (pagina, fonte) => pagina.evaluate((f) => document.querySelector('.mv__mapa').__mapa.getSource(f).serialize().data?.features?.length ?? 0, fonte);

for (const [tema, nucleo, contorno] of [['claro', '#005a91', '#ffffff'], ['escuro', '#00bce8', '#0e2c4f']]) {
  test(`linha escolhida (${tema}): só o traçado dela, em cor viva, e as camadas voltam ao fechar`, async () => {
    const { ctx, pagina } = await abrirMapa(navegador, { tema });
    try {
      // Antes: os trilhos ligados (padrão: todos) aparecem.
      await pagina.waitForFunction(() => document.querySelector('.mv__mapa').__mapa.querySourceFeatures('tril').length > 0, null, { timeout: 30_000 });
      const trilhosAntes = await contar(pagina, 'tril');
      await pagina.evaluate(() => {
        history.pushState(null, '', '/mapa/?linha=232');
        dispatchEvent(new PopStateEvent('popstate'));
      });
      await pagina.locator('.mv-linha').waitFor({ timeout: 30_000 });
      await pagina.waitForFunction(() => document.querySelector('.mv__mapa').__mapa.querySourceFeatures('trac').length > 0, null, { timeout: 30_000 });
      await pagina.waitForTimeout(800);
      assert.equal(await contar(pagina, 'tril'), 0, 'sem metrô, trem, VLT e Barcas com a linha aberta');
      assert.equal(await contar(pagina, 'trac-fav'), 0, 'sem traçados de outras favoritas');
      assert.equal(await contar(pagina, 'barcas-vivo'), 0, 'sem Barcas ao vivo');
      const cores = await pagina.evaluate(() => {
        const m = document.querySelector('.mv__mapa').__mapa;
        return { sel: m.getPaintProperty('trac-sel', 'line-color'), contorno: m.getPaintProperty('trac-contorno', 'line-color'), brilho: Boolean(m.getLayer('trac-brilho')) };
      });
      assert.equal(JSON.stringify(cores.sel).toLowerCase().includes(nucleo), true, `núcleo ${nucleo}`);
      // pente-fino 18/12/2026: o contorno é uma expressão (contorno forte quando a cor pessoal some no fundo; senão o do tema)
      assert.ok(JSON.stringify(cores.contorno).toLowerCase().includes(contorno), `contorno ${contorno}`);
      assert.ok(cores.brilho, 'brilho por baixo do traçado');
      const corNoDado = await pagina.evaluate(() => document.querySelector('.mv__mapa').__mapa.querySourceFeatures('trac')[0].properties.cor);
      assert.equal(corNoDado, nucleo);
      // Fecha a linha: os trilhos que a pessoa tinha ligados (todos, no padrão) voltam.
      await pagina.getByRole('button', { name: 'Voltar ao início' }).click();
      await pagina.waitForFunction(() => document.querySelector('.mv__mapa').__mapa.querySourceFeatures('trac').length === 0, null, { timeout: 20_000 });
      await pagina.waitForTimeout(800);
      assert.equal(await contar(pagina, 'tril'), trilhosAntes, 'os mesmos trilhos de antes voltaram');
      assert.equal(await contar(pagina, 'trac'), 0, 'traçado da linha saiu');
    } finally {
      await ctx.close();
    }
  });
}

// Rodada A (18/12/2026): com a linha aberta, os chips das Camadas aparecem desligados e a pessoa religa o que quiser.
test('linha aberta: chips desligados, religar Metrô e outros ônibus nas Camadas, fechar devolve tudo', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { tema: 'claro' });
  try {
    await pagina.waitForFunction(() => document.querySelector('.mv__mapa').__mapa.querySourceFeatures('tril').length > 0, null, { timeout: 30_000 });
    const trilhosAntes = await contar(pagina, 'tril');
    await pagina.evaluate(() => {
      history.pushState(null, '', '/mapa/?linha=232');
      dispatchEvent(new PopStateEvent('popstate'));
    });
    await pagina.locator('.mv-linha').waitFor({ timeout: 30_000 });
    await pagina.waitForFunction(() => document.querySelector('.mv__mapa').__mapa.querySourceFeatures('trac').length > 0, null, { timeout: 30_000 });
    const botaoCamadas = pagina.getByRole('button', { name: /^Camadas do mapa/ });
    await botaoCamadas.click();
    const chip = (nome) => pagina.locator('#mv-camadas-lista').getByRole('switch', { name: nome, exact: true });
    for (const nome of ['Ônibus das outras linhas', 'BRT das outras linhas', 'VLT das outras linhas', 'Metrô', 'Trem', 'Barcas']) {
      assert.equal(await chip(nome).getAttribute('aria-checked'), 'false', `${nome} desligado pelo foco da linha`);
    }
    await pagina.getByText('Linha 232 aberta: o resto foi desligado').waitFor();
    assert.equal(await contar(pagina, 'tril'), 0);
    // Religa o Metrô: ele volta na hora, sozinho, junto com a linha.
    await chip('Metrô').click();
    await pagina.waitForFunction(() => document.querySelector('.mv__mapa').__mapa.getSource('tril').serialize().data.features.length > 0, null, { timeout: 10_000 });
    const modos = await pagina.evaluate(() => [...new Set(document.querySelector('.mv__mapa').__mapa.getSource('tril').serialize().data.features.map((f) => f.properties.modo))]);
    assert.deepEqual(modos, ['metro']);
    assert.equal(await chip('Metrô').getAttribute('aria-checked'), 'true');
    assert.ok((await contar(pagina, 'trac')) > 0, 'o traçado da linha continua');
    // Religa os outros ônibus: aparecem esmaecidos.
    await chip('Ônibus das outras linhas').click();
    await pagina.waitForFunction(() => (document.querySelector('.mv__mapa').__mapa.getSource('v-cidade').serialize().data.features ?? []).some((f) => f.properties.esm === 1), null, { timeout: 15_000 });
    // Fecha a linha: as escolhas de antes (todas ligadas) voltam inteiras.
    await pagina.getByRole('button', { name: 'Voltar ao início' }).click();
    await pagina.waitForFunction(() => document.querySelector('.mv__mapa').__mapa.querySourceFeatures('trac').length === 0, null, { timeout: 20_000 });
    await pagina.waitForTimeout(800);
    assert.equal(await contar(pagina, 'tril'), trilhosAntes, 'os mesmos trilhos de antes voltaram');
    await botaoCamadas.click();
    for (const nome of ['Ônibus', 'BRT', 'VLT', 'Metrô', 'Trem', 'Barcas']) assert.equal(await chip(nome).getAttribute('aria-checked'), 'true', `${nome} de volta`);
  } finally {
    await ctx.close();
  }
});

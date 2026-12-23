// Rodada A (18/12/2026): abertura enxuta (clusters do servidor e caixa da tela no zoom de rua) e ônibus previstos da linha.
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

const mapa = (pagina, fn, arg) => pagina.evaluate(fn, arg);

test('abertura pede só os clusters da cidade; no zoom de rua, só a caixa da tela', async () => {
  const pedidos = [];
  const { ctx, pagina } = await abrirMapa(navegador, {
    antes: (p) => p.on('request', (r) => r.url().includes('/api/vivo') && pedidos.push(new URL(r.url()).pathname + new URL(r.url()).search)),
  });
  try {
    assert.ok(pedidos.some((u) => u.startsWith('/api/vivo/clusters?z=11')), `pedidos: ${pedidos.join(' ')}`);
    assert.ok(!pedidos.includes('/api/vivo'), 'a abertura não baixa o retrato inteiro');
    const bolhas = await mapa(pagina, () => document.querySelector('.mv__mapa').__mapa.getSource('v-cidade').serialize().data.features);
    assert.ok(bolhas.length > 20 && bolhas.every((f) => f.properties.srv === 1 && f.properties.n > 0));
    await mapa(pagina, () => document.querySelector('.mv__mapa').__mapa.jumpTo({ center: [-43.1835, -22.9055], zoom: 14.2 }));
    await pagina.waitForFunction(() => document.querySelector('.mv__mapa').__mapa.querySourceFeatures('v-anim').some((f) => f.properties.ordem), null, { timeout: 20_000 });
    assert.ok(pedidos.some((u) => u.startsWith('/api/vivo?bbox=')), `pedidos: ${pedidos.join(' ')}`);
    // O contador da cidade continua com o total da cidade, não o da caixa.
    const total = await pagina.locator('.mv-status strong').first().textContent();
    assert.ok(Number(total.replace(/\D/g, '')) > 500, `total na tela: ${total}`);
  } finally {
    await ctx.close();
  }
});

test('linha aberta: bloco Previsto × real e ônibus previstos tracejados quando há quadro para agora', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { tema: 'escuro' });
  try {
    await mapa(pagina, () => {
      history.pushState(null, '', '/mapa/?linha=232');
      dispatchEvent(new PopStateEvent('popstate'));
    });
    // Placar "Ritmo da linha": Previsto agora × No GPS agora (ajuste de 19/12/2026).
    await pagina.locator('.mvl-ritmo').waitFor({ timeout: 30_000 });
    const chave = pagina.getByRole('switch', { name: /Mostrar onde deveriam estar no mapa \(estimativa\)/ });
    assert.equal(await chave.getAttribute('aria-checked'), 'false', 'desligado por padrão');
    if (await chave.isDisabled()) {
      await pagina.locator('.mvl-ritmo').getByText('Sem quadro agora').first().waitFor();
      return;
    }
    await pagina.locator('.mvl-ritmo__valor').first().getByText(/a cada/).waitFor();
    await pagina.locator('.mvl-ritmo .mvl-ritmo__coluna').first().getByText(/Duração do trajeto: ~\d+ min/).waitFor();
    await pagina.locator('.mvl-ritmo .mvl-ritmo__coluna').nth(1).getByText(/previstos? na faixa · /).waitFor();
    await pagina.locator('.mvl-ritmo').getByText(/^No GPS agora$/).waitFor();
    await pagina.locator('.mvl-ritmo .mvl-ritmo__coluna').nth(1).locator('.mvl-ritmo__valor').getByText(/^(\d+ ônibus|Nenhum sinal)$/).waitFor();
    assert.equal(await pagina.locator('.mvl-ritmo').getByText(/Sem medição/).count(), 0);
    await chave.click();
    await pagina.getByText('Posição prevista · estimativa pelo quadro oficial da Prefeitura', { exact: false }).waitFor();
    await pagina.waitForFunction(() => document.querySelector('.mv__mapa').__mapa.getSource('v-prev').serialize().data.features.length > 0, null, { timeout: 10_000 });
    const [a, b] = await mapa(pagina, async () => {
      const f = () => document.querySelector('.mv__mapa').__mapa.getSource('v-prev').serialize().data.features[0].geometry.coordinates;
      const antes = f();
      await new Promise((r) => setTimeout(r, 2500));
      return [antes, f()];
    });
    assert.notDeepEqual(a, b, 'o previsto avança com o relógio');
    assert.ok(await mapa(pagina, () => document.querySelector('.mv__mapa').__mapa.hasImage('previsto|escuro')));
    // Fechar a linha apaga os previstos e desliga o interruptor.
    await pagina.getByRole('button', { name: 'Voltar ao início' }).click();
    await pagina.waitForFunction(() => document.querySelector('.mv__mapa').__mapa.getSource('v-prev').serialize().data.features.length === 0, null, { timeout: 10_000 });
  } finally {
    await ctx.close();
  }
});

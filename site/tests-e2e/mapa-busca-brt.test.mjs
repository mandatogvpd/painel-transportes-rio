// 23/12/2026: linhas do BRT na busca do mapa (só estavam em "Todas as linhas") e "Como costuma ser" com uma faixa por vez.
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

test('busca: "35" traz a linha do BRT em primeiro, "BRT" lista as linhas e o clique abre o traçado no mapa', async () => {
  const { ctx, pagina } = await abrirMapa(navegador);
  try {
    const campo = pagina.locator('.mv-busca input');
    const itens = pagina.locator('.mv-busca__lista li');
    await campo.fill('BRT');
    await itens.filter({ hasText: 'BRT ·' }).nth(20).waitFor({ timeout: 20_000 });
    await campo.fill('35');
    const primeira = itens.first();
    await primeira.getByText('BRT · Terminal Madureira - Terminal Alvorada').waitFor();
    assert.equal(await primeira.locator('strong').textContent(), '35');
    await primeira.locator('button').click();
    await pagina.waitForFunction(() => new URLSearchParams(location.search).get('linha') === '35');
    await pagina.locator('.mvl-bloco').first().waitFor();
    await pagina.getByRole('heading', { name: 'Como costuma ser' }).waitFor();
  } finally {
    await ctx.close();
  }
});

test('"Como costuma ser": abre em 6h–9h com uma linha por sentido; 9h–12h troca os números sem somar linhas', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 390, altura: 844 });
  try {
    await pagina.evaluate(() => {
      history.pushState(null, '', '/mapa/?linha=798');
      dispatchEvent(new PopStateEvent('popstate'));
    });
    await pagina.getByRole('button', { name: 'Dia útil', exact: true }).click({ timeout: 30_000 });
    const linhas = pagina.locator('.mvl-espera li');
    const pico = pagina.getByRole('button', { name: '6h–9h' });
    const pos = pagina.getByRole('button', { name: '9h–12h' });
    assert.equal(await pico.getAttribute('aria-pressed'), 'true');
    assert.equal(await linhas.count(), 2);
    const antes = await linhas.allTextContents();
    await pos.click();
    assert.equal(await pos.getAttribute('aria-pressed'), 'true');
    assert.equal(await linhas.count(), 2);
    assert.notDeepEqual(await linhas.allTextContents(), antes);
  } finally {
    await ctx.close();
  }
});

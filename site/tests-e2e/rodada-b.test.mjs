// Rodada B (18/12/2026): "O meu ponto" no mapa, busca e ações da landing, página da linha, "sua linha" nos rankings e app instalável.
// Rodar:  npm run e2e   (BASE_URL padrão http://127.0.0.1:8788 = wrangler pages dev site/dist)
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { BASE, abrirMapa, abrirNavegador } from './ajudas.mjs';

let navegador;
before(async () => {
  navegador = await abrirNavegador();
});
after(async () => {
  await navegador?.close();
});

const SAENS_PENA = { latitude: -22.9249, longitude: -43.2326 };

test('Tô no ponto!: acha o ponto mais perto, abre o cartão com o aviso de todas as linhas; ★ guarda o ponto em "Seus pontos"', async () => {
  const { ctx, pagina } = await abrirMapa(navegador);
  try {
    await ctx.grantPermissions(['geolocation'], { origin: BASE });
    await ctx.setGeolocation(SAENS_PENA);
    const botao = pagina.getByRole('button', { name: /Tô no ponto!/ });
    assert.ok((await botao.boundingBox()).height >= 48, 'alvo de toque grande');
    await botao.click();
    await pagina.locator('.mv-ponto h3').waitFor({ timeout: 30_000 });
    const todas = pagina.getByRole('switch', { name: /todas as linhas/i });
    assert.equal(await todas.getAttribute('aria-checked'), 'true');
    await pagina.locator('.mv-sino-aviso, [role="status"]').filter({ hasText: /Aviso ligado/ }).first().waitFor({ timeout: 5_000 }).catch(() => {});
    // Minutos, quando aparecem, sempre com o rótulo.
    const subs = await pagina.locator('.mvl-quadro__sub').allTextContents();
    for (const s of subs) if (/min daqui/.test(s)) assert.match(s, /min daqui \(estimativa\)/);
    // Ponto escolhido desenhado por cima das pílulas.
    const sel = await pagina.evaluate(() => document.querySelector('.mv__mapa').__mapa.getSource('perto').serialize().data.features.filter((f) => f.properties.tipo === 'sel').length);
    assert.equal(sel, 1);
    const nome = await pagina.locator('.mv-ponto h3').textContent();
    await pagina.locator('.mv-ponto__fav').click();
    assert.equal(await pagina.locator('.mv-ponto__fav').getAttribute('aria-pressed'), 'true');
    const guardados = await pagina.evaluate(() => JSON.parse(localStorage.getItem('painel-mapa-pontos-favoritos')));
    assert.equal(guardados.length, 1);
    assert.deepEqual(Object.keys(guardados[0]).sort(), ['cel', 'id', 'nome'], 'só id, célula e nome, no aparelho');
    // Desliga o aviso com um toque.
    await todas.click();
    assert.equal(await todas.getAttribute('aria-checked'), 'false');
    await pagina.goto(BASE + '/mapa/');
    await pagina.locator('[aria-label="Seus pontos"]').getByText(nome.trim().slice(0, 12)).first().waitFor({ timeout: 30_000 });
  } finally {
    await ctx.close();
  }
});

test('Tô no ponto! com a localização negada: mensagem clara, nada quebra', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { tema: 'escuro' });
  try {
    await ctx.clearPermissions();
    await pagina.evaluate(() => {
      navigator.geolocation.getCurrentPosition = (_ok, erro) => setTimeout(() => erro({ code: 1, PERMISSION_DENIED: 1 }), 10);
    });
    await pagina.getByRole('button', { name: /Tô no ponto!/ }).click();
    await pagina.locator('.mv-tonoponto .mv-aviso').filter({ hasText: /localiza/i }).waitFor({ timeout: 10_000 });
  } finally {
    await ctx.close();
  }
});

test('busca do mapa acha ponto de ônibus; linha → ponto dela centraliza e mostra quem está chegando', async () => {
  const { ctx, pagina } = await abrirMapa(navegador);
  try {
    const campo = pagina.getByPlaceholder('Linha, ponto ou endereço');
    await campo.fill('saens pe');
    await pagina.locator('.mv-busca__lista').getByText(/Ponto de ônibus · Tijuca/).first().waitFor({ timeout: 20_000 });
    await campo.fill('');
    await pagina.evaluate(() => {
      history.pushState(null, '', '/mapa/?linha=232');
      dispatchEvent(new PopStateEvent('popstate'));
    });
    const escolher = pagina.getByLabel('Qual é o seu ponto nesta linha?');
    await escolher.waitFor({ timeout: 30_000 });
    await escolher.fill('ca');
    await pagina.getByRole('list', { name: 'Pontos desta linha' }).getByRole('button').first().click();
    await pagina.locator('.mvl-chegadas').waitFor({ timeout: 10_000 });
    const texto = await pagina.locator('.mvl-chegadas').textContent();
    assert.match(texto, /Chegando a este ponto/);
    if (/min daqui/.test(texto)) assert.match(texto, /\(estimativa\)/);
  } finally {
    await ctx.close();
  }
});

test('Rankings do mapa com a linha aberta: a linha aparece destacada ou como "sua linha" à parte', async () => {
  const { ctx, pagina } = await abrirMapa(navegador);
  try {
    await pagina.evaluate(() => {
      history.pushState(null, '', '/mapa/?linha=232');
      dispatchEvent(new PopStateEvent('popstate'));
    });
    await pagina.locator('.mvl-previsto, .mvl-bloco').first().waitFor({ timeout: 30_000 });
    await pagina.getByRole('button', { name: /^Menu$/ }).click();
    await pagina.getByRole('button', { name: /Rankings/ }).click();
    await pagina.locator('.mvr-item').first().waitFor({ timeout: 30_000 });
    const marcada = pagina.locator('.mvr-item--atual');
    const aviso = pagina.locator('.mvr-sua--fora');
    await Promise.race([marcada.first().waitFor(), aviso.first().waitFor()]);
    if (await marcada.count()) assert.match(await marcada.first().textContent(), /232/);
    // Sem inventar: o "⋯" vem com uma posição real ("Nº"), ou não vem.
    const fora = pagina.locator('.mvr-sua .mvr-item__pos');
    if (await fora.count()) assert.match(await fora.first().textContent(), /^\d+º$/);
  } finally {
    await ctx.close();
  }
});

test('landing: escolher a linha oferece as duas ações; ponto da busca leva ao mapa', async () => {
  const ctx = await navegador.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const pagina = await ctx.newPage();
  const erros = [];
  pagina.on('pageerror', (e) => erros.push(e.message));
  try {
    await pagina.goto(BASE + '/');
    const campo = pagina.getByRole('combobox').first();
    await campo.click();
    await campo.fill('232');
    await pagina.locator('.seletor__opcao').first().waitFor();
    await campo.press('Enter');
    const mapa = pagina.getByRole('link', { name: 'Ver no mapa ao vivo' });
    await mapa.waitFor();
    assert.equal(await mapa.getAttribute('href'), '/mapa/?linha=232');
    assert.equal(await pagina.getByRole('link', { name: 'Ver como está a linha' }).getAttribute('href'), '/linha/232/');
    assert.ok((await mapa.boundingBox()).height >= 44);
    await pagina.getByRole('button', { name: 'Trocar de linha' }).click();
    await campo.fill('saens pe');
    const ponto = pagina.locator('.seletor__opcao').filter({ hasText: /Ponto de ônibus/ }).first();
    await ponto.waitFor({ timeout: 20_000 });
    await ponto.dispatchEvent('pointerdown');
    await pagina.waitForURL(/\/mapa\/\?ponto=.+&cel=[0-9a-f]{15}/, { timeout: 20_000 });
    assert.deepEqual(erros, []);
  } finally {
    await ctx.close();
  }
});

test('página da linha: esboço do traçado, linhas parecidas e "sua linha" nos rankings; /rankings/?linha= destaca', async () => {
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: 'dark' });
  const pagina = await ctx.newPage();
  try {
    await pagina.goto(BASE + '/linha/232/');
    const svg = pagina.locator('.lp-esboco svg[role="img"]');
    assert.equal(await svg.count(), 1);
    assert.ok((await pagina.locator('.lp-esboco__caminho').count()) >= 1);
    assert.equal(await pagina.getByRole('link', { name: 'Abrir no mapa ao vivo' }).getAttribute('href'), '/mapa/?linha=232');
    const parecidas = await pagina.locator('.lp-parecidas__item').count();
    assert.ok(parecidas >= 1 && parecidas <= 5);
    assert.match(await pagina.locator('.lp-parecidas__item').first().textContent(), /Divide \d+ pontos \(\d+%\)/);
    // Em cada ranking: a 232 aparece destacada numa lista, ou à parte com "⋯", ou com o aviso de poucos dados.
    const destacadas = await pagina.locator('.ranking__item[aria-current="true"]').count();
    const avisos = await pagina.getByText('A linha 232 não entrou neste ranking').count();
    assert.ok(destacadas + avisos >= 3, `destacadas ${destacadas}, avisos ${avisos}`);
    for (const pos of await pagina.locator('.ranking__sua .ranking__pos').allTextContents()) assert.match(pos, /^\d+º$/);
    await pagina.goto(BASE + '/rankings/?linha=232#ranking-linhas');
    await pagina.locator('#ranking-linhas ~ * .ranking__item[aria-current="true"], .ranking__item[aria-current="true"], .ranking__sua-fora').first().waitFor({ timeout: 20_000 });
  } finally {
    await ctx.close();
  }
});

test('app instalável: manifesto standalone com ícones maskable; sem service worker no servidor local (só HTTPS de produção)', async () => {
  const ctx = await navegador.newContext();
  const pagina = await ctx.newPage();
  try {
    const r = await pagina.goto(BASE + '/site.webmanifest');
    const m = await r.json();
    assert.equal(m.display, 'standalone');
    assert.equal(m.start_url, '/mapa/');
    assert.ok(m.icons.some((i) => i.purpose === 'maskable' && i.sizes === '512x512'));
    for (const i of m.icons) assert.equal((await pagina.request.get(BASE + i.src)).headers()['content-type'], 'image/png');
    const sw = await pagina.request.get(BASE + '/sw.js');
    assert.equal(sw.status(), 200);
    assert.match(sw.headers()['cache-control'] ?? '', /no-cache/);
    await pagina.goto(BASE + '/mapa/');
    await pagina.waitForTimeout(3000);
    assert.equal(await pagina.evaluate(async () => (await navigator.serviceWorker?.getRegistrations())?.length ?? 0), 0);
  } finally {
    await ctx.close();
  }
});

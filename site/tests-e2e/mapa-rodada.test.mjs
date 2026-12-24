// Testes de navegador da rodada de 10/12/2026: mapa na página inicial, boas-vindas, três pilares no topo, aba "›",
// "Suas linhas", Rankings dentro do painel, Radar de atrasos e lentidão e ônibus Realista (3D).
// Rodar:  npm run e2e   (BASE_URL padrão http://127.0.0.1:8788 = wrangler pages dev site/dist)
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { abrirMapa, abrirNavegador, BASE, controlarVivo, linhasParaRadar, redirecionarApi } from './ajudas.mjs';

let navegador;
before(async () => {
  navegador = await abrirNavegador();
});
after(async () => {
  await navegador?.close();
});

const painel = (pagina) => pagina.getByRole('region', { name: 'Painel do mapa' });
const mapaPronto = (pagina) => pagina.waitForFunction(() => document.querySelector('.mv__mapa')?.__mapa?.getSource?.('v-cidade'), null, { timeout: 60_000 });

// --- 1. endereços e os três pilares -----------------------------------------------------------------------
test('a landing é a página inicial ("/"), o mapa mora em "/mapa/" e links antigos do mapa na raiz seguem para lá', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 800 });
  try {
    assert.match(await pagina.title(), /No Ponto Rio/);
    assert.equal(await pagina.locator('link[rel="canonical"]').getAttribute('href').then((h) => new URL(h).pathname), '/mapa/');
    const nav = pagina.getByRole('navigation', { name: 'Seções do site' });
    const itens = await nav.getByRole('link').evaluateAll((els) => els.map((a) => [a.textContent.trim(), new URL(a.href).pathname, a.getAttribute('aria-current')]));
    assert.deepEqual(itens, [['Mapa ao vivo', '/mapa/', 'page'], ['Painel de dados', '/painel/', null], ['Nossa Missão', '/nossa-missao/', null]]);
    // o caminho para o início é o nome do projeto, na barra
    assert.equal(await pagina.locator('.mapa-topo__inicio').evaluate((a) => new URL(a.href).pathname), '/');
    // um link antigo do mapa na raiz (/?linha=…) abre o mapa em /mapa/ com os mesmos parâmetros
    await pagina.goto(BASE + '/?linha=249', { waitUntil: 'domcontentloaded' });
    await pagina.waitForURL((u) => u.pathname === '/mapa/' && u.searchParams.get('linha') === '249');
    // a landing inteira na raiz (busca e rankings)
    const r = await pagina.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
    assert.equal(r.status(), 200);
    assert.ok((await pagina.locator('main').textContent()).length > 2000, 'a landing tem o conteúdo de antes');
    assert.ok(await pagina.getByRole('link', { name: /Mapa ao vivo/ }).first().getAttribute('href').then((h) => new URL(h, BASE).pathname === '/mapa/'), 'a landing leva ao mapa em "/mapa/"');
  } finally {
    await ctx.close();
  }
});

test('no celular os três pilares ficam no Menu do painel (e "Mapa ao vivo" só fecha o menu)', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 390, altura: 844, toque: true });
  try {
    await painel(pagina).getByRole('button', { name: /^Menu$/ }).click();
    const menu = pagina.getByRole('navigation', { name: 'Menu rápido' });
    const secoes = menu.getByRole('group', { name: 'Seções do site' });
    await secoes.waitFor();
    const hrefs = await secoes.getByRole('link').evaluateAll((els) => els.map((a) => new URL(a.href).pathname));
    assert.deepEqual(hrefs, ['/painel/', '/', '/nossa-missao/']);
    await secoes.getByRole('button', { name: /Mapa ao vivo/ }).click();
    await menu.waitFor({ state: 'detached' });
  } finally {
    await ctx.close();
  }
});

// --- 2. boas-vindas (primeira visita) ---------------------------------------------------------------------
test('boas-vindas: abrem só na primeira visita, têm "Pular", guiam capa → 2 passos → pronto e voltam por "Ver apresentação"', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 800, primeiraVisita: true });
  try {
    const bv = pagina.locator('[data-boas-vindas]');
    await bv.waitFor({ state: 'visible', timeout: 10_000 });
    assert.equal(await bv.getAttribute('data-boas-vindas'), 'capa');
    assert.ok(await pagina.getByRole('button', { name: /Pular/ }).isVisible(), '"Pular" sempre à vista');
    assert.ok(await bv.getByRole('heading', { name: 'No Ponto Rio' }).isVisible(), 'a capa mostra a logo "No Ponto Rio"');
    for (const t of ['Gabinete do Vereador Pedro Duarte', 'Ônibus, BRT e VLT ao vivo, com metrô, trem e barcas no mesmo mapa', 'Painel de Dados', 'Página inicial', 'Ir direto para o mapa']) {
      assert.ok((await bv.textContent()).replace(/\s+/g, ' ').includes(t), `a capa mostra "${t}"`);
    }
    await bv.getByPlaceholder('Linha, bairro ou estação').waitFor();
    await bv.getByRole('button', { name: /Começar/ }).click();
    await pagina.waitForFunction(() => document.querySelector('[data-boas-vindas]')?.dataset.boasVindas === 'perto');
    assert.match(await bv.textContent(), /Passo 1 de 2/i);
    assert.match(await bv.textContent(), /Não guardamos onde você esteve/);
    await bv.getByRole('button', { name: 'Agora não' }).click();
    assert.match(await bv.textContent(), /Passo 2 de 2/i);
    assert.match(await bv.textContent(), /Qualidade, alertas e fiscalização em tempo real/i);
    await bv.getByRole('button', { name: /Continuar/ }).click();
    assert.match(await bv.textContent(), /Pronto/i);
    assert.match(await bv.textContent(), /Localização:\s*Desligada/);
    await bv.getByRole('button', { name: 'Ver o mapa', exact: true }).click();
    await bv.waitFor({ state: 'detached' });
    assert.equal(await pagina.evaluate(() => localStorage.getItem('mapa-boas-vindas')), '1');
    // recarregar: não abre de novo
    await pagina.reload({ waitUntil: 'domcontentloaded' });
    await mapaPronto(pagina);
    await pagina.waitForTimeout(1200);
    assert.equal(await pagina.locator('[data-boas-vindas]').count(), 0);
    // Menu → Ver apresentação: abre de novo; Esc fecha
    await painel(pagina).getByRole('button', { name: /^Menu$/ }).click();
    await pagina.getByRole('navigation', { name: 'Menu rápido' }).getByText('Ver apresentação', { exact: true }).click();
    await pagina.locator('[data-boas-vindas]').waitFor({ state: 'visible' });
    await pagina.keyboard.press('Escape');
    await pagina.locator('[data-boas-vindas]').waitFor({ state: 'detached' });
  } finally {
    await ctx.close();
  }
});

test('boas-vindas: "Pular" e "Ir direto para o mapa" fecham e lembram; o botão da capa também funciona no celular', async () => {
  for (const [largura, altura, toque, fechar] of [[1280, 800, false, /Pular/], [390, 844, true, /Ir direto para o mapa/]]) {
    const { ctx, pagina } = await abrirMapa(navegador, { largura, altura, toque, primeiraVisita: true });
    try {
      const bv = pagina.locator('[data-boas-vindas]');
      await bv.waitFor({ state: 'visible', timeout: 10_000 });
      const caixa = await bv.boundingBox();
      assert.ok(caixa.y >= 0 && caixa.y + caixa.height <= altura + 1, `a capa cabe em ${largura}x${altura} sem rolar a página`);
      await bv.getByRole(fechar.source.includes('Pular') ? 'button' : 'button', { name: fechar }).or(bv.getByRole('link', { name: fechar })).first().click();
      await bv.waitFor({ state: 'detached' });
      assert.equal(await pagina.evaluate(() => localStorage.getItem('mapa-boas-vindas')), '1');
    } finally {
      await ctx.close();
    }
  }
});

test('boas-vindas: a busca da capa abre uma linha e fecha a apresentação', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 800, primeiraVisita: true });
  try {
    const bv = pagina.locator('[data-boas-vindas]');
    await bv.waitFor({ state: 'visible', timeout: 10_000 });
    await bv.getByPlaceholder('Linha, bairro ou estação').fill('474');
    await bv.getByRole('option').first().or(bv.getByRole('button', { name: /474/ })).first().click();
    await bv.waitFor({ state: 'detached' });
    await pagina.locator('.mv-linha').waitFor({ timeout: 20_000 });
    assert.match(await pagina.locator('.mv-linha').textContent(), /474/);
  } finally {
    await ctx.close();
  }
});

// --- 3. painel: aba "›", "Suas linhas" e Rankings dentro do mapa --------------------------------------------
test('painel recolhido deixa uma aba "›" na borda esquerda (alvo de 44 px, dica "Abrir painel") que reabre o painel', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 800 });
  try {
    await pagina.getByRole('button', { name: 'Recolher o painel e ver o mapa inteiro' }).click();
    const aba = pagina.getByRole('button', { name: 'Abrir painel' });
    await aba.waitFor({ state: 'visible' });
    assert.equal(await aba.getAttribute('data-dica'), 'Abrir painel');
    const caixa = await aba.boundingBox();
    assert.ok(caixa.x <= 1, 'colada na borda esquerda');
    assert.ok(caixa.height >= 44, 'pelo menos 44 px de altura');
    // a área de toque passa de 44 px de largura (a parte visível é menor): clicar 40 px adentro ainda abre
    await pagina.mouse.click(40, caixa.y + caixa.height / 2);
    await painel(pagina).getByRole('button', { name: /^Menu$/ }).waitFor();
  } finally {
    await ctx.close();
  }
});

test('"Suas linhas": a linha guardada (★) aparece com a pílula colorida e o nome, e abre a linha ao tocar', async () => {
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript(() => localStorage.setItem('painel-mapa-favoritas', JSON.stringify(['474'])));
  const pagina = await ctx.newPage();
  await redirecionarApi(pagina);
  try {
    await pagina.goto(BASE + '/mapa/', { waitUntil: 'domcontentloaded' });
    await mapaPronto(pagina);
    const linha = pagina.locator('.mv-favorita').first();
    await linha.waitFor({ timeout: 20_000 });
    await pagina.waitForFunction(() => /\S/.test(document.querySelector('.mv-favorita__nome')?.textContent ?? ''), null, { timeout: 20_000 });
    assert.match(await linha.locator('.mv-favorita__nome').textContent(), /Jacaré.*Copacabana/i, 'nome da linha ao lado do número');
    assert.equal((await linha.locator('.mv-badge').first().textContent()).trim(), '474');
    await linha.click();
    await pagina.locator('.mv-linha').waitFor({ timeout: 20_000 });
  } finally {
    await ctx.close();
  }
});

test('Rankings dentro do painel: abas Qualidade (IQT) e Ranking de espera, clicar na linha a abre no mapa e Voltar retorna', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 800 });
  try {
    await painel(pagina).getByRole('button', { name: /^Menu$/ }).click();
    await pagina.getByRole('navigation', { name: 'Menu rápido' }).getByText('Rankings', { exact: true }).click();
    await pagina.getByRole('tab', { name: /Qualidade \(IQT\)/ }).waitFor();
    assert.equal(new URL(pagina.url()).pathname, '/mapa/', 'não saiu do mapa');
    await pagina.locator('.mvr-lista li, .mvr-lista > *').first().waitFor({ timeout: 20_000 });
    const tabs = await pagina.getByRole('tab').allTextContents();
    assert.ok(tabs.some((t) => /Ranking de espera/.test(t)));
    await pagina.getByRole('tab', { name: /Ranking de espera/ }).click();
    await pagina.getByRole('button', { name: /Mais regulares/ }).waitFor();
    await pagina.getByRole('button', { name: /Mais regulares/ }).click();
    // tocar numa linha abre a linha no mapa (seleciona e foca)
    await pagina.locator('.mvr-lista button').first().click();
    await pagina.locator('.mv-linha').waitFor({ timeout: 20_000 });
    // Voltar do menu: Menu → Rankings → Voltar
    await pagina.getByRole('button', { name: /Voltar|Fechar a linha/ }).first().click();
    await painel(pagina).getByRole('button', { name: /^Menu$/ }).click();
    await pagina.getByRole('navigation', { name: 'Menu rápido' }).getByText('Rankings', { exact: true }).click();
    await pagina.getByRole('button', { name: 'Voltar ao Menu' }).first().click();
    await pagina.getByRole('navigation', { name: 'Menu rápido' }).waitFor(); // o Voltar do ranking leva ao Menu
    assert.equal(await pagina.getByRole('tab').count(), 0, 'saiu da tela de rankings');
  } finally {
    await ctx.close();
  }
});

// --- 4. Radar de atrasos e lentidão ----------------------------------------------------------------------
test('Radar: botão na régua (aria-pressed), painel com linhas críticas, retenção medida em três leituras (pontos nativos no mapa) e desligar', async () => {
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 800 } });
  const pagina = await ctx.newPage();
  const controle = await controlarVivo(pagina);
  try {
    await pagina.goto(BASE + '/mapa/');
    await mapaPronto(pagina);
    const botao = pagina.locator('button.mv-controle--radar'); // o painel do Radar também tem um botão com esse nome (desligar)
    assert.equal(await botao.getAttribute('data-dica'), 'Radar de trânsito');
    assert.equal(await botao.getAttribute('aria-pressed'), 'false');
    // seis ônibus de três linhas quase parados no mesmo cruzamento, medidos em três leituras do GPS, 60 s uma da outra (dois intervalos seguidos abaixo de 5 km/h)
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
    controle.definir(retrato(0, 0));
    await controle.buscar();
    await pagina.waitForTimeout(600);
    await botao.click();
    assert.equal(await botao.getAttribute('aria-pressed'), 'true');
    const radar = pagina.getByRole('region', { name: 'Radar de trânsito' });
    await radar.waitFor({ timeout: 10_000 });
    assert.match(await radar.textContent(), /GPS da Prefeitura/);
    // Com o Radar desligado o mapa pede só clusters: a primeira leitura inteira sai um instante DEPOIS de ligar.
    await controle.chegouInteiro();
    assert.match(await radar.textContent(), /Medindo/, 'com uma leitura só ainda não dá para medir retenção');
    controle.definir(retrato(4, 60_000));
    await controle.buscar();
    await controle.chegouInteiro();
    assert.match(await radar.textContent(), /Medindo/, 'um só intervalo lento ainda não basta');
    controle.definir(retrato(8, 120_000));
    await controle.buscar();
    // Com a máquina ocupada (teste completo) a leitura pode demorar a ser registrada: repete a busca (o mesmo retrato não conta duas vezes).
    for (let tentativa = 0; tentativa < 5; tentativa++) {
      if (await radar.getByText(/6 ônibus quase parados/).isVisible()) break;
      await radar.getByText(/6 ônibus quase parados/).waitFor({ timeout: 8_000 }).catch(() => controle.buscar());
    }
    await radar.getByText(/6 ônibus quase parados/).waitFor({ timeout: 10_000 });
    // o ponto de retenção é desenhado no próprio canvas do mapa (camada nativa), não por marcador HTML
    const noMapa = () => pagina.evaluate(() => {
      const mapa = document.querySelector('.mv__mapa').__mapa;
      return mapa.queryRenderedFeatures({ layers: ['radar-nucleo'] }).filter((f) => f.properties.tipo === 'retencao').length;
    });
    await pagina.evaluate(() => document.querySelector('.mv__mapa').__mapa.jumpTo({ center: [-43.2, -22.9], zoom: 15 }));
    await pagina.waitForFunction(() => document.querySelector('.mv__mapa').__mapa.queryRenderedFeatures({ layers: ['radar-nucleo'] }).length > 0, null, { timeout: 10_000 });
    assert.ok((await noMapa()) > 0, 'ponto de retenção desenhado no canvas do mapa');
    assert.equal(await pagina.locator('.mv-rd').count(), 0, 'nenhum marcador HTML de radar (eles "voavam" no zoom)');
    // desligar pelo X do painel e pelo botão da régua
    await radar.getByRole('button', { name: /Fechar|Desligar/ }).first().click();
    await radar.waitFor({ state: 'detached' });
    assert.equal(await botao.getAttribute('aria-pressed'), 'false');
    // a fonte esvazia um instante depois do painel sair (o mapa processa o setData em segundo plano)
    await pagina.waitForFunction(() => document.querySelector('.mv__mapa').__mapa.queryRenderedFeatures({ layers: ['radar-nucleo'] }).length === 0, null, { timeout: 8000 });
    assert.equal(await noMapa(), 0, 'sem pontos de radar no mapa com o Radar desligado');
    await botao.click();
    await radar.waitFor();
    await botao.click();
    await radar.waitFor({ state: 'detached' });
  } finally {
    await ctx.close();
  }
});

test('Radar: com o GPS da Prefeitura congelado, avisa há quanto tempo não vem leitura (não fica em "Medindo…" nem diz que os ônibus andam)', async () => {
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 800 } });
  const pagina = await ctx.newPage();
  const controle = await controlarVivo(pagina);
  try {
    await pagina.goto(BASE + '/mapa/');
    await mapaPronto(pagina);
    const real = await controle.real();
    controle.definir({ ...real, gerado_em: new Date(Date.now() - 10 * 60_000).toISOString() });
    await pagina.locator('button.mv-controle--radar').click();
    await controle.chegouInteiro();
    const radar = pagina.getByRole('region', { name: 'Radar de trânsito' });
    await radar.getByText(/Sem leitura nova do GPS há .*O Radar volta a medir/).waitFor({ timeout: 10_000 });
    assert.doesNotMatch(await radar.textContent(), /Medindo|estão andando/);
  } finally {
    await ctx.close();
  }
});

// --- 5. ônibus Realista (3D) ------------------------------------------------------------------------------
test('Realista: Pílula é o padrão; "Realista" inclina a câmera e desenha blocos 3D com prédios em volume; voltar à Pílula desfaz', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 800 });
  try {
    await pagina.getByRole('button', { name: /Camadas do mapa/ }).click();
    assert.equal(await pagina.getByRole('button', { name: 'Pílula', exact: true }).getAttribute('aria-pressed'), 'true', 'a pílula continua sendo o padrão');
    assert.equal(await pagina.getByRole('button', { name: 'Realista', exact: true }).getAttribute('aria-pressed'), 'false');
    await pagina.getByRole('button', { name: 'Realista', exact: true }).click();
    await pagina.keyboard.press('Escape');
    const v = await pagina.evaluate(async () => {
      const m = document.querySelector('.mv__mapa').__mapa;
      m.jumpTo({ center: [-43.1835, -22.9055], zoom: 14.2 });
      await Promise.race([new Promise((r) => m.once('idle', r)), new Promise((r) => setTimeout(r, 1500))]); // com os ônibus em movimento o mapa quase nunca fica ocioso: espera limitada
      await new Promise((r) => setTimeout(r, 1500));
      const f = m.querySourceFeatures('v-cidade').find((x) => !x.properties.point_count && x.properties.modo === 'onibus');
      m.jumpTo({ center: f.geometry.coordinates, zoom: 17, pitch: 55 });
      return { coords: f.geometry.coordinates };
    });
    await pagina.waitForFunction(() => document.querySelector('.mv__mapa').__mapa.querySourceFeatures('bus3d').length >= 3, null, { timeout: 15_000 });
    const r = await pagina.evaluate(() => {
      const m = document.querySelector('.mv__mapa').__mapa;
      const l = m.getLayer('bus3d');
      return { tipo: l.type, pitch: m.getPitch(), predios: Boolean(m.getLayer('predios-3d')), partes: [...new Set(m.querySourceFeatures('bus3d').map((f) => f.properties.parte))].sort(), altura: Math.max(...m.querySourceFeatures('bus3d').map((f) => f.properties.h)) };
    });
    assert.equal(r.tipo, 'fill-extrusion');
    assert.ok(r.pitch > 20, `câmera inclinada (${r.pitch}°)`);
    assert.ok(r.predios, 'prédios do mapa-base em volume');
    assert.deepEqual(r.partes, ['corpo', 'frente', 'teto']);
    // todo ônibus da tela ganha o seu bloco (não só os primeiros da lista da cidade)
    const semBloco = await pagina.evaluate(() => {
      const m = document.querySelector('.mv__mapa').__mapa;
      const b = m.getBounds();
      const unicos = new Map(m.querySourceFeatures('v-anim').filter((f) => !f.properties.point_count && b.contains(f.geometry.coordinates)).map((f) => [f.properties.linha + '|' + f.properties.ordem, f]));
      const corpos = m.querySourceFeatures('bus3d').filter((f) => f.properties.parte === 'corpo').map((f) => f.geometry.coordinates[0][0]);
      const perto = (a, c) => Math.hypot((a[0] - c[0]) * 102600, (a[1] - c[1]) * 110540);
      const faltam = [...unicos.values()].filter((v) => !corpos.some((c) => perto(v.geometry.coordinates, c) < 40));
      return { total: unicos.size, faltam: faltam.length };
    });
    assert.ok(semBloco.total >= 1 && semBloco.faltam / semBloco.total <= 0.25, `ônibus da tela sem bloco 3D: ${semBloco.faltam} de ${semBloco.total}`);
    assert.ok(r.altura > 2, 'o ônibus tem altura');
    // volta à pílula: os blocos somem
    await pagina.getByRole('button', { name: /Camadas do mapa/ }).click();
    await pagina.getByRole('button', { name: 'Pílula', exact: true }).click();
    await pagina.waitForFunction(() => document.querySelector('.mv__mapa').__mapa.querySourceFeatures('bus3d').length === 0, null, { timeout: 10_000 });
    assert.equal(v.coords.length, 2);
  } finally {
    await ctx.close();
  }
});

test('Realista não liga com "reduzir movimento": o botão fica desligado e explica', async () => {
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const pagina = await ctx.newPage();
  await redirecionarApi(pagina);
  try {
    await pagina.goto(BASE + '/mapa/', { waitUntil: 'domcontentloaded' });
    await mapaPronto(pagina);
    await pagina.getByRole('button', { name: /Camadas do mapa/ }).click();
    const realista = pagina.getByRole('button', { name: 'Realista', exact: true });
    assert.equal(await realista.isDisabled(), true);
    assert.match((await realista.getAttribute('data-dica')) ?? '', /reduzir movimento/);
  } finally {
    await ctx.close();
  }
});

// --- Casa e Trabalho: cores, 1 clique para fechar, Esquecer de verdade, sem o texto de privacidade ------------
const luminancia = (rgb) => {
  const [r, g, b] = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contraste = (a, b) => { const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const rgbDe = (css) => css.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);

for (const tema of ['claro', 'escuro']) {
  test(`Casa e Trabalho (${tema}): selecionado com contraste AA, segundo toque fecha, Esquecer limpa de verdade`, async () => {
    const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 800, tema });
    try {
      await pagina.evaluate(() => localStorage.setItem('painel-mapa-lugares', JSON.stringify({ v: 1, casa: { lat: -22.9068, lon: -43.1729 }, trabalho: null })));
      await pagina.reload({ waitUntil: 'domcontentloaded' });
      await mapaPronto(pagina);
      const casa = painel(pagina).getByRole('button', { name: /perto de Casa|^Casa/ });
      await casa.click();
      await pagina.waitForFunction(() => document.querySelector('.mv-lugares .mv-atalho[aria-pressed="true"]'));
      const cores = await casa.evaluate((el) => { const e = getComputedStyle(el); return { fundo: e.backgroundColor, texto: e.color }; });
      assert.ok(contraste(rgbDe(cores.fundo), rgbDe(cores.texto)) >= 4.5, `contraste ${JSON.stringify(cores)}`);
      // Esquecer Casa: some o marcador e o lugar sai do aparelho
      await painel(pagina).getByRole('button', { name: /Esquecer Casa/ }).click();
      await pagina.waitForFunction(() => !document.querySelector('.mv-eu'));
      assert.equal(await pagina.evaluate(() => JSON.parse(localStorage.getItem('painel-mapa-lugares')).casa), null);
      // Trabalho não definido: 1º toque abre o campo de endereço (sem o texto de privacidade), 2º toque fecha
      const trabalho = painel(pagina).getByRole('button', { name: /perto de Trabalho|^Trabalho/ });
      await trabalho.click();
      await pagina.getByRole('group', { name: 'Definir Trabalho' }).waitFor();
      assert.equal(await pagina.getByText(/serviço de endereços do OpenStreetMap/).count(), 0);
      await trabalho.click();
      await pagina.getByRole('group', { name: 'Definir Trabalho' }).waitFor({ state: 'detached' });
      assert.equal(await trabalho.getAttribute('aria-pressed'), 'false');
    } finally {
      await ctx.close();
    }
  });
}

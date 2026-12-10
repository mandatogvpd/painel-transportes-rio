// Testes de navegador do /mapa/ (Chrome ou Edge do computador, via playwright-core).
// Rodar:  npm run e2e   (com o site no ar: BASE_URL, padrão http://127.0.0.1:8788 = wrangler pages dev)
// Não fazem parte do `npm run testar` (que só roda testes de Node): precisam de navegador e internet.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { abrirMapa, abrirNavegador, BASE, controlarVivo, decodificarPolilinha, irParaVeiculo, redirecionarApi } from './ajudas.mjs';

let navegador;
before(async () => {
  navegador = await abrirNavegador();
});
after(async () => {
  await navegador?.close();
});

const cursor = (pagina) => pagina.evaluate(() => document.querySelector('.mv__mapa canvas').style.cursor);
const anel = (pagina, tipo) =>
  pagina.evaluate((t) => document.querySelector('.mv__mapa').__mapa.querySourceFeatures('v-dest').filter((f) => f.properties.tipo === t).length, tipo);

// --- 1. clique e hover nos veículos ----------------------------------------------------------------
for (const modo of ['onibus', 'vlt']) {
  test(`clicar num ${modo} abre o cartão na hora, com cursor de mão e anel no hover (hitbox de 14 px)`, async () => {
    const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 800 });
    try {
      const v = await irParaVeiculo(pagina, { zoom: 15.5, modo });
      // 9 px ao lado do centro do ícone: só acerta por causa da folga de clique
      const alvoX = v.tela.x + 9;
      const alvoY = v.tela.y - 6;
      await pagina.mouse.move(alvoX, alvoY);
      await pagina.waitForTimeout(500);
      assert.equal(await cursor(pagina), 'pointer', 'o cursor vira mão sobre o veículo');
      assert.ok((await anel(pagina, 'hover')) >= 1, 'o veículo sob o mouse ganha um anel de destaque');
      await pagina.mouse.click(alvoX, alvoY);
      const cartao = pagina.locator('.mv-veiculo');
      await cartao.waitFor({ state: 'visible', timeout: 3000 });
      const caixa = await cartao.boundingBox();
      const painel = await pagina.locator('.mv-painel').boundingBox();
      assert.ok(caixa.y >= painel.y - 1 && caixa.y + Math.min(caixa.height, 220) <= painel.y + painel.height, 'o topo do cartão (letreiro e status) aparece sem precisar rolar o painel');
      assert.match(await cartao.textContent(), /linha/i);
      assert.ok((await anel(pagina, 'sel')) >= 1, 'o veículo selecionado fica marcado no mapa');
      await pagina.mouse.move(640, 20); // sai do mapa (barra do topo): o cursor volta ao normal
      await pagina.waitForTimeout(400);
      assert.equal(await cursor(pagina), '', 'fora do veículo o cursor volta ao normal');
    } finally {
      await ctx.close();
    }
  });
}

test('depois de trocar o tema (setStyle), os veículos continuam clicáveis', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 800, tema: 'claro' });
  try {
    await pagina.locator('[data-mapa-tema]').click();
    await pagina.waitForFunction(() => document.documentElement.dataset.theme === 'dark'); // a troca vem com esmaecer curto
    await pagina.waitForFunction(() => document.querySelector('.mv__mapa').__mapa.getSource('v-cidade') && document.querySelector('.mv__mapa').__mapa.isStyleLoaded(), null, { timeout: 30_000 });
    await pagina.waitForFunction(() => document.querySelector('.mv__mapa').__mapa.querySourceFeatures('v-cidade').length > 20, null, { timeout: 30_000 });
    const v = await irParaVeiculo(pagina, { zoom: 15.5 });
    await pagina.mouse.click(v.tela.x + 4, v.tela.y + 4);
    await pagina.locator('.mv-veiculo').waitFor({ state: 'visible', timeout: 3000 });
  } finally {
    await ctx.close();
  }
});

test('no celular o toque num ônibus (folga maior) abre o cartão', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 390, altura: 844, toque: true });
  try {
    const v = await irParaVeiculo(pagina, { zoom: 15.5, rodape: 500 });
    await pagina.touchscreen.tap(v.tela.x + 10, v.tela.y - 7);
    await pagina.locator('.mv-veiculo').waitFor({ state: 'visible', timeout: 3000 });
  } finally {
    await ctx.close();
  }
});

// --- 2. movimento: retrato repetido ou fora de ordem não faz o veículo voltar --------------------------
async function prepararVeiculoEmLinha(pagina, controle) {
  const real = await controle.real();
  const T0 = Date.parse(real.gerado_em);
  // Uma linha com traçado em que haja um veículo com código.
  for (const linhaV of real.v) {
    const [i, sentido, , , , , ordem] = linhaV;
    if (!ordem || (sentido !== 0 && sentido !== 1)) continue;
    const r = await fetch(`${BASE}/dados/vivo/linhas/${encodeURIComponent(real.linhas[i])}.json`);
    if (!r.ok) continue;
    const dados = await r.json();
    const s = dados.sentidos.find((x) => x.id === sentido);
    if (!s) continue;
    const t = decodificarPolilinha(s.tracado);
    // dois pontos do traçado a ~250 m um do outro, no meio da linha
    const meio = Math.floor(t.length / 2);
    let j = meio;
    const m = (a, b) => Math.hypot((b[0] - a[0]) * 102600, (b[1] - a[1]) * 110540);
    while (j < t.length - 1 && m(t[meio], t[j]) < 250) j++;
    if (j >= t.length - 1 || m(t[meio], t[j]) > 450) continue;
    return { real, T0, i, sentido, ordem, linha: real.linhas[i], P1: t[meio], P2: t[j], rumo: linhaV[4] };
  }
  throw new Error('Sem veículo com traçado para o teste');
}

const retratoCom = (v, geradoMs, ponto, idadeS) => {
  const base = { ...v.real, gerado_em: new Date(geradoMs).toISOString() };
  base.v = v.real.v.filter((x) => x[6] !== v.ordem).concat([[v.i, v.sentido, ponto[1], ponto[0], v.rumo, idadeS, v.ordem]]);
  return base;
};

// querySourceFeatures repete a feição de quem cruza a divisa de dois blocos do mapa e, no instante em que a fonte é atualizada,
// as cópias podem estar em versões diferentes. Só vale a leitura em que todas as cópias concordam (senão, tenta de novo).
const posicaoDe = async (pagina, ordem) => {
  let ultima = null;
  for (let k = 0; k < 8; k++) {
    const copias = await pagina.evaluate((o) => document.querySelector('.mv__mapa').__mapa.querySourceFeatures('v-cidade').filter((x) => x.properties.ordem === o).map((x) => x.geometry.coordinates), ordem);
    if (!copias.length) return null;
    ultima = copias[0];
    if (copias.every((c) => c[0] === copias[0][0] && c[1] === copias[0][1])) return ultima;
    await pagina.waitForTimeout(60);
  }
  return ultima;
};
const metros = (a, b) => Math.hypot((b[0] - a[0]) * 102600, (b[1] - a[1]) * 110540);

test('veículo com retrato repetido ou fora de ordem NÃO volta para trás (sem movimento, determinístico)', async () => {
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const pagina = await ctx.newPage();
  const controle = await controlarVivo(pagina);
  try {
    await pagina.goto(BASE + '/mapa/');
    await pagina.waitForFunction(() => document.querySelector('.mv__mapa')?.__mapa?.getSource?.('v-cidade'), null, { timeout: 60_000 });
    const v = await prepararVeiculoEmLinha(pagina, controle);
    const G = v.T0 + 120_000;
    // A: v em P1. B: 30 s depois, v em P2 (avançou). C: pacote velho (sinal anterior ao de B) com v de volta em P1. D: B de novo.
    controle.definir(retratoCom(v, G, v.P1, 5));
    await controle.buscar();
    await pagina.evaluate(([c]) => document.querySelector('.mv__mapa').__mapa.jumpTo({ center: c, zoom: 15 }), [v.P1]);
    await pagina.waitForTimeout(1500);
    const emA = await posicaoDe(pagina, v.ordem);
    assert.ok(emA && metros(emA, v.P1) < 15, 'A: o veículo aparece em P1');
    controle.definir(retratoCom(v, G + 30_000, v.P2, 5));
    await controle.buscar();
    await pagina.waitForTimeout(1200);
    const emB = await posicaoDe(pagina, v.ordem);
    assert.ok(metros(emB, v.P2) < 15, 'B: avançou até P2');
    controle.definir(retratoCom(v, G + 60_000, v.P1, 70)); // sinal de G-10: mais velho que o de B
    await controle.buscar();
    await pagina.waitForTimeout(1200);
    const emC = await posicaoDe(pagina, v.ordem);
    assert.ok(metros(emC, v.P2) < 15, `C (fora de ordem): continua em P2, não voltou (${Math.round(metros(emC, v.P1))} m de P1)`);
    controle.definir(retratoCom(v, G + 90_000, v.P2, 65)); // o mesmo sinal de B (mesma hora)
    await controle.buscar();
    await pagina.waitForTimeout(1200);
    const emD = await posicaoDe(pagina, v.ordem);
    assert.ok(metros(emD, v.P2) < 15, 'D (hora repetida): continua em P2');
    // e GPS tremendo (a menos de 15 m) não mexe no ícone
    const tremido = [v.P2[0] + 6 / 102600, v.P2[1] + 6 / 110540];
    controle.definir(retratoCom(v, G + 120_000, tremido, 5));
    await controle.buscar();
    await pagina.waitForTimeout(1200);
    const emE = await posicaoDe(pagina, v.ordem);
    assert.ok(metros(emE, v.P2) < 1, 'E (ruído de GPS): o ícone fica quieto');
  } finally {
    await ctx.close();
  }
});

test('com movimento ligado o veículo só anda para a frente, desacelera e para na posição lida', async () => {
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 800 } });
  const pagina = await ctx.newPage();
  const controle = await controlarVivo(pagina);
  try {
    await pagina.goto(BASE + '/mapa/');
    await pagina.waitForFunction(() => document.querySelector('.mv__mapa')?.__mapa?.getSource?.('v-cidade'), null, { timeout: 60_000 });
    const v = await prepararVeiculoEmLinha(pagina, controle);
    const G = v.T0 + 120_000;
    controle.definir(retratoCom(v, G, v.P1, 5));
    await controle.buscar();
    await pagina.evaluate(([c]) => document.querySelector('.mv__mapa').__mapa.jumpTo({ center: c, zoom: 16 }), [v.P1]);
    await pagina.waitForTimeout(2500); // baixa o traçado das linhas na tela
    controle.definir(retratoCom(v, G + 20_000, v.P2, 5));
    await controle.buscar();
    const total = metros(v.P1, v.P2);
    const proj = (p) => ((p[0] - v.P1[0]) * 102600 * (v.P2[0] - v.P1[0]) * 102600 + (p[1] - v.P1[1]) * 110540 * (v.P2[1] - v.P1[1]) * 110540) / (total * total);
    const amostras = [];
    for (let k = 0; k < 40; k++) {
      const p = await posicaoDe(pagina, v.ordem);
      if (p) amostras.push(proj(p));
      await pagina.waitForTimeout(500);
    }
    for (let k = 1; k < amostras.length; k++) assert.ok(amostras[k] >= amostras[k - 1] - 0.01, `voltou: ${amostras[k - 1].toFixed(3)} -> ${amostras[k].toFixed(3)}`);
    assert.ok(Math.max(...amostras) <= 1.02, 'nunca passa da posição lida (não extrapola)');
    assert.ok(amostras.some((a) => a > 0.2 && a < 0.9), 'passou por posições intermediárias (deslizou)');
    assert.ok(amostras.at(-1) > 0.97, 'chegou à posição lida');
    // retrato velho depois da chegada: não volta
    controle.definir(retratoCom(v, G + 60_000, v.P1, 70));
    await controle.buscar();
    await pagina.waitForTimeout(1500);
    assert.ok(proj(await posicaoDe(pagina, v.ordem)) > 0.97, 'retrato antigo não puxa o veículo de volta');
  } finally {
    await ctx.close();
  }
});

// --- 2b. Seguir este ônibus: a câmera acompanha o veículo quadro a quadro (e não só a cada leitura) -------------
test('seguir este ônibus: o centro do mapa anda junto com o veículo, mostra "Seguindo … Parar" e solta ao arrastar', async () => {
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 800 } });
  const pagina = await ctx.newPage();
  const controle = await controlarVivo(pagina);
  try {
    await pagina.goto(BASE + '/');
    await pagina.waitForFunction(() => document.querySelector('.mv__mapa')?.__mapa?.getSource?.('v-cidade'), null, { timeout: 60_000 });
    const v = await prepararVeiculoEmLinha(pagina, controle);
    const G = v.T0 + 120_000;
    controle.definir(retratoCom(v, G, v.P1, 5));
    await controle.buscar();
    await pagina.evaluate(([c]) => document.querySelector('.mv__mapa').__mapa.jumpTo({ center: c, zoom: 16 }), [v.P1]);
    await pagina.waitForTimeout(2500);
    // clica no ônibus (posição na tela) e pede para seguir
    const tela = await pagina.evaluate(([c]) => {
      const el = document.querySelector('.mv__mapa');
      const p = el.__mapa.project(c);
      const r = el.getBoundingClientRect();
      return { x: r.left + p.x, y: r.top + p.y };
    }, [v.P1]);
    await pagina.mouse.click(tela.x, tela.y);
    await pagina.locator('.mv-veiculo').waitFor({ state: 'visible', timeout: 3000 });
    await pagina.getByRole('button', { name: /Seguir este ônibus/ }).click();
    const pilula = pagina.locator('.mv-seguindo');
    await pilula.waitFor({ state: 'visible', timeout: 3000 });
    assert.match((await pilula.textContent()).replace(/\s+/g, ' '), /Seguindo .*Parar/);
    await pagina.waitForTimeout(1200); // a câmera chega até o ônibus
    // nova leitura: o ônibus anda uns 250 a 450 m em ~20 s; o centro do mapa tem que ir junto, o tempo todo
    controle.definir(retratoCom(v, G + 20_000, v.P2, 5));
    await controle.buscar();
    const centro = () => pagina.evaluate(() => { const c = document.querySelector('.mv__mapa').__mapa.getCenter(); return [c.lng, c.lat]; });
    const inicio = await centro();
    let seguiu = 0;
    let amostras = 0;
    let maxDistancia = 0;
    for (let k = 0; k < 36; k++) {
      const p = await posicaoDe(pagina, v.ordem);
      const c = await centro();
      if (p) {
        const d = metros(p, c);
        amostras++;
        if (d < 25) seguiu++;
        maxDistancia = Math.max(maxDistancia, metros(inicio, c));
      }
      await pagina.waitForTimeout(400);
    }
    assert.ok(maxDistancia > 150, `o centro do mapa andou com o ônibus (foi ${Math.round(maxDistancia)} m)`);
    assert.ok(seguiu / amostras >= 0.9, `o centro ficou a menos de 25 m do ônibus em ${seguiu} de ${amostras} quadros`);
    // arrastar o mapa solta o ônibus e some a pílula
    await pagina.mouse.move(700, 420);
    await pagina.mouse.down();
    await pagina.mouse.move(760, 460, { steps: 5 });
    await pagina.mouse.up();
    await pilula.waitFor({ state: 'hidden', timeout: 3000 });
    // "Parar" também solta, e o mapa deixa de andar
    await pagina.getByRole('button', { name: /Seguir este ônibus/ }).click();
    await pilula.waitFor({ state: 'visible', timeout: 3000 });
    await pilula.getByRole('button', { name: 'Parar' }).click();
    await pilula.waitFor({ state: 'hidden', timeout: 3000 });
    const parado = await centro();
    controle.definir(retratoCom(v, G + 60_000, v.P1, 5));
    await controle.buscar();
    await pagina.waitForTimeout(2500);
    assert.ok(metros(parado, await centro()) < 5, 'depois de "Parar" a câmera não anda mais com o ônibus');
  } finally {
    await ctx.close();
  }
});

// --- 3. a atualização em segundo plano não reseta a rolagem da barra lateral -----------------------------
test('a atualização de 30 s não reseta o scroll da barra lateral nem remonta a lista de pontos', async () => {
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 640 }, geolocation: { latitude: -22.9055, longitude: -43.1835 }, permissions: ['geolocation'] });
  const pagina = await ctx.newPage();
  const controle = await controlarVivo(pagina);
  try {
    await pagina.goto(BASE + '/mapa/');
    await pagina.waitForFunction(() => document.querySelector('.mv__mapa')?.__mapa?.getSource?.('v-cidade'), null, { timeout: 60_000 });
    await pagina.getByRole('button', { name: /minha localização/i }).first().click();
    await pagina.waitForSelector('.mv-pontos li', { timeout: 30_000 });
    const rolagem = () => pagina.evaluate(() => document.querySelector('.mv-painel__corpo').scrollTop);
    const rolavel = await pagina.evaluate(() => { const c = document.querySelector('.mv-painel__corpo'); return c.scrollHeight - c.clientHeight; });
    assert.ok(rolavel > 120, `o painel precisa ter o que rolar (${rolavel})`);
    await pagina.evaluate(() => {
      document.querySelector('.mv-painel__corpo').scrollTop = 120;
      document.querySelector('.mv-pontos').dataset.marca = 'x';
    });
    assert.equal(await rolagem(), 120);
    const real = await controle.real();
    for (let n = 1; n <= 3; n++) {
      controle.definir({ ...real, gerado_em: new Date(Date.parse(real.gerado_em) + n * 60_000).toISOString(), total: real.total - n, v: real.v.filter((_, i) => i % (7 + n) !== 0) });
      await controle.buscar();
      await pagina.waitForTimeout(600);
      assert.equal(await rolagem(), 120, `retrato ${n}: a rolagem ficou onde estava`);
    }
    assert.equal(await pagina.evaluate(() => document.querySelector('.mv-pontos')?.dataset.marca), 'x', 'a lista de pontos não foi remontada');
    // o texto do retrato mudou (os dados reativos atualizaram)...
    assert.match(await pagina.locator('.mv-status').first().textContent(), /ônibus agora/);
    // ...e a própria pessoa ainda consegue rolar até o topo
    await pagina.evaluate(() => { document.querySelector('.mv-painel__corpo').scrollTop = 0; });
    await pagina.waitForTimeout(200);
    await controle.buscar();
    assert.equal(await rolagem(), 0);
  } finally {
    await ctx.close();
  }
});

// --- 4. cartões dos pontos próximos e atalhos ----------------------------------------------------------
test('"Perto de mim" mostra os cartões dos pontos acima da dobra, com linhas em pílulas, e abre o letreiro', async () => {
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 720 }, geolocation: { latitude: -22.9055, longitude: -43.1835 }, permissions: ['geolocation'] });
  const pagina = await ctx.newPage();
  await redirecionarApi(pagina);
  try {
    await pagina.goto(BASE + '/mapa/');
    await pagina.getByRole('button', { name: /minha localização/i }).first().click();
    const primeiro = pagina.locator('.mv-ponto-cartao').first();
    await primeiro.waitFor({ state: 'visible', timeout: 30_000 });
    const caixa = await primeiro.boundingBox();
    assert.ok(caixa.y + caixa.height < 720, 'o primeiro cartão está acima da dobra');
    assert.ok(caixa.height >= 44);
    assert.ok((await primeiro.locator('.mv-badge').count()) >= 1, 'o cartão mostra as linhas em pílulas');
    await primeiro.click();
    await pagina.locator('.mv-letreiro').waitFor({ state: 'visible', timeout: 30_000 });
  } finally {
    await ctx.close();
  }
});

// --- 5. camadas: controle flutuante no canto do mapa ---------------------------------------------------
test('Camadas é um controle flutuante do mapa (fora da barra lateral) e desligar o VLT tira os trens verdes', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 800 });
  try {
    assert.equal(await pagina.locator('.mv-painel button:has-text("Camadas")').count(), 0, 'não há "Camadas" dentro da barra lateral');
    const botao = pagina.locator('.mv-controles button[aria-controls="mv-camadas-lista"]');
    const caixa = await botao.boundingBox();
    assert.ok(caixa.x + caixa.width > 1280 - 40, 'fica no canto superior direito');
    await botao.click();
    const vlt = pagina.getByRole('switch', { name: /VLT/ });
    await vlt.waitFor({ state: 'visible' });
    assert.equal(await vlt.getAttribute('aria-checked'), 'true');
    await vlt.click();
    assert.equal(await vlt.getAttribute('aria-checked'), 'false');
    await pagina.waitForTimeout(800);
    const restantes = await pagina.evaluate(() => document.querySelector('.mv__mapa').__mapa.querySourceFeatures('v-cidade').filter((f) => f.properties.modo === 'vlt').length);
    assert.equal(restantes, 0);
    await pagina.keyboard.press('Escape');
    assert.equal(await pagina.getByRole('switch', { name: /VLT/ }).count(), 0, 'Esc fecha o popover');
  } finally {
    await ctx.close();
  }
});

// --- 6. layout: sem rolagem lateral, alvos de 44 px e contraste AA, nos dois temas ----------------------------
const TELAS = [
  { nome: '1920', largura: 1920, altura: 1080 },
  { nome: '1280', largura: 1280, altura: 800 },
  { nome: '390', largura: 390, altura: 844, toque: true },
];

async function auditar(pagina, tema) {
  return pagina.evaluate((tema) => {
    const falhas = [];
    const visivel = (el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0;
    };
    // rolagem horizontal
    if (document.documentElement.scrollWidth > innerWidth) falhas.push(`rolagem horizontal na página (${document.documentElement.scrollWidth} > ${innerWidth})`);
    const corpo = document.querySelector('.mv-painel__corpo');
    if (corpo && corpo.scrollWidth > corpo.clientWidth + 1) falhas.push(`rolagem horizontal no painel (${corpo.scrollWidth} > ${corpo.clientWidth})`);
    // alvos de toque
    for (const el of document.querySelectorAll('button, a[href], input, [role="switch"]')) {
      // links de atribuição legal do mapa são texto corrido (exceção "inline" do WCAG 2.5.8); o botão "i" tem 44 px no toque
      if (!visivel(el) || el.closest('.maplibregl-ctrl-logo, .maplibregl-ctrl-attrib-inner, noscript')) continue;
      if (el.closest('.mv-painel--recolhido .mv-painel__corpo')) continue;
      const r = el.getBoundingClientRect();
      // toque (pointer: coarse): 44 px; mouse: 32 px (WCAG 2.5.8 pede 24). Régua do mapa: 40 px no mouse.
      // Exceção no mouse: a atribuição do mapa e a aba de recolher o painel são finas de propósito (24 px, o mínimo do WCAG 2.5.8).
      const fino = el.matches('.maplibregl-ctrl-attrib-button, .mv-aba:not(.mv-aba--aberta)');
      const minimo = matchMedia('(pointer: coarse)').matches ? 43.5 : fino ? 23.5 : 31.5;
      if (r.width < minimo || r.height < minimo) falhas.push(`alvo pequeno ${Math.round(r.width)}x${Math.round(r.height)}: ${el.tagName} ${(el.getAttribute('aria-label') || el.textContent || el.className).trim().slice(0, 40)}`);
    }
    // contraste de texto
    const analisar = (css) => {
      // color-mix() volta do navegador como `color(srgb r g b / a)`
      const s = css.match(/^color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)(?: \/ ([\d.e-]+%?))?\)$/);
      if (s) return [s[1] * 255, s[2] * 255, s[3] * 255, s[4] === undefined ? 1 : s[4].endsWith('%') ? parseFloat(s[4]) / 100 : parseFloat(s[4])];
      const c = document.createElement('canvas').getContext('2d');
      c.fillStyle = '#000';
      c.fillStyle = css;
      const h = c.fillStyle;
      if (h.startsWith('#')) return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 1];
      const m = h.match(/rgba?\(([^)]+)\)/);
      const p = m[1].split(',').map((x) => parseFloat(x));
      return [p[0], p[1], p[2], p[3] ?? 1];
    };
    const fundoMapa = tema === 'escuro' ? [7, 16, 30] : [236, 238, 240];
    const sobre = (topo, base) => [0, 1, 2].map((k) => topo[k] * topo[3] + base[k] * (1 - topo[3]));
    const fundoEfetivo = (el) => {
      const cadeia = [];
      for (let e = el; e; e = e.parentElement) cadeia.push(e);
      let fundo = fundoMapa;
      for (const e of cadeia.reverse()) {
        const bg = getComputedStyle(e).backgroundColor;
        if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') fundo = sobre(analisar(bg), fundo);
      }
      return fundo;
    };
    const lum = ([r, g, b]) => { const [x, y, z] = [r, g, b].map((c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * x + 0.7152 * y + 0.0722 * z; };
    const razao = (a, b) => { const [mx, mn] = [lum(a), lum(b)].sort((x, y) => y - x); return (mx + 0.05) / (mn + 0.05); };
    const vistos = new Set();
    for (const el of document.querySelectorAll('.mv-painel *, .mv-controles *, .mapa-topo *, .mv-faixa *')) {
      if (el.closest('svg, .visualmente-oculto')) continue;
      const texto = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).map((n) => n.textContent.trim()).join(' ');
      if (!texto || !visivel(el)) continue;
      const cs = getComputedStyle(el);
      const fundo = fundoEfetivo(el);
      const cor = sobre(analisar(cs.color), fundo);
      const tam = parseFloat(cs.fontSize);
      const grande = tam >= 24 || (tam >= 18.66 && +cs.fontWeight >= 700);
      const r = razao(cor, fundo);
      const chave = `${el.className}|${texto.slice(0, 20)}`;
      if (r < (grande ? 3 : 4.5) && !vistos.has(chave)) {
        vistos.add(chave);
        falhas.push(`contraste ${r.toFixed(2)}:1 (<${grande ? 3 : 4.5}) em "${texto.slice(0, 40)}" (${el.tagName}.${String(el.className).slice(0, 30)})`);
      }
    }
    return falhas;
  }, tema);
}

for (const tela of TELAS) {
  for (const tema of ['claro', 'escuro']) {
    test(`layout ${tela.nome} px, ${tema}: sem rolagem lateral, alvos de toque (44 px no celular) e contraste AA`, async () => {
      const { ctx, pagina } = await abrirMapa(navegador, { largura: tela.largura, altura: tela.altura, tema, toque: tela.toque });
      try {
        await pagina.waitForSelector('.mv-status strong', { timeout: 30_000 });
        await pagina.waitForTimeout(800);
        const falhas = [];
        falhas.push(...(await auditar(pagina, tema)).map((f) => `[inicial] ${f}`));
        // com um veículo selecionado (cartão + anel) e a lista "perto de mim"
        const v = await irParaVeiculo(pagina, { zoom: 15.5, rodape: tela.toque ? 500 : 0 });
        await pagina.mouse.click(v.tela.x + 3, v.tela.y + 2);
        await pagina.locator('.mv-veiculo').waitFor({ state: 'visible', timeout: 5000 });
        await pagina.waitForTimeout(300);
        falhas.push(...(await auditar(pagina, tema)).map((f) => `[veículo] ${f}`));
        await pagina.locator('.mv-controles button[aria-controls="mv-camadas-lista"]').click();
        await pagina.waitForTimeout(300);
        falhas.push(...(await auditar(pagina, tema)).map((f) => `[camadas] ${f}`));
        assert.deepEqual(falhas, [], falhas.join('\n'));
      } finally {
        await ctx.close();
      }
    });
  }
}

// --- 7. revisão de UX (09/12/2026) ------------------------------------------------------------------------
test('VLT: clicar no trem e abrir "Ver as linhas do VLT" não gera nenhum 404 e mostra o cartão do trilhos.json', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 800 });
  const ruins = [];
  pagina.on('response', (r) => r.status() >= 400 && ruins.push(`${r.status()} ${r.url()}`));
  try {
    const v = await irParaVeiculo(pagina, { zoom: 15.5, modo: 'vlt' });
    await pagina.mouse.click(v.tela.x, v.tela.y);
    await pagina.locator('.mv-veiculo').waitFor({ state: 'visible', timeout: 5000 });
    await pagina.getByRole('button', { name: /ver as linhas do vlt/i }).click();
    await pagina.locator('.mv-trilho').waitFor({ state: 'visible' });
    assert.match(await pagina.locator('.mv-trilho').textContent(), /não entra na nota \(IQT\)/);
    await pagina.waitForTimeout(2500); // dá tempo de o movimento suave pedir traçados
    assert.deepEqual(ruins, [], ruins.join('\n'));
  } finally {
    await ctx.close();
  }
});

for (const [largura, altura] of [[1280, 800], [1920, 1080]]) {
  test(`estado inicial ${largura}x${altura}: o painel abraça o conteúdo, sem barra de rolagem nem texto cortado`, async () => {
    const { ctx, pagina } = await abrirMapa(navegador, { largura, altura });
    try {
      const m = await pagina.evaluate(() => {
        const c = document.querySelector('.mv-painel__corpo');
        const p = document.querySelector('.mv-painel').getBoundingClientRect();
        return { sobra: c.scrollHeight - c.clientHeight, altura: p.height, topo: document.querySelector('.mapa-topo').getBoundingClientRect().height };
      });
      assert.equal(m.sobra, 0, 'nada para rolar no estado inicial');
      assert.ok(m.altura < altura * 0.7, `painel compacto (${Math.round(m.altura)} px)`);
      assert.equal(Math.round(m.topo), 50, 'barra do topo de 50 px');
    } finally {
      await ctx.close();
    }
  });
}

test('"Norte para cima" só aparece com o mapa girado; a atribuição começa fechada', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 800 });
  try {
    assert.equal(await pagina.getByRole('button', { name: /apontar o mapa para o norte/i }).count(), 0);
    assert.equal(await pagina.evaluate(() => document.querySelector('.maplibregl-ctrl-attrib').hasAttribute('open')), false, 'atribuição fechada');
    await pagina.evaluate(() => document.querySelector('.mv__mapa').__mapa.setBearing(40));
    await pagina.getByRole('button', { name: /apontar o mapa para o norte/i }).waitFor({ state: 'visible' });
    await pagina.getByRole('button', { name: /apontar o mapa para o norte/i }).click();
    await pagina.waitForFunction(() => document.querySelector('.mv__mapa').__mapa.getBearing() === 0);
  } finally {
    await ctx.close();
  }
});

// --- rodada fintech (09/12/2026) -------------------------------------------------------------------------
const irPara = (pagina, zoom, centro = [-43.1835, -22.9055]) =>
  pagina.evaluate(([z, c]) => document.querySelector('.mv__mapa').__mapa.jumpTo({ center: c, zoom: z }), [zoom, centro]);
const erros404 = (pagina) => {
  const lista = [];
  pagina.on('response', (r) => r.status() >= 400 && lista.push(`${r.status()} ${r.url()}`));
  return lista;
};

test('barra do topo: "Mapa de Transportes do Rio", assinatura do Gabinete e tema no canto direito', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 800, tema: 'claro' });
  try {
    const topo = pagina.locator('.mapa-topo');
    await topo.getByText('Mapa de Transportes do Rio').waitFor({ state: 'visible' });
    await topo.getByText('Gabinete do Vereador Pedro Duarte').waitFor({ state: 'visible' });
    const botao = pagina.locator('.mapa-topo [data-alternar-tema]');
    const caixa = await botao.boundingBox();
    assert.ok(caixa.x + caixa.width > 1280 - 24, 'o botão de tema fica no canto direito da barra');
    assert.equal(await pagina.locator('.mv-controles [data-alternar-tema]').count(), 0, 'o tema saiu da régua do mapa');
    await botao.click();
    await pagina.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  } finally {
    await ctx.close();
  }
});

test('régua: "Ver dados e baixar CSV" fica logo abaixo do "−" e abre um mini-popover que NÃO mexe no painel da esquerda', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 800 });
  try {
    const menos = await pagina.getByRole('button', { name: 'Afastar o mapa' }).boundingBox();
    const csv = pagina.locator('.mv-controles').getByRole('button', { name: 'Ver dados e baixar CSV' });
    const c = await csv.boundingBox();
    assert.ok(c.y > menos.y && c.y - (menos.y + menos.height) < 16, 'logo abaixo do botão de afastar');
    const antes = await pagina.locator('.mv-painel__corpo').innerHTML();
    await csv.click();
    const menu = pagina.getByRole('menu', { name: 'Dados do mapa' });
    await menu.waitFor({ state: 'visible' });
    const m = await menu.boundingBox();
    assert.ok(m.x + m.width <= c.x + 2 && Math.abs(m.y + m.height - (c.y + c.height)) < 4, 'o popover nasce ancorado no próprio botão, à esquerda');
    // 1. Baixar CSV agora: download imediato
    const [download] = await Promise.all([pagina.waitForEvent('download'), pagina.getByRole('menuitem', { name: /Baixar CSV agora/ }).click()]);
    assert.match(download.suggestedFilename(), /^mapa-ao-vivo-.*\.csv$/);
    assert.equal(await pagina.locator('.mv-dados-bloco').count(), 0, 'nada abre no painel da esquerda');
    assert.equal(await pagina.locator('.mv-painel__corpo').innerHTML(), antes, 'o painel da esquerda não mudou');
    // 2. Prévia: janela própria
    await csv.click();
    await pagina.getByRole('menuitem', { name: /Prévia rápida/ }).click();
    const janela = pagina.getByRole('dialog', { name: /Prévia dos dados/ });
    await janela.waitFor({ state: 'visible' });
    await janela.getByRole('button', { name: /baixar csv/i }).waitFor({ state: 'visible' });
    assert.equal(await pagina.locator('.mv-painel__corpo').innerHTML(), antes, 'a prévia também não mexe no painel');
    await pagina.keyboard.press('Escape');
    assert.equal(await janela.count(), 0, 'Esc fecha a prévia');
  } finally {
    await ctx.close();
  }
});

test('Camadas novo: 6 chips, 3 interruptores e Aparência; tema conversa com a barra do topo', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 800 });
  try {
    await pagina.locator('.mv-controles button[aria-controls="mv-camadas-lista"]').click();
    const pop = pagina.locator('#mv-camadas-lista');
    for (const nome of ['Ônibus', 'BRT', 'Metrô', 'Trem', 'VLT', 'Barcas']) await pop.locator('.mv-chip', { hasText: new RegExp(`^${nome}$`) }).waitFor();
    assert.equal(await pop.locator('.mv-chip').count(), 6);
    for (const nome of ['Todos os pontos', 'Só as minhas linhas', 'Traçado das minhas linhas']) await pop.getByRole('switch', { name: new RegExp(nome) }).waitFor();
    await pop.getByText('Com o mapa de perto').waitFor();
    await pop.getByText('Aparência').waitFor();
    // Tema: Escuro troca a página e o botão da barra acompanha; Auto devolve ao aparelho (claro)
    await pop.getByRole('button', { name: 'Escuro' }).click();
    await pagina.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
    assert.equal(await pagina.locator('[data-mapa-tema]').getAttribute('aria-pressed'), 'true');
    await pagina.locator('[data-mapa-tema]').click(); // barra do topo: volta ao claro
    await pagina.waitForFunction(() => document.documentElement.dataset.theme === 'light');
    await pagina.waitForTimeout(300);
    await pagina.locator('.mv-controles button[aria-controls="mv-camadas-lista"]').click(); // tocar fora fechou o popover
    assert.equal(await pop.getByRole('button', { name: 'Claro' }).getAttribute('aria-pressed'), 'true', 'o seletor acompanha a barra do topo');
    await pop.getByRole('button', { name: 'Auto' }).click();
    assert.equal(await pop.getByRole('button', { name: 'Auto' }).getAttribute('aria-pressed'), 'true');
    // Ônibus simples: pílulas sem seta presa
    await pop.getByRole('button', { name: 'Simples' }).click();
    const vis = await pagina.evaluate(() => document.querySelector('.mv__mapa').__mapa.getLayoutProperty('v-seta-g', 'visibility'));
    assert.equal(vis, 'none');
    await pop.getByRole('button', { name: 'Pílula' }).click();
    // Mapa 3D: inclina; 2D volta
    await pop.getByRole('button', { name: '3D' }).click();
    await pagina.waitForFunction(() => document.querySelector('.mv__mapa').__mapa.getPitch() > 30, null, { timeout: 5000 });
    await pop.getByRole('button', { name: '2D' }).click();
    await pagina.waitForFunction(() => document.querySelector('.mv__mapa').__mapa.getPitch() < 1, null, { timeout: 5000 });
  } finally {
    await ctx.close();
  }
});

test('cores vivas dos trilhos, barcas tracejadas e pontos em azul ciano', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 800 });
  try {
    const r = await pagina.evaluate(() => {
      const m = document.querySelector('.mv__mapa').__mapa;
      const cor = (id) => JSON.stringify(m.getPaintProperty(id, 'line-color'));
      return { tril: cor('tril-l'), trem: cor('tril-l-trem'), barcas: m.getPaintProperty('tril-l-barcas', 'line-color'), tracejado: m.getPaintProperty('tril-l-barcas', 'line-dasharray'), pontos: m.getPaintProperty('pts', 'circle-color') };
    });
    for (const c of ['#ff6b00', '#00b14f', '#ffd000']) assert.ok(r.tril.includes(c), `metrô ${c}`);
    for (const c of ['#ef4444', '#22c55e', '#2563eb', '#38bdf8', '#a855f7', '#f97316', '#84cc16', '#eab308']) assert.ok(r.trem.includes(c), `trem ${c}`);
    assert.ok(Array.isArray(r.tracejado) && r.tracejado.length >= 2, 'barcas sempre tracejadas');
    assert.match(r.barcas, /^#/);
    assert.match(JSON.stringify(r.pontos).toLowerCase(), /#00bce8/);
    // o arquivo dos trilhos chega depois do mapa: espera haver traçados na fonte antes de conferir os ids
    await pagina.waitForFunction(() => document.querySelector('.mv__mapa').__mapa.querySourceFeatures('tril').some((f) => f.geometry.type !== 'Point'), null, { timeout: 30_000 });
    const ids = await pagina.evaluate(() => [...new Set(document.querySelector('.mv__mapa').__mapa.querySourceFeatures('tril').filter((f) => f.geometry.type !== 'Point').map((f) => f.properties.linha))]);
    assert.ok(ids.includes('metro-1') && ids.some((i) => i.startsWith('trem-')) && ids.some((i) => i.startsWith('barcas-')), `ids nos trilhos: ${ids}`);
  } finally {
    await ctx.close();
  }
});

test('100% em português: rótulos do mapa-base, controles e atributos do MapLibre', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 800 });
  try {
    const r = await pagina.evaluate(async () => {
      const m = document.querySelector('.mv__mapa').__mapa;
      const campos = m.getStyle().layers.filter((l) => l.type === 'symbol' && l.layout?.['text-field'] && JSON.stringify(l.layout['text-field']).includes('name')).map((l) => JSON.stringify(l.layout['text-field']));
      const naoPt = campos.filter((c) => c !== '["coalesce",["get","name:pt"],["get","name:latin"],["get","name"]]');
      const rotulos = [...document.querySelectorAll('[aria-label], [title]')].flatMap((e) => [e.getAttribute('aria-label'), e.getAttribute('title')]).filter(Boolean);
      const credito = document.querySelector('.maplibregl-ctrl-attrib')?.textContent ?? '';
      return { total: campos.length, naoPt, rotulos, credito };
    });
    assert.ok(r.total > 5 && r.naoPt.length === 0, `rótulos fora do padrão: ${r.naoPt}`);
    const ingles = /\b(zoom in|zoom out|toggle|find my location|reset bearing|map feedback|data from|fullscreen|drag to)\b/i;
    for (const t of r.rotulos) assert.doesNotMatch(t, ingles, t);
    assert.doesNotMatch(r.credito, /Data from/);
  } finally {
    await ctx.close();
  }
});

test('Menu rápido: atalhos e o Meus gastos (lançar R$ 5,00, persiste ao recarregar; tudo só no aparelho)', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 800 });
  try {
    // nada do Meus gastos pode sair para a rede: só o mapa fala com /api e com os mapas-base
    const saidas = [];
    pagina.on('request', (r) => r.method() !== 'GET' && saidas.push(`${r.method()} ${r.url()}`));
    // na primeira visita as boas-vindas cobrem o mapa: "Pular" (e o aparelho lembra que já foram vistas)
    const pular = pagina.locator('.bv').getByRole('button', { name: /Pular/ });
    await pular.waitFor({ state: 'visible', timeout: 2500 }).then(() => pular.click(), () => {});
    await pagina.getByRole('region', { name: 'Painel do mapa' }).getByRole('button', { name: /^Menu$/ }).click();
    const menu = pagina.getByRole('navigation', { name: 'Menu rápido' });
    await menu.waitFor();
    for (const t of ['Meus gastos', 'Todas as linhas', 'Bairros', 'BRT', 'Sobre os dados', 'Privacidade e permissões']) await menu.getByText(t, { exact: true }).waitFor();
    await menu.getByText('Meus gastos', { exact: true }).click();
    await pagina.getByRole('heading', { name: 'Meus gastos' }).waitFor();
    const total = pagina.locator('.mg-resumo__total');
    const lerTotal = async () => (await total.textContent()).replace(/\s/g, ' ');
    assert.match(await lerTotal(), /^R\$ 0,00$/);
    assert.match(await pagina.locator('.mg-resumo__rotulo').textContent(), /^[A-ZÇÃ][a-zçã]+ até agora$/);
    assert.ok(await pagina.getByText('Fica só neste aparelho.', { exact: true }).isVisible());
    // as notas longas ficam recolhidas em "Regras e tarifas"
    assert.equal(await pagina.getByText('Seus gastos ficam só neste aparelho. O Painel não envia esses dados para lugar nenhum.', { exact: true }).isVisible(), false);
    // os quatro botões de um toque e os valores informados pelo gabinete
    for (const [nome, valor] of [[/Ônibus\/BRT\/VLT/, 'R$ 5,00'], [/Trem \(SuperVia\)/, 'R$ 7,60'], [/MetrôRio/, 'R$ 7,90'], [/^Barcas/, 'R$ 5,00']]) {
      const botao = pagina.locator('.mg-atalhos').first().getByRole('button', { name: nome });
      assert.equal((await botao.textContent()).replace(/\s/g, ' ').includes(valor), true, `${nome} deve mostrar ${valor}`);
      assert.ok((await botao.boundingBox()).height >= 44, 'alvo de toque de pelo menos 44 px');
    }
    // lançar R$ 5,00 em um toque: o cartão mostra o valor no mês, na semana e hoje
    await pagina.locator('.mg-atalhos').first().getByRole('button', { name: /Ônibus\/BRT\/VLT/ }).click();
    await pagina.waitForFunction(() => /5,00/.test(document.querySelector('.mg-resumo__total').textContent));
    assert.match(await lerTotal(), /^R\$ 5,00$/);
    assert.match((await pagina.locator('.mg-resumo__sub').textContent()).replace(/\s/g, ' '), /Semana R\$ 5,00 · Hoje R\$ 5,00/);
    // valor avulso: aceita vírgula e recusa vazio, zero e texto
    const campo = pagina.getByLabel('Outro valor (ex.: 12,50)');
    await pagina.getByRole('button', { name: 'Lançar', exact: true }).click();
    await pagina.getByRole('alert').filter({ hasText: /Digite um valor/ }).waitFor();
    await campo.fill('0');
    await pagina.getByRole('button', { name: 'Lançar', exact: true }).click();
    await pagina.getByRole('alert').filter({ hasText: /maior que zero/ }).waitFor();
    await campo.fill('12,50');
    await pagina.getByRole('button', { name: 'Lançar', exact: true }).click();
    await pagina.waitForFunction(() => /17,50/.test(document.querySelector('.mg-resumo__total').textContent));
    // histórico à vista, com × em cada item (1 toque, sem confirmação)
    assert.equal(await pagina.locator('.mg-hist li').count(), 2);
    await pagina.locator('.mg-hist li').first().getByRole('button', { name: /Apagar o lançamento/ }).click();
    await pagina.waitForFunction(() => /^R\$\s5,00$/.test(document.querySelector('.mg-resumo__total').textContent.trim()));
    assert.equal(await pagina.locator('.mg-hist li').count(), 1);
    // recarrega: o gasto continua lá, guardado só neste aparelho (chaves meus-gastos:)
    const chaves = await pagina.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('meus-gastos:')).sort());
    assert.ok(chaves.includes('meus-gastos:lancamentos'), `chaves: ${chaves}`);
    await pagina.reload({ waitUntil: 'domcontentloaded' });
    await pagina.getByRole('region', { name: 'Painel do mapa' }).getByRole('button', { name: /^Menu$/ }).click();
    await pagina.getByRole('navigation', { name: 'Menu rápido' }).getByText('Meus gastos', { exact: true }).click();
    await pagina.waitForFunction(() => /^R\$\s5,00$/.test(document.querySelector('.mg-resumo__total')?.textContent.trim()), null, { timeout: 15_000 });
    // bloco 2: a rotina de exemplo (ida e volta) dá 2 tarifas = R$ 10,00 por dia; um BRT no meio de 3 trechos, 1 tarifa
    await pagina.getByRole('heading', { name: 'Quanto vou gastar por dia?' }).waitFor();
    const doDia = pagina.locator('.mg-totais');
    await doDia.getByText(/^R\$\s10,00$/).first().waitFor();
    assert.match((await doDia.textContent()).replace(/\s/g, ' '), /Por semana \(5 dias\)R\$ 50,00/);
    await pagina.getByRole('button', { name: 'Adicionar trecho' }).click();
    await pagina.getByLabel('Meio de transporte do trecho 3').selectOption('metro');
    await doDia.getByText(/^R\$\s17,90$/).first().waitFor();
    // "Limpar tudo": 1 toque, sem confirmação; "Desfazer" devolve; continua zerado ao limpar de novo
    await pagina.getByRole('button', { name: 'Limpar tudo' }).click();
    await pagina.waitForFunction(() => /^R\$\s0,00$/.test(document.querySelector('.mg-resumo__total').textContent.trim()));
    assert.equal(await pagina.evaluate(() => JSON.parse(localStorage.getItem('meus-gastos:lancamentos')).itens.length), 0);
    await pagina.getByRole('button', { name: 'Desfazer' }).click();
    await pagina.waitForFunction(() => /^R\$\s5,00$/.test(document.querySelector('.mg-resumo__total').textContent.trim()));
    await pagina.getByRole('button', { name: 'Limpar tudo' }).click();
    await pagina.waitForFunction(() => /^R\$\s0,00$/.test(document.querySelector('.mg-resumo__total').textContent.trim()));
    // as regras longas ficam recolhidas e abrem em "Regras e tarifas"
    await pagina.getByText('Regras e tarifas', { exact: true }).click();
    await pagina.getByText(/Como o Jaé entra na conta/).waitFor();
    assert.deepEqual(saidas, [], 'o Meus gastos não envia nada a servidor algum');
  } finally {
    await ctx.close();
  }
});

test('seguir este ônibus (solta ao arrastar) e isolar a linha; WhatsApp tem texto pronto', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 800 });
  try {
    const v = await irParaVeiculo(pagina, { zoom: 15.5, modo: 'onibus' });
    await pagina.mouse.click(v.tela.x, v.tela.y);
    await pagina.locator('.mv-veiculo').waitFor({ state: 'visible', timeout: 3000 });
    const seguir = pagina.getByRole('button', { name: /Seguir este ônibus/ });
    await seguir.click();
    assert.equal(await pagina.getByRole('button', { name: /Seguindo/ }).getAttribute('aria-pressed'), 'true');
    await pagina.mouse.move(700, 400);
    await pagina.mouse.down();
    await pagina.mouse.move(760, 440, { steps: 5 });
    await pagina.mouse.up();
    await pagina.getByRole('button', { name: /Seguir este ônibus/ }).waitFor({ timeout: 3000 });
    // Isolar: abre a linha; as setas de sentido ficam no traçado e o WhatsApp leva o link da linha
    await pagina.getByRole('button', { name: /Ver a linha/ }).click(); // abre a linha já isolada
    await pagina.locator('.mv-linha').waitFor();
    const zap = pagina.getByRole('link', { name: /WhatsApp/ });
    await zap.waitFor();
    const href = decodeURIComponent(await zap.getAttribute('href'));
    assert.match(href, /^https:\/\/wa\.me\/\?text=Linha /);
    assert.match(href, /\?linha=/);
    assert.ok(await pagina.evaluate(() => Boolean(document.querySelector('.mv__mapa').__mapa.getLayer('trac-setas'))), 'setas ao longo do traçado');
    const outros = () => pagina.evaluate(() => document.querySelector('.mv__mapa').__mapa.querySourceFeatures('v-cidade').filter((f) => !f.properties.point_count).length);
    await pagina.waitForTimeout(600);
    assert.equal(await outros(), 0, 'isolada: nenhum outro ônibus no mapa');
    await pagina.getByRole('button', { name: /Mostrar os outros ônibus, esmaecidos/ }).click();
    await pagina.waitForFunction(() => document.querySelector('.mv__mapa').__mapa.querySourceFeatures('v-cidade').some((f) => f.properties.esm === 1 || f.properties.point_count), null, { timeout: 5000 });
  } finally {
    await ctx.close();
  }
});

test('cores oficiais: o retrato tem várias cores de linha (GTFS) e o VLT usa pílula curta "VLT n"', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 800 });
  try {
    await irPara(pagina, 14.2);
    await pagina.waitForFunction(() => document.querySelector('.mv__mapa').__mapa.querySourceFeatures('v-cidade').filter((f) => !f.properties.point_count).length > 40, null, { timeout: 30_000 });
    const r = await pagina.evaluate(() => {
      const fs = document.querySelector('.mv__mapa').__mapa.querySourceFeatures('v-cidade').filter((f) => !f.properties.point_count);
      return { cores: [...new Set(fs.map((f) => f.properties.cor))], vlt: [...new Set(fs.filter((f) => f.properties.modo === 'vlt').map((f) => f.properties.rot))] };
    });
    assert.ok(r.cores.length >= 5, `cores diferentes no mapa: ${r.cores.join(', ')}`);
    for (const rot of r.vlt) assert.match(rot, /^VLT \d$/, 'rótulo curto do VLT');
  } finally {
    await ctx.close();
  }
});

test('pontos: em zoom 16 todos os pontos da tela aparecem e clicar num abre o cartão do ponto (sem 404)', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 800 });
  const ruins = erros404(pagina);
  try {
    await irPara(pagina, 16);
    await pagina.waitForFunction(() => document.querySelector('.mv__mapa').__mapa.querySourceFeatures('pts-todos').length > 10, null, { timeout: 30_000 });
    // as feições da fonte chegam um quadro antes do desenho: espera haver pontos desenhados na área livre do mapa
    await pagina.waitForFunction(() => {
      const m = document.querySelector('.mv__mapa').__mapa;
      return m.queryRenderedFeatures({ layers: ['pts-todos'] }).some((f) => { const p = m.project(f.geometry.coordinates); return p.x > 520 && p.x < 1180 && p.y > 140 && p.y < 700; });
    }, null, { timeout: 30_000 });
    const alvo = await pagina.evaluate(() => {
      const m = document.querySelector('.mv__mapa').__mapa;
      const dpr = 1;
      // Ônibus ao vivo andam por cima dos pontos (e têm prioridade no clique): escolhe um ponto sem veículo nem estação por perto.
      const sobrepostos = ['v-linha', 'v-linha-rotulo', 'v-cidade', 'v-rotulo', 'v-cluster', 'tril-e', 'term-miolo', 'term-aro', 'term-halo'].filter((id) => m.getLayer(id));
      const livre = (p) => !m.queryRenderedFeatures([[p.x - 32, p.y - 32], [p.x + 32, p.y + 32]], { layers: sobrepostos }).length;
      const candidatos = m.queryRenderedFeatures({ layers: ['pts-todos'] }).map((f) => ({ f, p: m.project(f.geometry.coordinates) })).filter(({ p }) => p.x > 520 && p.x < 1180 && p.y > 140 && p.y < 700 && livre(p));
      if (!candidatos.length) return null;
      const { f, p } = candidatos[0];
      const r = document.querySelector('.mv__mapa canvas').getBoundingClientRect();
      return { x: r.left + p.x / dpr, y: r.top + p.y / dpr, nome: f.properties.nome };
    });
    assert.ok(alvo, 'há ponto desenhado na área livre do mapa');
    await pagina.mouse.click(alvo.x, alvo.y);
    await pagina.waitForFunction(() => /[?&]ponto=/.test(location.search), null, { timeout: 10_000 });
    await pagina.locator('.mv-ponto').waitFor({ state: 'visible', timeout: 10_000 });
    assert.deepEqual(ruins.filter((x) => x.includes('/dados/')), [], 'nenhum 404 nos arquivos de dados');
  } finally {
    await ctx.close();
  }
});

test('minha localização: marcador próprio, botão Limpar e GPS da régua limpam e voltam à tela inicial', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 800 });
  try {
    await ctx.grantPermissions(['geolocation']);
    await ctx.setGeolocation({ latitude: -22.9035, longitude: -43.1815, accuracy: 80 });
    for (const modo of ['limpar', 'gps']) {
      await pagina.getByRole('button', { name: /ver pontos perto da minha localização/i }).click();
      await pagina.waitForSelector('.mv-eu--gps', { state: 'attached', timeout: 20_000 });
      assert.ok(await pagina.locator('.mv-limpar').count(), 'botão Limpar no cabeçalho');
      assert.equal(await pagina.locator('.mv-controle--ativo').count(), 1, 'GPS da régua fica ativo');
      if (modo === 'limpar') await pagina.locator('.mv-limpar').click();
      else await pagina.getByRole('button', { name: /limpar a minha localização/i }).click();
      await pagina.locator('.mv-perto-card').waitFor({ state: 'visible' });
      assert.equal(await pagina.locator('.mv-eu').count(), 0, 'marcador removido');
      assert.equal(await pagina.locator('.mv-controle--ativo').count(), 0);
    }
  } finally {
    await ctx.close();
  }
});

test('painel recolhe para a esquerda e reabre; atribuição fechada é fina', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 800 });
  try {
    await pagina.getByRole('button', { name: /recolher o painel/i }).click();
    await pagina.waitForFunction(() => document.querySelector('.mv-painel').getBoundingClientRect().right <= 0 || getComputedStyle(document.querySelector('.mv-painel')).visibility === 'hidden');
    const aba = pagina.getByRole('button', { name: /abrir painel/i });
    await aba.waitFor({ state: 'visible' });
    const h = await pagina.evaluate(() => document.querySelector('.maplibregl-ctrl-attrib').getBoundingClientRect().height);
    assert.ok(h <= 26, `atribuição fina (${h} px)`);
    await aba.click();
    await pagina.locator('.mv-painel').getByRole('searchbox').waitFor({ state: 'visible' });
  } finally {
    await ctx.close();
  }
});

test('avisos de trânsito: a API responde com a fonte do COR e o painel mostra o bloco só se houver aviso', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 800 });
  try {
    const r = await pagina.evaluate(() => fetch('/api/avisos-transito').then((x) => x.json()));
    assert.ok(['ok', 'indisponivel'].includes(r.situacao));
    await pagina.waitForTimeout(1500);
    const blocos = await pagina.locator('.mv-avisos').count();
    assert.equal(blocos, r.avisos?.length ? 1 : 0);
    if (blocos) {
      await pagina.locator('.mv-avisos > summary').click();
      const href = await pagina.locator('.mv-avisos__lista a').first().getAttribute('href');
      assert.match(href, /^https:\/\/cor\.rio\//);
    }
  } finally {
    await ctx.close();
  }
});

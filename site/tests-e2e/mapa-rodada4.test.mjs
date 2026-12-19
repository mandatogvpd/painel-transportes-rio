// Testes de navegador da rodada de 10/12/2026 (3 e 4): Todas as linhas, Como chegar, cartão da linha (LED, relato, gráfico, linha do tempo, cor
// amarela), cartão do ônibus (Pelo caminho, O carro, Seguir, Ver a linha), sino, VLT com os sentidos oficiais, endereço de Casa pelo
// /api/enderecos (simulado, para não depender do serviço da Prefeitura) e a rolagem que volta ao topo ao trocar de tela.
// Rodar:  npm run e2e   (BASE_URL padrão http://127.0.0.1:8788 = wrangler pages dev site/dist)
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { abrirMapa, abrirNavegador, irParaVeiculo } from './ajudas.mjs';

let navegador;
before(async () => {
  navegador = await abrirNavegador();
});
after(async () => {
  await navegador?.close();
});

const painel = (pagina) => pagina.getByRole('region', { name: 'Painel do mapa' });
const abrirMenu = (pagina) => painel(pagina).getByRole('button', { name: /^Menu$/ }).click();
const irParaLinha = async (pagina, codigo = '474') => {
  await pagina.evaluate((c) => {
    history.pushState(null, '', `/?linha=${c}`);
    dispatchEvent(new PopStateEvent('popstate'));
  }, codigo);
  await pagina.locator('.mvl-cartao.mv-linha').waitFor({ timeout: 30_000 });
};

test('trocar de tela pelo Menu volta a rolagem ao topo (Bairros, BRT, Todas as linhas, Como chegar)', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 520 });
  try {
    await abrirMenu(pagina);
    await pagina.getByText('Meus gastos', { exact: true }).first().waitFor();
    await pagina.waitForTimeout(400);
    for (const nome of ['Bairros', 'BRT', 'Todas as linhas', 'Como chegar']) {
      const corpo = pagina.locator('.mv-painel__corpo');
      await corpo.evaluate((e) => e.scrollTo(0, 99_999));
      assert.ok((await corpo.evaluate((e) => e.scrollTop)) > 0, 'o Menu rola antes do clique');
      await pagina.getByText(nome, { exact: true }).first().click();
      await pagina.waitForTimeout(500);
      assert.equal(await corpo.evaluate((e) => e.scrollTop), 0, `${nome}: a tela nova começa do topo`);
      await pagina.locator('.mv-voltar').first().click();
      await pagina.getByText('Meus gastos', { exact: true }).first().waitFor();
      await pagina.waitForTimeout(400);
    }
  } finally {
    await ctx.close();
  }
});

test('Todas as linhas: busca por número, chips (Com mapa, VLT com as 4 linhas e sentidos oficiais) e abre o cartão', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 900 });
  try {
    await abrirMenu(pagina);
    await pagina.getByText('Todas as linhas', { exact: true }).first().click();
    await pagina.locator('.mvl-lista__item').first().waitFor();
    const total = Number((await pagina.locator('.mvl-contagem').textContent()).replace(/\D/g, ''));
    assert.ok(total > 400, `a lista traz todas as linhas (${total})`);
    await pagina.getByRole('button', { name: 'VLT', exact: true }).click();
    const vlt = (await pagina.locator('.mvl-lista__item').allTextContents()).join(' | ');
    assert.match(vlt, /Santos Dumont - Terminal Gentileza/);
    assert.match(vlt, /Praça XV - Praia Formosa/);
    assert.match(vlt, /Santos Dumont - Central/);
    assert.match(vlt, /Praça XV - Terminal Gentileza/);
    await pagina.getByRole('button', { name: 'Com mapa' }).click();
    const comMapa = Number((await pagina.locator('.mvl-contagem').textContent()).replace(/\D/g, ''));
    assert.ok(comMapa > 0 && comMapa <= total);
    await pagina.getByRole('button', { name: 'Todas', exact: true }).click();
    await pagina.getByPlaceholder('Número ou bairro').fill('474');
    await pagina.locator('.mvl-lista__item', { hasText: '474' }).first().click();
    await pagina.locator('.mvl-cartao.mv-linha').waitFor();
  } finally {
    await ctx.close();
  }
});

test('cartão da linha: letreiro LED, sentidos, gráfico por hora, linha do tempo, relato (guardado no aparelho) e cor amarela', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 900 });
  try {
    await irParaLinha(pagina, '474');
    await pagina.locator('.mvl-visor .mg-led svg').waitFor();
    assert.match(await pagina.locator('.mvl-visor .visualmente-oculto').first().textContent(), /474/);
    assert.ok((await pagina.locator('.mvl-abas button').count()) >= 1);
    // Ajuste de 19/12/2026: a linha do tempo já abre visível numa prévia curta (6 primeiros pontos + continuação + ponto final);
    // "Ver todos os N pontos" amplia e "Mostrar menos" volta à prévia.
    await pagina.locator('.mvl-tempo__parada').first().waitFor();
    assert.equal(await pagina.locator('.mvl-tempo__parada').count(), 7, 'prévia: 6 pontos + o ponto final');
    assert.match(await pagina.locator('.mvl-tempo__lacuna').textContent(), /pontos até o ponto final/);
    const verTodos = pagina.getByRole('button', { name: /^Ver todos os \d+ pontos$/ });
    const total = Number((await verTodos.textContent()).match(/\d+/)[0]);
    assert.equal(await verTodos.getAttribute('aria-expanded'), 'false');
    await verTodos.click();
    assert.equal(await pagina.locator('.mvl-tempo__parada').count(), total, 'ampliada: todos os pontos');
    assert.equal(await pagina.locator('.mvl-tempo__lacuna').count(), 0);
    await pagina.getByRole('button', { name: 'Mostrar menos' }).click();
    assert.equal(await pagina.locator('.mvl-tempo__parada').count(), 7, 'de volta à prévia');
    await pagina.locator('.mvl-grafico__barras span').first().waitFor();
    assert.match(await pagina.locator('.mvl-grafico figcaption').textContent(), /Saídas previstas por hora/);
    // relato rápido (sem o banco D1 local, o relato fica no aparelho)
    await pagina.getByRole('button', { name: 'Tudo certo' }).first().click();
    // confirmação do próprio bloco de relato (antes dependia de um texto de outro bloco do cartão, que carregava em tempo variável)
    await pagina.locator('.mvl-relato__total').filter({ hasText: /Obrigado.*Tudo certo/ }).waitFor({ timeout: 10_000 });
    await pagina.locator('.mvl-relato__chip', { hasText: 'Tudo certo' }).locator('b', { hasText: '1' }).waitFor({ timeout: 10_000 });
    const chipTudoCerto = pagina.locator('.mvl-relato__chip', { hasText: 'Tudo certo' });
    assert.equal(await chipTudoCerto.getAttribute('aria-pressed'), 'true');
    // 2º toque (ajuste de 19/12/2026): desmarca e a conta volta ao valor anterior (0: o número some do chip)
    await chipTudoCerto.click();
    await pagina.locator('.mvl-relato__total').filter({ hasText: /desmarcou.*Tudo certo/ }).waitFor({ timeout: 10_000 });
    assert.equal(await chipTudoCerto.getAttribute('aria-pressed'), 'false');
    await pagina.waitForFunction(() => ![...document.querySelectorAll('.mvl-relato__chip')].find((b) => b.textContent.includes('Tudo certo'))?.querySelector('b'));
    // modal "Outro..."
    await pagina.getByRole('button', { name: 'Outro...' }).click();
    const modal = pagina.getByRole('dialog');
    await modal.waitFor();
    assert.match(await modal.textContent(), /some sozinho em até 1 hora/i);
    await modal.getByRole('button', { name: 'Cancelar' }).click();
    // cor amarela entre as opções
    const amarelo = pagina.getByRole('button', { name: /^Amarelo/ });
    await amarelo.click();
    assert.equal(await amarelo.getAttribute('aria-pressed'), 'true');
    assert.equal(await pagina.evaluate(() => localStorage.getItem('mapa-cor-linha:474')), '#ffda00');
    await pagina.getByRole('button', { name: /^Amarelo/ }).click();
    assert.equal(await pagina.evaluate(() => localStorage.getItem('mapa-cor-linha:474')), null);
  } finally {
    await ctx.close();
  }
});

test('cartão do ônibus: letreiro, "Pelo caminho", "O carro", Seguir/Seguindo e "Ver a linha"', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 900 });
  try {
    const v = await irParaVeiculo(pagina, { zoom: 15.5, modo: 'onibus' });
    await pagina.mouse.click(v.tela.x, v.tela.y);
    const cartao = pagina.locator('.mvo');
    await cartao.waitFor({ timeout: 15_000 });
    await cartao.locator('.mg-led svg').waitFor();
    await cartao.getByRole('heading', { name: 'Pelo caminho' }).waitFor({ timeout: 15_000 });
    assert.match(await cartao.locator('.mvo-caminho').textContent(), /Próximo ponto/i);
    assert.match(await cartao.locator('.mvo-caminho').textContent(), /\d+ ?(m|km)/);
    await cartao.getByRole('heading', { name: 'O carro' }).waitFor();
    // o status é factual: "Sinal" ou "Em movimento"/"Parado", sempre com "há N s"
    assert.match(await cartao.locator('.mvo-status p').textContent(), /(Sinal|Em movimento|Parado) · há/);
    const seguir = cartao.getByRole('button', { name: /Seguir este ônibus/ });
    await seguir.click();
    assert.equal(await cartao.getByRole('button', { name: /Seguindo este ônibus/ }).getAttribute('aria-pressed'), 'true');
    await cartao.getByRole('button', { name: /Seguindo este ônibus/ }).click();
    await cartao.getByRole('button', { name: /Ver a linha/ }).click();
    await pagina.locator('.mvl-cartao.mv-linha:not(.mvo)').waitFor({ timeout: 15_000 });
  } finally {
    await ctx.close();
  }
});

test('Como chegar: Maracanã centraliza o mapa e lista as linhas que deixam mais perto', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 900 });
  try {
    await abrirMenu(pagina);
    await pagina.getByText('Como chegar', { exact: true }).first().click();
    assert.ok((await pagina.locator('.mv-lista-tela__item').count()) >= 17, 'os 17 destinos aparecem');
    await pagina.getByText('Maracanã', { exact: true }).first().click();
    await pagina.getByText(/Como chegar: Maracanã/i).waitFor({ timeout: 20_000 });
    await pagina.getByText(/Linhas que deixam mais perto/i).waitFor({ timeout: 20_000 });
  } finally {
    await ctx.close();
  }
});

test('sino: avisa de um ponto da linha, mostra o selo "1 alerta ativo" e cancela em 1 toque', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 900 });
  try {
    await irParaLinha(pagina, '474');
    await pagina.locator('.mvl-tempo__nome').first().click();
    await pagina.getByRole('button', { name: /Avisar quando a linha 474 chegar perto deste ponto/ }).click();
    await pagina.getByText('1 alerta ativo').waitFor({ timeout: 10_000 });
    await pagina.getByText('1 alerta ativo').click();
    await pagina.getByRole('button', { name: /Cancelar o alerta da linha 474/ }).click();
    await pagina.getByText('1 alerta ativo').waitFor({ state: 'detached', timeout: 10_000 });
  } finally {
    await ctx.close();
  }
});

test('Casa: busca o endereço pelo /api/enderecos (resultado simulado) e marca "número da porta"; o pino pode ser arrastado', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 900 });
  try {
    let pedido = null;
    await pagina.route('**/api/enderecos**', async (rota) => {
      pedido = new URL(rota.request().url()).searchParams.get('q');
      await rota.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ situacao: 'ok', resultados: [{ nome: 'Rua Conde de Bonfim, 400', detalhe: 'Tijuca', lat: -22.9248, lon: -43.2337, precisao: 'numero' }, { nome: 'Rua Conde de Bonfim', detalhe: '', lat: -22.9318, lon: -43.2396, precisao: 'rua' }] }),
      });
    });
    await pagina.getByRole('button', { name: /Casa/ }).first().click();
    await pagina.locator('.mv-endereco input').fill('Rua Conde de Bonfim, 400');
    await pagina.getByRole('button', { name: /Buscar endereço completo/ }).click();
    await pagina.getByText('número da porta').waitFor();
    await pagina.getByText('só a rua: arraste o pino para ajustar').waitFor();
    assert.equal(pedido, 'Rua Conde de Bonfim, 400');
    await pagina.locator('.mv-endereco__lista button', { hasText: 'Tijuca' }).first().click();
    const marcador = pagina.locator('.mv-eu--lugar .mv-eu__ponto');
    await marcador.waitFor({ timeout: 15_000 });
    const antes = await pagina.evaluate(() => localStorage.getItem('painel-mapa-lugares'));
    const caixa = await marcador.boundingBox();
    await pagina.mouse.move(caixa.x + caixa.width / 2, caixa.y + caixa.height / 2);
    await pagina.mouse.down();
    await pagina.mouse.move(caixa.x + 90, caixa.y + 60, { steps: 8 });
    await pagina.mouse.up();
    await pagina.waitForTimeout(600);
    const depois = await pagina.evaluate(() => localStorage.getItem('painel-mapa-lugares'));
    assert.notEqual(depois, antes, 'o pino arrastado guarda o novo lugar');
  } finally {
    await ctx.close();
  }
});

test('VLT: o cartão lista as 4 linhas com cor e sentidos oficiais', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 900 });
  try {
    await abrirMenu(pagina);
    await pagina.getByText('Todas as linhas', { exact: true }).first().click();
    await pagina.getByRole('button', { name: 'VLT', exact: true }).click();
    await pagina.locator('.mvl-lista__item').first().click();
    const lista = pagina.getByRole('list', { name: 'Linhas do VLT' });
    await lista.waitFor({ timeout: 15_000 });
    const t = await lista.textContent();
    assert.match(t, /Linha 1 · Azul.*Santos Dumont ↔ Terminal Gentileza/);
    assert.match(t, /Linha 2 · Verde.*Praça XV ↔ Praia Formosa/);
    assert.match(t, /Linha 3 · Amarela.*Santos Dumont ↔ Central/);
    assert.match(t, /Linha 4 · Laranja.*Praça XV ↔ Terminal Gentileza/);
  } finally {
    await ctx.close();
  }
});

test('rodapé da landing ("/") no computador: 4 colunas (marca, parceria, Mais do painel, Sobre os dados) e logo do Diário do Rio legível', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 800 });
  try {
    await pagina.goto(new URL('/', pagina.url()).href, { waitUntil: 'domcontentloaded' });
    const rodape = pagina.locator('footer.lp-rodape');
    await rodape.scrollIntoViewIfNeeded();
    assert.ok((await rodape.boundingBox()).height < 300, 'sem o espaço vazio de antes');
    const colunas = await rodape.locator('.lp-rodape__marca, .lp-rodape__parceria, .lp-rodape__links').evaluateAll((els) => new Set(els.map((e) => Math.round(e.getBoundingClientRect().left))).size);
    assert.equal(colunas, 4);
    const logo = await rodape.locator('.lp-rodape__parceiro img').boundingBox();
    assert.ok(logo.height >= 56, `logo do parceiro com altura digna (${logo.height})`);
    assert.deepEqual(await rodape.locator('.lp-rodape__links--dados a').allTextContents(), ['Como calculamos', 'Nossa Missão', 'De onde vêm os dados', 'Privacidade', 'Termos de Uso']);
  } finally {
    await ctx.close();
  }
});

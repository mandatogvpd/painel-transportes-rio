// Testes de navegador da rodada de 11/12/2026 (5) do "Meus gastos": o botão "Limpar tudo" que vira "Desfazer", a seta das
// "Outras tarifas das barcas", os combos de Ida / Volta (valor isolado de cada sentido com a regra do Jaé) e os atalhos
// "Lançar Ida / Volta / Dia completo" de 1 toque. Tudo fica no aparelho (localStorage, chaves "meus-gastos:").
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

const painel = (pagina) => pagina.getByRole('region', { name: 'Painel do mapa' });
const abrirGastos = async (pagina) => {
  await painel(pagina).getByRole('button', { name: /^Menu$/ }).click();
  await pagina.getByRole('navigation', { name: 'Menu rápido' }).getByText('Meus gastos', { exact: true }).click();
  await pagina.getByRole('heading', { name: 'Meus gastos' }).waitFor();
};
const limpo = (texto) => (texto ?? '').replace(/\s/g, ' ').trim();
const totalDoMes = async (pagina) => limpo(await pagina.locator('.mg-resumo__total').textContent());
const esperarTotal = (pagina, texto) =>
  pagina.waitForFunction((t) => document.querySelector('.mg-resumo__total').textContent.replace(/\s/g, ' ').trim() === t, texto, { timeout: 10_000 });
const valorDe = async (pagina, chave) => limpo(await pagina.locator(`[data-valor="${chave}"]`).textContent()).replace(/^Valor [^:]*: /, '');
const botaoDeCima = (pagina) => pagina.locator('.mg-topo').getByRole('button', { name: /^(Limpar tudo|Desfazer)$/ });
const adicionar = (pagina, modal, para) => pagina.getByRole('button', { name: `Adicionar ${modal} ${para}` }).click();

test('"Limpar tudo" vira "Desfazer" no próprio botão: sem faixa amarela, sem "Lançado: ... Desfazer" sobrando', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 900 });
  try {
    await abrirGastos(pagina);
    assert.equal(await botaoDeCima(pagina).count(), 0, 'sem nada lançado nem combo, o botão do alto não aparece');
    await pagina.locator('[data-atalhos="tarifas"]').getByRole('button', { name: /Ônibus\/BRT\/VLT/ }).click();
    await esperarTotal(pagina, 'R$ 5,00');
    assert.match(limpo(await pagina.locator('[data-status]').textContent()), /Lançado: R\$ 5,00 em Ônibus\/BRT\/VLT\./);
    const botao = botaoDeCima(pagina);
    assert.equal(limpo(await botao.textContent()), 'Limpar tudo');

    await botao.click();
    await esperarTotal(pagina, 'R$ 0,00');
    // o mesmo botão agora é "Desfazer" e mantém o foco
    assert.equal(limpo(await botao.textContent()), 'Desfazer');
    assert.equal(await botao.getAttribute('data-acao'), 'desfazer-limpar');
    assert.equal(await botao.evaluate((e) => e === document.activeElement), true, 'o foco continua no botão');
    // um só "Desfazer" na tela: nada da faixa antiga "Tudo apagado. Desfazer" nem do "Lançado: ... Desfazer"
    assert.equal(await pagina.getByRole('button', { name: 'Desfazer' }).count(), 1);
    assert.equal(await pagina.locator('.mg-aviso, .mg-status', { hasText: /Tudo apagado/ }).count(), 0, 'a faixa amarela "Tudo apagado. Desfazer" saiu');
    assert.equal(await pagina.locator('.mg-aviso--info').count(), 0);
    assert.doesNotMatch(limpo(await pagina.locator('[data-status]').textContent()), /Lançado/);
    assert.equal(await pagina.evaluate(() => JSON.parse(localStorage.getItem('meus-gastos:lancamentos')).itens.length), 0);

    // desfazer devolve o lançamento e o botão volta a "Limpar tudo"
    await botao.click();
    await esperarTotal(pagina, 'R$ 5,00');
    assert.equal(limpo(await botao.textContent()), 'Limpar tudo');
    assert.equal(await pagina.locator('.mg-hist li').count(), 1);

    // limpar de novo e fazer um lançamento novo: o botão volta a "Limpar tudo" (não dá para "desfazer" por cima do que é novo)
    await botao.click();
    await esperarTotal(pagina, 'R$ 0,00');
    assert.equal(limpo(await botao.textContent()), 'Desfazer');
    await pagina.locator('[data-atalhos="tarifas"]').getByRole('button', { name: /MetrôRio/ }).click();
    await esperarTotal(pagina, 'R$ 7,90');
    assert.equal(limpo(await botaoDeCima(pagina).textContent()), 'Limpar tudo');
    assert.equal(await pagina.getByRole('button', { name: 'Desfazer' }).count(), 1, 'só o "Desfazer" do lançamento novo, na faixa de status');
  } finally {
    await ctx.close();
  }
});

test('"Limpar tudo" também apaga o combo montado e o "Desfazer" o devolve', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 900 });
  try {
    await abrirGastos(pagina);
    await adicionar(pagina, 'Ônibus', 'à Ida');
    await adicionar(pagina, 'BRT', 'à Volta');
    assert.equal(limpo(await botaoDeCima(pagina).textContent()), 'Limpar tudo', 'só com o combo montado já há o que limpar');
    await botaoDeCima(pagina).click();
    assert.equal(await valorDe(pagina, 'ida'), 'R$ 0,00');
    assert.equal(await pagina.locator('[data-bloco="ida"] .mg-chip').count(), 0);
    assert.equal(await pagina.locator('[data-combos-vazio]').count(), 1);
    await botaoDeCima(pagina).click();
    assert.equal(await valorDe(pagina, 'ida'), 'R$ 5,00');
    assert.equal(await valorDe(pagina, 'volta'), 'R$ 5,00');
  } finally {
    await ctx.close();
  }
});

test('"Outras tarifas das barcas": seta que gira de ▸ para ▾ em 150 ms, cursor, hover e foco com contorno de 1 px na paleta', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 900 });
  try {
    await abrirGastos(pagina);
    const resumo = pagina.locator('[data-barcas] > summary');
    const seta = resumo.locator('.mg-mais__seta svg');
    await resumo.scrollIntoViewIfNeeded();
    assert.equal(await resumo.evaluate((e) => getComputedStyle(e).cursor), 'pointer');
    assert.equal(await seta.count(), 1, 'a seta está dentro do controle');
    assert.equal(await seta.evaluate((e) => getComputedStyle(e).transform), 'none', 'fechado: seta para a direita (▸)');
    assert.equal(await seta.evaluate((e) => getComputedStyle(e).transitionDuration), '0.15s');
    assert.ok((await resumo.boundingBox()).height >= 44, 'alvo de toque de pelo menos 44 px');
    // hover: fio de 1 px ciano #00BCE8 (padrão de hover do mapa, mapa-rodada5.css)
    await resumo.hover();
    await pagina.waitForTimeout(300);
    assert.equal(await resumo.evaluate((e) => getComputedStyle(e).borderTopColor), 'rgb(0, 188, 232)');
    assert.equal(await resumo.evaluate((e) => getComputedStyle(e).borderTopWidth), '1px');
    // abrir: a seta gira 90 graus (▾)
    await resumo.click();
    assert.equal(await pagina.locator('[data-barcas]').evaluate((e) => e.open), true);
    await pagina.waitForTimeout(350);
    assert.equal(await seta.evaluate((e) => getComputedStyle(e).transform), 'matrix(0, 1, -1, 0, 0, 0)', 'aberto: seta para baixo (▾)');
    await pagina.getByRole('button', { name: /Barcas, linha Charitas/ }).waitFor();
    // foco do teclado: contorno de 1 px em ciano #00BCE8
    await pagina.mouse.move(5, 5);
    await pagina.keyboard.press('Shift');
    await resumo.focus();
    const foco = await resumo.evaluate((e) => {
      const c = getComputedStyle(e);
      return { largura: c.outlineWidth, estilo: c.outlineStyle, cor: c.outlineColor };
    });
    assert.deepEqual(foco, { largura: '1px', estilo: 'solid', cor: 'rgb(0, 188, 232)' });
    // fechar de novo com o teclado
    await pagina.keyboard.press('Enter');
    assert.equal(await pagina.locator('[data-barcas]').evaluate((e) => e.open), false);
    await pagina.waitForTimeout(350);
    assert.equal(await seta.evaluate((e) => getComputedStyle(e).transform), 'none');
  } finally {
    await ctx.close();
  }
});

test('"Outras tarifas das barcas": com "reduzir movimento" a seta troca de posição sem animação', async () => {
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  const pagina = await ctx.newPage();
  try {
    await pagina.goto(`${BASE}/mapa/`, { waitUntil: 'domcontentloaded' });
    await abrirGastos(pagina);
    const resumo = pagina.locator('[data-barcas] > summary');
    const seta = resumo.locator('.mg-mais__seta svg');
    assert.equal(await seta.evaluate((e) => getComputedStyle(e).transitionDuration), '0s');
    await resumo.click();
    assert.equal(await seta.evaluate((e) => getComputedStyle(e).transform), 'matrix(0, 1, -1, 0, 0, 0)', 'a seta já está para baixo, sem esperar transição');
  } finally {
    await ctx.close();
  }
});

test('combo Ida / Volta: valor isolado de cada sentido com a regra do Jaé, total do dia e trajeto extra com nome', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 900 });
  try {
    await abrirGastos(pagina);
    // blocos independentes, com o exemplo no título
    await pagina.getByRole('group', { name: /^Ida \(ex\.: Casa → Trabalho\)/ }).waitFor();
    await pagina.getByRole('group', { name: /^Volta \(ex\.: Trabalho → Casa\)/ }).waitFor();
    assert.equal(await pagina.locator('text=Mais de 3 h').count(), 0, 'a caixa "Mais de 3 h depois do trecho anterior" saiu');
    assert.equal(await valorDe(pagina, 'ida'), 'R$ 0,00');
    // Ida = Ônibus + Metrô: 5,00 + 7,90 (o metrô não integra)
    await adicionar(pagina, 'Ônibus', 'à Ida');
    await adicionar(pagina, 'Metrô', 'à Ida');
    assert.equal(await valorDe(pagina, 'ida'), 'R$ 12,90');
    // Volta = BRT + Ônibus + Ônibus: 3 viagens municipais com BRT cabem em 1 tarifa
    await adicionar(pagina, 'BRT', 'à Volta');
    await adicionar(pagina, 'Ônibus', 'à Volta');
    await adicionar(pagina, 'Ônibus', 'à Volta');
    assert.equal(await valorDe(pagina, 'volta'), 'R$ 5,00');
    assert.match(limpo(await pagina.locator('[data-bloco="volta"] .mg-jae--sim').textContent()), /Integração do Jaé aplicada: R\$ 5,00 em vez de R\$ 15,00/);
    assert.equal(limpo(await pagina.locator('[data-total-dia]').textContent()), 'R$ 17,90');
    assert.match(limpo(await pagina.locator('[data-soma]').textContent()), /^Ida R\$ 12,90 \+ Volta R\$ 5,00$/);
    // na Ida, o ônibus sozinho + o metrô: duas cobranças listadas
    assert.equal(await pagina.locator('[data-bloco="ida"] .mg-cobrancas li').count(), 2);
    // remover um transporte atualiza na hora (o foco vai para o vizinho)
    await pagina.getByRole('button', { name: 'Remover Metrô (transporte 2) da Ida' }).click();
    assert.equal(await valorDe(pagina, 'ida'), 'R$ 5,00');
    assert.equal(await pagina.locator('[data-bloco="ida"] [data-transporte]:focus, [data-bloco="ida"] .mg-chip:focus').count(), 1, 'o foco não se perde');
    await adicionar(pagina, 'Metrô', 'à Ida');
    // trajeto extra com nome
    await pagina.getByRole('button', { name: 'Adicionar outro trajeto' }).click();
    const nome = pagina.getByLabel('Nome do trajeto extra 1');
    assert.equal(await nome.evaluate((e) => e === document.activeElement), true, 'o foco vai para o nome do trajeto novo');
    await nome.fill('Faculdade');
    await adicionar(pagina, 'Ônibus', 'ao trajeto Faculdade');
    const extra = pagina.getByRole('group', { name: 'Trajeto extra: Faculdade' });
    assert.match(limpo(await extra.locator('.mg-trajeto__valor').textContent()), /R\$ 5,00$/);
    assert.equal(limpo(await pagina.locator('[data-total-dia]').textContent()), 'R$ 22,90');
    // semana e mês: 5 dias por semana
    assert.match(limpo(await pagina.locator('.mg-totais').textContent()), /Por semana \(5 dias\) ?R\$ 114,50/);
    // salvo no aparelho (chave com o prefixo meus-gastos:) e some ao remover o extra
    const salvo = await pagina.evaluate(() => JSON.parse(localStorage.getItem('meus-gastos:combos')));
    assert.equal(salvo.ida.trechos.length, 2);
    assert.equal(salvo.volta.trechos.length, 3);
    assert.equal(salvo.extras[0].nome, 'Faculdade');
    await pagina.getByRole('button', { name: 'Remover o trajeto Faculdade' }).click();
    assert.equal(limpo(await pagina.locator('[data-total-dia]').textContent()), 'R$ 17,90');
    assert.equal(await pagina.getByRole('button', { name: 'Adicionar outro trajeto' }).evaluate((e) => e === document.activeElement), true);
  } finally {
    await ctx.close();
  }
});

test('Meus combos no topo: sem combo, "Montar meu combo"; com combo, + Lançar Ida / Volta / Dia completo (1 lançamento cada, desfazível, persiste)', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 900 });
  try {
    const saidas = [];
    pagina.on('request', (r) => r.method() !== 'GET' && saidas.push(`${r.method()} ${r.url()}`));
    await abrirGastos(pagina);
    // sem combo montado: nenhum botão de lançar o combo, só o convite
    assert.equal(await pagina.locator('[data-combo]').count(), 0);
    await pagina.locator('[data-combos-vazio]').waitFor();
    await pagina.getByRole('button', { name: 'Montar meu combo' }).click();
    assert.equal(await pagina.locator('[data-bloco="ida"] [data-transporte="onibus"]').evaluate((e) => e === document.activeElement), true, 'leva o foco para montar a Ida');
    // monta: Ida = Ônibus + Metrô (12,90); Volta = BRT + Ônibus (5,00)
    await adicionar(pagina, 'Ônibus', 'à Ida');
    await adicionar(pagina, 'Metrô', 'à Ida');
    await adicionar(pagina, 'BRT', 'à Volta');
    await adicionar(pagina, 'Ônibus', 'à Volta');
    // aparecem os três botões, com o valor, e cada um tem pelo menos 44 px de altura
    const ida = pagina.locator('[data-combo="ida"]');
    const volta = pagina.locator('[data-combo="volta"]');
    const dia = pagina.locator('[data-combo="dia"]');
    assert.match(limpo(await ida.textContent()), /Lançar Ida\s*R\$ 12,90/);
    assert.match(limpo(await volta.textContent()), /Lançar Volta\s*R\$ 5,00/);
    assert.match(limpo(await dia.textContent()), /Lançar Dia completo\s*R\$ 17,90/);
    for (const b of [ida, volta, dia]) assert.ok((await b.boundingBox()).height >= 44, 'alvo de toque de pelo menos 44 px');

    await ida.click();
    await esperarTotal(pagina, 'R$ 12,90');
    assert.equal(await pagina.locator('.mg-hist li').count(), 1);
    assert.match(limpo(await pagina.locator('.mg-hist li').first().textContent()), /Combo Ida.*R\$ 12,90/);
    await volta.click();
    await esperarTotal(pagina, 'R$ 17,90');
    await dia.click();
    await esperarTotal(pagina, 'R$ 35,80');
    assert.equal(await pagina.locator('.mg-hist li').count(), 3, 'um lançamento por botão');
    assert.match(limpo(await pagina.locator('.mg-hist li').first().textContent()), /Combo Dia completo.*R\$ 17,90/);

    // desfazer pela faixa de status tira só o último
    await pagina.locator('[data-status]').getByRole('button', { name: 'Desfazer' }).click();
    await esperarTotal(pagina, 'R$ 17,90');
    assert.equal(await pagina.locator('.mg-hist li').count(), 2);

    // persiste ao recarregar: combo e botões continuam lá
    await pagina.reload({ waitUntil: 'domcontentloaded' });
    await abrirGastos(pagina);
    await pagina.locator('[data-combo="dia"]').waitFor();
    assert.equal(await valorDe(pagina, 'ida'), 'R$ 12,90');
    await esperarTotal(pagina, 'R$ 17,90');
    assert.deepEqual(saidas, [], 'os combos não enviam nada a servidor algum');
  } finally {
    await ctx.close();
  }
});

test('celular (390 px): combos e botões cabem sem rolar para o lado e com alvos de toque de 44 px', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 390, altura: 844, toque: true });
  try {
    await abrirGastos(pagina);
    for (const m of ['Ônibus', 'Metrô']) await adicionar(pagina, m, 'à Ida');
    await adicionar(pagina, 'BRT', 'à Volta');
    await pagina.getByRole('button', { name: 'Adicionar outro trajeto' }).click();
    await pagina.getByLabel('Nome do trajeto extra 1').fill('Faculdade de Medicina');
    await adicionar(pagina, 'Trem', 'ao trajeto Faculdade de Medicina');
    const medidas = await pagina.evaluate(() => {
      const alvos = [...document.querySelectorAll('.mg .mg-add, .mg .mg-chip, .mg [data-combo], .mg-mais > summary, .mg-limpar')].map((e) => e.getBoundingClientRect().height);
      return { rolagem: document.documentElement.scrollWidth - innerWidth, painel: document.querySelector('.mg').scrollWidth - document.querySelector('.mg').clientWidth, menor: Math.min(...alvos) };
    });
    assert.ok(medidas.rolagem <= 0, `sem rolagem horizontal na página (${medidas.rolagem})`);
    assert.ok(medidas.painel <= 0, `sem rolagem horizontal no Meus gastos (${medidas.painel})`);
    assert.ok(medidas.menor >= 43.5, `todos os alvos de toque têm pelo menos 44 px (${medidas.menor})`);
  } finally {
    await ctx.close();
  }
});

test('modo escuro: a seta, os chips e os botões do combo seguem legíveis (sem texto invisível)', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { largura: 1280, altura: 900, tema: 'escuro' });
  try {
    await abrirGastos(pagina);
    await adicionar(pagina, 'Ônibus', 'à Ida');
    await adicionar(pagina, 'Ônibus', 'à Volta');
    const cores = await pagina.evaluate(() => {
      const par = (sel) => {
        const e = document.querySelector(sel);
        const c = getComputedStyle(e);
        return [c.color, c.backgroundColor];
      };
      return { resumo: par('[data-barcas] > summary'), chip: par('[data-bloco="ida"] .mg-chip'), dia: par('[data-combo="dia"]') };
    });
    const lum = (rgb) => {
      const [r, g, b] = rgb.match(/[\d.]+/g).slice(0, 3).map(Number).map((c) => {
        const s = c / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    for (const [nome, [texto, fundo]] of Object.entries(cores)) {
      const [a, b] = [lum(texto), lum(fundo)].sort((x, y) => y - x);
      assert.ok((a + 0.05) / (b + 0.05) >= 4.5, `${nome}: contraste AA (${texto} sobre ${fundo})`);
    }
  } finally {
    await ctx.close();
  }
});

// Auditoria de pré-lançamento no navegador (09/12/2026): em 390 px e 768 px (celular e tablet, com toque), em todas as
// áreas principais, confere que (1) a página não rola para o lado, (2) o navegador não bloqueou nada pela política de
// segurança (CSP) nem deu erro de JavaScript, (3) botões e links soltos têm 44 px no toque e (4) o texto passa no
// contraste AA (4,5:1; 3:1 para texto grande), nos temas claro e escuro.
// Rodar: npm run e2e (precisa do site no ar: wrangler pages dev em http://127.0.0.1:8788).
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { abrirNavegador, BASE } from './ajudas.mjs';

let navegador;
before(async () => {
  navegador = await abrirNavegador();
});
after(async () => {
  await navegador?.close();
});

const ROTAS = ['/', '/inicio/', '/painel/', '/linha/369/', '/mapa/', '/privacidade/', '/termos/', '/rota-que-nao-existe/'];
// Elementos que o próprio teste ignora de propósito (documentado em docs/OPERACAO.md, "Pré-lançamento").
const ehMapa = (r) => r === '/' || r === '/mapa/';
const EXCECOES_TOQUE = ['mv-aba', 'maplibregl-ctrl-attrib-button'];

async function abrir(rota, { largura, tema }) {
  const ctx = await navegador.newContext({ viewport: { width: largura, height: largura < 500 ? 844 : 1024 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  await ctx.addInitScript((t) => localStorage.setItem('painel-tema', t), tema);
  const pagina = await ctx.newPage();
  const problemas = [];
  pagina.on('console', (m) => {
    if (/Content Security Policy|Refused to (load|connect|execute|apply)/i.test(m.text())) problemas.push(m.text().slice(0, 200));
  });
  pagina.on('pageerror', (e) => problemas.push(`erro de JavaScript: ${e.message.slice(0, 150)}`));
  await pagina.goto(BASE + rota, { waitUntil: 'load' });
  await pagina.waitForTimeout(ehMapa(rota) ? 6000 : 1200);
  if (!ehMapa(rota)) {
    // Rola até o fim para as animações de entrada rodarem (texto invisível não tem contraste para medir).
    const alto = await pagina.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < alto; y += 500) {
      await pagina.evaluate((yy) => window.scrollTo(0, yy), y);
      await pagina.waitForTimeout(100);
    }
    await pagina.evaluate(() => window.scrollTo(0, 0));
    await pagina.waitForTimeout(2500);
  }
  return { ctx, pagina, problemas };
}

for (const largura of [390, 768]) {
  for (const rota of ROTAS) {
    test(`${rota} em ${largura} px: sem rolagem lateral, sem bloqueio de CSP e com alvos de toque de 44 px`, async () => {
      const { ctx, pagina, problemas } = await abrir(rota, { largura, tema: 'light' });
      try {
        const r = await pagina.evaluate((excecoes) => {
          const visivel = (el) => {
            const b = el.getBoundingClientRect();
            const s = getComputedStyle(el);
            return b.width > 0 && b.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.05;
          };
          const pequenos = [...document.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,[role=button],[role=switch],[role=tab]')]
            .filter(visivel)
            .filter((el) => !el.closest('.pular, .visualmente-oculto, [aria-hidden=true]') && el.tabIndex !== -1 && !excecoes.some((c) => el.className.toString().includes(c)))
            .filter((el) => {
              // Link no meio de uma frase: a frase é o alvo (WCAG 2.5.8); só vale link ou botão solto.
              if (el.tagName === 'A') {
                const pai = el.parentElement;
                const resto = (pai?.textContent ?? '').trim().length - el.textContent.trim().length;
                if (pai && ['P', 'LI', 'SPAN', 'DD'].includes(pai.tagName) && resto > 12) return false;
              }
              // Caixinha dentro de <label>: o alvo é o rótulo inteiro.
              const b = (el.closest('label') ?? el).getBoundingClientRect();
              return b.width < 43.5 || b.height < 43.5;
            })
            .map((el) => `${(el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 28)} [${Math.round(el.getBoundingClientRect().width)}x${Math.round(el.getBoundingClientRect().height)}]`);
          return { sobra: document.documentElement.scrollWidth - innerWidth, pequenos };
        }, EXCECOES_TOQUE);
        assert.ok(r.sobra <= 0, `rola ${r.sobra}px para o lado`);
        assert.deepEqual(problemas, [], 'bloqueio de CSP ou erro de JavaScript');
        assert.deepEqual(r.pequenos, [], 'alvos de toque menores que 44 px');
      } finally {
        await ctx.close();
      }
    });
  }
}

for (const tema of ['light', 'dark']) {
  for (const rota of ['/', '/painel/', '/linha/369/', '/privacidade/', '/termos/', '/rota-que-nao-existe/']) {
    test(`${rota} no tema ${tema}: todo texto visível passa no contraste AA`, async () => {
      const { ctx, pagina } = await abrir(rota, { largura: 390, tema });
      try {
        const ruins = await pagina.evaluate(() => {
          const lum = (c) => {
            const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
            return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
          };
          const cor = (s) => {
            const m = s.match(/rgba?\(([^)]+)\)/);
            if (!m) return null;
            const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
            return [p[0], p[1], p[2], p[3] ?? 1];
          };
          const fundo = (el) => {
            let c = [255, 255, 255];
            const pilha = [];
            for (let e = el; e; e = e.parentElement) pilha.push(e);
            for (const e of pilha.reverse()) {
              const bg = cor(getComputedStyle(e).backgroundColor);
              if (bg && bg[3] > 0) c = c.map((v, i) => bg[i] * bg[3] + v * (1 - bg[3]));
            }
            return c;
          };
          const achados = [];
          const vistos = new Set();
          for (const el of document.querySelectorAll('body *')) {
            if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
            const b = el.getBoundingClientRect();
            const s = getComputedStyle(el);
            if (b.width === 0 || b.height === 0 || s.visibility === 'hidden' || s.display === 'none') continue;
            // Cartões de vidro azul (.lp-destaque) têm fundo em camadas: o teste de pixels logo abaixo cuida deles.
            if (el.closest('canvas,svg,.visualmente-oculto,.pular,[aria-hidden=true],.lp-destaque')) continue;
            let op = 1;
            for (let e = el; e; e = e.parentElement) op *= +getComputedStyle(e).opacity;
            if (op < 0.9) continue; // ainda animando ou escondido de propósito
            const fg = cor(s.color);
            if (!fg) continue;
            const bg = fundo(el);
            const fc = fg.slice(0, 3).map((v, i) => v * fg[3] + bg[i] * (1 - fg[3]));
            const L1 = lum(fc);
            const L2 = lum(bg);
            const razao = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
            const px = parseFloat(s.fontSize);
            const grande = px >= 24 || (px >= 18.66 && +s.fontWeight >= 700);
            if (razao < (grande ? 3 : 4.5)) {
              const k = el.tagName + el.className;
              if (vistos.has(k)) continue;
              vistos.add(k);
              achados.push(`${razao.toFixed(2)} ${el.tagName}.${String(el.className).slice(0, 40)} "${el.textContent.trim().slice(0, 24)}"`);
            }
          }
          return achados;
        });
        assert.deepEqual(ruins, [], 'texto abaixo do contraste AA');
      } finally {
        await ctx.close();
      }
    });
  }
}

test('o site não grava cookies (só localStorage funcional) e a medição só carrega se houver token', async () => {
  const { ctx, pagina } = await abrir('/', { largura: 1280, tema: 'light' });
  try {
    assert.deepEqual(await ctx.cookies(), [], 'o navegador guardou cookies');
    assert.equal(await pagina.evaluate(() => document.cookie), '');
    const beacon = await pagina.evaluate(() => !!document.querySelector('script[src*="cloudflareinsights"]'));
    assert.equal(beacon, false, 'sem token no build, nenhum script de medição deve carregar');
  } finally {
    await ctx.close();
  }
});

// Texto sobre o vidro azul (cartões finais): o fundo é um gradiente em camadas, então mede-se pelos pixels
// (esconde o texto, fotografa o fundo e compara a cor do texto com o pixel mais difícil, sem a borda de 1 px).
for (const tema of ['light', 'dark']) {
  test(`cartões de vidro azul da landing no tema ${tema}: texto com contraste AA medido nos pixels`, async () => {
    const sharp = (await import('sharp')).default;
    const { ctx, pagina } = await abrir('/inicio/', { largura: 1280, tema });
    try {
      const luz = (c) => {
        const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
        return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
      };
      for (const sel of ['.fechamento h2', '.fechamento p:not(.fechamento__acoes)', '.fechamento .botao--claro', '.convite h2', '.convite .contato__campo span']) {
        const el = pagina.locator(sel).first();
        await el.scrollIntoViewIfNeeded();
        await pagina.waitForTimeout(700);
        const cor = (await el.evaluate((e) => getComputedStyle(e).color)).match(/[\d.]+/g).map(Number);
        await el.evaluate((e) => [e, ...e.querySelectorAll('*')].forEach((c) => c.style.setProperty('color', 'transparent', 'important')));
        const { data, info } = await sharp(await el.screenshot()).raw().toBuffer({ resolveWithObject: true });
        await el.evaluate((e) => [e, ...e.querySelectorAll('*')].forEach((c) => c.style.removeProperty('color')));
        let pior = 99;
        for (let y = 3; y < info.height - 3; y += 2) {
          for (let x = 3; x < info.width - 3; x += 3) {
            const i = (y * info.width + x) * info.channels;
            const l1 = luz(cor);
            const l2 = luz([data[i], data[i + 1], data[i + 2]]);
            pior = Math.min(pior, (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05));
          }
        }
        assert.ok(pior >= 4.5, `${sel}: contraste ${pior.toFixed(2)} < 4,5`);
      }
    } finally {
      await ctx.close();
    }
  });
}

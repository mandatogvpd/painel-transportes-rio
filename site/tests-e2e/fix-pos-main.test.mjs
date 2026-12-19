// Pente-fino pós-main (18/12/2026): ônibus 3D (Realista) estáveis, cor laranja/amarela do traçado e logo 2027 nas páginas.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import sharp from 'sharp';
import { BASE, abrirMapa, abrirNavegador, controlarVivo, decodificarPolilinha } from './ajudas.mjs';

let navegador;
before(async () => {
  navegador = await abrirNavegador();
});
after(async () => {
  await navegador?.close();
});

const REALISTA = (p) => p.addInitScript(() => localStorage.setItem('mapa-opcoes', JSON.stringify({ realista: true, detalhado: true, mapa3d: true })));

test('Realista: os blocos 3D não somem nem pulam para trás enquanto os ônibus deslizam entre dois retratos', async () => {
  const { ctx, pagina } = await abrirMapa(navegador, { antes: REALISTA });
  try {
    const controle = await controlarVivo(pagina);
    const real = await controle.real();
    const T0 = Date.now();
    const N = 6;
    // 6 ônibus fictícios da linha 232 EM CIMA do traçado dela (sem traçado o movimento suave só pula), 90 m entre si, andando
    // 110 m pelo traçado em 12 s. O sentido escolhido é o que termina no Castelo (Centro).
    const linha = await (await fetch(`${BASE}/dados/vivo/linhas/232.json`)).json();
    const sentido = linha.sentidos.find((x) => x.id === 0);
    const coords = decodificarPolilinha(sentido.tracado); // [lon, lat]
    const acum = [0];
    for (let i = 1; i < coords.length; i++) {
      const [a, b] = [coords[i - 1], coords[i]];
      acum.push(acum[i - 1] + Math.hypot((b[0] - a[0]) * 102600, (b[1] - a[1]) * 110540));
    }
    const noTracado = (m) => {
      let i = acum.findIndex((x) => x >= m);
      if (i <= 0) i = 1;
      const t = (m - acum[i - 1]) / (acum[i] - acum[i - 1] || 1);
      return [coords[i - 1][0] + t * (coords[i][0] - coords[i - 1][0]), coords[i - 1][1] + t * (coords[i][1] - coords[i - 1][1])];
    };
    const inicio = acum.at(-1) - 1800; // os últimos ~1,8 km do traçado
    const retrato = (passo, ms) => ({
      ...real,
      linhas: ['232'],
      modos: ['onibus'],
      ant: [],
      oscilou: undefined,
      retrato_de: undefined,
      leitura_recusada: undefined,
      gerado_em: new Date(T0 + ms).toISOString(),
      v: Array.from({ length: N }, (_, k) => {
        const [lon, lat] = noTracado(inicio + k * 90 + passo * 110);
        return [0, 0, lat, lon, 0, 3, `TESTE3D${k}`];
      }),
    });
    const centro = noTracado(inicio + 300);
    controle.definir(retrato(0, 0));
    await controle.buscar();
    await pagina.evaluate((c) => document.querySelector('.mv__mapa').__mapa.jumpTo({ center: c, zoom: 15.6 }), centro);
    await pagina.waitForTimeout(2500);
    const alvos = Array.from({ length: N }, (_, k) => noTracado(inicio + k * 90 + 220 + 400)); // um ponto à frente no traçado
    // A medição roda em paralelo; os retratos 2 e 3 chegam DURANTE ela (é na chegada do retrato que o bloco pulava para trás).
    const medicao = pagina.evaluate(async ({ N, alvos }) => {
      const m = document.querySelector('.mv__mapa').__mapa;
      const fonte = m.getSource('bus3d');
      let ultima = null;
      const orig = fonte.setData.bind(fonte);
      let chamadas = 0;
      fonte.setData = (d) => {
        chamadas++;
        ultima = d;
        return orig(d);
      };
      const esperar = (ms) => new Promise((res) => setTimeout(res, ms));
      let amostras = 0;
      let faltando = 0;
      let paraTras = 0;
      let escritas = 0;
      const ultimoLon = new Map();
      let primeiraPos = null;
      for (let i = 0; i < 80; i++) {
        await esperar(75);
        const desenhados = new Set(m.querySourceFeatures('bus3d').filter((f) => f.properties.parte === 'corpo').map((f) => f.properties.k));
        for (let k = 0; k < N; k++) {
          amostras++;
          const chave = [...desenhados].find((x) => x.endsWith(`|TESTE3D${k}`));
          if (!chave) faltando++;
          const bloco = ultima?.features.find((f) => f.properties.parte === 'corpo' && f.properties.k.endsWith(`|TESTE3D${k}`));
          if (bloco) {
            const lon = bloco.geometry.coordinates[0].reduce((a, c) => a + c[0], 0) / bloco.geometry.coordinates[0].length;
            const lat = bloco.geometry.coordinates[0].reduce((a, c) => a + c[1], 0) / bloco.geometry.coordinates[0].length;
            if (k === 0 && !primeiraPos) primeiraPos = { lon, lat };
            const antes = ultimoLon.get(k);
            // anda pelo traçado no sentido do fim: um bloco que volta mais de ~8 m na direção oposta à do trecho "pulou para trás"
            if (antes) {
              const d = Math.hypot((lon - antes.lon) * 102600, (lat - antes.lat) * 110540);
              const fim = antes.fim;
              const dFim = Math.hypot((lon - fim[0]) * 102600, (lat - fim[1]) * 110540);
              if (dFim > antes.dFim + 8 && d > 8) paraTras++;
              ultimoLon.set(k, { lon, lat, fim, dFim });
            } else {
              const fim = alvos[k];
              ultimoLon.set(k, { lon, lat, fim, dFim: Math.hypot((lon - fim[0]) * 102600, (lat - fim[1]) * 110540) });
            }
            escritas++;
          }
        }
      }
      const andou = [...ultimoLon.values()].map((x) => x.inicio ?? null);
      return { amostras, faltando, paraTras, escritas, chamadas, primeiro: primeiraPos, ultimo: [...ultimoLon.values()][0] };
    }, { N, alvos });
    await pagina.waitForTimeout(300);
    controle.definir(retrato(1, 12_000));
    await controle.buscar();
    await pagina.waitForTimeout(1800);
    controle.definir(retrato(2, 24_000));
    await controle.buscar();
    const r = await medicao;
    const andouM = Math.hypot((r.ultimo.lon - r.primeiro.lon) * 102600, (r.ultimo.lat - r.primeiro.lat) * 110540);
    console.log('[3D]', JSON.stringify({ amostras: r.amostras, faltando: r.faltando, paraTras: r.paraTras, escritas3d: r.chamadas, andouM: Math.round(andouM) }));
    assert.ok(r.chamadas >= 10 && andouM > 30, 'o deslizamento não aconteceu: o teste não exercitou o 3D em movimento');
    assert.equal(r.faltando, 0, `blocos 3D faltando em ${r.faltando} de ${r.amostras} amostras`);
    assert.equal(r.paraTras, 0, `blocos 3D pularam para trás ${r.paraTras} vezes`);
  } finally {
    await ctx.close();
  }
});

// --- cor pessoal do traçado: laranja e amarelo nos dois temas ---------------------------------------------------------------------
// Antes (regra de 3:1 de fdce2da), laranja e amarelo viravam o azul do tema no mapa claro. Agora a cor fica e, no claro, ganha o
// contorno marinho #0E2C4F (desde 19/12/2026 um fio fino de 1,5 px de cada lado). Conferido no dado da fonte, na pintura da camada e
// nos pixels da tela.
const hexRgb = (h) => [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16));
for (const [tema, cor, contornoEsperado] of [
  ['claro', '#f28c00', '#0e2c4f'],
  ['claro', '#ffda00', '#0e2c4f'],
  ['escuro', '#f28c00', ''],
  ['escuro', '#ffda00', ''],
]) {
  test(`cor pessoal ${cor} no tema ${tema}: o traçado aparece na cor escolhida${contornoEsperado ? ', com contorno marinho' : ''}`, async () => {
    const { ctx, pagina } = await abrirMapa(navegador, { tema, antes: (p) => p.addInitScript((c) => localStorage.setItem('mapa-cor-linha:232', c), cor) });
    try {
      await pagina.evaluate(() => {
        history.pushState(null, '', '/mapa/?linha=232');
        dispatchEvent(new PopStateEvent('popstate'));
      });
      await pagina.locator('.mv-linha').waitFor({ timeout: 30_000 });
      await pagina.waitForFunction(() => document.querySelector('.mv__mapa').__mapa.querySourceFeatures('trac').length > 0, null, { timeout: 30_000 });
      await pagina.waitForTimeout(1500);
      const p = await pagina.evaluate(() => document.querySelector('.mv__mapa').__mapa.querySourceFeatures('trac').find((f) => f.properties.selecionado === 1).properties);
      assert.equal(p.cor, cor, 'a cor escolhida vai para o traçado');
      assert.equal(p.contorno, contornoEsperado, 'contorno reforçado só onde a cor some no fundo');
      // Pixels: a cor escolhida e (no claro) o marinho do contorno estão na tela. Esconde ônibus e pontos para não confundir.
      await pagina.evaluate(() => {
        const m = document.querySelector('.mv__mapa').__mapa;
        for (const l of m.getStyle().layers) if (/^(v-|bus3d|pts|frente|perto)/.test(l.id)) m.setLayoutProperty(l.id, 'visibility', 'none');
      });
      await pagina.waitForTimeout(800);
      const png = await pagina.locator('.mv__mapa canvas').first().screenshot();
      const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      const contar = (hex, tol) => {
        const [r, g, b] = hexRgb(hex);
        let n = 0;
        for (let i = 0; i < data.length; i += info.channels) if (Math.abs(data[i] - r) <= tol && Math.abs(data[i + 1] - g) <= tol && Math.abs(data[i + 2] - b) <= tol) n++;
        return n;
      };
      const naCor = contar(cor, 18);
      console.log(`[${tema} ${cor}] pixels na cor: ${naCor}${contornoEsperado ? `, no marinho: ${contar(contornoEsperado, 14)}` : ''}`);
      assert.ok(naCor > 500, `traçado na cor escolhida visível (${naCor} pixels)`);
      if (contornoEsperado) assert.ok(contar(contornoEsperado, 14) > 500, 'contorno marinho visível');
    } finally {
      await ctx.close();
    }
  });
}

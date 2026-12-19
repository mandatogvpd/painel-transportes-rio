// Pente-fino pós-main (18/12/2026): ônibus 3D (Realista) estáveis.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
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


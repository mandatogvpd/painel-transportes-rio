// Medição (não é teste da suíte): blocos 3D desenhados no modo Realista, parado, arrastando e mudando o zoom.
// Uso: node tests-e2e/medir-3d.mjs  (wrangler em 8788)
import { abrirMapa, abrirNavegador } from './ajudas.mjs';

const navegador = await abrirNavegador();
const { pagina, ctx } = await abrirMapa(navegador, {
  largura: 1280,
  altura: 800,
  antes: (p) => p.addInitScript(() => localStorage.setItem('mapa-opcoes', JSON.stringify({ realista: true, detalhado: true, mapa3d: true }))),
});
const r = await pagina.evaluate(async () => {
  const m = document.querySelector('.mv__mapa').__mapa;
  const esperar = (ms) => new Promise((res) => setTimeout(res, ms));
  const fonte = m.getSource('bus3d');
  const escritas = [];
  const orig = fonte.setData.bind(fonte);
  fonte.setData = (d) => {
    escritas.push({ t: performance.now(), n: d.features.length, d });
    return orig(d);
  };
  m.jumpTo({ center: [-43.1792, -22.9035], zoom: 15 });
  await esperar(6000);
  const amostrar = async (rotulo, ms, acao) => {
    const serie = [];
    const serieEsc = [];
    const fim = performance.now() + ms;
    const e0 = escritas.length;
    while (performance.now() < fim) {
      if (acao) acao(serie.length);
      // cobertura: ônibus na tela (fonte animada, posição desenhada) que têm bloco 3D desenhado perto (até ~25 m)
      const b = m.getBounds();
      const naTela = m.querySourceFeatures('v-anim').filter((f) => !f.properties.point_count && b.contains(f.geometry.coordinates));
      const unicos = new Map(naTela.map((f) => [f.properties.linha + '|' + f.properties.ordem, f.geometry.coordinates]));
      // desenhado: o bloco do ônibus (chave k) está nos ladrilhos da fonte 3D (o que a placa de vídeo desenha agora)
      const chaves = new Set(m.querySourceFeatures('bus3d').filter((f) => f.properties.parte === 'corpo').map((f) => f.properties.k));
      let com = 0;
      for (const k of unicos.keys()) if (chaves.has(k)) com++;
      const ult = escritas.at(-1)?.d.features.filter((f) => f.properties.parte === 'corpo') ?? [];
      const cEsc = ult.map((f) => { const a = f.geometry.coordinates[0]; return [(a[0][0] + a[2][0]) / 2, (a[0][1] + a[2][1]) / 2]; });
      let comEsc = 0;
      for (const [lon, lat] of unicos.values()) if (cEsc.some(([x, y]) => Math.abs(x - lon) < 0.00025 && Math.abs(y - lat) < 0.00025)) comEsc++;
      serieEsc.push(unicos.size ? comEsc / unicos.size : 1);
      serie.push(unicos.size ? com / unicos.size : 1);
      await esperar(100);
    }
    const media = serie.reduce((a, x) => a + x, 0) / serie.length;
    const falhas = serie.filter((x) => x < 0.8).length;
    const mediaEsc = serieEsc.reduce((a, x) => a + x, 0) / serieEsc.length;
    return { rotulo, escrito: (100 * mediaEsc).toFixed(1) + '%', amostras: serie.length, cobertura_media: (100 * media).toFixed(1) + '%', pior: (100 * Math.min(...serie)).toFixed(0) + '%', amostras_abaixo_80: falhas, escritas3d: escritas.length - e0 };
  };
  const res = [];
  res.push(await amostrar('parado (30 s)', 30000));
  res.push(await amostrar('arrastando (10 s)', 10000, (i) => m.panBy([i % 40 < 20 ? 40 : -40, 0], { duration: 90 })));
  m.jumpTo({ center: [-43.1792, -22.9035], zoom: 15 });
  await esperar(1500);
  res.push(await amostrar('zoom 14,6 a 16 (10 s)', 10000, (i) => m.zoomTo(14.6 + 1.4 * Math.abs(Math.sin(i / 8)), { duration: 90 })));
  return res;
});
console.table(r);
await ctx.close();
await navegador.close();

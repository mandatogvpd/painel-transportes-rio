// Ajudas dos testes de navegador do /mapa/ (Chrome ou Edge do computador, via playwright-core).
// Uso: BASE_URL=http://127.0.0.1:8788 node --test tests-e2e/*.test.mjs   (padrão: 8788, o wrangler)
// Com BASE_URL do `astro dev`, /api/* é redirecionado para API_URL (padrão: 8788).
import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { agruparVivo, lerBbox, lerLinha, lerZoom, recortarVivo } from '../../functions/_lib/vivo-recorte.js';

export const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:8788';
const API = process.env.API_URL ?? 'http://127.0.0.1:8788';

const CAMINHOS = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);

/**
 * Abre o Chrome. Todo contexto novo já vem com a apresentação de boas-vindas marcada como vista (chave
 * `mapa-boas-vindas`), para ela não cobrir o mapa nos testes; quem quer testar a primeira visita pede
 * `newContext({ primeiraVisita: true })` (abrirMapa também aceita `primeiraVisita`).
 */
export async function abrirNavegador() {
  const executablePath = CAMINHOS.find((c) => existsSync(c));
  if (!executablePath) throw new Error('Nenhum Chrome/Edge encontrado (defina CHROME_PATH).');
  const navegador = await chromium.launch({ executablePath, headless: true, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const novoContexto = navegador.newContext.bind(navegador);
  navegador.newContext = async ({ primeiraVisita = false, ...opcoes } = {}) => {
    const ctx = await novoContexto(opcoes);
    if (!primeiraVisita) {
      await ctx.addInitScript(() => {
        try {
          localStorage.setItem('mapa-boas-vindas', '1');
          sessionStorage.setItem('abertura-vista', '1'); // a vinheta da página inicial não cobre a tela nos testes
        } catch {
          /* about:blank não tem armazenamento */
        }
      });
    }
    return ctx;
  };
  return navegador;
}

/** Com o `astro dev` (sem funções), manda /api/* para o wrangler (API_URL). No wrangler não faz nada. */
export async function redirecionarApi(pagina) {
  if (BASE === API) return;
  await pagina.route('**/api/**', async (rota) => {
    const url = new URL(rota.request().url());
    const r = await fetch(API + url.pathname + url.search);
    await rota.fulfill({ status: r.status, headers: { 'content-type': r.headers.get('content-type') ?? 'application/json' }, body: Buffer.from(await r.arrayBuffer()) });
  });
}

/** Abre o mapa (a página inicial, "/") e espera o mapa e os ônibus. `tema`: 'claro' | 'escuro'. */
export async function abrirMapa(navegador, { largura = 1280, altura = 800, tema = 'claro', caminho = '/mapa/', toque = false, primeiraVisita = false, antes = null } = {}) {
  const ctx = await navegador.newContext({
    primeiraVisita,
    viewport: { width: largura, height: altura },
    colorScheme: tema === 'escuro' ? 'dark' : 'light',
    hasTouch: toque,
    isMobile: toque,
    deviceScaleFactor: 1,
  });
  await ctx.addInitScript((t) => localStorage.setItem('painel-tema', t), tema === 'escuro' ? 'dark' : 'light');
  const pagina = await ctx.newPage();
  await redirecionarApi(pagina);
  pagina.on('pageerror', (e) => console.log('[pageerror]', e.message));
  antes?.(pagina);
  await pagina.goto(BASE + caminho, { waitUntil: 'domcontentloaded' });
  await pagina.waitForFunction(() => document.querySelector('.mv__mapa')?.__mapa?.getSource?.('v-cidade'), null, { timeout: 60_000 });
  await pagina.waitForFunction(() => document.querySelector('.mv__mapa').__mapa.querySourceFeatures('v-cidade').length > 20, null, { timeout: 60_000 });
  return { ctx, pagina };
}

/**
 * Leva o mapa para perto de um veículo desenhado (Centro do Rio) e devolve onde ele está na TELA
 * (coordenadas da página) e as propriedades dele. `modo`: 'onibus' | 'brt' | 'vlt' | null (qualquer).
 */
export async function irParaVeiculo(pagina, { zoom = 15, modo = null, centro = [-43.1835, -22.9055], rodape = 0 } = {}) {
  const info = await pagina.evaluate(
    async ({ zoom, modo, centro, rodape }) => {
      const m = document.querySelector('.mv__mapa').__mapa;
      const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
      m.jumpTo({ center: centro, zoom: 14.2 }); // os veículos só saem dos agrupamentos depois do zoom 13
      await Promise.race([new Promise((r) => m.once('idle', r)), new Promise((r) => setTimeout(r, 1500))]); // com os ônibus em movimento o mapa quase nunca fica ocioso: espera limitada
      let achados = [];
      for (let i = 0; i < 40 && !achados.length; i++) {
        await esperar(250);
        // De perto os ônibus vêm da fonte animada (v-anim): é ali que está a posição DESENHADA agora (a v-cidade guarda a lida).
        achados = m.querySourceFeatures('v-anim').filter((f) => !f.properties.point_count && f.properties.ordem && (!modo || f.properties.modo === modo));
      }
      if (!achados.length) return null;
      const dist = (f) => Math.hypot(f.geometry.coordinates[0] - centro[0], f.geometry.coordinates[1] - centro[1]);
      achados.sort((a, b) => dist(a) - dist(b));
      const alvo = achados[0];
      m.jumpTo({ center: alvo.geometry.coordinates, zoom, padding: { bottom: rodape, top: 0, left: 0, right: 0 } });
      await Promise.race([new Promise((r) => m.once('idle', r)), new Promise((r) => setTimeout(r, 1500))]); // com os ônibus em movimento o mapa quase nunca fica ocioso: espera limitada
      await esperar(1200);
      // Com o 'ant' preenchido os ônibus deslizam desde a abertura: relê a posição DESENHADA agora do mesmo veículo antes do clique.
      const agora = m.querySourceFeatures('v-anim').find((f) => f.properties.ordem === alvo.properties.ordem && f.properties.linha === alvo.properties.linha);
      const p = m.project((agora ?? alvo).geometry.coordinates);
      return { propriedades: (agora ?? alvo).properties, x: p.x, y: p.y };
    },
    { zoom, modo, centro, rodape },
  );
  if (!info) throw new Error('Nenhum veículo desenhado no Centro');
  const caixa = await pagina.locator('.mv__mapa').boundingBox();
  return { ...info, tela: { x: info.x + caixa.x, y: info.y + caixa.y } };
}

/**
 * Assume o /api/vivo da página: `definir(objeto)` passa a servir esse retrato; `definir(null)` volta
 * ao real. `buscar()` força uma consulta agora (o mapa consulta de 12 em 12 s sozinho).
 * Etapa 5: o mapa pede clusters (/api/vivo/clusters?z=) ou a caixa da tela (?bbox=); com um retrato fixo, o recorte é feito aqui
 * com as mesmas funções do servidor (functions/_lib/vivo-recorte.js).
 */
export async function controlarVivo(pagina) {
  let fixo = null;
  let entregueInteiro = null; // último retrato fixo que saiu INTEIRO (sem clusters nem caixa): só esse alimenta o Radar
  await pagina.route(/\/api\/vivo(\/clusters)?(\?.*)?$/, async (rota) => {
    const url = new URL(rota.request().url());
    if (fixo) {
      const linha = url.searchParams.has('linha') ? lerLinha(url.searchParams.get('linha')) : null;
      let corpo = fixo;
      if (url.pathname.endsWith('/clusters')) corpo = agruparVivo(fixo, { z: lerZoom(url.searchParams.get('z')) ?? 11, linha });
      else if (url.searchParams.has('bbox') || linha) corpo = recortarVivo(fixo, { bbox: lerBbox(url.searchParams.get('bbox') ?? ''), linha });
      await rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(corpo) });
      if (corpo === fixo) entregueInteiro = corpo;
      return undefined;
    }
    const r = await fetch(`${API}${url.pathname}${url.search}`);
    return rota.fulfill({ status: r.status, contentType: 'application/json', body: await r.text() });
  });
  return {
    definir: (obj) => {
      fixo = obj;
    },
    real: async () => (await fetch(`${API}/api/vivo`)).json(),
    /** Espera o Radar receber o retrato definido agora. Trocar o retrato antes disso faz uma leitura se perder (e ele fica em "Medindo…"). */
    chegouInteiro: async () => {
      const alvo = fixo;
      for (let t = 0; t < 150 && entregueInteiro !== alvo; t++) await pagina.waitForTimeout(100);
      if (entregueInteiro !== alvo) throw new Error('O retrato inteiro não chegou à página em 15 s.');
      await pagina.waitForTimeout(600); // deixa a tela registrar a leitura
    },
    buscar: async () => {
      // Simula "saiu da aba por 20 s e voltou" (a regra de volta à aba só busca depois de 15 s fora): esconde a aba, adianta o relógio
      // só durante o evento de volta (a decisão é síncrona) e o devolve em seguida, para não mexer na animação nem nas idades das leituras.
      await pagina.evaluate(() => {
        const escondida = (valor) => Object.defineProperty(document, 'hidden', { configurable: true, get: () => valor });
        escondida(true);
        document.dispatchEvent(new Event('visibilitychange'));
        const agora = Date.now;
        Date.now = () => agora.call(Date) + 20_000;
        escondida(false);
        try {
          document.dispatchEvent(new Event('visibilitychange'));
        } finally {
          Date.now = agora;
          delete document.hidden;
        }
      });
      await pagina.waitForTimeout(700);
    },
  };
}

/**
 * Índices (em `real.linhas`) de `n` linhas de ônibus com traçado nos DOIS sentidos e sem ponta perto de [lon, lat]. O Radar descarta quem
 * não tem traçado (ex.: sentido 1 de linha circular) ou está no terminal, e a ordem das linhas do retrato real muda a cada minuto.
 */
export async function linhasParaRadar(real, n, [lon, lat]) {
  const achadas = [];
  for (let i = 0; i < real.linhas.length && achadas.length < n; i++) {
    if (real.modos?.[i] !== 'onibus') continue;
    const r = await fetch(`${BASE}/dados/vivo/linhas/${encodeURIComponent(real.linhas[i])}.json`);
    if (!r.ok) continue;
    const { sentidos = [] } = await r.json();
    const serve = (id) => {
      const t = sentidos.find((s) => s.id === id)?.tracado;
      if (!t) return false;
      const pts = decodificarPolilinha(t);
      return [pts[0], pts.at(-1)].every(([x, y]) => Math.hypot((x - lon) * 102600, (y - lat) * 110540) > 1000);
    };
    if (serve(0) && serve(1)) achadas.push(i);
  }
  if (achadas.length < n) throw new Error('Não há linhas suficientes com traçado nos dois sentidos no retrato.');
  return achadas;
}

/** Decodifica o "encoded polyline" (precisão 5) dos arquivos de linha, como o site faz. */
export function decodificarPolilinha(texto) {
  const pontos = [];
  let i = 0;
  let lat = 0;
  let lon = 0;
  const ler = () => {
    let r = 0;
    let d = 0;
    let b;
    do {
      b = texto.charCodeAt(i++) - 63;
      r |= (b & 0x1f) << d;
      d += 5;
    } while (b >= 0x20);
    return r & 1 ? ~(r >> 1) : r >> 1;
  };
  while (i < texto.length) {
    lat += ler();
    lon += ler();
    pontos.push([lon / 1e5, lat / 1e5]);
  }
  return pontos;
}

/** Contraste WCAG entre duas cores [r,g,b] (0-255). */
export const razaoDeContraste = (a, b) => {
  const lum = ([r, g, bl]) => {
    const [x, y, z] = [r, g, bl].map((c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * x + 0.7152 * y + 0.0722 * z;
  };
  const [maior, menor] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (maior + 0.05) / (menor + 0.05);
};

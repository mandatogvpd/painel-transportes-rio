// Abertura do mapa FORA do React (layouts/Mapa.astro chama `iniciarMapaBoot()` assim que a página é lida).
//
// Antes, o mapa só era criado depois de baixar e rodar React + MapaVivo.js, montar a ilha e rodar o useEffect, que então
// importava o MapLibre. Agora este módulo pequeno importa o MapLibre direto, cria o mapa no <div id="mapa-boot"> que já
// vem no HTML e liga o estilo pronto (/api/estilo, ou a cópia do aparelho), enquanto o React ainda está chegando.
// Quando a ilha monta, ela ADOTA este mapa (MapaVivo.jsx: `adotarMapaBoot`): move o <div> para dentro dela, liga os
// cliques e as camadas dos ônibus. Nada é criado duas vezes.
//
// Por que os ônibus continuam sendo pintados pelo React: em todas as aberturas medidas (rede rápida, 4G e 3G, 1ª e 2ª visita)
// a ilha monta ANTES de o estilo do mapa ficar pronto, e o retrato precisa passar pela memória que impede um ônibus de voltar
// no tempo (mapa-movimento.js). Duplicar isso aqui não adiantaria nada e arriscaria mostrar posição diferente da real.
import urlDoWorker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import {
  CENTRO_RIO,
  ESTILOS_OPENFREEMAP,
  FONTES_DOS_ONIBUS,
  LIMITES_RIO,
  ZOOM_INICIAL,
  ZOOM_MAXIMO,
  ZOOM_MINIMO_DO_MAPA,
  estiloPreparado,
  prepararEstilo,
  recursosIniciais,
} from './mapa-estilo-base.js';
import { TEXTOS_DO_MAPA } from './mapa-idioma.js';

/** Se o /api/estilo demorar mais que isso depois de o MapLibre chegar, o mapa abre pelo caminho direto (OpenFreeMap). */
const ESPERA_MAX_ESTILO_MS = 5000;
/** A imagem de fundo nunca fica mais que isso depois de o mapa existir (rede muito lenta: o mapa segue chegando por cima). */
const FUNDO_MAX_MS = 20_000;

export const temaDaPagina = () => (document.documentElement.dataset.theme === 'dark' ? 'escuro' : 'claro');

/** Estilo pronto de um tema: cópia do aparelho (12 h) -> /api/estilo -> null (o chamador cai no caminho direto). */
export function estiloDoTema(tema, { revalidar = false } = {}) {
  const c = window.__mapaCabecalho;
  if (!c) return Promise.resolve(null);
  const guardado = revalidar ? null : c.lerGuardado(tema);
  return guardado ? Promise.resolve(guardado) : c.baixarEstilo(tema, revalidar);
}

/** Pré-carrega as letras e a folha de ícones que o estilo vai pedir (as que o HTML ainda não pré-carregou). */
function preaquecer(estilo) {
  try {
    const { letras, icones } = recursosIniciais(estilo, { fontesExtras: FONTES_DOS_ONIBUS, densidade: window.devicePixelRatio || 1 });
    const ja = new Set([...document.querySelectorAll('link[rel="preload"]')].map((l) => l.href));
    for (const href of [...letras, ...icones]) {
      const absoluto = new URL(href, location.href).href;
      if (ja.has(absoluto)) continue;
      const l = document.createElement('link');
      l.rel = 'preload';
      l.as = 'fetch';
      l.crossOrigin = 'anonymous';
      l.href = absoluto;
      document.head.appendChild(l);
    }
  } catch {
    /* pré-carga é só atalho */
  }
}

// --- imagem de fundo (vista inicial pronta) -----------------------------------------------------------------------------
// Ela fica ATRÁS do canvas, e o fundo do estilo (camada "background") fica transparente enquanto ela existe: os tiles e os
// ônibus vão sendo desenhados por cima da imagem, que é o mesmo mapa. Some quando o mapa termina a primeira tela ("load"),
// quando o mapa se mexe (a imagem não acompanharia), numa troca de tema ou, no máximo, 20 s depois.
const temFundo = () => Boolean(document.querySelector('.mapa-fundo:not([data-saindo])'));

/** Estilo com a camada de fundo transparente (guarda a opacidade original para devolver depois). */
function fundoTransparente(estilo, boot) {
  const camada = estilo?.layers?.find((c) => c.type === 'background');
  if (!camada) return estilo;
  boot.fundoDoEstilo = { id: camada.id, opacidade: camada.paint?.['background-opacity'] };
  return { ...estilo, layers: estilo.layers.map((c) => (c === camada ? { ...c, paint: { ...c.paint, 'background-opacity': 0 } } : c)) };
}

export function tirarFundo(boot = window.__mapaBoot) {
  const fundo = document.querySelector('.mapa-fundo');
  const camada = boot?.fundoDoEstilo;
  if (camada && boot.mapa?.getLayer(camada.id)) boot.mapa.setPaintProperty(camada.id, 'background-opacity', camada.opacidade);
  if (boot) boot.fundoDoEstilo = null;
  if (!fundo || fundo.dataset.saindo) return;
  fundo.dataset.saindo = '1';
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    fundo.remove();
    return;
  }
  fundo.classList.add('mapa-fundo--saindo');
  setTimeout(() => fundo.remove(), 400);
}

function criarMapa(maplibregl, boot, estilo) {
  const map = new maplibregl.Map({
    container: boot.conteiner,
    style: estilo ?? ESTILOS_OPENFREEMAP[boot.tema],
    center: CENTRO_RIO,
    zoom: ZOOM_INICIAL,
    minZoom: ZOOM_MINIMO_DO_MAPA,
    maxZoom: ZOOM_MAXIMO,
    maxBounds: LIMITES_RIO,
    attributionControl: false,
    pitchWithRotate: false,
    locale: TEXTOS_DO_MAPA,
    // Rótulos e ícones aparecem já no primeiro quadro em que cabem (o padrão é um esmaecer de 300 ms).
    fadeDuration: 0,
    // O estilo de /api/estilo já vem pronto; o do caminho direto (OpenFreeMap) é preparado aqui. Vale também para as trocas de
    // tema (setStyle), que leem boot.tema.
    transformStyle: (_antes, depois) => {
      const pronto = estiloPreparado(depois, boot.tema) ? depois : prepararEstilo(depois, null, boot.tema);
      return temFundo() ? fundoTransparente(pronto, boot) : pronto;
    },
  });
  boot.estiloCarregado = false;
  map.on('style.load', () => {
    boot.estiloCarregado = true;
  });
  const sair = () => tirarFundo(boot);
  map.once('load', sair);
  map.once('movestart', sair);
  setTimeout(sair, FUNDO_MAX_MS);
  // O endereço dos tiles traz a versão do OpenFreeMap. Se a versão guardada sumiu (404), esquece a cópia e pede o estilo de
  // novo, uma vez só; as camadas dos ônibus voltam no "style.load" (MapaVivo.jsx). Se a borda ainda devolver os mesmos tiles
  // (cópia de até 30 h), usa o estilo direto do OpenFreeMap, que lê a versão atual no TileJSON.
  map.on('error', (ev) => {
    if (boot.reparando || boot.origemEstilo === 'direto' || ev?.sourceId !== 'openmaptiles' || ev?.error?.status !== 404) return;
    boot.reparando = true;
    window.__mapaCabecalho?.esquecer(boot.tema);
    const tilesComErro = String(map.getSource('openmaptiles')?.tiles?.[0] ?? '');
    estiloDoTema(boot.tema, { revalidar: true }).then((novo) => {
      const util = novo && String(novo.sources?.openmaptiles?.tiles?.[0] ?? '') !== tilesComErro ? novo : null;
      boot.origemEstilo = util ? 'rede' : 'direto';
      map.setStyle(util ?? ESTILOS_OPENFREEMAP[boot.tema], { diff: false });
    });
  });
  return map;
}

/**
 * Cria (uma vez) o mapa no #mapa-boot. Devolve o objeto `window.__mapaBoot` = { conteiner, tema, mapa, maplibre, pronto, ... },
 * em que `pronto` é uma Promise que resolve com o próprio objeto quando o mapa existe (ou com `erro`, se o MapLibre falhar).
 * `conteiner` pode ser passado (MapaVivo, se a página não tiver o #mapa-boot).
 */
export function iniciarMapaBoot(conteiner = document.getElementById('mapa-boot')) {
  if (window.__mapaBoot) return window.__mapaBoot;
  if (!conteiner) return null;
  const boot = { conteiner, tema: temaDaPagina(), mapa: null, maplibre: null, origemEstilo: null, estiloCarregado: false, adotado: false };
  window.__mapaBoot = boot;
  const inicial = window.__estiloInicial;
  const estiloP = inicial && inicial.tema === boot.tema ? inicial.estilo : estiloDoTema(boot.tema);
  // Letras e sprite só depois que o arquivo do MapLibre chegou (portão do <head>, src/scripts/mapa-cabecalho.js); em rede
  // lenta, nem isso: o MapLibre pede na ordem dele e o worker (que os ônibus esperam) não divide a banda.
  const depois = window.__depoisDoMaplibre ?? ((fn) => fn());
  estiloP.then((e) => e && depois(() => !window.__redeLenta && preaquecer(e)));
  boot.pronto = import('maplibre-gl')
    .then(async (maplibregl) => {
      maplibregl.setWorkerUrl(urlDoWorker);
      // Os workers (processamento dos tiles) começam a subir já, enquanto o estilo termina de chegar.
      maplibregl.prewarm?.();
      boot.maplibre = maplibregl;
      const estilo = await Promise.race([estiloP, new Promise((ok) => setTimeout(() => ok(null), ESPERA_MAX_ESTILO_MS))]);
      boot.origemEstilo = estilo ? (inicial?.origem ?? 'rede') : 'direto';
      boot.mapa = criarMapa(maplibregl, boot, estilo);
      return boot;
    })
    .catch((erro) => {
      boot.erro = erro;
      tirarFundo(boot);
      return boot;
    });
  return boot;
}

/** Troca de tema: estilo pronto do outro tema (aparelho -> /api/estilo -> caminho direto). As camadas voltam no "style.load". */
export function trocarTemaDoMapa(boot, map, tema) {
  tirarFundo(boot); // a imagem de fundo é do outro tema
  boot.tema = tema;
  const pedido = (boot.pedidoTema = (boot.pedidoTema ?? 0) + 1);
  estiloDoTema(tema).then((estilo) => {
    if (pedido !== boot.pedidoTema || boot.tema !== tema) return; // a pessoa trocou de novo antes de chegar
    map.setStyle(estilo ?? ESTILOS_OPENFREEMAP[tema], { diff: false });
  });
}

/**
 * A ilha do mapa adota o mapa do boot: move o <div> do mapa para dentro do conteiner dela (o MapLibre se ajusta sozinho ao
 * tamanho novo) e devolve o boot. Sem #mapa-boot na página, cria um dentro do conteiner.
 */
export function adotarMapaBoot(destino) {
  let boot = window.__mapaBoot;
  if (!boot) {
    const div = document.createElement('div');
    div.className = 'mv-boot';
    destino.appendChild(div);
    boot = iniciarMapaBoot(div);
  } else if (boot.conteiner.parentElement !== destino) destino.appendChild(boot.conteiner);
  boot.adotado = true;
  return boot;
}

/** A ilha saiu (desmontou): o mapa vai junto, e uma montagem nova cria outro. */
export function encerrarMapaBoot(boot) {
  try {
    boot?.mapa?.remove();
  } catch {
    /* já removido */
  }
  boot?.conteiner?.remove();
  if (window.__mapaBoot === boot) window.__mapaBoot = null;
}

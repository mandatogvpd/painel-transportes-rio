// Script do <head> da página do mapa ("/mapa/"), embutido no HTML por layouts/Mapa.astro (script clássico,
// roda antes de desenhar a página; por isso em JavaScript antigo, sem módulos). Testado em tests/mapa-cabecalho.test.mjs.
//
// Tudo o que o mapa vai precisar começa a baixar aqui, em paralelo ao JavaScript (antes, cada item só saía depois do
// anterior: MapaVivo.js -> React -> MapLibre -> estilo -> TileJSON -> worker -> tiles -> letras):
//   1. Tema (claro/escuro) antes da primeira pintura (a tela não pisca).
//   2. Estilo do mapa-base pronto (/api/estilo). A partir da 2ª visita, sai do localStorage (12 h) sem rede nenhuma e é
//      revalidado em segundo plano depois que a página carrega.
//   3. Ônibus ao vivo e cores oficiais das linhas (cores.json): os ônibus já pintam na cor certa. Desde a Etapa 5 da fluidez
//      (18/12/2026) a abertura pede só os clusters do zoom da cidade (/api/vivo/clusters, poucos KB) em vez do retrato inteiro;
//      o mapa usa este pedido se for o mesmo que a tela precisa (MapaVivo.jsx, retratoDoCabecalho).
//   4. Portão "depois do MapLibre" (window.__depoisDoMaplibre): as letras e o sprite do mapa só começam a baixar quando o
//      arquivo do MapLibre termina de chegar (o worker o MapLibre pede sozinho nessa hora). Em rede lenta, baixar tudo junto
//      atrasava o próprio MapLibre (~2 s em 3G); assim ele chega primeiro e o resto baixa enquanto ele é interpretado. Os <link>
//      das letras já estão no HTML com data-href (scripts/otimizar-html.mjs) e o portão só troca data-href por href.
//      Rede lenta (o MapLibre chegou a menos de 1,5 Mbit/s, medido pelo Resource Timing): libera só a letra negrito (a dos
//      números dos ônibus); o resto o MapLibre pede na ordem dele, sem disputar a banda com o worker (window.__redeLenta).
(function () {
  var raiz = document.documentElement;
  raiz.classList.add("js");
  var tema;
  try {
    tema = localStorage.getItem("painel-tema");
  } catch (e) {}
  if (tema !== "dark" && tema !== "light") {
    try {
      tema = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    } catch (e) {
      tema = "light";
    }
  }
  raiz.dataset.theme = tema;

  // Mesma versão de site/src/lib/mapa-estilo-base.js (VERSAO_ESTILO); o teste confere.
  var VERSAO_ESTILO = 1;
  var VALIDADE_LOCAL_MS = 12 * 3600 * 1000;
  // Sobe quando as imagens de site/public/mapa-fundo/ forem geradas de novo (scripts/gerar-fundo-mapa.mjs).
  var VERSAO_FUNDO = 1;
  var PREFIXO = "mapa-estilo:";
  var CHAVE = PREFIXO + "v" + VERSAO_ESTILO + ":";

  function nulo() {
    return null;
  }
  function comoJson(r) {
    return r && r.ok && (r.headers.get("Content-Type") || "").indexOf("json") >= 0 ? r.json() : null;
  }
  function guardar(t, estilo) {
    try {
      localStorage.setItem(CHAVE + t, JSON.stringify({ em: Date.now(), estilo: estilo }));
    } catch (e) {}
  }
  function lerGuardado(t) {
    try {
      var g = JSON.parse(localStorage.getItem(CHAVE + t) || "null");
      var idade = g ? Date.now() - g.em : -1;
      if (g && g.estilo && idade >= 0 && idade < VALIDADE_LOCAL_MS && g.estilo.metadata && g.estilo.metadata["mapatransportes:versao"] === VERSAO_ESTILO) return g.estilo;
    } catch (e) {}
    return null;
  }
  function esquecer(t) {
    try {
      localStorage.removeItem(CHAVE + t);
    } catch (e) {}
  }
  // cache "no-cache": a revalidação confere com a borda (que guarda por 6 h) em vez de reaproveitar a cópia do navegador.
  function baixarEstilo(t, revalidar) {
    return fetch("/api/estilo?tema=" + t, { headers: { Accept: "application/json" }, cache: revalidar ? "no-cache" : "default" })
      .then(comoJson)
      .then(function (estilo) {
        if (!estilo || !estilo.metadata || estilo.metadata["mapatransportes:versao"] !== VERSAO_ESTILO) return null;
        guardar(t, estilo);
        return estilo;
      })
      .catch(nulo);
  }
  // Cópias de versões antigas do estilo não ficam ocupando o aparelho.
  try {
    for (var i = localStorage.length - 1; i >= 0; i--) {
      var k = localStorage.key(i);
      if (k && k.indexOf(PREFIXO) === 0 && k.indexOf(CHAVE) !== 0) localStorage.removeItem(k);
    }
  } catch (e) {}

  // --- portão "depois do MapLibre" ---
  var NOME_MAPLIBRE = /\/maplibre-gl\.[\w-]+\.js$/;
  var LIMITE_REDE_LENTA_BPS = 1.5e6;
  var liberado = false;
  var esperando = [];
  window.__redeLenta = false;
  function ativarLinks() {
    var links = document.querySelectorAll("link[data-depois-do-maplibre]:not([href])");
    for (var j = 0; j < links.length; j++) {
      if (window.__redeLenta && links[j].getAttribute("data-so-rede-rapida") != null) continue;
      links[j].href = links[j].getAttribute("data-href");
    }
  }
  // Velocidade com que o arquivo do MapLibre chegou (bits por segundo); cópia do cache (transferSize 0) conta como rápida.
  function redeLentaPelo(e) {
    var ms = e.responseEnd - (e.requestStart || e.startTime);
    return e.transferSize > 0 && ms > 0 && (e.transferSize * 8) / (ms / 1000) < LIMITE_REDE_LENTA_BPS;
  }
  function liberar() {
    if (liberado) return;
    liberado = true;
    ativarLinks();
    var fila = esperando;
    esperando = [];
    for (var j = 0; j < fila.length; j++) {
      try {
        fila[j]();
      } catch (e) {}
    }
  }
  window.__depoisDoMaplibre = function (fn) {
    if (liberado) fn();
    else esperando.push(fn);
  };
  try {
    var observador = new PerformanceObserver(function (lista) {
      var entradas = lista.getEntries();
      for (var j = 0; j < entradas.length; j++) {
        if (NOME_MAPLIBRE.test(entradas[j].name) && entradas[j].responseEnd > 0) {
          observador.disconnect();
          window.__redeLenta = redeLentaPelo(entradas[j]);
          liberar();
          return;
        }
      }
    });
    observador.observe({ type: "resource", buffered: true });
  } catch (e) {
    liberado = true; // navegador sem PerformanceObserver: libera já (os links são ativados quando o HTML terminar)
  }
  // Rede de segurança: nunca espera mais que isso.
  setTimeout(liberar, 8000);
  document.addEventListener("DOMContentLoaded", function () {
    if (liberado) ativarLinks();
  });

  var temaMapa = tema === "dark" ? "escuro" : "claro";
  // Imagem da vista inicial do mapa (claro ou escuro): aparece em milissegundos, atrás do mapa de verdade que ainda carrega.
  var fundo = "/mapa-fundo/" + temaMapa + ".webp?v=" + VERSAO_FUNDO;
  window.__fundoMapa = fundo;
  try {
    var pre = document.createElement("link");
    pre.rel = "preload";
    pre.as = "image";
    pre.href = fundo;
    pre.setAttribute("fetchpriority", "high");
    document.head.appendChild(pre);
  } catch (e) {}
  var local = lerGuardado(temaMapa);
  window.__mapaCabecalho = { versao: VERSAO_ESTILO, baixarEstilo: baixarEstilo, lerGuardado: lerGuardado, esquecer: esquecer };
  window.__estiloInicial = {
    em: Date.now(),
    tema: temaMapa,
    origem: local ? "local" : "rede",
    estilo: local ? Promise.resolve(local) : baixarEstilo(temaMapa, false),
  };
  if (local) {
    // Revalida sem disputar a rede com a abertura: só depois que a página carregou.
    window.addEventListener("load", function () {
      setTimeout(function () {
        baixarEstilo(temaMapa, true);
      }, 3000);
    });
  }

  // Mesmo zoom inteiro que o mapa pede na abertura: zoomDosClusters(ZOOM_INICIAL) de lib/mapa-carga.js (o teste confere).
  var Z_CLUSTERS_ABERTURA = 11;
  try {
    var linhaNaUrl = new URLSearchParams(location.search).get("linha");
    var urlVivo = "/api/vivo/clusters?z=" + Z_CLUSTERS_ABERTURA + (linhaNaUrl ? "&linha=" + encodeURIComponent(linhaNaUrl) : "");
    window.__vivoInicial = {
      em: Date.now(),
      url: urlVivo,
      retrato: fetch(urlVivo, { headers: { Accept: "application/json" } }).then(comoJson).catch(nulo),
    };
  } catch (e) {}
  try {
    window.__coresIniciais = fetch("/dados/vivo/cores.json").then(comoJson).catch(nulo);
  } catch (e) {}
})();

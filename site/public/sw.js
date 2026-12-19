// Service worker do Mapa de Transportes do Rio (PWA, Rodada B, 18/12/2026). Enxuto e seguro de propósito:
// - NUNCA toca em /api/* (ônibus ao vivo, endereços, contatos): esses pedidos vão direto à rede, sem cache nenhum aqui.
// - Páginas (navegação): rede primeiro; sem internet, a última cópia guardada da mesma página (ou a do mapa), com aviso
//   de que pode estar desatualizada. Nada de servir página velha quando a rede responde.
// - Arquivos versionados do build (/_astro/*, com o código do conteúdo no nome): "velho enquanto revalida".
// - Todo o resto (dados em JSON, imagens, mapa-base) segue o cache normal do navegador (public/_headers).
// Só é registrado em produção e em HTTPS (CabecaComum.astro). Trocar VERSAO apaga os caches antigos.
const VERSAO = "rodada-b-1";
const PAGINAS = `paginas-${VERSAO}`;
const ESTATICOS = `estaticos-${VERSAO}`;
const MAX_PAGINAS = 25;
const MAX_ESTATICOS = 120;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    (async () => {
      const nomes = await caches.keys();
      await Promise.all(nomes.filter((n) => n !== PAGINAS && n !== ESTATICOS).map((n) => caches.delete(n)));
      await self.clients.claim();
    })(),
  );
});

/** Apaga as entradas mais antigas quando o cache passa do limite. */
async function aparar(nome, maximo) {
  const cache = await caches.open(nome);
  const chaves = await cache.keys();
  await Promise.all(chaves.slice(0, Math.max(0, chaves.length - maximo)).map((k) => cache.delete(k)));
}

/** Decide quem cuida do pedido: "pagina", "estatico" ou null (o navegador segue sozinho). Exportada para os testes. */
function estrategia(url, metodo, modo, origem) {
  if (metodo !== "GET" || url.origin !== origem) return null;
  if (url.pathname.startsWith("/api/") || url.pathname === "/api") return null;
  if (modo === "navigate") return "pagina";
  if (url.pathname.startsWith("/_astro/")) return "estatico";
  return null;
}

async function pagina(pedido) {
  const cache = await caches.open(PAGINAS);
  try {
    const resposta = await fetch(pedido);
    if (resposta.ok && resposta.type === "basic") {
      const url = new URL(pedido.url);
      await cache.put(url.origin + url.pathname, resposta.clone());
      aparar(PAGINAS, MAX_PAGINAS);
    }
    return resposta;
  } catch {
    const url = new URL(pedido.url);
    const guardada = (await cache.match(url.origin + url.pathname)) ?? (await cache.match(url.origin + "/mapa/"));
    if (guardada) return guardada;
    return new Response(
      '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
        "<title>Sem internet</title><body style=\"font-family:system-ui,sans-serif;padding:24px;color:#0e2c4f\">" +
        "<h1>Sem internet</h1><p>O Mapa de Transportes do Rio precisa de internet para mostrar os ônibus agora. Confira a conexão e tente de novo.</p>",
      { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } },
    );
  }
}

async function estatico(pedido) {
  const cache = await caches.open(ESTATICOS);
  const guardado = await cache.match(pedido);
  const daRede = fetch(pedido)
    .then(async (resposta) => {
      if (resposta.ok && resposta.type === "basic") {
        await cache.put(pedido, resposta.clone());
        aparar(ESTATICOS, MAX_ESTATICOS);
      }
      return resposta;
    })
    .catch(() => guardado);
  return guardado ?? daRede;
}

self.addEventListener("fetch", (evento) => {
  const { request } = evento;
  const tipo = estrategia(new URL(request.url), request.method, request.mode, self.location.origin);
  if (tipo === "pagina") evento.respondWith(pagina(request));
  else if (tipo === "estatico") evento.respondWith(estatico(request));
});

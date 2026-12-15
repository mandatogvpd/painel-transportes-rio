// GET /api/estilo?tema=claro|escuro: estilo do mapa-base pronto para o MapLibre (Cloudflare Pages Functions).
// A lógica e as regras estão em ../_lib/estilo.js.
import { criarEstadoEstilo, responderEstilo } from "../_lib/estilo.js";

// Buscas em andamento neste isolate (para não pedir o mesmo estilo ao OpenFreeMap em dobro).
const estado = criarEstadoEstilo();

export async function onRequestGet(context) {
  return responderEstilo({
    request: context.request,
    cache: caches.default,
    buscar: fetch,
    esperar: (promessa) => context.waitUntil(promessa),
    agoraMs: Date.now(),
    estado,
  });
}

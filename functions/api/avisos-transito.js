// GET /api/avisos-transito: interdições recentes publicadas pelo COR-Rio (Cloudflare Pages Functions).
// A lógica e as regras estão em ../_lib/avisos.js.

import { responderAvisos } from "../_lib/avisos.js";

export async function onRequestGet(context) {
  return responderAvisos({
    request: context.request,
    cache: caches.default,
    buscar: fetch,
    esperar: (promessa) => context.waitUntil(promessa),
    agoraMs: Date.now(),
    banco: context.env?.HISTORICO ?? null,
  });
}

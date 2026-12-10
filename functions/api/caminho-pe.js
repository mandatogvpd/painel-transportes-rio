// GET /api/caminho-pe: distância e tempo a pé pelas ruas (Cloudflare Pages Functions).
// A lógica e as regras estão em ../_lib/caminho-pe.js.

import { responderCaminhoPe } from "../_lib/caminho-pe.js";

export async function onRequestGet(context) {
  return responderCaminhoPe({
    request: context.request,
    cache: caches.default,
    buscar: fetch,
    esperar: (promessa) => context.waitUntil(promessa),
  });
}

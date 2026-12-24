// GET /api/caminho-pe: distância e tempo a pé pelas ruas (Cloudflare Pages Functions).
// A lógica e as regras estão em ../_lib/caminho-pe.js.

import { LIMITE_CAMINHO, responderCaminhoPe } from "../_lib/caminho-pe.js";
import { contarTentativa } from "../_lib/limite.js";

export async function onRequestGet(context) {
  return responderCaminhoPe({
    request: context.request,
    cache: caches.default,
    ip: context.request.headers.get("CF-Connecting-IP"),
    contar: (ip) => contarTentativa(ip, LIMITE_CAMINHO),
    buscar: fetch,
    esperar: (promessa) => context.waitUntil(promessa),
  });
}

// GET /api/enderecos?q=...: busca de endereço com número no Rio (Prefeitura/IPP, CEP, reserva OpenStreetMap).
// A lógica e as regras estão em ../_lib/enderecos.js (fontes em paralelo, prazos curtos, cache na borda).

import { LIMITE_BUSCAS, responderEnderecos } from "../_lib/enderecos.js";
import { contarTentativa } from "../_lib/limite.js";

export async function onRequestGet(context) {
  const cache = typeof caches !== "undefined" ? caches.default : null;
  const ip = context.request.headers.get("CF-Connecting-IP");
  return responderEnderecos({
    request: context.request,
    // Cache API da Cloudflare; em ambiente sem ela (testes em Node, outros hospedeiros) a busca segue sem cache de borda.
    cache,
    // Limite por hash de IP (mesmo mecanismo do /api/contato, outro contador). Sem IP ou sem cache, libera.
    ip,
    contar: (x) => contarTentativa(x, { ...(cache ? { cache } : {}), ...LIMITE_BUSCAS }),
    buscar: fetch,
    esperar: (promessa) => context.waitUntil(promessa),
  });
}

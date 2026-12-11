// GET /api/enderecos?q=...: busca de endereço com número no Rio (Prefeitura/IPP, CEP, reserva OpenStreetMap).
// A lógica e as regras estão em ../_lib/enderecos.js (fontes em paralelo, prazos curtos, cache na borda).

import { responderEnderecos } from "../_lib/enderecos.js";

export async function onRequestGet(context) {
  return responderEnderecos({
    request: context.request,
    // Cache API da Cloudflare; em ambiente sem ela (testes em Node, outros hospedeiros) a busca segue sem cache de borda.
    cache: typeof caches !== "undefined" ? caches.default : null,
    buscar: fetch,
    esperar: (promessa) => context.waitUntil(promessa),
  });
}

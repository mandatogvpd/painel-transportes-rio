// GET /api/enderecos?q=...: busca de endereço com número no Rio (Prefeitura/IPP, CEP, reserva OpenStreetMap).
// A lógica e as regras estão em ../_lib/enderecos.js.

import { responderEnderecos } from "../_lib/enderecos.js";

export async function onRequestGet(context) {
  return responderEnderecos({
    request: context.request,
    cache: caches.default,
    buscar: fetch,
    esperar: (promessa) => context.waitUntil(promessa),
  });
}

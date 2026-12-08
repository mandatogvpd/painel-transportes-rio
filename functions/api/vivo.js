// GET /api/vivo: retrato ao vivo da cidade para o mapa (Cloudflare Pages Functions).
// A lógica e as regras estão em ../_lib/vivo.js.

import { responderVivo } from "../_lib/vivo.js";

const LISTA_DE_ROTAS = "/dados/vivo/rotas.json";
const LISTA_VALIDADE_MS = 10 * 60_000;
let lista = { rotas: null, lidaEm: 0 };

/** route_id do GTFS -> código da linha, lidos do próprio site e guardados por 10 minutos. */
async function carregarRotas(context) {
  if (lista.rotas && Date.now() - lista.lidaEm < LISTA_VALIDADE_MS) return lista.rotas;
  try {
    const resposta = await context.env.ASSETS.fetch(new URL(LISTA_DE_ROTAS, context.request.url));
    if (!resposta.ok) return null;
    const { rotas } = await resposta.json();
    lista = { rotas, lidaEm: Date.now() };
    return rotas;
  } catch {
    return null;
  }
}

export async function onRequestGet(context) {
  return responderVivo({
    request: context.request,
    cache: caches.default,
    buscar: fetch,
    esperar: (promessa) => context.waitUntil(promessa),
    carregarRotas: () => carregarRotas(context),
    agoraMs: Date.now(),
  });
}

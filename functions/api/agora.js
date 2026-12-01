// GET /api/agora?linha=XXX: "ônibus agora" de uma linha (Cloudflare Pages Functions).
// A lógica e as regras estão em ../_lib/agora.js.

import { responderAgora } from "../_lib/agora.js";

const LISTA_DE_LINHAS = "/dados/landing/indice.json";
const LISTA_VALIDADE_MS = 10 * 60_000;
let lista = { codigos: null, lidaEm: 0 };

/** Códigos das linhas do painel, lidos do próprio site e guardados por 10 minutos. */
async function codigosValidos(context) {
  if (lista.codigos && Date.now() - lista.lidaEm < LISTA_VALIDADE_MS) return lista.codigos;
  try {
    const resposta = await context.env.ASSETS.fetch(new URL(LISTA_DE_LINHAS, context.request.url));
    if (!resposta.ok) return null;
    const indice = await resposta.json();
    const posicao = indice.colunas.indexOf("codigo");
    lista = { codigos: new Set(indice.linhas.map((l) => l[posicao])), lidaEm: Date.now() };
    return lista.codigos;
  } catch {
    return null;
  }
}

export async function onRequestGet(context) {
  return responderAgora({
    request: context.request,
    cache: caches.default,
    buscar: fetch,
    esperar: (promessa) => context.waitUntil(promessa),
    codigosValidos: () => codigosValidos(context),
    agoraMs: Date.now(),
  });
}

// GET /api/vivo/clusters?z=<zoom>[&linha=<código>]: veículos da cidade já agrupados no servidor, para o zoom de cidade
// (Etapa 5 da fluidez, 18/12/2026). Formato e regras em ../../_lib/vivo-recorte.js. O retrato de partida é o mesmo do /api/vivo
// (coletor contínuo quando ligado; senão o fluxo antigo).

import { responderRecorte } from "../../_lib/vivo-recorte.js";
import { retratoCompleto } from "../vivo.js";

export async function onRequestGet(context) {
  return responderRecorte({ request: context.request, tipo: "clusters", obterCompleto: () => retratoCompleto(context), cache: caches.default, esperar: (p) => context.waitUntil(p) });
}

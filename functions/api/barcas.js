// GET /api/barcas: Barcas ao vivo pelo sinal AIS (lido do resumo do coletor no Upstash, token somente leitura).
// Sem as variáveis configuradas, responde { ativo: false } e o mapa mantém só o traçado. Regras em ../_lib/barcas.js.
import { responderBarcas } from "../_lib/barcas.js";

export async function onRequestGet(context) {
  return responderBarcas({ env: context.env, buscar: fetch, agoraMs: Date.now() });
}

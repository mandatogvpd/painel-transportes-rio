// GET/POST/DELETE /api/relatos-linha: relatos rápidos sobre uma linha, com validade de 1 hora (Cloudflare Pages Functions + D1).
// A lógica está em ../_lib/relatos.js; o banco é a variável RELATOS (infra/relatos.sql). Sem ele, responde 503 e o mapa usa o aparelho.
// DELETE (19/12/2026) desfaz o voto recente da mesma pessoa quando ela toca de novo no chip.
import { desfazerRelato, gravarRelato, lerRelatos } from "../_lib/relatos.js";

export const onRequestGet = (context) => lerRelatos({ request: context.request, env: context.env });
export const onRequestPost = (context) => gravarRelato({ request: context.request, env: context.env });
export const onRequestDelete = (context) => desfazerRelato({ request: context.request, env: context.env });
export const onRequest = () => new Response(null, { status: 405, headers: { Allow: "GET, POST, DELETE" } });

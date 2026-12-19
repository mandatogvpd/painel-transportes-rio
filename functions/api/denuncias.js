// GET/POST /api/denuncias: base do Feed de Denúncias (polimento da Rodada C). DESLIGADO: sem a variável de servidor
// EXIBIR_FEED_DENUNCIAS=1 responde 404, e sem o banco DENUNCIAS responde 503. Lógica em ../_lib/denuncias.js.
import { gravarDenuncia, lerFeed } from "../_lib/denuncias.js";

export const onRequestGet = (context) => lerFeed({ request: context.request, env: context.env });
export const onRequestPost = (context) => gravarDenuncia({ request: context.request, env: context.env });
export const onRequest = () => new Response(null, { status: 405, headers: { Allow: "GET, POST" } });

// Cabeçalhos de segurança das respostas de /api/*. O arquivo site/public/_headers da Cloudflare Pages só vale para arquivos
// estáticos, não para as Functions; por isso eles entram aqui, por functions/api/_middleware.js.
export const CABECALHOS_DA_API = {
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "SAMEORIGIN",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Robots-Tag": "noindex",
};

/**
 * Cópia da resposta com os cabeçalhos de segurança. O Cache-Control de cada rota é respeitado nas leituras; se a rota não disse
 * nada, ou se o pedido é de envio (POST, DELETE...), a resposta não pode ser guardada (no-store).
 */
export function comSeguranca(resposta, metodo = "GET") {
  const nova = new Response(resposta.body, resposta);
  for (const [nome, valor] of Object.entries(CABECALHOS_DA_API)) nova.headers.set(nome, valor);
  const leitura = metodo === "GET" || metodo === "HEAD";
  if (!leitura || !nova.headers.has("Cache-Control")) nova.headers.set("Cache-Control", "no-store");
  return nova;
}

/** Roda a rota e protege a resposta. Erro inesperado vira 500 em JSON, sem detalhe interno (o detalhe fica só no registro). */
export async function protegerApi({ request, next }) {
  let resposta;
  try {
    resposta = await next();
  } catch (erro) {
    console.error("/api: erro inesperado", erro);
    resposta = new Response(JSON.stringify({ erro: "interno" }), { status: 500, headers: { "Content-Type": "application/json; charset=utf-8" } });
  }
  return comSeguranca(resposta, request.method);
}

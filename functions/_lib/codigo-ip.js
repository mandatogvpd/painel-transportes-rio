// Código embaralhado do endereço IP, usado só para limitar abuso em relatos e denúncias (LGPD).
// HMAC-SHA-256 com o segredo IP_HASH_SECRET, guardado na Cloudflare. Sem um segredo, bastaria testar todos os endereços IPv4 para
// descobrir de quem é cada código. O dia entra na conta: o mesmo IP ganha outro código a cada dia (UTC).
// Fora do computador de quem desenvolve, sem o segredo não há código (null) e a rota recusa o envio: nunca se grava um código fraco.
const SEGREDO_LOCAL = "somente-para-testes-no-computador";

/**
 * O pedido é do ambiente local ou de teste? (localhost, 127.0.0.1, [::1], *.localhost e *.test, domínios que não existem na internet)
 * O endereço vem da própria Cloudflare (só entrega pedidos dos domínios do projeto), então ninguém de fora consegue se passar por local.
 * Prévias (*.pages.dev) contam como produção.
 */
export function ambienteLocal(url) {
  const host = new URL(url).hostname;
  return host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host.endsWith(".localhost") || host.endsWith(".test");
}

/** Código de 16 caracteres do IP para a rota `nome`, ou null quando falta o segredo fora do ambiente local. */
export async function codigoDoIp({ request, env, nome, agoraMs = Date.now() }) {
  const segredo = env?.IP_HASH_SECRET?.trim() || (ambienteLocal(request.url) ? SEGREDO_LOCAL : null);
  if (!segredo) {
    console.error(`/api (${nome}): falta o segredo IP_HASH_SECRET; o envio foi recusado`);
    return null;
  }
  const texto = new TextEncoder();
  const chave = await crypto.subtle.importKey("raw", texto.encode(segredo), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const dia = new Date(agoraMs).toISOString().slice(0, 10);
  const ip = request.headers.get("CF-Connecting-IP") ?? "sem-ip";
  const bytes = await crypto.subtle.sign("HMAC", chave, texto.encode(`${nome}:${dia}:${ip}`));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
}

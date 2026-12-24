// Confere no servidor o token do Cloudflare Turnstile (captcha gratuito e quase invisível) enviado pelo formulário.
// Só vale se a variável secreta TURNSTILE_SECRET existir no Pages; sem ela, /api/contato recusa o envio (menos no ambiente local).
const URL_VERIFICAR = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** Devolve true só se a Cloudflare confirmar o token (de uso único) para este site. */
export async function conferirTurnstile({ segredo, token, ip, host }, buscar = fetch) {
  if (typeof token !== "string" || token.length === 0 || token.length > 2048) return false;
  const dados = new URLSearchParams({ secret: segredo, response: token });
  if (ip) dados.set("remoteip", ip);
  try {
    const r = await buscar(URL_VERIFICAR, { method: "POST", body: dados, signal: AbortSignal.timeout(5000) });
    if (!r.ok) return false;
    const resposta = await r.json();
    return resposta.success === true && (!resposta.hostname || !host || resposta.hostname === host);
  } catch {
    return false;
  }
}

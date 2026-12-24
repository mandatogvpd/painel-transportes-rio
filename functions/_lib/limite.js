// Limite de envios por IP, feito no código porque o plano gratuito da Cloudflare não tem regra de limite de taxa
// que sirva (só uma, de 10 s). Usa o Cache API da Cloudflare (grátis, sem configurar nada): cada IP tem um
// contador que vale por uma janela de tempo. O IP nunca é guardado: só o hash dele (SHA-256), que some sozinho
// quando a janela acaba.
// Limite: o cache é por data center da Cloudflare (não é global) e a leitura+escrita não é atômica, então isto
// segura rajadas e abuso de um mesmo IP, mas não é um limite exato. O Turnstile e o telefone único completam.
export const MAXIMO_POR_JANELA = 8;
export const JANELA_SEGUNDOS = 3600;

async function hashDoIp(ip, nome) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${nome}:${ip}`));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Conta mais uma tentativa deste IP. Devolve { liberado, esperar } (esperar em segundos, quando bloqueado).
 * Sem IP ou sem Cache API (ex.: testes locais), libera: a falha do limitador nunca derruba o formulário.
 */
export async function contarTentativa(
  ip,
  { cache = globalThis.caches?.default, agoraMs = Date.now(), nome = "contato", maximo = MAXIMO_POR_JANELA, janelaSegundos = JANELA_SEGUNDOS } = {},
) {
  // `nome` separa o contador de cada rota (contato: 8 por hora; enderecos: 40 por minuto, em _lib/enderecos.js;
  // caminho-pe: 20 por minuto, em _lib/caminho-pe.js).
  if (!ip || !cache) return { liberado: true, esperar: 0 };
  try {
    const chave = new Request(`https://limite.invalid/${nome}/${await hashDoIp(ip, nome)}`);
    const guardado = await cache.match(chave);
    let { inicio, total } = guardado ? await guardado.json() : { inicio: agoraMs, total: 0 };
    if (agoraMs - inicio >= janelaSegundos * 1000) ({ inicio, total } = { inicio: agoraMs, total: 0 });
    const restante = Math.max(1, Math.ceil((inicio + janelaSegundos * 1000 - agoraMs) / 1000));
    if (total >= maximo) return { liberado: false, esperar: restante };
    await cache.put(
      chave,
      new Response(JSON.stringify({ inicio, total: total + 1 }), {
        headers: { "Cache-Control": `max-age=${restante}`, "Content-Type": "application/json" },
      }),
    );
    return { liberado: true, esperar: 0 };
  } catch {
    return { liberado: true, esperar: 0 };
  }
}

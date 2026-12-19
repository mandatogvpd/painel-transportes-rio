// /api/vivo lendo o coletor contínuo (Durable Object do Worker `coletor-vivo`, Etapa 3 da fluidez, 18/12/2026).
//
// Com o binding COLETOR_VIVO configurado no Pages, o retrato vem pronto do objeto (milissegundos) e a borda guarda uma cópia
// por CACHE_DO_SEGUNDOS para absorver picos. Sem o binding, com o objeto demorando mais que TEMPO_LIMITE_DO_MS, com erro ou
// com um retrato velho demais, devolve null e o /api/vivo segue no fluxo antigo (responderVivo), sem erro para o leitor.

import { CABECALHO_GERADO, CAMINHO_RETRATO, NOME_DO_OBJETO, retratoServivel } from "./coletor-vivo.js";
import { CACHE_SEGUNDOS } from "./vivo.js";

export const CACHE_DO_SEGUNDOS = 4;
export const TEMPO_LIMITE_DO_MS = 1_500;
const CLIENTE_SEGUNDOS = 4;
const SWR_CLIENTE_SEGUNDOS = 10;
const CHAVE_DO = "/api/vivo-do"; // só no cache interno da borda

function paraLeitor(corpo, geradoEm, agoraMs, situacao) {
  return new Response(corpo, {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": `public, max-age=${CLIENTE_SEGUNDOS}, stale-while-revalidate=${SWR_CLIENTE_SEGUNDOS}`,
      "X-Cache-Max-Age": String(CACHE_SEGUNDOS),
      [CABECALHO_GERADO]: String(geradoEm),
      "X-Vivo-Cache": situacao,
      "X-Vivo-Idade": String(Math.max(0, Math.round((agoraMs - geradoEm) / 1000))),
    },
  });
}

function comLimite(promessa, ms) {
  let relogio;
  const limite = new Promise((_, rejeitar) => {
    relogio = setTimeout(() => rejeitar(new Error("coletor demorou")), ms);
  });
  return Promise.race([promessa, limite]).finally(() => clearTimeout(relogio));
}

/**
 * Resposta do /api/vivo a partir do coletor, ou null para cair no fluxo antigo. `env.COLETOR_VIVO` é o binding do Durable
 * Object; `cache` segue a Cache API; `esperar` recebe a gravação da cópia da borda (waitUntil).
 * Cabeçalho X-Vivo-Cache: DO (lido do objeto agora) ou DO-HIT (cópia da borda, de até CACHE_DO_SEGUNDOS).
 */
export async function responderDoColetor({ env, request, cache, agoraMs, esperar = () => {} }) {
  const ns = env?.COLETOR_VIVO;
  if (!ns || typeof ns.idFromName !== "function" || typeof ns.get !== "function") return null;
  const chave = new Request(`${new URL(request.url).origin}${CHAVE_DO}`);
  try {
    const guardada = await cache.match(chave);
    if (guardada) {
      const geradoEm = Number(guardada.headers.get(CABECALHO_GERADO));
      if (retratoServivel(geradoEm, agoraMs)) return paraLeitor(guardada.body, geradoEm, agoraMs, "DO-HIT");
    }
  } catch {
    /* sem a cópia da borda, pergunta ao objeto */
  }
  try {
    const objeto = ns.get(ns.idFromName(NOME_DO_OBJETO));
    const r = await comLimite(objeto.fetch(`https://coletor-vivo${CAMINHO_RETRATO}`), TEMPO_LIMITE_DO_MS);
    if (!r.ok) return null;
    const geradoEm = Number(r.headers.get(CABECALHO_GERADO));
    if (!retratoServivel(geradoEm, agoraMs)) return null;
    const texto = await r.text();
    try {
      esperar(
        cache.put(
          chave,
          new Response(texto, {
            headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": `public, max-age=${CACHE_DO_SEGUNDOS}`, [CABECALHO_GERADO]: String(geradoEm) },
          }),
        ),
      );
    } catch {
      /* a cópia da borda é só um atalho */
    }
    return paraLeitor(texto, geradoEm, agoraMs, "DO");
  } catch {
    return null;
  }
}

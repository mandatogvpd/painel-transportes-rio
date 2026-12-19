// Feed de Denúncias (polimento da Rodada C, 19/12/2026): leitura das aprovadas e envio de novas, sempre como 'pendente'.
// Desligado por padrão (EXIBIR_FEED_DENUNCIAS != "1" -> 404). Banco D1 DENUNCIAS (infra/denuncias.sql). A moderação é feita pela
// equipe direto no banco (comandos em docs/OPERACAO.md); não há rota pública de moderação. Upload de mídia: ver o contrato no
// OPERACAO.md (a rota de upload para o R2 entra quando o bucket existir; até lá, denúncia só com texto).
import { linhaValida } from "../../site/src/lib/mapa-relatos.js";
import { feedLigado, paraOFeed, validarDenuncia } from "../../site/src/lib/denuncias-feed.js";

export const LIMITE_CORPO = 4096;
export const MAXIMO_POR_DIA = 5; // por código embaralhado do IP (sal diário), que não é gravado na tabela
const CABECALHOS = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
const responder = (corpo, status = 200, extra = {}) => new Response(JSON.stringify(corpo), { status, headers: { ...CABECALHOS, ...extra } });
const memoria = new Map(); // limite por isolate (melhor esforço; o banco não guarda IP)

async function hashDoIp(ip, agoraMs) {
  const dia = new Date(agoraMs).toISOString().slice(0, 10);
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`denuncia:${dia}:${ip}`));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
}

/** GET /api/denuncias?linha=474 -> { situacao: "ok", denuncias: [...] } (só aprovadas, sem nome original nem contato). */
export async function lerFeed({ request, env }) {
  if (!feedLigado(env?.EXIBIR_FEED_DENUNCIAS)) return responder({ situacao: "desligado" }, 404);
  const linha = new URL(request.url).searchParams.get("linha");
  if (!linhaValida(linha)) return responder({ situacao: "invalido" }, 400);
  if (!env?.DENUNCIAS) return responder({ situacao: "indisponivel" }, 503);
  try {
    const { results } = await env.DENUNCIAS.prepare("SELECT id, linha, ponto, nome_exibicao, texto, midia_chave, midia_tipo, status, criado_em FROM denuncias WHERE status = 'aprovada' AND linha = ?1 ORDER BY criado_em DESC LIMIT 20").bind(linha).all();
    return responder({ situacao: "ok", denuncias: (results ?? []).map(paraOFeed).filter(Boolean) }, 200, { "Cache-Control": "public, max-age=60" });
  } catch {
    return responder({ situacao: "indisponivel" }, 503);
  }
}

/** POST /api/denuncias { linha, ponto?, nome?, texto, consentePublicar, autorizaContato?, contato? } -> { ok: true, status: "pendente" }. */
export async function gravarDenuncia({ request, env, agoraMs = Date.now() }) {
  if (!feedLigado(env?.EXIBIR_FEED_DENUNCIAS)) return responder({ situacao: "desligado" }, 404);
  const origem = request.headers.get("Origin");
  if (!origem || new URL(origem).host !== new URL(request.url).host) return responder({ erro: "origem" }, 403);
  const texto = await request.text();
  if (texto.length > LIMITE_CORPO) return responder({ erro: "grande" }, 413);
  let corpo;
  try {
    corpo = JSON.parse(texto);
  } catch {
    return responder({ erro: "json" }, 400);
  }
  const r = validarDenuncia({ ...corpo, midia: null }, { linhaValida });
  if (!r.ok) return responder({ erro: "campo", campos: r.erros }, 400);
  if (!env?.DENUNCIAS) return responder({ erro: "indisponivel" }, 503);
  const hash = await hashDoIp(request.headers.get("CF-Connecting-IP") ?? "sem-ip", agoraMs);
  const n = memoria.get(hash) ?? 0;
  if (n >= MAXIMO_POR_DIA) return responder({ erro: "muitas" }, 429, { "Retry-After": "3600" });
  try {
    const v = r.valor;
    await env.DENUNCIAS.prepare("INSERT INTO denuncias (linha, ponto, nome_original, nome_exibicao, texto, consente_publicar, autoriza_contato, contato, status, criado_em) VALUES (?1, ?2, ?3, ?4, ?5, 1, ?6, ?7, 'pendente', ?8)").bind(v.linha, v.ponto, v.nome_original, v.nome_exibicao, v.texto, v.autoriza_contato, v.contato, agoraMs).run();
    memoria.set(hash, n + 1);
    if (memoria.size > 5000) memoria.clear();
    return responder({ ok: true, status: "pendente" });
  } catch {
    return responder({ erro: "indisponivel" }, 503);
  }
}

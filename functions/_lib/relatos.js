// Relatos rápidos sobre as linhas ("Tudo certo", "Lotado", "Não passou"...). Banco D1 (variável RELATOS do Pages, tabela em
// infra/relatos.sql) com validade de 1 hora: ao ler e ao gravar, o que passou de 1 hora é apagado. Não guarda quem avisou: só um
// código embaralhado do IP (HMAC com segredo da Cloudflare, 16 caracteres, muda por dia; ./codigo-ip.js) para limitar abuso.
// O limite conta tentativas (tabela relatos_tentativas), não relatos: apagar um relato não devolve a vez. As tentativas também
// valem 1 hora e são apagadas junto com os relatos vencidos.
// Sem o banco ligado, a API responde 503 "indisponivel" e o mapa guarda o relato só no aparelho (localStorage).
import { IDS_DE_RELATO, JANELA_DEDUPE_MS, VALIDADE_MS, linhaValida, tipoValido } from "../../site/src/lib/mapa-relatos.js";
import { codigoDoIp } from "./codigo-ip.js";
import { desfazerRelatoDiario, registrarRelatoDiario } from "./historico-diario.js";

export const MAXIMO_POR_HORA = 10; // tentativas por pessoa (código do IP) por hora: 10 de enviar e, à parte, 10 de desfazer
export const LIMITE_CORPO = 512;
const CABECALHOS = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
const responder = (corpo, status = 200, extra = {}) => new Response(JSON.stringify(corpo), { status, headers: { ...CABECALHOS, ...extra } });

async function limpar(banco, agoraMs) {
  await banco.prepare("DELETE FROM relatos WHERE criado_em < ?1").bind(agoraMs - VALIDADE_MS).run();
  await banco.prepare("DELETE FROM relatos_tentativas WHERE criado_em < ?1").bind(agoraMs - VALIDADE_MS).run();
}

/**
 * Registra a tentativa e diz se ela cabe no limite. Contar e gravar acontecem no mesmo comando, então pedidos simultâneos não
 * passam juntos. Tentativa barrada não grava nada (quem insiste não enche o banco nem estica o bloqueio).
 */
async function cabeNoLimite(banco, codigo, acao, agoraMs) {
  const r = await banco
    .prepare("INSERT INTO relatos_tentativas (ip_hash, acao, criado_em) SELECT ?1, ?2, ?3 WHERE (SELECT COUNT(*) FROM relatos_tentativas WHERE ip_hash = ?1 AND acao = ?2 AND criado_em >= ?4) < ?5")
    .bind(codigo, acao, agoraMs, agoraMs - VALIDADE_MS, MAXIMO_POR_HORA)
    .run();
  return (r?.meta?.changes ?? 0) > 0;
}
const muitas = () => responder({ erro: "muitas" }, 429, { "Retry-After": "600" });

/** GET /api/relatos-linha?linha=474 -> { situacao: "ok", total, porTipo }. */
export async function lerRelatos({ request, env, agoraMs = Date.now() }) {
  const linha = new URL(request.url).searchParams.get("linha");
  if (!linhaValida(linha)) return responder({ situacao: "invalido" }, 400);
  if (!env?.RELATOS) return responder({ situacao: "indisponivel" }, 503);
  try {
    await limpar(env.RELATOS, agoraMs);
    const { results } = await env.RELATOS.prepare("SELECT tipo, COUNT(*) AS n FROM relatos WHERE linha = ?1 AND criado_em >= ?2 GROUP BY tipo").bind(linha, agoraMs - VALIDADE_MS).all();
    const porTipo = {};
    let total = 0;
    for (const r of results ?? []) if (IDS_DE_RELATO.includes(r.tipo)) { porTipo[r.tipo] = r.n; total += r.n; }
    return responder({ situacao: "ok", total, porTipo }, 200, { "Cache-Control": "public, max-age=20" });
  } catch {
    return responder({ situacao: "indisponivel" }, 503);
  }
}

/** Confere origem, tamanho e campos de um POST/DELETE. -> { corpo } ou { resposta } (a recusa pronta). */
async function lerCorpo(request, env) {
  const origem = request.headers.get("Origin");
  if (!origem || new URL(origem).host !== new URL(request.url).host) return { resposta: responder({ erro: "origem" }, 403) };
  const texto = await request.text();
  if (texto.length > LIMITE_CORPO) return { resposta: responder({ erro: "grande" }, 413) };
  let corpo;
  try {
    corpo = JSON.parse(texto);
  } catch {
    return { resposta: responder({ erro: "json" }, 400) };
  }
  if (!linhaValida(corpo?.linha) || !tipoValido(corpo?.tipo)) return { resposta: responder({ erro: "campo" }, 400) };
  if (!env?.RELATOS) return { resposta: responder({ erro: "indisponivel" }, 503) };
  return { corpo };
}

/** POST /api/relatos-linha { linha, tipo } -> { ok: true, repetido }. */
export async function gravarRelato({ request, env, agoraMs = Date.now() }) {
  const { corpo, resposta } = await lerCorpo(request, env);
  if (resposta) return resposta;
  try {
    const hash = await codigoDoIp({ request, env, nome: "relato", agoraMs });
    if (!hash) return responder({ erro: "indisponivel" }, 503);
    await limpar(env.RELATOS, agoraMs);
    if (!(await cabeNoLimite(env.RELATOS, hash, "enviar", agoraMs))) return muitas();
    // Um voto por pessoa e por tipo: o mesmo relato (mesma linha e tipo) do mesmo código de IP dentro da janela do relato
    // (1 hora, JANELA_DEDUPE_MS) conta uma vez só (polimento da Rodada C; antes eram 10 minutos).
    const repetido = await env.RELATOS.prepare("SELECT 1 AS x FROM relatos WHERE ip_hash = ?1 AND linha = ?2 AND tipo = ?3 AND criado_em >= ?4 LIMIT 1").bind(hash, corpo.linha, corpo.tipo, agoraMs - JANELA_DEDUPE_MS).first();
    if (!repetido) {
      await env.RELATOS.prepare("INSERT INTO relatos (linha, tipo, criado_em, ip_hash) VALUES (?1, ?2, ?3, ?4)").bind(corpo.linha, corpo.tipo, agoraMs, hash).run();
      // Rodada C: soma do dia no banco HISTORICO (só linha, tipo e dia; sem o banco, não faz nada e nunca falha).
      await registrarRelatoDiario(env.HISTORICO, { linha: corpo.linha, tipo: corpo.tipo, agoraMs });
    }
    return responder({ ok: true, repetido: Boolean(repetido) });
  } catch {
    return responder({ erro: "indisponivel" }, 503);
  }
}

/**
 * DELETE /api/relatos-linha { linha, tipo } -> { ok: true, removido } (ajuste de 19/12/2026: o 2º toque no chip desmarca o voto).
 * Apaga só o relato mais recente desse tipo e dessa linha feito pelo mesmo código de IP dentro da janela, e tira 1 da soma do dia.
 * Também tem limite por hora, contado à parte do envio.
 * Sem relato para desfazer (o sal do código muda à meia-noite, ou o relato já expirou), responde removido: false.
 */
export async function desfazerRelato({ request, env, agoraMs = Date.now() }) {
  const { corpo, resposta } = await lerCorpo(request, env);
  if (resposta) return resposta;
  try {
    const hash = await codigoDoIp({ request, env, nome: "relato", agoraMs });
    if (!hash) return responder({ erro: "indisponivel" }, 503);
    if (!(await cabeNoLimite(env.RELATOS, hash, "desfazer", agoraMs))) return muitas();
    const meu = await env.RELATOS.prepare("SELECT id, criado_em FROM relatos WHERE ip_hash = ?1 AND linha = ?2 AND tipo = ?3 AND criado_em >= ?4 ORDER BY criado_em DESC LIMIT 1").bind(hash, corpo.linha, corpo.tipo, agoraMs - JANELA_DEDUPE_MS).first();
    if (!meu) return responder({ ok: true, removido: false });
    await env.RELATOS.prepare("DELETE FROM relatos WHERE id = ?1").bind(meu.id).run();
    await desfazerRelatoDiario(env.HISTORICO, { linha: corpo.linha, tipo: corpo.tipo, emMs: meu.criado_em });
    return responder({ ok: true, removido: true });
  } catch {
    return responder({ erro: "indisponivel" }, 503);
  }
}

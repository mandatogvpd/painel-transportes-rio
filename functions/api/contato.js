// POST /api/contato: recebe o cadastro de quem quer acompanhar as atualizações do painel, os novos painéis e
// os outros levantamentos de dados do mandato (Fase 3, Cloudflare Pages Functions). Decisões de 01/12/2026:
// só captação, sem envio de e-mails. Decisão de 04/12/2026: nome e telefone (WhatsApp) obrigatórios, e-mail
// opcional, e o cadastro guarda também a data e hora, de onde veio e, quando há, a linha que a pessoa via.
// - Só aceita envio do próprio site (cabeçalho Origin igual ao endereço da página).
// - Limite de 8 tentativas por IP por hora (functions/_lib/limite.js; o plano gratuito da Cloudflare não tem WAF útil).
// - Exige o consentimento marcado; guarda a versão do texto mostrado (LGPD).
// - Proteção simples contra robô: campo-armadilha, tempo mínimo de preenchimento e corpo pequeno.
// - Destinos (os dois podem estar ligados ao mesmo tempo; basta um funcionar para o envio dar certo):
//     1. banco D1, variável CONTATOS do Pages (fonte principal, sem duplicar o mesmo telefone);
//     2a. planilha do Google Sheets pela API, com conta de serviço (GOOGLE_SA_EMAIL, GOOGLE_SA_CHAVE e SHEETS_ID,
//         todas secretas; functions/_lib/google-sheets.js). É o caminho recomendado;
//     2b. (alternativa antiga) planilha do Google Sheets, por um Google Apps Script (variáveis SHEETS_URL e SHEETS_SEGREDO do
//        Pages; script em infra/google-sheets-leads.gs). A chave nunca chega ao navegador.
// - Captcha Cloudflare Turnstile: se a variável secreta TURNSTILE_SECRET existir, o token do formulário é
//   conferido aqui no servidor (functions/_lib/turnstile.js); sem o token válido, nada é guardado. Se a variável
//   faltar no site publicado ou nas prévias, a rota recusa todo envio (503): esquecer o segredo nunca abre a porta.
//   Só o ambiente local e os testes funcionam sem ela (functions/_lib/codigo-ip.js, ambienteLocal).
// - Os dados NUNCA vão para o Git, para o robô nem para os artefatos do GitHub.
// - Sem nenhum destino ligado, responde 503 e nada é guardado: o formulário mostra que ainda não está
//   recebendo. Como ligar: docs/OPERACAO.md, "Captação de contatos".
import { ORIGENS, VERSAO_CONSENTIMENTO, lerCadastro, lerLinha } from "../../site/src/lib/contato.js";
import { ambienteLocal } from "../_lib/codigo-ip.js";
import { gravarNaPlanilha } from "../_lib/google-sheets.js";
import { contarTentativa } from "../_lib/limite.js";
import { conferirTurnstile } from "../_lib/turnstile.js";

const CABECALHOS = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
const LIMITE_CORPO = 6144; // o token do Turnstile sozinho pode passar de 2 KB
/** Quem preenche e envia em menos que isto (milissegundos) é robô: finge que deu certo e não guarda. */
const TEMPO_MINIMO_MS = 800;
const PRAZO_PLANILHA_MS = 8000;

const responder = (corpo, status = 200) => new Response(JSON.stringify(corpo), { status, headers: CABECALHOS });

/** Texto que começa com = + - @ vira fórmula em planilha: ganha um apóstrofo na frente (e o Sheets mostra texto). */
const textoSeguro = (v) => (typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v);

async function guardarNoBanco(banco, c) {
  await banco
    .prepare(
      "INSERT OR IGNORE INTO leads (criado_em, nome, telefone, email, origem, linha, consentimento_versao) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
    )
    .bind(c.criado_em, c.nome, c.telefone, c.email, c.origem, c.linha, c.consentimento_versao)
    .run();
}

async function enviarParaPlanilha(env, c, buscar) {
  const r = await buscar(env.SHEETS_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      segredo: env.SHEETS_SEGREDO,
      criado_em: c.criado_em,
      nome: textoSeguro(c.nome),
      telefone: c.telefone,
      email: c.email ? textoSeguro(c.email) : "",
      origem: c.origem,
      linha: c.linha ?? "",
      consentimento_versao: c.consentimento_versao,
    }),
    redirect: "follow",
    signal: AbortSignal.timeout(PRAZO_PLANILHA_MS),
  });
  if (!r.ok) throw new Error(`planilha ${r.status}`);
  // O script responde { ok: true }; qualquer outra coisa (ex.: página de login do Google) é falha.
  const resposta = await r.json().catch(() => null);
  if (!resposta?.ok) throw new Error("planilha recusou");
}

export async function receberContato({ request, env, agora = new Date(), buscar = fetch, cache }) {
  const origem = request.headers.get("Origin");
  if (!origem || new URL(origem).host !== new URL(request.url).host) return responder({ erro: "origem" }, 403);

  // Sem o segredo do captcha fora do ambiente local: recusa antes de ler o cadastro.
  if (!env?.TURNSTILE_SECRET && !ambienteLocal(request.url)) {
    console.error("/api/contato: falta o segredo TURNSTILE_SECRET; o envio foi recusado");
    return responder({ erro: "indisponivel" }, 503);
  }

  // Limite por IP (8 tentativas por hora); o IP só vira hash, nunca é guardado.
  const limite = await contarTentativa(request.headers.get("CF-Connecting-IP"), cache ? { cache } : {});
  if (!limite.liberado)
    return new Response(JSON.stringify({ erro: "muitas" }), {
      status: 429,
      headers: { ...CABECALHOS, "Retry-After": String(limite.esperar) },
    });

  const texto = await request.text();
  if (texto.length > LIMITE_CORPO) return responder({ erro: "grande" }, 413);
  let corpo;
  try {
    corpo = JSON.parse(texto);
  } catch {
    return responder({ erro: "json" }, 400);
  }
  if (!corpo || typeof corpo !== "object") return responder({ erro: "json" }, 400);

  // Campo-armadilha e tempo mínimo: robôs preenchem tudo e enviam na hora. Finge que deu certo e não guarda.
  if (corpo.site) return responder({ ok: true });
  if (typeof corpo.tempoMs === "number" && corpo.tempoMs < TEMPO_MINIMO_MS) return responder({ ok: true });

  if (env?.TURNSTILE_SECRET) {
    const humano = await conferirTurnstile(
      {
        segredo: env.TURNSTILE_SECRET,
        token: corpo.turnstile,
        ip: request.headers.get("CF-Connecting-IP"),
        host: new URL(request.url).hostname,
      },
      buscar,
    );
    if (!humano) return responder({ erro: "captcha" }, 403);
  }

  if (corpo.consentimento !== true) return responder({ erro: "consentimento" }, 400);
  const cadastro = lerCadastro(corpo);
  if (!cadastro.ok) return responder({ erro: "campo", campo: cadastro.campo }, 400);

  const c = {
    criado_em: agora.toISOString(),
    nome: cadastro.nome,
    telefone: cadastro.telefone,
    email: cadastro.email,
    // Onde a pessoa deixou o cadastro: "card_acompanhe" (bloco no fim da página) ou "pos_compartilhamento".
    origem: ORIGENS.includes(corpo.origem) ? corpo.origem : "card_acompanhe",
    // Linha que ela estava vendo, só quando há (página da linha); na página inicial fica vazio.
    linha: lerLinha(corpo.linha),
    consentimento_versao: VERSAO_CONSENTIMENTO,
  };

  const destinos = [];
  if (env?.CONTATOS) destinos.push(guardarNoBanco(env.CONTATOS, c));
  if (env?.GOOGLE_SA_EMAIL && env?.GOOGLE_SA_CHAVE && env?.SHEETS_ID)
    destinos.push(gravarNaPlanilha(env, c, buscar));
  if (env?.SHEETS_URL && env?.SHEETS_SEGREDO) destinos.push(enviarParaPlanilha(env, c, buscar));
  if (destinos.length === 0) return responder({ erro: "indisponivel" }, 503);

  const resultados = await Promise.allSettled(destinos);
  if (!resultados.some((r) => r.status === "fulfilled")) return responder({ erro: "destino" }, 500);
  return responder({ ok: true });
}

export const onRequestPost = (context) => receberContato({ request: context.request, env: context.env });

// Qualquer outro método: só POST.
export const onRequest = () => new Response(null, { status: 405, headers: { Allow: "POST" } });

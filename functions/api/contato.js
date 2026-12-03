// POST /api/contato: recebe o contato de quem quer acompanhar as atualizações do painel, os novos painéis e
// os outros levantamentos de dados do mandato (Fase 3, Cloudflare Pages
// Functions + banco D1). Decisões de 01/12/2026: só captação, sem envio de e-mails.
// - Só aceita envio do próprio site (cabeçalho Origin igual ao endereço da página).
// - Exige o consentimento marcado; guarda a versão do texto mostrado (LGPD).
// - O contato NUNCA vai para o Git, para o robô nem para os artefatos do GitHub: fica só no banco.
// - Sem o banco ligado (variável CONTATOS do Pages), responde 503 e nada é guardado: o formulário
//   mostra que ainda não está recebendo. Como ligar: docs/OPERACAO.md, "Captação de contatos".
import { VERSAO_CONSENTIMENTO, lerContato } from "../../site/src/lib/contato.js";

const CABECALHOS = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
const LIMITE_CORPO = 2048;

const responder = (corpo, status = 200) => new Response(JSON.stringify(corpo), { status, headers: CABECALHOS });

export async function receberContato({ request, env, agora = new Date() }) {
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
  if (!corpo || typeof corpo !== "object") return responder({ erro: "json" }, 400);

  // Campo-armadilha: robôs preenchem tudo. Finge que deu certo e não guarda nada.
  if (corpo.site) return responder({ ok: true });

  if (corpo.consentimento !== true) return responder({ erro: "consentimento" }, 400);
  const contato = lerContato(corpo.contato);
  if (!contato) return responder({ erro: "contato" }, 400);
  // Só se guarda ONDE a pessoa deixou o contato (nada sobre qual linha ela olhava): "linha", "cidade"
  // (janela de compartilhar) ou "pagina" (bloco no fim da página).
  const origemDoPedido = ["linha", "cidade"].includes(corpo.origem) ? corpo.origem : "pagina";

  if (!env?.CONTATOS) return responder({ erro: "indisponivel" }, 503);
  try {
    await env.CONTATOS.prepare(
      "INSERT OR IGNORE INTO contatos (criado_em, tipo, contato, origem, consentimento_versao) VALUES (?1, ?2, ?3, ?4, ?5)",
    )
      .bind(agora.toISOString(), contato.tipo, contato.valor, origemDoPedido, VERSAO_CONSENTIMENTO)
      .run();
  } catch {
    return responder({ erro: "banco" }, 500);
  }
  return responder({ ok: true });
}

export const onRequestPost = (context) => receberContato({ request: context.request, env: context.env });

// Qualquer outro método: só POST.
export const onRequest = () => new Response(null, { status: 405, headers: { Allow: "POST" } });

// Grava os cadastros (leads) direto na API do Google Sheets, com uma CONTA DE SERVIÇO (sem Apps Script).
// Roda só no servidor (Cloudflare Pages Functions). Nada aqui vai para o navegador.
// Variáveis do Pages (todas SECRETAS, nunca no Git):
//   GOOGLE_SA_EMAIL  e-mail da conta de serviço (algo@projeto.iam.gserviceaccount.com)
//   GOOGLE_SA_CHAVE  chave privada da conta de serviço (o campo "private_key" do JSON, começa com -----BEGIN PRIVATE KEY-----)
//   SHEETS_ID        ID da planilha (o trecho entre /d/ e /edit no endereço dela)
// A planilha fica PRIVADA: só é compartilhada (como Editor) com o e-mail da conta de serviço e com a equipe.
// Passo a passo: docs/OPERACAO.md, "Captação de contatos".

const ESCOPO = "https://www.googleapis.com/auth/spreadsheets";
const URL_TOKEN = "https://oauth2.googleapis.com/token";
const API = "https://sheets.googleapis.com/v4/spreadsheets";
const ABA = "Leads";
const PRAZO_MS = 8000;

export const COLUNAS = [
  "Data e hora (Brasília)",
  "Nome",
  "Telefone (WhatsApp)",
  "E-mail",
  "Origem",
  "Linha pesquisada",
  "Versão do consentimento",
];
const ORIGENS = { card_acompanhe: "Cartão: Acompanhe os próximos painéis", pos_compartilhamento: "Após compartilhar" };

const base64Url = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const textoParaBase64Url = (texto) => base64Url(new TextEncoder().encode(texto));

/** Chave PEM (PKCS#8) para o formato que o Web Crypto entende. Aceita "\n" escrito como texto (comum em variáveis). */
function pemParaBytes(pem) {
  const corpo = String(pem)
    .replace(/\\n/g, "\n")
    .replace(/-----[^-]+-----/g, "")
    .replace(/\s+/g, "");
  return Uint8Array.from(atob(corpo), (c) => c.charCodeAt(0));
}

/** Assinatura RS256 do pedido de acesso (JWT) que a conta de serviço troca por um token de 1 hora. */
export async function criarJwt({ email, chave }, agoraMs = Date.now()) {
  const agora = Math.floor(agoraMs / 1000);
  const cabecalho = textoParaBase64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const dados = textoParaBase64Url(
    JSON.stringify({ iss: email, scope: ESCOPO, aud: URL_TOKEN, iat: agora, exp: agora + 3600 }),
  );
  const chaveCripto = await crypto.subtle.importKey(
    "pkcs8",
    pemParaBytes(chave),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const assinatura = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", chaveCripto, new TextEncoder().encode(`${cabecalho}.${dados}`));
  return `${cabecalho}.${dados}.${base64Url(assinatura)}`;
}

let guardado = null; // { token, venceEm } reaproveitado enquanto a função estiver "quente"

export async function obterToken(env, buscar = fetch, agoraMs = Date.now()) {
  if (guardado && guardado.venceEm - 60_000 > agoraMs && guardado.email === env.GOOGLE_SA_EMAIL) return guardado.token;
  const jwt = await criarJwt({ email: env.GOOGLE_SA_EMAIL, chave: env.GOOGLE_SA_CHAVE }, agoraMs);
  const r = await buscar(URL_TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }),
    signal: AbortSignal.timeout(PRAZO_MS),
  });
  if (!r.ok) throw new Error(`token ${r.status}`);
  const { access_token: token, expires_in: validade } = await r.json();
  if (!token) throw new Error("token vazio");
  guardado = { token, venceEm: agoraMs + (validade ?? 3600) * 1000, email: env.GOOGLE_SA_EMAIL };
  return token;
}

/** Só para os testes. */
export const esquecerToken = () => {
  guardado = null;
};

/** Texto que começa com = + - @ vira fórmula quando alguém exporta a planilha para CSV/Excel: ganha um apóstrofo na frente. */
const textoSeguro = (v) => (typeof v === "string" && /^[=+@-]/.test(v) ? `'${v}` : v);

/**
 * Acrescenta uma linha na aba "Leads" (cria o cabeçalho se a aba estiver vazia) e ignora telefone repetido.
 * `c` é o cadastro já validado (functions/api/contato.js). Lança erro se algo falhar.
 */
export async function gravarNaPlanilha(env, c, buscar = fetch) {
  const token = await obterToken(env, buscar);
  const id = encodeURIComponent(env.SHEETS_ID);
  const cabecalhos = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const opcoes = (extra = {}) => ({ headers: cabecalhos, signal: AbortSignal.timeout(PRAZO_MS), ...extra });

  // Coluna C (telefones): evita repetir a mesma pessoa e mostra se o cabeçalho já existe.
  const lida = await buscar(`${API}/${id}/values/${encodeURIComponent(`${ABA}!C:C`)}`, opcoes());
  if (!lida.ok) throw new Error(`planilha leitura ${lida.status}`);
  const telefones = ((await lida.json()).values ?? []).map((linha) => String(linha[0] ?? ""));
  if (telefones.includes(String(c.telefone))) return { repetido: true };

  const quando = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  })
    .format(new Date(c.criado_em))
    .replace(", ", " ");
  const linha = [
    quando,
    textoSeguro(c.nome),
    c.telefone,
    textoSeguro(c.email ?? ""),
    ORIGENS[c.origem] ?? c.origem,
    c.linha ?? "",
    c.consentimento_versao,
  ].map((v) => String(v));
  const linhas = telefones.length === 0 ? [COLUNAS, linha] : [linha];

  // RAW: a planilha guarda exatamente o texto recebido (nada vira fórmula nem número).
  const r = await buscar(
    `${API}/${id}/values/${encodeURIComponent(`${ABA}!A:G`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    opcoes({ method: "POST", body: JSON.stringify({ values: linhas }) }),
  );
  if (!r.ok) throw new Error(`planilha gravação ${r.status}`);
  return { repetido: false };
}

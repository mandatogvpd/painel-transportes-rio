// Relatos rápidos sobre uma linha ("O que tá rolando com o 12?"). Tipos, validação e contagem da última hora. O servidor
// (functions/api/relatos-linha.js, banco D1 com validade de 1 hora) e o navegador (aparelho, quando não há banco) usam as mesmas regras.
import { FORMATO_LINHA } from "./mapa-vivo.js";

export const VALIDADE_MS = 60 * 60 * 1000;
export const TIPOS_DE_RELATO = [
  { id: "tudo_certo", rotulo: "Tudo certo", rapido: true },
  { id: "lotado", rotulo: "Lotado", rapido: true },
  { id: "transito", rotulo: "Parado / trânsito", rapido: false, curto: "Trânsito" },
  { id: "nao_passou", rotulo: "Não passou", rapido: true },
  { id: "desvio", rotulo: "Desvio", rapido: false },
  { id: "acidente", rotulo: "Acidente", rapido: false },
  { id: "veiculo", rotulo: "Veículo com problema", rapido: false },
  // Rodada C (19/12/2026): o toque abre antes a orientação (190, Delegacia Online, "não substitui o boletim"); só conta como
  // relato se a pessoa escolher "Avisar quem espera esta linha" (components/ilhas/DenuncieAqui.jsx).
  { id: "roubo_furto", rotulo: "Roubo/furto", rapido: false, orientacao: true },
];
export const IDS_DE_RELATO = TIPOS_DE_RELATO.map((t) => t.id);
/**
 * Um voto por pessoa e por tipo na janela do relato (polimento da Rodada C, 19/12/2026): antes, cada toque somava +1. No servidor,
 * o mesmo código embaralhado do IP não grava de novo o mesmo tipo da mesma linha nesta janela; no aparelho, a lista "meus votos"
 * impede o segundo envio e o chip fica marcado (aria-pressed). Desde o ajuste de 19/12/2026, o 2º toque no chip marcado desfaz o
 * voto (cancelarRelato): sai da conta do aparelho e, com o banco ligado, o servidor apaga o relato recente da mesma pessoa.
 */
export const JANELA_DEDUPE_MS = VALIDADE_MS;
/** Chips da grade rápida, na ordem da tela. "Outro" é sempre o último (abre a grade completa e o "Denuncie aqui!"). */
export const CHIPS_DO_RELATO = ["tudo_certo", "lotado", "nao_passou", "transito", "roubo_furto", "outro"];
export const tipoValido = (t) => IDS_DE_RELATO.includes(t);
export const linhaValida = (l) => typeof l === "string" && FORMATO_LINHA.test(l);

/** Contagem por tipo dos relatos ainda válidos: { total, porTipo: {id: n} }. `relatos`: [{ tipo, em }] (em = ms). */
export function contarRelatos(relatos, agoraMs = Date.now()) {
  const porTipo = {};
  let total = 0;
  for (const r of relatos ?? []) {
    if (!tipoValido(r.tipo) || !(agoraMs - r.em < VALIDADE_MS) || r.em > agoraMs + 60_000) continue;
    porTipo[r.tipo] = (porTipo[r.tipo] ?? 0) + 1;
    total += 1;
  }
  return { total, porTipo };
}

/** "3 relatos na última hora" / "Nenhum relato na última hora". */
export function textoDosRelatos(total) {
  if (!total) return "Nenhum relato na última hora";
  return `${total} ${total === 1 ? "relato" : "relatos"} na última hora`;
}

/** Tipo que mais apareceu (empate: o primeiro da lista de tipos). null sem relatos. */
export function relatoDominante(porTipo) {
  let melhor = null;
  for (const t of TIPOS_DE_RELATO) if ((porTipo?.[t.id] ?? 0) > (melhor ? porTipo[melhor] : 0)) melhor = t.id;
  return melhor;
}

// --- aparelho (reserva quando o servidor não tem banco) -------------------------------------------------------------
const chaveLocal = (linha) => `mapa-relatos:${linha}`;

export function lerRelatosLocais(linha, agoraMs = Date.now()) {
  try {
    const l = JSON.parse(localStorage.getItem(chaveLocal(linha)) ?? "[]");
    return (Array.isArray(l) ? l : []).filter((r) => tipoValido(r?.tipo) && agoraMs - r.em < VALIDADE_MS);
  } catch {
    return [];
  }
}
/** Tira do aparelho o relato mais recente deste tipo (o voto desfeito). */
export function removerRelatoLocal(linha, tipo, agoraMs = Date.now()) {
  const atuais = lerRelatosLocais(linha, agoraMs);
  let i = -1;
  atuais.forEach((r, j) => {
    if (r.tipo === tipo && (i < 0 || r.em >= atuais[i].em)) i = j;
  });
  if (i < 0) return atuais;
  const novos = atuais.filter((_, j) => j !== i);
  try {
    localStorage.setItem(chaveLocal(linha), JSON.stringify(novos));
  } catch {
    /* sem armazenamento */
  }
  return novos;
}
export function guardarRelatoLocal(linha, tipo, agoraMs = Date.now()) {
  const atuais = lerRelatosLocais(linha, agoraMs);
  // Tudo o que está no aparelho foi avisado daqui: o mesmo tipo dentro da janela não conta duas vezes.
  if (atuais.some((r) => r.tipo === tipo && agoraMs - r.em < JANELA_DEDUPE_MS)) return atuais;
  const novos = [...atuais, { tipo, em: agoraMs }].slice(-30);
  try {
    localStorage.setItem(chaveLocal(linha), JSON.stringify(novos));
  } catch {
    /* sem armazenamento */
  }
  return novos;
}

// --- meus votos (só neste aparelho; nada sai dele) -------------------------------------------------------------------
const chaveMeus = (linha) => `mapa-relatos-meus:${linha}`;

// Cada voto guarda a hora e onde foi contado: { em, onde: "servidor" | "aparelho" | "repetido" } ("repetido" = o servidor já tinha
// o mesmo voto deste código de IP, então desfazer não tira nada da conta). Votos antigos guardados só como número valem como "servidor".
function lerMeus(linha, agoraMs) {
  try {
    const o = JSON.parse(localStorage.getItem(chaveMeus(linha)) ?? "{}");
    const saida = {};
    for (const [t, v] of Object.entries(o && typeof o === "object" ? o : {})) {
      const voto = typeof v === "number" ? { em: v, onde: "servidor" } : v;
      if (tipoValido(t) && Number.isFinite(voto?.em) && agoraMs - voto.em < JANELA_DEDUPE_MS && voto.em <= agoraMs + 60_000) saida[t] = voto;
    }
    return saida;
  } catch {
    return {};
  }
}
function gravarMeus(linha, votos) {
  try {
    localStorage.setItem(chaveMeus(linha), JSON.stringify(votos));
  } catch {
    /* sem armazenamento */
  }
}
/** Tipos que este aparelho já avisou nesta linha dentro da janela: Set de ids. */
export function meusVotos(linha, agoraMs = Date.now()) {
  return new Set(Object.keys(lerMeus(linha, agoraMs)));
}
export function marcarMeuVoto(linha, tipo, agoraMs = Date.now(), onde = "servidor") {
  gravarMeus(linha, { ...lerMeus(linha, agoraMs), [tipo]: { em: agoraMs, onde } });
}
export function desmarcarMeuVoto(linha, tipo, agoraMs = Date.now()) {
  const votos = lerMeus(linha, agoraMs);
  delete votos[tipo];
  gravarMeus(linha, votos);
}

/** Busca a contagem no servidor; sem banco (503) ou sem rede, usa o aparelho. -> { total, porTipo, origem: 'servidor'|'aparelho' } */
export async function buscarRelatos(linha, buscar = fetch, { fresco = false } = {}) {
  try {
    // `fresco`: logo depois de votar ou desfazer, ignora a cópia de 20 s guardada pelo navegador.
    const r = await buscar(`/api/relatos-linha?linha=${encodeURIComponent(linha)}`, { headers: { Accept: "application/json" }, ...(fresco ? { cache: "no-store" } : {}) });
    const j = r.ok ? await r.json() : null;
    if (j?.situacao === "ok") return { total: j.total, porTipo: j.porTipo ?? {}, origem: "servidor" };
  } catch {
    /* cai no aparelho */
  }
  return { ...contarRelatos(lerRelatosLocais(linha)), origem: "aparelho" };
}

/**
 * Envia o relato. Se o servidor não tem banco (ou falha), guarda no aparelho. Já avisado nesta janela: não envia de novo.
 * -> { ok, origem, limite?, repetido? }
 */
export async function enviarRelato(linha, tipo, buscar = fetch, agoraMs = Date.now()) {
  if (meusVotos(linha, agoraMs).has(tipo)) return { ok: true, origem: "aparelho", repetido: true };
  try {
    const r = await buscar("/api/relatos-linha", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ linha, tipo }) });
    if (r.status === 429) return { ok: false, origem: "servidor", limite: true };
    if (r.ok) {
      const j = await r.json().catch(() => ({}));
      marcarMeuVoto(linha, tipo, agoraMs, j?.repetido ? "repetido" : "servidor");
      return { ok: true, origem: "servidor", ...(j?.repetido ? { contado: false } : {}) };
    }
  } catch {
    /* cai no aparelho */
  }
  guardarRelatoLocal(linha, tipo, agoraMs);
  marcarMeuVoto(linha, tipo, agoraMs, "aparelho");
  return { ok: true, origem: "aparelho" };
}

/**
 * Desfaz o voto deste aparelho (2º toque no chip marcado). Voto contado no servidor: pede a remoção (DELETE); se a rede ou o banco
 * falharem, o voto continua marcado e na conta (nada de desmarcar só na tela). Voto do aparelho: sai da lista local.
 * -> { ok, origem?, descontado (true quando a conta perdeu 1), nada? (não havia voto) }
 */
export async function cancelarRelato(linha, tipo, buscar = fetch, agoraMs = Date.now()) {
  const voto = lerMeus(linha, agoraMs)[tipo];
  if (!voto) return { ok: false, nada: true };
  if (voto.onde === "servidor") {
    try {
      const r = await buscar("/api/relatos-linha", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ linha, tipo }) });
      if (!r.ok) return { ok: false, origem: "servidor" };
      const j = await r.json().catch(() => ({}));
      desmarcarMeuVoto(linha, tipo, agoraMs);
      return { ok: true, origem: "servidor", descontado: Boolean(j?.removido) };
    } catch {
      return { ok: false, origem: "servidor" };
    }
  }
  if (voto.onde === "aparelho") removerRelatoLocal(linha, tipo, agoraMs);
  desmarcarMeuVoto(linha, tipo, agoraMs);
  return { ok: true, origem: "aparelho", descontado: voto.onde === "aparelho" };
}

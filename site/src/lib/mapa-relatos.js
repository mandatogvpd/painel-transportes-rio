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
export function guardarRelatoLocal(linha, tipo, agoraMs = Date.now()) {
  const novos = [...lerRelatosLocais(linha, agoraMs), { tipo, em: agoraMs }].slice(-30);
  try {
    localStorage.setItem(chaveLocal(linha), JSON.stringify(novos));
  } catch {
    /* sem armazenamento */
  }
  return novos;
}

/** Busca a contagem no servidor; sem banco (503) ou sem rede, usa o aparelho. -> { total, porTipo, origem: 'servidor'|'aparelho' } */
export async function buscarRelatos(linha, buscar = fetch) {
  try {
    const r = await buscar(`/api/relatos-linha?linha=${encodeURIComponent(linha)}`, { headers: { Accept: "application/json" } });
    const j = r.ok ? await r.json() : null;
    if (j?.situacao === "ok") return { total: j.total, porTipo: j.porTipo ?? {}, origem: "servidor" };
  } catch {
    /* cai no aparelho */
  }
  return { ...contarRelatos(lerRelatosLocais(linha)), origem: "aparelho" };
}

/** Envia o relato. Se o servidor não tem banco (ou falha), guarda no aparelho. -> { ok, origem, limite? } */
export async function enviarRelato(linha, tipo, buscar = fetch) {
  try {
    const r = await buscar("/api/relatos-linha", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ linha, tipo }) });
    if (r.status === 429) return { ok: false, origem: "servidor", limite: true };
    if (r.ok) return { ok: true, origem: "servidor" };
  } catch {
    /* cai no aparelho */
  }
  guardarRelatoLocal(linha, tipo);
  return { ok: true, origem: "aparelho" };
}

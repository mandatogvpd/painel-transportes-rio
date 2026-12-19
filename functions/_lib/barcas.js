// GET /api/barcas: posição ao vivo das Barcas pelo sinal AIS (contrato da frente "Fluidez do Mapa & GPS das Barcas", 18/12/2026).
//
// O dado NÃO vem do Estado: é o sinal aberto de rádio que as embarcações transmitem (AIS), recebido por um coletor contínuo que
// ainda não existe (Bloco B do plano). O coletor grava o resumo pronto no Upstash Redis (chave RESUMO_CHAVE); esta função só lê
// esse resumo com o token SOMENTE LEITURA e o devolve num formato mínimo e estável para o mapa.
//
// Sem as variáveis UPSTASH_REDIS_REST_URL e UPSTASH_REDIS_REST_READ_ONLY_TOKEN (hoje), a resposta é `{ ativo: false, barcas: [] }`
// e o mapa fica só com o traçado tracejado de sempre (fallback silencioso). As chaves entram só no painel da Cloudflare, nunca no
// repositório.
//
// Formato que o coletor deve gravar em RESUMO_CHAVE (JSON):
//   { "gerado_em": "ISO-8601", "barcas": [ { "mmsi": 710000000, "nome": "NOME DA EMBARCAÇÃO", "lat": -22.9, "lon": -43.17,
//     "rumo": 90, "velocidade_nos": 11.2, "visto_em": "ISO-8601", "rota": { "de": "Praça XV", "para": "Praça Arariboia",
//     "confiavel": true } } ] }
// O nome dos campos segue o coletor do barcas.rio adaptado; o que faltar vira null e a barca ainda aparece (sem rota).

export const RESUMO_CHAVE = "barcas:resumo";
export const AVISO_AIS = "Sinal aberto de rádio marítimo (AIS) · não fornecido pelo Estado";
export const SINAL_VELHO_S = 15 * 60; // mais que isso sem sinal: a barca sai do mapa (pode estar atracada sem transmitir)
export const SILENCIOSO_S = 120; // mais que isso: aparece esmaecida ("sinal há x min")
// Caixa da Baía de Guanabara (com folga): posição fora dela é erro de sinal ou outra embarcação.
export const CAIXA_GUANABARA = { oeste: -43.32, leste: -43.02, sul: -22.98, norte: -22.68 };
const CACHE_S = 15;

const numero = (x) => (typeof x === "number" && Number.isFinite(x) ? x : typeof x === "string" && x.trim() !== "" && Number.isFinite(Number(x)) ? Number(x) : null);
const texto = (x, max = 60) => (typeof x === "string" && x.trim() ? x.trim().slice(0, max) : null);

/**
 * Normaliza o resumo bruto do coletor para o contrato do mapa. Descarta posição inválida, fora da baía ou com sinal mais velho
 * que SINAL_VELHO_S. `agoraMs`: relógio (injetado nos testes).
 */
export function normalizarBarcas(bruto, agoraMs) {
  const lista = Array.isArray(bruto?.barcas) ? bruto.barcas : [];
  const barcas = [];
  for (const b of lista) {
    const lat = numero(b?.lat);
    const lon = numero(b?.lon);
    if (lat == null || lon == null) continue;
    if (lon < CAIXA_GUANABARA.oeste || lon > CAIXA_GUANABARA.leste || lat < CAIXA_GUANABARA.sul || lat > CAIXA_GUANABARA.norte) continue;
    const vistoMs = Date.parse(b?.visto_em ?? "");
    if (!Number.isFinite(vistoMs)) continue;
    const idadeS = Math.max(0, Math.round((agoraMs - vistoMs) / 1000));
    if (idadeS > SINAL_VELHO_S) continue;
    const rota = b?.rota && b.rota.confiavel === true && texto(b.rota.de) && texto(b.rota.para) ? { de: texto(b.rota.de), para: texto(b.rota.para) } : null;
    const rumo = numero(b?.rumo);
    barcas.push({
      nome: texto(b?.nome) ?? "Barca sem nome no sinal",
      lat: Math.round(lat * 1e5) / 1e5,
      lon: Math.round(lon * 1e5) / 1e5,
      rumo: rumo != null && rumo >= 0 && rumo < 360 ? Math.round(rumo) : null,
      velocidade_nos: numero(b?.velocidade_nos) != null ? Math.round(numero(b.velocidade_nos) * 10) / 10 : null,
      idade_s: idadeS,
      silenciosa: idadeS > SILENCIOSO_S,
      rota,
    });
  }
  return { ativo: true, fonte: "AIS", aviso: AVISO_AIS, gerado_em: new Date(agoraMs).toISOString(), barcas };
}

const json = (corpo, status = 200) =>
  new Response(JSON.stringify(corpo), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": `public, max-age=${CACHE_S}, s-maxage=${CACHE_S}`, "X-Barcas": corpo.ativo ? "ligado" : "desligado" },
  });

/** Resposta de /api/barcas. `env` são as variáveis do Pages; `buscar` é o fetch (injetado nos testes). */
export async function responderBarcas({ env, buscar, agoraMs }) {
  const url = texto(env?.UPSTASH_REDIS_REST_URL, 300);
  const token = texto(env?.UPSTASH_REDIS_REST_READ_ONLY_TOKEN, 500);
  if (!url || !token) return json({ ativo: false, fonte: "AIS", aviso: AVISO_AIS, barcas: [] });
  try {
    const r = await buscar(`${url.replace(/\/+$/, "")}/get/${encodeURIComponent(RESUMO_CHAVE)}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok) throw new Error(`Upstash ${r.status}`);
    const { result } = await r.json();
    const bruto = typeof result === "string" ? JSON.parse(result) : null;
    return json(normalizarBarcas(bruto, agoraMs));
  } catch {
    // Coletor fora do ar ou resumo quebrado: o mapa mantém o traçado e não mostra barca nenhuma (nunca uma posição inventada).
    return json({ ativo: false, fonte: "AIS", aviso: AVISO_AIS, barcas: [], erro: "sem sinal agora" });
  }
}

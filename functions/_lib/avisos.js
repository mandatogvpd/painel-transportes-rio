// "Avisos de trânsito": interdições publicadas pelo Centro de Operações e Resiliência (COR-Rio).
//
// Fonte oficial e aberta: a API pública de notícias do próprio site do COR (WordPress REST,
// https://cor.rio/wp-json/wp/v2/posts), na categoria "Interdições" (id 28). Nada de raspar HTML: é o JSON
// que o site do COR já publica, com título, data e link de cada boletim. O painel não inventa nem resume
// nada: mostra o título que o COR publicou e leva ao boletim original. Só entram boletins publicados HOJE
// (fuso America/Sao_Paulo); um de dias anteriores só fica se o texto indicar impacto que continua hoje (ver
// impactoContinuaHoje). Interdição pontual de ontem, já encerrada, não aparece. Se o COR oscilar, a resposta é "indisponivel" e
// o mapa simplesmente não mostra o bloco. Resposta guardada por 5 minutos na borda.

export const FONTE_AVISOS = "https://cor.rio/wp-json/wp/v2/posts";
export const CATEGORIA_INTERDICOES = 28;
export const JANELA_DIAS = 10; // boletins mais velhos que isto nunca valem, nem os de "obras"
export const MAXIMO = 6;
export const CACHE_SEGUNDOS = 300;
export const CACHE_ERRO_SEGUNDOS = 60;
const TEMPO_LIMITE_MS = 6_000;

const ENTIDADES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hellip: "…", ndash: "–", mdash: "—" };

/** Título do WordPress vem com entidades HTML (&#8211;, &amp;): devolve texto puro. */
export function textoPuro(html) {
  return String(html ?? "")
    .replace(/<[^>]*>/g, "")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(Number.parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, nome) => ENTIDADES[nome.toLowerCase()] ?? m)
    .replace(/\s+/g, " ")
    .trim();
}

const DIA_MS = 86_400_000;
const FUSO = "America/Sao_Paulo";

/** Data civil (ano, mês, dia) de um instante, no fuso do Rio. */
export function dataNoRio(ms) {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
  const [a, m, d] = p.split("-").map(Number);
  return { a, m, d };
}
const diaNumero = ({ a, m, d }) => Math.floor(Date.UTC(a, m - 1, d) / DIA_MS);

/** O instante `em` cai no mesmo dia (do Rio) que `agoraMs`? */
export const publicadoHoje = (em, agoraMs) => diaNumero(dataNoRio(em)) === diaNumero(dataNoRio(agoraMs));

const semAcento = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/**
 * Boletim de dia anterior que AINDA vale hoje? Só quando o texto diz isso com clareza: cita a data de hoje, um
 * prazo que ainda não acabou ("até dia 15", "até 12/12", "entre os dias 8 e 14"), uma duração que ainda cobre hoje
 * ("durante 5 dias") ou obra/interdição sem data de fim ("obras", "prazo indeterminado", "até novo aviso").
 * Boletim pontual (acidente, vazamento, evento de ontem) não passa.
 */
export function impactoContinuaHoje(titulo, publicadoMs, agoraMs) {
  const t = semAcento(titulo);
  const hoje = dataNoRio(agoraMs);
  const hojeN = diaNumero(hoje);
  const pub = dataNoRio(publicadoMs);
  const dias = hojeN - diaNumero(pub);
  if (dias < 0 || dias > JANELA_DIAS) return false;
  // Monta uma data a partir de "dd/mm" ou de "dia dd" (mês da publicação; se já passou, o seguinte).
  const dataDe = (d, m) => {
    let ano = hoje.a;
    const mes = m ?? pub.m;
    if (!m && d < pub.d) return diaNumero({ a: pub.m === 12 ? pub.a + 1 : pub.a, m: pub.m === 12 ? 1 : pub.m + 1, d });
    if (m && m < pub.m - 6) ano = pub.a + 1;
    return diaNumero({ a: m ? ano : pub.a, m: mes, d });
  };
  const ddmm = (t.match(/\b(\d{1,2})\/(\d{1,2})\b/g) ?? []).map((x) => x.split("/").map(Number));
  if (ddmm.some(([d, m]) => d === hoje.d && m === hoje.m)) return true;
  if (/\bhoje\b/.test(t)) return true;
  const ate = t.match(/\bate (?:o )?(?:dia )?(\d{1,2})(?:\/(\d{1,2}))?\b/);
  if (ate) return dataDe(Number(ate[1]), ate[2] ? Number(ate[2]) : null) >= hojeN;
  const entre = t.match(/\bentre os dias (\d{1,2})(?:\/(\d{1,2}))? e (\d{1,2})(?:\/(\d{1,2}))?/);
  if (entre) return dataDe(Number(entre[3]), entre[4] ? Number(entre[4]) : null) >= hojeN;
  const durante = t.match(/\bdurante (\d{1,2}) dias\b/);
  if (durante) return diaNumero(pub) + Number(durante[1]) > hojeN;
  if (/\b(obras?|prazo indeterminado|tempo indeterminado|ate novo aviso|ate segunda ordem|prolongad[ao])\b/.test(t)) return true;
  return false;
}

/** Boletins do COR (lista da API) -> avisos de hoje (e os antigos que ainda valem), do mais novo ao mais antigo. Puro, para testar. */
export function montarAvisos(posts, agoraMs) {
  const limite = agoraMs - (JANELA_DIAS + 1) * DIA_MS;
  return (Array.isArray(posts) ? posts : [])
    .map((p) => ({
      id: p?.id,
      titulo: textoPuro(p?.title?.rendered),
      em: p?.date_gmt ? `${p.date_gmt}Z` : null,
      link: typeof p?.link === "string" ? p.link : null,
    }))
    .filter((a) => a.id && a.titulo && a.link?.startsWith("https://cor.rio/") && Number.isFinite(Date.parse(a.em ?? "")) && Date.parse(a.em) >= limite && Date.parse(a.em) <= agoraMs + 5 * 60_000)
    .filter((a) => publicadoHoje(Date.parse(a.em), agoraMs) || impactoContinuaHoje(a.titulo, Date.parse(a.em), agoraMs))
    .sort((a, b) => Date.parse(b.em) - Date.parse(a.em))
    .slice(0, MAXIMO);
}

export async function consultarAvisos({ buscar, agoraMs }) {
  const url = new URL(FONTE_AVISOS);
  url.search = new URLSearchParams({
    categories: String(CATEGORIA_INTERDICOES),
    per_page: "10",
    _fields: "id,date_gmt,title,link",
  }).toString();
  const controle = new AbortController();
  const relogio = setTimeout(() => controle.abort(), TEMPO_LIMITE_MS);
  try {
    const r = await buscar(url.toString(), { signal: controle.signal, headers: { Accept: "application/json" } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const posts = await r.json();
    if (!Array.isArray(posts)) throw new Error("resposta fora do formato");
    return {
      status: 200,
      corpo: {
        situacao: "ok",
        fonte: "Centro de Operações e Resiliência (COR-Rio), cor.rio",
        categoria: "Interdições",
        gerado_em: new Date(agoraMs).toISOString(),
        avisos: montarAvisos(posts, agoraMs),
      },
    };
  } catch {
    // Falha silenciosa: o mapa não mostra o bloco e tenta de novo daqui a pouco.
    return { status: 200, corpo: { situacao: "indisponivel", gerado_em: new Date(agoraMs).toISOString(), avisos: [] } };
  } finally {
    clearTimeout(relogio);
  }
}

function json(corpo, status, segundos) {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": `public, max-age=${Math.min(segundos, 60)}, s-maxage=${segundos}`,
    },
  });
}

export async function responderAvisos({ request, cache, buscar, esperar, agoraMs }) {
  const chave = new Request(new URL("/api/avisos-transito", request.url).toString());
  const guardada = await cache.match(chave);
  if (guardada) return guardada;
  const { status, corpo } = await consultarAvisos({ buscar, agoraMs });
  const segundos = corpo.situacao === "ok" ? CACHE_SEGUNDOS : CACHE_ERRO_SEGUNDOS;
  esperar(cache.put(chave, json(corpo, status, segundos)));
  return json(corpo, status, segundos);
}

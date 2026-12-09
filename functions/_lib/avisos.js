// "Avisos de trânsito": interdições publicadas pelo Centro de Operações e Resiliência (COR-Rio).
//
// Fonte oficial e aberta: a API pública de notícias do próprio site do COR (WordPress REST,
// https://cor.rio/wp-json/wp/v2/posts), na categoria "Interdições" (id 28). Nada de raspar HTML: é o JSON
// que o site do COR já publica, com título, data e link de cada boletim. O painel não inventa nem resume
// nada: mostra o título que o COR publicou e leva ao boletim original. Só entram boletins das últimas
// 36 horas (interdição de ontem não é aviso de hoje). Se o COR oscilar, a resposta é "indisponivel" e
// o mapa simplesmente não mostra o bloco. Resposta guardada por 5 minutos na borda.

export const FONTE_AVISOS = "https://cor.rio/wp-json/wp/v2/posts";
export const CATEGORIA_INTERDICOES = 28;
export const JANELA_HORAS = 36;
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

/** Boletins do COR (lista da API) -> avisos recentes, do mais novo ao mais antigo. Puro, para testar. */
export function montarAvisos(posts, agoraMs) {
  const limite = agoraMs - JANELA_HORAS * 3_600_000;
  return (Array.isArray(posts) ? posts : [])
    .map((p) => ({
      id: p?.id,
      titulo: textoPuro(p?.title?.rendered),
      em: p?.date_gmt ? `${p.date_gmt}Z` : null,
      link: typeof p?.link === "string" ? p.link : null,
    }))
    .filter((a) => a.id && a.titulo && a.link?.startsWith("https://cor.rio/") && Number.isFinite(Date.parse(a.em ?? "")) && Date.parse(a.em) >= limite && Date.parse(a.em) <= agoraMs + 5 * 60_000)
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

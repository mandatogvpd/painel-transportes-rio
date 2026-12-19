// "Avisos de trânsito": interdições publicadas pelo Centro de Operações e Resiliência (COR-Rio).
//
// Fonte oficial e aberta: a API pública de notícias do próprio site do COR (WordPress REST,
// https://cor.rio/wp-json/wp/v2/posts), na categoria "Interdições" (id 28). Nada de raspar HTML: é o JSON
// que o site do COR já publica, com título, data e link de cada boletim. O painel não inventa nem resume
// nada: mostra o título que o COR publicou e leva ao boletim original. Só entram boletins publicados HOJE
// (fuso America/Sao_Paulo); um de dias anteriores só fica se o próprio texto comprovar vigência hoje (ver
// vigenciaAte: data ou período que inclua hoje). Interdição pontual de ontem, já encerrada, não aparece. Se o COR oscilar, a resposta é "indisponivel" e
// o mapa simplesmente não mostra o bloco. Resposta guardada por 5 minutos na borda.

import { registrarAlertasDiario } from "./historico-diario.js";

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
 * Boletim de dia anterior que COMPROVADAMENTE ainda vale hoje? Regra estrita: o próprio texto precisa trazer uma data
 * ou um período que inclua o dia de hoje (fuso do Rio): "até 15/12", "de 08/12 a 14/12", "entre os dias 8 e 14",
 * "durante 7 dias" dentro do prazo, ou a data de hoje por extenso (dd/mm). Sem prova de vigência hoje, o aviso é
 * descartado: nada de "obras" ou "prazo indeterminado" valendo sozinhos, e "hoje" escrito ontem era ontem.
 * Devolve o último dia de vigência (número do dia, ver diaNumero) ou null quando não há prova.
 */
export function vigenciaAte(titulo, publicadoMs, agoraMs) {
  const t = semAcento(titulo);
  const hoje = dataNoRio(agoraMs);
  const hojeN = diaNumero(hoje);
  const pub = dataNoRio(publicadoMs);
  const pubN = diaNumero(pub);
  const dias = hojeN - pubN;
  if (dias < 0 || dias > JANELA_DIAS) return null;
  // "dd/mm" -> dia; o mês de uma data muito "para trás" da publicação é do ano seguinte (virada de ano).
  const doDiaMes = (d, m) => diaNumero({ a: m < pub.m - 6 ? pub.a + 1 : pub.a, m, d });
  // "dia dd" sem mês: mês da publicação (ou o seguinte, se o dia já tinha passado).
  const doDia = (d, m) => {
    if (m) return doDiaMes(d, m);
    if (d < pub.d) return diaNumero({ a: pub.m === 12 ? pub.a + 1 : pub.a, m: pub.m === 12 ? 1 : pub.m + 1, d });
    return diaNumero({ a: pub.a, m: pub.m, d });
  };
  const ultimo = (fim, inicio = pubN) => (inicio <= hojeN && fim >= hojeN ? fim : null);
  const num = (x) => (x ? Number(x) : null);

  const periodo = t.match(/\b(?:entre os dias|de|do|dos dias|dias) (?:dia )?(\d{1,2})(?:\/(\d{1,2}))? (?:a|ao|e|ate(?: o)?|ao dia) (?:dia )?(\d{1,2})(?:\/(\d{1,2}))?\b/);
  if (periodo) {
    const ini = doDia(Number(periodo[1]), num(periodo[2]) ?? num(periodo[4]));
    const fim = doDia(Number(periodo[3]), num(periodo[4]));
    if (fim >= ini) return ultimo(fim, ini);
  }
  const ate = t.match(/\bate (?:o )?(?:dia )?(\d{1,2})(?:\/(\d{1,2}))?(?![\dh:])/);
  if (ate) return ultimo(doDia(Number(ate[1]), num(ate[2])));
  const durante = t.match(/\bdurante (\d{1,2}) dias\b/);
  if (durante) return ultimo(pubN + Number(durante[1]) - 1);
  const datas = (t.match(/\b\d{1,2}\/\d{1,2}\b/g) ?? []).map((x) => x.split("/").map(Number)).map(([d, m]) => doDiaMes(d, m));
  if (datas.includes(hojeN)) return hojeN;
  return null;
}

export const impactoContinuaHoje = (titulo, publicadoMs, agoraMs) => vigenciaAte(titulo, publicadoMs, agoraMs) != null;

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
    .map((a) => {
      if (publicadoHoje(Date.parse(a.em), agoraMs)) return a;
      const fim = vigenciaAte(a.titulo, Date.parse(a.em), agoraMs);
      if (fim == null) return null;
      return { ...a, valido_ate: new Date(fim * DIA_MS).toISOString().slice(0, 10) }; // o navegador confere de novo à meia-noite
    })
    .filter(Boolean)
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

// Rodada C (19/12/2026): `banco` (variável HISTORICO, opcional) guarda os avisos do dia em alertas_diario (historico-diario.js).
export async function responderAvisos({ request, cache, buscar, esperar, agoraMs, banco = null }) {
  const chave = new Request(new URL("/api/avisos-transito", request.url).toString());
  const guardada = await cache.match(chave);
  if (guardada) return guardada;
  const { status, corpo } = await consultarAvisos({ buscar, agoraMs });
  const segundos = corpo.situacao === "ok" ? CACHE_SEGUNDOS : CACHE_ERRO_SEGUNDOS;
  esperar(cache.put(chave, json(corpo, status, segundos)));
  if (corpo.situacao === "ok") esperar(registrarAlertasDiario(banco, { avisos: corpo.avisos, agoraMs }));
  return json(corpo, status, segundos);
}

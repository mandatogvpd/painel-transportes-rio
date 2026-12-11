// "Casa" e "Trabalho" por endereço: rua + número exato no município do Rio.
// Fontes (da mais confiável para a menos):
//   1) Base oficial da Prefeitura (IPP/SIURB, pgeo3.rio.rj.gov.br): números de porta da cidade inteira.
//      Geocode_composto_SIURB (ponto de endereço + logradouro) e, se faltar, Geocode_Logradouros_WGS84.
//   2) CEP (8 dígitos): Geocode_CEP da Prefeitura + ViaCEP para o nome da rua; se vier número junto, geocodifica a rua+número.
//   3) Reserva rápida: Photon (Komoot), só dentro da caixa do Rio; e, como último recurso, Nominatim estruturado.
//      Servem para pontos de interesse e endereços que a base oficial não conhece. O que vem delas fica "aproximado"
//      (ou "número", se o OpenStreetMap tiver a porta).
//
// EXECUÇÃO EM PARALELO, COM TEMPO CURTO (rodada de 11/12/2026). Antes, cada fonte esperava a anterior terminar (ou estourar
// 5 s) para só então a próxima ser chamada: no pior caso, vários segundos de digitação parada. Agora:
//   - IPP e Photon saem juntos. Cada chamada tem prazo próprio (LIMITES) e a falha ou lentidão de uma fonte nunca derruba a outra.
//   - Dentro do IPP (prazo total `ipp`), o Geocode_composto_SIURB sai primeiro; o Geocode_Logradouros_WGS84 só sai quando o
//     composto não trouxe número de porta (na hora, se o composto respondeu sem número; ou após `coberturaIpp` ms, se o composto
//     estiver demorando: aí os dois correm juntos).
//   - Prioridade (critério único, na ordem): (a) IPP com número de porta vale sozinho e cancela a reserva na hora;
//     (b) se o IPP vier sem número e a reserva tiver o número, o resultado com número vem primeiro e a rua do IPP logo depois;
//     (c) sem número em nenhuma fonte, a rua do IPP vem antes dos aproximados do OpenStreetMap. Entre resultados de mesma
//     precisão, o do IPP precede o da reserva (ordenação estável).
//   - Se a reserva responder antes e o IPP ainda não, o IPP ganha só `gracaIpp` ms para chegar (a espera só vale se a reserva
//     trouxe algo; sem nada, espera o IPP até o prazo dele). Passou disso, fica a reserva.
//   - Nominatim (política de uso: no máximo 1 pedido por segundo) só é chamado se nada mais trouxe resultado.
// CACHE NA BORDA: a resposta fica em caches.default por texto normalizado (minúsculas, sem acento, espaços colapsados).
// Resposta montada sem o IPP (lento ou fora do ar) fica só alguns minutos, para o endereço oficial voltar assim que a fonte voltar.
// Privacidade: só o texto digitado vai às fontes (nunca IP, localização ou identificador). A chave de cache é o texto
// normalizado, então nada é gravado por pessoa.

export const IPP = "https://pgeo3.rio.rj.gov.br/arcgis/rest/services/Geocode";
export const VIACEP = "https://viacep.com.br/ws";
export const PHOTON = "https://photon.komoot.io/api/";
export const NOMINATIM = "https://nominatim.openstreetmap.org/search";
export const CACHE_SEGUNDOS = 86_400; // borda (s-maxage): resposta completa
export const CACHE_NAVEGADOR_SEGUNDOS = 300; // max-age no aparelho da pessoa
export const CACHE_REVALIDA_SEGUNDOS = 3_600; // stale-while-revalidate
export const CACHE_DEGRADADO_SEGUNDOS = 300; // resposta sem o IPP: vale pouco
export const CACHE_ERRO_SEGUNDOS = 60; // vazio ou inválido
/** Termo digitado: de 3 a 120 caracteres (menos é "curto"; mais é recusado como inválido, sem consultar ninguém). */
export const TERMO_MIN = 3;
export const TERMO_MAX = 120;
/** Limite por IP (só o hash, nunca o IP): 40 buscas por minuto QUE VÃO ÀS FONTES. Resposta que já está no cache da borda não conta. */
export const LIMITE_BUSCAS = Object.freeze({ nome: "enderecos", maximo: 40, janelaSegundos: 60 });
/** Prazos (ms). Curtos de propósito: quem passa disso é tratado como fora do ar só nesta busca. */
export const LIMITES = Object.freeze({ ipp: 2_000, cep: 1_500, reserva: 2_000, gracaIpp: 600, coberturaIpp: 500 });
export const CAIXA = { oeste: -43.8, sul: -23.1, leste: -43.08, norte: -22.74 };
const dentroDoRio = (lat, lon) => lat >= CAIXA.sul && lat <= CAIXA.norte && lon >= CAIXA.oeste && lon <= CAIXA.leste;

/** Termo normalizado (chave de cache): minúsculas, sem acento, espaços colapsados. */
export function normalizarTermo(texto) {
  return String(texto ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

const ABREVIACOES = [
  [/^av\.?\s/i, "Avenida "],
  [/^r\.?\s/i, "Rua "],
  [/^est\.?\s|^estr\.?\s/i, "Estrada "],
  [/^pç\.?\s|^pca\.?\s|^pça\.?\s|^pc\.?\s/i, "Praça "],
  [/^trav\.?\s|^tv\.?\s/i, "Travessa "],
  [/^lgo\.?\s|^lg\.?\s/i, "Largo "],
  [/^al\.?\s/i, "Alameda "],
  [/^rod\.?\s/i, "Rodovia "],
];

/** Interpreta o texto: { tipo: 'cep'|'endereco'|'lugar'|'curto', cep?, rua?, numero?, texto }. */
export function interpretar(bruto) {
  const texto = String(bruto ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  if (texto.length < 3) return { tipo: "curto", texto };
  const cep = /^(\d{5})-?(\d{3})(?:\s*[,\-]?\s*(?:n[º°o.]*\s*)?(\d{1,5}))?$/i.exec(texto);
  if (cep) return { tipo: "cep", cep: `${cep[1]}${cep[2]}`, numero: cep[3] ?? "", texto };
  // "Rua X, 120", "Rua X 120", "Rua X nº 120", "Rua X, 120 - apto 3, Bairro".
  const m = /^(.*?[a-zá-úç][^,\d]*?)[,\s]+(?:n[º°o.]*\s*)?(\d{1,5})\b(?!\s*-?\s*\d{3}\b)/i.exec(texto);
  let rua = (m ? m[1] : texto).replace(/[,\s]+$/, "");
  for (const [er, troca] of ABREVIACOES) rua = rua.replace(er, troca);
  if (m) return { tipo: "endereco", rua, numero: m[2], texto };
  return { tipo: "lugar", rua, numero: "", texto };
}

/** Chave de cache do texto já interpretado: CEP com ou sem hífen cai na mesma chave. */
export function chaveDoTermo(i) {
  return i.tipo === "cep" ? `cep ${i.cep} ${i.numero}`.trim() : normalizarTermo(i.texto);
}

/** Controle que também aborta quando o `sinal` de fora abortar. */
function controleFilho(sinal) {
  const c = new AbortController();
  if (sinal?.aborted) c.abort();
  else sinal?.addEventListener("abort", () => c.abort(), { once: true });
  return c;
}

const espera = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

/**
 * GET JSON com prazo. Devolve o JSON ou null (erro, HTTP ruim, prazo estourado ou `sinal` abortado). O prazo vale mesmo
 * que o `buscar` ignore o AbortSignal: a corrida resolve null na hora e o pedido pendente é abortado.
 */
function pegar(buscar, url, { limiteMs = LIMITES.ipp, sinal, opcoes = {} } = {}) {
  const controle = controleFilho(sinal);
  if (controle.signal.aborted || limiteMs <= 0) return Promise.resolve(null);
  let relogio;
  const encerrada = new Promise((resolver) => {
    relogio = setTimeout(() => {
      controle.abort();
      resolver(null);
    }, limiteMs);
    controle.signal.addEventListener("abort", () => resolver(null), { once: true });
  });
  const trabalho = (async () => {
    try {
      const r = await buscar(url, { ...opcoes, signal: controle.signal, headers: { Accept: "application/json", "User-Agent": "painel-transportes-rio/1.0 (busca de endereco, dados abertos)", ...(opcoes.headers ?? {}) } });
      if (!r.ok) return null;
      return await r.json();
    } catch {
      return null;
    }
  })();
  return Promise.race([trabalho, encerrada]).finally(() => clearTimeout(relogio));
}

async function candidatosDoIpp(servico, linha, buscar, limiteMs, sinal) {
  const p = new URLSearchParams({ SingleLine: linha, outSR: "4326", maxLocations: "5", outFields: "*", f: "json" });
  const j = await pegar(buscar, `${IPP}/${servico}/GeocodeServer/findAddressCandidates?${p}`, { limiteMs, sinal });
  if (!j || j.error || !Array.isArray(j.candidates)) return null;
  return j.candidates;
}

function doIpp(c, fonte) {
  const lat = Number(c?.location?.y);
  const lon = Number(c?.location?.x);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || !dentroDoRio(lat, lon) || Number(c.score) < 70) return null;
  const a = c.attributes ?? {};
  let bairro = String(a.Neighborhood ?? a.Bairro ?? "").trim();
  if (/^\d{8}$/.test(bairro)) bairro = `CEP ${bairro.slice(0, 5)}-${bairro.slice(5)}`;
  const exato = a.Addr_type === "StreetAddress" || a.Addr_type === "PointAddress";
  const nome = String(c.address ?? "").split(",")[0].trim();
  return {
    nome: nome.replace(/^(\d+)\s+(.*)$/, "$2, $1"),
    detalhe: bairro || (/^\d{8}$/.test(String(c.address ?? "").split(",")[1]?.trim()) ? "" : String(c.address ?? "").split(",")[1]?.trim() || ""),
    lat,
    lon,
    precisao: exato ? "numero" : "rua",
    fonte,
  };
}

const FONTE_IPP = "Prefeitura do Rio (IPP)";
const temNumero = (lista) => lista.some((x) => x?.precisao === "numero");

/**
 * IPP: composto primeiro; logradouros só se o composto não trouxe número (na hora, ou depois de `coberturaIpp` ms se o composto
 * ainda estiver demorando: aí os dois correm juntos). O prazo `ipp` vale para o conjunto, não para cada chamada.
 * Devolve { achados, respondeu }; `respondeu` = alguma chamada ao IPP voltou com resposta válida (mesmo vazia).
 * Falha do IPP não lança: vira { achados: [], respondeu: false }.
 */
export async function consultarIpp(rua, numero, buscar, limites, sinal) {
  const lim = { ...LIMITES, ...limites };
  const linha = numero ? `${rua}, ${numero}` : rua;
  const fim = Date.now() + lim.ipp;
  const restante = () => fim - Date.now();
  const comum = controleFilho(sinal);
  let logradouros = null;
  const iniciarLogradouros = () => (logradouros ??= candidatosDoIpp("Geocode_Logradouros_WGS84", linha, buscar, restante(), comum.signal));
  const composto = candidatosDoIpp("Geocode_composto_SIURB", linha, buscar, restante(), comum.signal);
  const cobertura = setTimeout(iniciarLogradouros, lim.coberturaIpp);
  try {
    const c = await composto;
    const achados = (c ?? []).map((x) => doIpp(x, FONTE_IPP)).filter(Boolean);
    let respondeu = c !== null;
    if (!temNumero(achados)) {
      const l = await iniciarLogradouros();
      respondeu ||= l !== null;
      for (const x of l ?? []) achados.push(doIpp(x, FONTE_IPP));
    } else comum.abort(); // o composto já deu a porta: o logradouros (se saiu) não faz mais falta
    return { achados: achados.filter(Boolean), respondeu };
  } finally {
    clearTimeout(cobertura);
  }
}

export async function viaIpp(rua, numero, buscar, limites) {
  return (await consultarIpp(rua, numero, buscar, limites)).achados;
}

/**
 * CEP: ViaCEP (nome da rua) e Geocode_CEP (ponto do CEP) saem juntos. Com número, a rua do ViaCEP vai ao IPP para achar a porta;
 * sem porta, vale o ponto do CEP. Devolve { achados, respondeu }.
 */
export async function consultarCep(cep, numero, buscar, limites, sinal) {
  const lim = { ...LIMITES, ...limites };
  const p = new URLSearchParams({ SingleLine: cep, outSR: "4326", maxLocations: "3", outFields: "*", f: "json" });
  const [v, j] = await Promise.all([
    pegar(buscar, `${VIACEP}/${cep}/json/`, { limiteMs: lim.cep, sinal }),
    pegar(buscar, `${IPP}/Geocode_CEP/GeocodeServer/findAddressCandidates?${p}`, { limiteMs: lim.cep, sinal }),
  ]);
  let respondeu = v !== null || j !== null;
  const rua = v && !v.erro ? String(v.logradouro ?? "").trim() : "";
  if (rua && numero && /rio de janeiro/i.test(v.localidade ?? "")) {
    const porNumero = await consultarIpp(rua, numero, buscar, lim, sinal);
    respondeu ||= porNumero.respondeu;
    if (porNumero.achados.length) return { achados: porNumero.achados.map((x) => ({ ...x, detalhe: x.detalhe || String(v.bairro ?? "") })), respondeu };
  }
  const c = (j?.candidates ?? []).find((x) => Number.isFinite(Number(x?.location?.y)) && dentroDoRio(Number(x.location.y), Number(x.location.x)));
  if (!c) return { achados: [], respondeu };
  return {
    achados: [
      {
        nome: rua ? `${rua}${numero ? `, ${numero}` : ""}` : `CEP ${cep.slice(0, 5)}-${cep.slice(5)}`,
        detalhe: [v?.bairro, `CEP ${cep.slice(0, 5)}-${cep.slice(5)}`].filter(Boolean).join(" · "),
        lat: Number(c.location.y),
        lon: Number(c.location.x),
        precisao: "rua",
        fonte: "Prefeitura do Rio (CEP)",
      },
    ],
    respondeu,
  };
}

export async function viaCep(cep, numero, buscar, limites) {
  return (await consultarCep(cep, numero, buscar, limites)).achados;
}

export async function viaPhoton(texto, buscar, limites, sinal) {
  const lim = { ...LIMITES, ...limites };
  const p = new URLSearchParams({ q: `${texto}, Rio de Janeiro`, lang: "pt", limit: "5", lat: "-22.91", lon: "-43.35", bbox: `${CAIXA.oeste},${CAIXA.sul},${CAIXA.leste},${CAIXA.norte}` });
  const j = await pegar(buscar, `${PHOTON}?${p}`, { limiteMs: lim.reserva, sinal });
  return (j?.features ?? [])
    .map((f) => {
      const [lon, lat] = f?.geometry?.coordinates ?? [];
      const q = f.properties ?? {};
      const rua = [q.street, q.housenumber].filter(Boolean).join(", ");
      const nome = q.name && q.name !== q.street ? q.name : rua || q.name || "";
      return { nome, detalhe: [q.name && rua ? rua : "", q.district ?? q.suburb ?? q.city ?? ""].filter(Boolean).join(" · "), lat: Number(lat), lon: Number(lon), precisao: q.housenumber ? "numero" : "aproximado", fonte: "OpenStreetMap (Photon)" };
    })
    .filter((x) => x.nome && Number.isFinite(x.lat) && Number.isFinite(x.lon) && dentroDoRio(x.lat, x.lon));
}

export async function viaNominatim(i, buscar, limites, sinal) {
  const lim = { ...LIMITES, ...limites };
  const p = new URLSearchParams({ format: "jsonv2", limit: "5", countrycodes: "br", "accept-language": "pt-BR", viewbox: `${CAIXA.oeste},${CAIXA.norte},${CAIXA.leste},${CAIXA.sul}`, bounded: "1" });
  if (i.tipo === "endereco") {
    p.set("street", `${i.numero} ${i.rua}`);
    p.set("city", "Rio de Janeiro");
    p.set("state", "RJ");
  } else p.set("q", `${i.texto}, Rio de Janeiro`);
  const j = await pegar(buscar, `${NOMINATIM}?${p}`, { limiteMs: lim.reserva, sinal });
  return (Array.isArray(j) ? j : [])
    .map((x) => ({ nome: String(x.display_name ?? "").split(",").slice(0, 3).join(",").trim(), detalhe: "", lat: Number(x.lat), lon: Number(x.lon), precisao: x.address?.house_number ? "numero" : "aproximado", fonte: "OpenStreetMap (Nominatim)" }))
    .filter((x) => x.nome && Number.isFinite(x.lat) && Number.isFinite(x.lon) && dentroDoRio(x.lat, x.lon));
}

const ordem = { numero: 0, rua: 1, aproximado: 2 };
function limpar(lista) {
  const vistos = new Set();
  return lista
    .filter((x) => {
      const k = `${x.nome.toLowerCase()}|${x.lat.toFixed(4)}|${x.lon.toFixed(4)}`;
      if (vistos.has(k)) return false;
      vistos.add(k);
      return true;
    })
    .sort((a, b) => ordem[a.precisao] - ordem[b.precisao]) // estável: em empate, o IPP (que vem antes na lista) precede a reserva
    .slice(0, 5)
    .map((x) => ({ ...x, lat: Math.round(x.lat * 1e6) / 1e6, lon: Math.round(x.lon * 1e6) / 1e6 }));
}

/**
 * Busca completa, em paralelo. `buscar` injetável (fetch). `limites` sobrepõe LIMITES (testes).
 * Devolve { resultados, origem, completo }: `completo` é false quando o IPP não respondeu (a resposta é só da reserva e não
 * deve ficar guardada por muito tempo).
 */
export async function buscarEnderecos(texto, buscar, limites) {
  const lim = { ...LIMITES, ...limites };
  const i = interpretar(texto);
  if (i.tipo === "curto") return { resultados: [], origem: null, completo: true };
  let r = [];
  let completo = true;
  if (i.tipo === "cep") {
    const c = await consultarCep(i.cep, i.numero, buscar, lim);
    r = c.achados;
    completo = c.respondeu;
  } else {
    const ctrlIpp = new AbortController();
    const ctrlReserva = new AbortController();
    const ippP = consultarIpp(i.rua, i.numero, buscar, lim, ctrlIpp.signal);
    const reservaP = viaPhoton(i.texto, buscar, lim, ctrlReserva.signal);
    const primeiro = await Promise.race([ippP.then((x) => ({ de: "ipp", x })), reservaP.then((x) => ({ de: "reserva", x }))]);
    let ipp;
    let reserva;
    if (primeiro.de === "ipp") {
      ipp = primeiro.x;
      if (temNumero(ipp.achados)) ctrlReserva.abort(); // (a) IPP com número de porta: vale sozinho, reserva cancelada
      else reserva = await reservaP;
    } else {
      reserva = primeiro.x;
      // A reserva respondeu antes. Se trouxe algo, o IPP só tem `gracaIpp` ms para chegar; sem nada, espera o IPP até o prazo dele.
      const prazo = reserva.length ? espera(lim.gracaIpp).then(() => null) : new Promise(() => {});
      ipp = await Promise.race([ippP, prazo]);
      if (!ipp) {
        ctrlIpp.abort();
        ipp = { achados: [], respondeu: false };
      }
    }
    if (temNumero(ipp.achados)) reserva = []; // (a) também vale quando a reserva chegou primeiro
    r = [...ipp.achados, ...reserva];
    completo = ipp.respondeu;
    // Último recurso: nada veio de nenhuma fonte. Nominatim e, para "rua + número", a rua sem o número saem juntos.
    if (!r.length) {
      const semNumero = i.tipo === "endereco" ? consultarIpp(i.rua, "", buscar, lim) : Promise.resolve({ achados: [], respondeu: false });
      const [no, soRua] = await Promise.all([viaNominatim(i, buscar, lim), semNumero]);
      r = [...soRua.achados, ...no];
      completo ||= soRua.respondeu;
    }
  }
  const resultados = limpar(r);
  return { resultados, origem: resultados[0]?.fonte ?? null, completo };
}

/** Cache-Control: aparelho `maxAge`, borda `sMaxAge`, e servir velho enquanto revalida. */
function cabecalhoCache(maxAge, sMaxAge, revalida) {
  return `public, max-age=${maxAge}, s-maxage=${sMaxAge}, stale-while-revalidate=${revalida}`;
}

function json(corpo, cacheControl, status = 200, extra = {}) {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": cacheControl, "X-Cache-Enderecos": "MISS", ...extra },
  });
}

/** Resposta guardada na borda, marcada como HIT (o corpo é o mesmo). */
function comoHit(guardada) {
  const h = new Headers(guardada.headers);
  h.set("X-Cache-Enderecos", "HIT");
  return new Response(guardada.body, { status: guardada.status, headers: h });
}

/**
 * GET /api/enderecos?q=Rua Conde de Bonfim, 400 -> { situacao, resultados: [{nome, detalhe, lat, lon, precisao, fonte}] }
 * `cache` (caches.default; null em ambiente sem Cache API, como os testes em Node), `buscar` (fetch), `esperar` (waitUntil).
 */
export async function responderEnderecos({ request, cache, buscar, esperar = () => {}, limites, ip = null, contar = null }) {
  const q = new URL(request.url).searchParams.get("q") ?? "";
  const i = interpretar(q);
  if (i.tipo === "curto" || q.trim().length > TERMO_MAX) return json({ situacao: "invalido", resultados: [] }, cabecalhoCache(CACHE_ERRO_SEGUNDOS, CACHE_ERRO_SEGUNDOS, 0));
  const chave = new Request(`https://enderecos.invalid/v2/${encodeURIComponent(chaveDoTermo(i))}`);
  try {
    const guardada = cache ? await cache.match(chave) : null;
    if (guardada) return comoHit(guardada);
  } catch {
    // Cache indisponível: segue sem ele.
  }
  // Só a busca que vai às fontes externas (nada no cache) conta no limite por IP; repetir um termo já guardado não gasta nada.
  if (contar) {
    const limite = await contar(ip);
    if (!limite.liberado) return json({ situacao: "limitado", resultados: [] }, "no-store", 429, { "Retry-After": String(limite.esperar) });
  }
  const { resultados, origem, completo } = await buscarEnderecos(q, buscar, limites);
  const corpo = resultados.length ? { situacao: "ok", fonte: origem, resultados } : { situacao: "vazio", resultados: [] };
  const controle = !resultados.length
    ? cabecalhoCache(CACHE_ERRO_SEGUNDOS, CACHE_ERRO_SEGUNDOS, 0)
    : completo
      ? cabecalhoCache(CACHE_NAVEGADOR_SEGUNDOS, CACHE_SEGUNDOS, CACHE_REVALIDA_SEGUNDOS)
      : cabecalhoCache(CACHE_ERRO_SEGUNDOS, CACHE_DEGRADADO_SEGUNDOS, CACHE_ERRO_SEGUNDOS);
  const resposta = json(corpo, controle);
  if (cache && resultados.length) {
    try {
      esperar(Promise.resolve(cache.put(chave, resposta.clone())).catch(() => {}));
    } catch {
      // Sem cache nesta vez; a resposta segue normalmente.
    }
  }
  return resposta;
}

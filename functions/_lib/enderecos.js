// "Casa" e "Trabalho" por endereço: rua + número exato no município do Rio.
// Cascata (da mais confiável para a menos):
//   1) Base oficial da Prefeitura (IPP/SIURB, pgeo3.rio.rj.gov.br): números de porta da cidade inteira.
//      Geocode_composto_SIURB (ponto de endereço + logradouro) e, se faltar, Geocode_Logradouros_WGS84.
//   2) CEP (8 dígitos): Geocode_CEP da Prefeitura + ViaCEP para o nome da rua; se vier número junto, geocodifica a rua+número.
//   3) Reserva: Photon (Komoot) e Nominatim estruturado, só dentro da caixa do Rio. Servem para pontos de interesse
//      e endereços que a base oficial não conhece. Resultado dessas fontes vem marcado como "aproximado".
// Privacidade: só o texto digitado vai às fontes (nunca IP, localização ou identificador). O resultado fica guardado
// na borda por um dia (chave = texto normalizado), então nada é gravado por pessoa.

export const IPP = "https://pgeo3.rio.rj.gov.br/arcgis/rest/services/Geocode";
export const VIACEP = "https://viacep.com.br/ws";
export const PHOTON = "https://photon.komoot.io/api/";
export const NOMINATIM = "https://nominatim.openstreetmap.org/search";
export const CACHE_SEGUNDOS = 86_400;
export const CACHE_ERRO_SEGUNDOS = 60;
const TEMPO_LIMITE_MS = 5_000;
export const CAIXA = { oeste: -43.8, sul: -23.1, leste: -43.08, norte: -22.74 };
const dentroDoRio = (lat, lon) => lat >= CAIXA.sul && lat <= CAIXA.norte && lon >= CAIXA.oeste && lon <= CAIXA.leste;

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

async function pegar(buscar, url, opcoes = {}) {
  const controle = new AbortController();
  const relogio = setTimeout(() => controle.abort(), TEMPO_LIMITE_MS);
  try {
    const r = await buscar(url, { ...opcoes, signal: controle.signal, headers: { Accept: "application/json", "User-Agent": "painel-transportes-rio/1.0 (busca de endereco, dados abertos)", ...(opcoes.headers ?? {}) } });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  } finally {
    clearTimeout(relogio);
  }
}

async function candidatosDoIpp(servico, linha, buscar) {
  const p = new URLSearchParams({ SingleLine: linha, outSR: "4326", maxLocations: "5", outFields: "*", f: "json" });
  const j = await pegar(buscar, `${IPP}/${servico}/GeocodeServer/findAddressCandidates?${p}`);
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

export async function viaIpp(rua, numero, buscar) {
  const linha = numero ? `${rua}, ${numero}` : rua;
  const achados = [];
  const composto = await candidatosDoIpp("Geocode_composto_SIURB", linha, buscar);
  for (const c of composto ?? []) achados.push(doIpp(c, "Prefeitura do Rio (IPP)"));
  if (!achados.some((x) => x?.precisao === "numero")) {
    const logr = await candidatosDoIpp("Geocode_Logradouros_WGS84", linha, buscar);
    for (const c of logr ?? []) achados.push(doIpp(c, "Prefeitura do Rio (IPP)"));
  }
  return achados.filter(Boolean);
}

export async function viaCep(cep, numero, buscar) {
  const v = await pegar(buscar, `${VIACEP}/${cep}/json/`);
  const rua = v && !v.erro ? String(v.logradouro ?? "").trim() : "";
  if (rua && numero && /rio de janeiro/i.test(v.localidade ?? "")) {
    const porNumero = await viaIpp(rua, numero, buscar);
    if (porNumero.length) return porNumero.map((x) => ({ ...x, detalhe: x.detalhe || String(v.bairro ?? "") }));
  }
  const p = new URLSearchParams({ SingleLine: cep, outSR: "4326", maxLocations: "3", outFields: "*", f: "json" });
  const j = await pegar(buscar, `${IPP}/Geocode_CEP/GeocodeServer/findAddressCandidates?${p}`);
  const c = (j?.candidates ?? []).find((x) => Number.isFinite(Number(x?.location?.y)) && dentroDoRio(Number(x.location.y), Number(x.location.x)));
  if (!c) return [];
  return [
    {
      nome: rua ? `${rua}${numero ? `, ${numero}` : ""}` : `CEP ${cep.slice(0, 5)}-${cep.slice(5)}`,
      detalhe: [v?.bairro, `CEP ${cep.slice(0, 5)}-${cep.slice(5)}`].filter(Boolean).join(" · "),
      lat: Number(c.location.y),
      lon: Number(c.location.x),
      precisao: "rua",
      fonte: "Prefeitura do Rio (CEP)",
    },
  ];
}

export async function viaPhoton(texto, buscar) {
  const p = new URLSearchParams({ q: `${texto}, Rio de Janeiro`, lang: "pt", limit: "5", lat: "-22.91", lon: "-43.35", bbox: `${CAIXA.oeste},${CAIXA.sul},${CAIXA.leste},${CAIXA.norte}` });
  const j = await pegar(buscar, `${PHOTON}?${p}`);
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

export async function viaNominatim(i, buscar) {
  const p = new URLSearchParams({ format: "jsonv2", limit: "5", countrycodes: "br", "accept-language": "pt-BR", viewbox: `${CAIXA.oeste},${CAIXA.norte},${CAIXA.leste},${CAIXA.sul}`, bounded: "1" });
  if (i.tipo === "endereco") {
    p.set("street", `${i.numero} ${i.rua}`);
    p.set("city", "Rio de Janeiro");
    p.set("state", "RJ");
  } else p.set("q", `${i.texto}, Rio de Janeiro`);
  const j = await pegar(buscar, `${NOMINATIM}?${p}`);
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
    .sort((a, b) => ordem[a.precisao] - ordem[b.precisao])
    .slice(0, 5)
    .map((x) => ({ ...x, lat: Math.round(x.lat * 1e6) / 1e6, lon: Math.round(x.lon * 1e6) / 1e6 }));
}

/** Cascata completa. `buscar` injetável. */
export async function buscarEnderecos(texto, buscar) {
  const i = interpretar(texto);
  if (i.tipo === "curto") return { resultados: [], origem: null };
  let r = [];
  if (i.tipo === "cep") r = await viaCep(i.cep, i.numero, buscar);
  else {
    r = await viaIpp(i.rua, i.numero, buscar);
    // Um lugar sem número ("Maracanã") quase nunca está no CADLOG: a reserva entra se não houver resultado.
    if (!r.some((x) => x.precisao === "numero") || (i.tipo === "lugar" && !r.length)) {
      const [ph, no] = await Promise.all([viaPhoton(i.texto, buscar), r.length ? Promise.resolve([]) : viaNominatim(i, buscar)]);
      r = [...r, ...ph, ...no];
    }
  }
  // Rua conhecida, número que a base não tem: devolve a rua (marcada "só a rua", para a pessoa arrastar o pino).
  if (!r.length && i.tipo === "endereco") r = await viaIpp(i.rua, "", buscar);
  const resultados = limpar(r);
  return { resultados, origem: resultados[0]?.fonte ?? null };
}

function json(corpo, segundos) {
  return new Response(JSON.stringify(corpo), {
    status: 200,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": `public, max-age=${Math.min(segundos, 3600)}, s-maxage=${segundos}` },
  });
}

/** GET /api/enderecos?q=Rua Conde de Bonfim, 400 -> { situacao, resultados: [{nome, detalhe, lat, lon, precisao, fonte}] } */
export async function responderEnderecos({ request, cache, buscar, esperar }) {
  const q = new URL(request.url).searchParams.get("q") ?? "";
  const i = interpretar(q);
  if (i.tipo === "curto") return json({ situacao: "invalido", resultados: [] }, CACHE_ERRO_SEGUNDOS);
  const chave = new Request(`https://enderecos.invalid/${encodeURIComponent(i.texto.toLowerCase())}`);
  const guardada = cache ? await cache.match(chave) : null;
  if (guardada) return guardada;
  const { resultados, origem } = await buscarEnderecos(q, buscar);
  const corpo = resultados.length ? { situacao: "ok", fonte: origem, resultados } : { situacao: "vazio", resultados: [] };
  const resposta = json(corpo, resultados.length ? CACHE_SEGUNDOS : CACHE_ERRO_SEGUNDOS);
  if (cache && resultados.length) esperar(cache.put(chave, resposta.clone()));
  return resposta;
}

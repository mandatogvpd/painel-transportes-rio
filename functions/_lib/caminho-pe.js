// "Caminho a pé": distância e tempo reais pelas ruas, da origem (sua localização, Casa, Trabalho) até pontos de ônibus.
// Fonte: OSRM com perfil a pé (servidor aberto do OpenStreetMap Alemanha, routing.openstreetmap.de/routed-foot).
// Privacidade e cache: as coordenadas são ARREDONDADAS (4 casas, cerca de 11 m) antes de qualquer consulta, e cada par
// origem→ponto fica guardado na borda por um dia, então pessoas na mesma região reaproveitam o mesmo resultado.
// Nada é gravado por pessoa. Se o serviço externo oscilar, a resposta diz `indisponivel` e o mapa mostra a distância
// em linha reta, avisando que é em linha reta.

export const FONTE_PE = "https://routing.openstreetmap.de/routed-foot/route/v1/foot";
export const MAXIMO_DESTINOS = 6;
export const CACHE_SEGUNDOS = 86_400;
export const CACHE_ERRO_SEGUNDOS = 60;
const TEMPO_LIMITE_MS = 5_000;
// Caixa do Rio de Janeiro e arredores: fora dela o pedido não faz sentido.
const CAIXA = { sul: -23.2, norte: -22.6, oeste: -43.9, leste: -42.9 };

export const arredondar = (n) => Math.round(n * 1e4) / 1e4;

/** "lat,lon" -> { lat, lon } arredondados, ou null se fora do formato ou fora do Rio. */
export function lerPonto(texto) {
  const m = /^(-?\d{1,3}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)$/.exec(String(texto ?? "").trim());
  if (!m) return null;
  const lat = arredondar(Number(m[1]));
  const lon = arredondar(Number(m[2]));
  if (lat < CAIXA.sul || lat > CAIXA.norte || lon < CAIXA.oeste || lon > CAIXA.leste) return null;
  return { lat, lon };
}

/** Uma rota a pé: { metros, segundos, tracado (polilinha de 5 casas) } ou null. */
export async function rotaAPe(de, para, buscar) {
  const url = `${FONTE_PE}/${de.lon},${de.lat};${para.lon},${para.lat}?overview=full&geometries=polyline&steps=false`;
  const controle = new AbortController();
  const relogio = setTimeout(() => controle.abort(), TEMPO_LIMITE_MS);
  try {
    const r = await buscar(url, { signal: controle.signal, headers: { Accept: "application/json", "User-Agent": "painel-transportes-rio/1.0 (consulta a pe, dados abertos)" } });
    if (!r.ok) return null;
    const j = await r.json();
    const rota = j?.routes?.[0];
    if (j?.code !== "Ok" || !rota || !Number.isFinite(rota.distance) || !Number.isFinite(rota.duration)) return null;
    return { metros: Math.round(rota.distance), segundos: Math.round(rota.duration), tracado: String(rota.geometry ?? "") };
  } catch {
    return null;
  } finally {
    clearTimeout(relogio);
  }
}

function json(corpo, segundos) {
  return new Response(JSON.stringify(corpo), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": `public, max-age=${Math.min(segundos, 3600)}, s-maxage=${segundos}`,
    },
  });
}

/**
 * GET /api/caminho-pe?de=lat,lon&para=lat,lon;lat,lon&tracado=1
 * -> { situacao: "ok", rotas: [{ metros, segundos, tracado? } | null, ...] } na ordem de `para`.
 * `tracado=1` inclui a polilinha (só para o ponto aberto). Um destino sem rota vem como null.
 */
export async function responderCaminhoPe({ request, cache, buscar, esperar }) {
  const url = new URL(request.url);
  const de = lerPonto(url.searchParams.get("de"));
  const para = String(url.searchParams.get("para") ?? "")
    .split(";")
    .filter(Boolean)
    .slice(0, MAXIMO_DESTINOS)
    .map(lerPonto);
  if (!de || !para.length || para.some((p) => !p)) return json({ situacao: "invalido", rotas: [] }, CACHE_ERRO_SEGUNDOS);
  const comTracado = url.searchParams.get("tracado") === "1";

  const rotas = await Promise.all(
    para.map(async (p) => {
      const chave = new Request(`https://caminho-pe.invalid/${de.lat},${de.lon}/${p.lat},${p.lon}`);
      let rota = null;
      const guardada = cache ? await cache.match(chave) : null;
      if (guardada) rota = await guardada.json();
      else {
        rota = await rotaAPe(de, p, buscar);
        if (rota && cache) esperar(cache.put(chave, json(rota, CACHE_SEGUNDOS)));
      }
      if (!rota) return null;
      return comTracado ? rota : { metros: rota.metros, segundos: rota.segundos };
    }),
  );
  if (rotas.every((r) => r === null)) return json({ situacao: "indisponivel", rotas }, CACHE_ERRO_SEGUNDOS);
  return json({ situacao: "ok", fonte: "OpenStreetMap (OSRM, a pé)", rotas }, CACHE_SEGUNDOS);
}

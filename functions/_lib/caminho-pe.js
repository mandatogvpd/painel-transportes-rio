// "Caminho a pé": distância e tempo reais pelas ruas, da origem (sua localização, Casa, Trabalho) até pontos de ônibus.
// Fonte: OSRM com perfil a pé (servidor aberto do OpenStreetMap Alemanha, routing.openstreetmap.de/routed-foot).
// Privacidade e cache: as coordenadas são ARREDONDADAS (4 casas, cerca de 11 m) antes de qualquer consulta, e cada par
// origem→ponto fica guardado na borda por um dia, então pessoas na mesma região reaproveitam o mesmo resultado.
// Cada pedido vira até 6 consultas ao serviço público, por isso há três travas: só a cidade do Rio (CAIXA), no máximo 20 pedidos
// por minuto por IP que precisem ir ao serviço (o que já está guardado não gasta o limite) e falha guardada por 1 minuto.
// Nada é gravado por pessoa. Se o serviço externo oscilar, a resposta diz `indisponivel` e o mapa mostra a distância
// em linha reta, avisando que é em linha reta.

import { CAIXA } from "./enderecos.js";

export const FONTE_PE = "https://routing.openstreetmap.de/routed-foot/route/v1/foot";
export const MAXIMO_DESTINOS = 6;
export const CACHE_SEGUNDOS = 86_400;
export const CACHE_ERRO_SEGUNDOS = 60;
const TEMPO_LIMITE_MS = 5_000;
// Caixa da cidade, a mesma da busca de endereço. Cobre todos os pontos do GTFS e as estações das barcas em Niterói.

/** Limite por IP dos pedidos que precisam consultar o serviço externo (mecanismo em ./limite.js). */
export const LIMITE_CAMINHO = { nome: "caminho-pe", maximo: 20, janelaSegundos: 60 };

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

const recusar = (situacao, status, extra = {}) =>
  new Response(JSON.stringify({ situacao, rotas: [] }), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra } });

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
 * Fora do Rio ou fora do formato: 400 `invalido`. Acima do limite por IP: 429 `limitado` com Retry-After (o mapa mostra a linha reta).
 */
export async function responderCaminhoPe({ request, cache, buscar, esperar, ip = null, contar = null }) {
  const url = new URL(request.url);
  const de = lerPonto(url.searchParams.get("de"));
  const para = String(url.searchParams.get("para") ?? "")
    .split(";")
    .filter(Boolean)
    .slice(0, MAXIMO_DESTINOS)
    .map(lerPonto);
  if (!de || !para.length || para.some((p) => !p)) return recusar("invalido", 400);
  const comTracado = url.searchParams.get("tracado") === "1";

  // 1. O que já está guardado (rota boa por 1 dia; falha, como null, por 1 minuto). Destino repetido no pedido conta uma vez.
  const endereco = (p) => `https://caminho-pe.invalid/${de.lat},${de.lon}/${p.lat},${p.lon}`;
  const porEndereco = new Map(para.map((p) => [endereco(p), { p, rota: undefined }]));
  await Promise.all(
    [...porEndereco].map(async ([chave, item]) => {
      const guardada = cache ? await cache.match(new Request(chave)) : null;
      if (guardada) item.rota = await guardada.json();
    }),
  );
  // 2. O que falta vai ao serviço externo, se couber no limite deste IP.
  const faltam = [...porEndereco].filter(([, item]) => item.rota === undefined);
  if (faltam.length) {
    const limite = contar ? await contar(ip) : { liberado: true };
    if (!limite.liberado) return recusar("limitado", 429, { "Retry-After": String(limite.esperar) });
    await Promise.all(
      faltam.map(async ([chave, item]) => {
        item.rota = await rotaAPe(de, item.p, buscar);
        if (cache) esperar(cache.put(new Request(chave), json(item.rota, item.rota ? CACHE_SEGUNDOS : CACHE_ERRO_SEGUNDOS)));
      }),
    );
  }
  const rotas = para.map((p) => {
    const { rota } = porEndereco.get(endereco(p));
    if (!rota) return null;
    return comTracado ? rota : { metros: rota.metros, segundos: rota.segundos };
  });
  if (rotas.every((r) => r === null)) return json({ situacao: "indisponivel", rotas }, CACHE_ERRO_SEGUNDOS);
  return json({ situacao: "ok", fonte: "OpenStreetMap (OSRM, a pé)", rotas }, CACHE_SEGUNDOS);
}

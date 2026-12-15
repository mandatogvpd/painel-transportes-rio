// GET /api/estilo?tema=claro|escuro: o estilo do mapa-base já pronto (TileJSON embutido, camadas podadas, nomes em
// português e, no escuro, a paleta marinho). Elimina, no navegador, as duas viagens em sequência ao OpenFreeMap
// (style.json -> TileJSON "planet") e o preparo do estilo na thread principal. O preparo em si está em
// site/src/lib/mapa-estilo-base.js (o mesmo que o navegador usa se esta rota falhar).
//
// Cache na borda (Cache API), no mesmo padrão "velho enquanto revalida" do /api/vivo:
//   - até 6 h: devolve a cópia guardada (HIT);
//   - de 6 h a 30 h: devolve a cópia na hora (STALE) e busca outra em segundo plano (waitUntil), uma busca por vez;
//   - sem cópia (ou com mais de 30 h): busca no OpenFreeMap e espera (MISS). Se o OpenFreeMap falhar, 502 e o navegador
//     cai sozinho no caminho direto (OpenFreeMap + preparo no navegador).
// O endereço dos tiles traz a versão do OpenFreeMap (muda de tempos em tempos); se uma versão guardada deixar de existir,
// o navegador percebe o erro nos tiles e pede o estilo de novo (mapa-boot.js).
import { ESTILOS_OPENFREEMAP, VERSAO_ESTILO, prepararEstilo, temaValido } from "../../site/src/lib/mapa-estilo-base.js";

export const FRESCO_SEGUNDOS = 6 * 3600;
export const VELHO_SEGUNDOS = 24 * 3600;
export const CABECALHO_GERADO = "X-Estilo-Gerado-Em";
/** No navegador: 6 h frescos + 24 h "velho enquanto revalida" (a cópia no localStorage cuida da 2ª visita). */
export const CACHE_DO_NAVEGADOR = `public, max-age=${FRESCO_SEGUNDOS}, stale-while-revalidate=${VELHO_SEGUNDOS}`;

export const chaveDoCache = (origem, tema) => `${origem}/api/estilo-pronto?tema=${tema}&v=${VERSAO_ESTILO}`;

export function criarEstadoEstilo() {
  return { emVoo: new Map() };
}

async function buscarJson(buscar, url) {
  const r = await buscar(url, { headers: { Accept: "application/json" } });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.json();
}

/** Estilo original + TileJSON do OpenFreeMap -> estilo pronto. Lança erro se o OpenFreeMap falhar. */
export async function montarEstilo(tema, buscar) {
  const original = await buscarJson(buscar, ESTILOS_OPENFREEMAP[tema]);
  const url = original?.sources?.openmaptiles?.url;
  // Sem o TileJSON o estilo ainda funciona (o MapLibre resolve a `url`), só perde a viagem poupada.
  const tilejson = url ? await buscarJson(buscar, url).catch(() => null) : null;
  return prepararEstilo(original, tilejson, tema);
}

function resposta(corpo, situacao, geradoEm, idadeS) {
  return new Response(corpo, {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": CACHE_DO_NAVEGADOR,
      "X-Estilo-Cache": situacao,
      "X-Estilo-Idade": String(Math.max(0, Math.round(idadeS))),
      [CABECALHO_GERADO]: new Date(geradoEm).toISOString(),
    },
  });
}

/** Busca, guarda na borda (30 h) e devolve { corpo, geradoEm }. Uma busca por tema por isolate. */
function gerar({ tema, chave, cache, buscar, agoraMs, estado }) {
  const emVoo = estado.emVoo.get(tema);
  if (emVoo) return emVoo;
  const tarefa = (async () => {
    const estilo = await montarEstilo(tema, buscar);
    const corpo = JSON.stringify(estilo);
    const geradoEm = agoraMs;
    await cache.put(
      chave,
      new Response(corpo, {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": `public, max-age=${FRESCO_SEGUNDOS + VELHO_SEGUNDOS}`,
          [CABECALHO_GERADO]: new Date(geradoEm).toISOString(),
        },
      }),
    );
    return { corpo, geradoEm };
  })();
  estado.emVoo.set(tema, tarefa);
  tarefa.then(
    () => estado.emVoo.get(tema) === tarefa && estado.emVoo.delete(tema),
    () => estado.emVoo.get(tema) === tarefa && estado.emVoo.delete(tema),
  );
  return tarefa;
}

export async function responderEstilo({ request, cache, buscar, esperar, agoraMs, estado = criarEstadoEstilo() }) {
  const url = new URL(request.url);
  const tema = url.searchParams.get("tema") ?? "claro";
  if (!temaValido(tema)) {
    return new Response(JSON.stringify({ erro: 'tema deve ser "claro" ou "escuro"' }), {
      status: 400,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
  const chave = chaveDoCache(url.origin, tema);
  const guardada = await cache.match(chave);
  if (guardada) {
    const geradoEm = Date.parse(guardada.headers.get(CABECALHO_GERADO) ?? "");
    const idadeS = Number.isFinite(geradoEm) ? (agoraMs - geradoEm) / 1000 : Infinity;
    if (idadeS <= FRESCO_SEGUNDOS) return resposta(await guardada.text(), "HIT", geradoEm, idadeS);
    if (idadeS <= FRESCO_SEGUNDOS + VELHO_SEGUNDOS) {
      // Renovação em segundo plano: se o OpenFreeMap falhar, a cópia guardada continua valendo.
      esperar(gerar({ tema, chave, cache, buscar, agoraMs, estado }).catch(() => null));
      return resposta(await guardada.text(), "STALE", geradoEm, idadeS);
    }
  }
  try {
    const { corpo, geradoEm } = await gerar({ tema, chave, cache, buscar, agoraMs, estado });
    return resposta(corpo, "MISS", geradoEm, (agoraMs - geradoEm) / 1000);
  } catch (erro) {
    return new Response(JSON.stringify({ erro: "mapa-base indisponível no momento", detalhe: String(erro?.message ?? erro) }), {
      status: 502,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Estilo-Cache": "ERRO" },
    });
  }
}

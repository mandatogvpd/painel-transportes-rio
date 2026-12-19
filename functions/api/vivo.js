// GET /api/vivo: retrato ao vivo da cidade para o mapa (Cloudflare Pages Functions).
// A lógica e as regras estão em ../_lib/vivo.js. Com o binding COLETOR_VIVO (Durable Object do Worker coletor-vivo, Etapa 3
// da fluidez), o retrato vem pronto do coletor contínuo (../_lib/vivo-do.js); sem ele, ou se o coletor falhar, segue o fluxo antigo.
// Etapa 5 (18/12/2026): com `bbox` (e/ou `linha`), só os veículos da tela e os da linha (../_lib/vivo-recorte.js). Os clusters de
// cidade ficam em ./vivo/clusters.js. Os dois recortam o mesmo retrato inteiro, venha ele do coletor ou do fluxo antigo.

import { criarEstadoIsolate, responderVivo } from "../_lib/vivo.js";
import { responderDoColetor } from "../_lib/vivo-do.js";
import { responderRecorte } from "../_lib/vivo-recorte.js";
import { amostrarRadar } from "../_lib/historico-diario.js";

const LISTA_DE_ROTAS = "/dados/vivo/rotas.json";
const LISTA_VALIDADE_MS = 10 * 60_000;
let lista = { rotas: null, lidaEm: 0 };
// Memória deste isolate: o retrato que está sendo buscado (para não consultar a Prefeitura em dobro) e a cópia rápida do
// "anterior" de cada veículo. Some quando a Cloudflare troca o isolate; a cópia na Cache API cobre esse caso.
const estado = criarEstadoIsolate();
// Rodada C: hora da última amostra do Radar guardada no D1 (HISTORICO), no máximo uma a cada 5 minutos por isolate.
const memoriaRadar = { ultimaMs: 0 };

/** Guarda (sem atrasar o leitor) o retrato agregado por linha no histórico diário, quando o banco HISTORICO existe. */
function amostrar(context, resposta) {
  if (context.env?.HISTORICO) context.waitUntil(amostrarRadar({ banco: context.env.HISTORICO, resposta, memoria: memoriaRadar, agoraMs: Date.now() }));
  return resposta;
}

/** route_id do GTFS -> código da linha, lidos do próprio site e guardados por 10 minutos. */
async function carregarRotas(context) {
  if (lista.rotas && Date.now() - lista.lidaEm < LISTA_VALIDADE_MS) return lista.rotas;
  try {
    const resposta = await context.env.ASSETS.fetch(new URL(LISTA_DE_ROTAS, context.request.url));
    if (!resposta.ok) return null;
    const { rotas } = await resposta.json();
    lista = { rotas, lidaEm: Date.now() };
    return rotas;
  } catch {
    return null;
  }
}

/** Retrato inteiro da cidade: do coletor (Durable Object) quando ligado; senão o fluxo antigo. Também usado por ./vivo/clusters.js. */
export async function retratoCompleto(context) {
  const esperar = (promessa) => context.waitUntil(promessa);
  const doColetor = await responderDoColetor({ env: context.env, request: context.request, cache: caches.default, agoraMs: Date.now(), esperar });
  if (doColetor) return amostrar(context, doColetor);
  const resposta = await responderVivo({
    request: context.request,
    cache: caches.default,
    buscar: fetch,
    esperar,
    carregarRotas: () => carregarRotas(context),
    agoraMs: Date.now(),
    estado,
  });
  return amostrar(context, resposta);
}

export async function onRequestGet(context) {
  const busca = new URL(context.request.url).searchParams;
  if (busca.has("bbox") || busca.has("linha")) {
    return responderRecorte({ request: context.request, tipo: "bbox", obterCompleto: () => retratoCompleto(context), cache: caches.default, esperar: (p) => context.waitUntil(p) });
  }
  return retratoCompleto(context);
}

// Casa e Trabalho por endereço digitado.
// 1) Sugestões locais (bairros e estações do próprio mapa): instantâneas, nada sai do aparelho.
// 2) Endereço completo (rua e número): só quando a pessoa toca em "Buscar endereço completo". Aí o texto digitado vai ao
//    serviço público de endereços do OpenStreetMap (Nominatim), limitado ao município do Rio. Nada além do texto é enviado.
import { buscarNoMapa } from "./mapa-camadas.js";

export const CAIXA_DO_RIO = { oeste: -43.8, sul: -23.1, leste: -43.08, norte: -22.74 };
export const URL_GEOCODIFICADOR = "https://nominatim.openstreetmap.org/search";

/** Endereço completo costuma ter número ("Rua Voluntários da Pátria, 120"). */
export function pareceEndereco(texto) {
  const t = String(texto ?? "").trim();
  return t.length >= 5 && /\d/.test(t) && /[a-zá-ú]{3}/i.test(t);
}

export function sugestoesLocais(texto, { bairros, estacoes } = {}, limite = 4) {
  bairros = bairros ?? [];
  estacoes = estacoes ?? [];
  const t = String(texto ?? "").trim();
  if (t.length < 2) return [];
  const r = buscarNoMapa(t, { bairros, estacoes }, limite);
  return [
    ...r.bairros.map((b) => ({ tipo: "bairro", nome: b.nome, detalhe: "bairro", lat: b.centro[1], lon: b.centro[0] })),
    ...r.estacoes.map((e) => ({ tipo: "estacao", nome: e.nome, detalhe: "estação", lat: e.centro[1], lon: e.centro[0] })),
  ].slice(0, limite * 2);
}

export function dentroDoRio(lat, lon) {
  return lat >= CAIXA_DO_RIO.sul && lat <= CAIXA_DO_RIO.norte && lon >= CAIXA_DO_RIO.oeste && lon <= CAIXA_DO_RIO.leste;
}

/** Geocodifica sob demanda. `buscar` é injetável (testes). Devolve só resultados dentro do Rio. */
export async function buscarEndereco(texto, buscar = fetch) {
  const p = new URLSearchParams({
    q: `${String(texto).trim()}, Rio de Janeiro`,
    format: "jsonv2",
    limit: "5",
    countrycodes: "br",
    viewbox: `${CAIXA_DO_RIO.oeste},${CAIXA_DO_RIO.norte},${CAIXA_DO_RIO.leste},${CAIXA_DO_RIO.sul}`,
    bounded: "1",
    "accept-language": "pt-BR",
  });
  const r = await buscar(`${URL_GEOCODIFICADOR}?${p}`, { headers: { Accept: "application/json" } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const lista = await r.json();
  return (Array.isArray(lista) ? lista : [])
    .map((x) => ({ nome: String(x.display_name ?? "").split(",").slice(0, 3).join(",").trim(), lat: Number(x.lat), lon: Number(x.lon) }))
    .filter((x) => x.nome && Number.isFinite(x.lat) && Number.isFinite(x.lon) && dentroDoRio(x.lat, x.lon));
}

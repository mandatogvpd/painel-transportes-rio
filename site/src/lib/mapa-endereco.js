// Casa e Trabalho por endereço digitado.
// 1) Sugestões locais (bairros e estações do próprio mapa): instantâneas, nada sai do aparelho.
// 2) Endereço completo (rua e número ou CEP): só quando a pessoa toca em "Buscar endereço completo". Aí o texto digitado vai
//    ao nosso /api/enderecos, que consulta a base oficial da Prefeitura (IPP), o CEP e, por último, o OpenStreetMap.
//    Só o texto digitado é enviado: nada de localização, identificação ou histórico.
import { buscarNoMapa } from "./mapa-camadas.js";

export const CAIXA_DO_RIO = { oeste: -43.8, sul: -23.1, leste: -43.08, norte: -22.74 };

/** Endereço completo costuma ter número ("Rua Voluntários da Pátria, 120"). */
export function pareceEndereco(texto) {
  const t = String(texto ?? "").trim();
  return (t.length >= 5 && /\d/.test(t) && /[a-zá-ú]{3}/i.test(t)) || /^\d{5}-?\d{3}\b/.test(t);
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

export const TEXTO_PRECISAO = {
  numero: "número da porta",
  rua: "só a rua: arraste o pino para ajustar",
  aproximado: "aproximado: arraste o pino para ajustar",
};

/**
 * Busca o endereço pelo nosso servidor (`/api/enderecos`), que consulta a base oficial da Prefeitura (IPP), o CEP e, por último,
 * o OpenStreetMap. `buscar` é injetável (testes). Devolve só resultados dentro do Rio.
 */
export async function buscarEndereco(texto, buscar = fetch) {
  const r = await buscar(`/api/enderecos?${new URLSearchParams({ q: String(texto).trim() })}`, { headers: { Accept: "application/json" } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = await r.json();
  return (Array.isArray(j?.resultados) ? j.resultados : [])
    .map((x) => ({
      nome: String(x.nome ?? "").trim(),
      detalhe: String(x.detalhe ?? "").trim(),
      lat: Number(x.lat),
      lon: Number(x.lon),
      precisao: ["numero", "rua", "aproximado"].includes(x.precisao) ? x.precisao : "aproximado",
    }))
    .filter((x) => x.nome && Number.isFinite(x.lat) && Number.isFinite(x.lon) && dentroDoRio(x.lat, x.lon));
}

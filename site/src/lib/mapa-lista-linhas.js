// Lista "Todas as linhas" do mapa: tipo da linha (Ônibus, BRT, Executivo, VLT), filtros e ordem. Peças puras, testadas em
// tests/mapa-lista-linhas.test.mjs. A lista vem pronta do build (public/dados/mapa/lista-linhas.json, scripts/gerar-lista-linhas.mjs).

export const FILTROS = [
  { id: "todas", rotulo: "Todas" },
  { id: "mapa", rotulo: "Com mapa" },
  { id: "onibus", rotulo: "Ônibus" },
  { id: "brt", rotulo: "BRT" },
  { id: "executivo", rotulo: "Executivo" },
  { id: "vlt", rotulo: "VLT" },
];

/** Executivo: o Rio numera o serviço executivo (ar-condicionado, só sentados) com 4 dígitos começando em 2 (2110, 2303...). */
export const ehExecutivo = (codigo) => /^2\d{3}$/.test(String(codigo));

/** 'brt' | 'vlt' | 'executivo' | 'onibus'. `ehBrt`: o código está na lista do BRT (GTFS). */
export function tipoDaLinha(codigo, ehBrt = false) {
  if (/^VLT/i.test(codigo)) return "vlt";
  if (ehBrt) return "brt";
  if (ehExecutivo(codigo)) return "executivo";
  return "onibus";
}

const sem = (t) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Ordem natural do código (010, 014, 100, 2110, ..., letras no fim). */
export const compararCodigos = (a, b) => String(a).localeCompare(String(b), "pt-BR", { numeric: true });

/**
 * `lista`: [[codigo, nome, tipo, ar, nota]]. `vivas`: Set de códigos com ônibus no mapa agora.
 * Filtra por chip e texto (número ou nome/bairro, sem acento), na ordem natural dos códigos.
 */
export function filtrarLinhas(lista, { filtro = "todas", texto = "", vivas = null } = {}) {
  const t = sem(texto).trim();
  return lista
    .filter(([codigo, nome, tipo]) => {
      if (filtro === "mapa" && !(vivas?.has(codigo) ?? false)) return false;
      if (["onibus", "brt", "executivo", "vlt"].includes(filtro) && tipo !== filtro) return false;
      if (!t) return true;
      return sem(codigo).startsWith(t) || sem(codigo).includes(t) || sem(nome).includes(t);
    })
    .sort((a, b) => compararCodigos(a[0], b[0]));
}

export const textoContagem = (n) => (n === 1 ? "1 linha" : `${n.toLocaleString("pt-BR")} linhas`);

/** Selo de ar-condicionado ("❄ 94%") só nas linhas com taxa alta (>= 90%); abaixo disso, nada. */
export const LIMITE_SELO_AR = 0.9;
export const seloDeAr = (pctComAr) => (typeof pctComAr === "number" && pctComAr >= LIMITE_SELO_AR ? `${Math.round(pctComAr * 100)}%` : null);

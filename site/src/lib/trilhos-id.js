// Identificador estável de cada linha de metrô, ramal de trem e rota de barcas, para pintar cada uma na sua
// cor. Sem DOM nem MapLibre: usado pelo script que gera trilhos.json e pelo mapa (e testado em Node).
// Cores reais e vivas (decisão do gabinete, 09/12/2026); valem nos dois temas (cada traço leva um contorno).

const semAcento = (t) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
export const fatiar = (t) =>
  semAcento(t)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** "metro-1", "trem-japeri", "vlt-2", "barcas-cocota"... a partir do modo e do nome oficial do traçado. */
export function idDoTrilho(modo, nome) {
  const n = String(nome ?? "");
  if (modo === "metro") {
    const m = /linha\s*(\d+)/i.exec(n);
    return m ? `metro-${m[1]}` : "metro";
  }
  if (modo === "trem") {
    const m = /ramal\s+(.+)$/i.exec(n);
    return m ? `trem-${fatiar(m[1])}` : "trem";
  }
  if (modo === "vlt") {
    const m = /linha\s*(\d+)/i.exec(n);
    return m ? `vlt-${m[1]}` : "vlt";
  }
  if (modo === "barcas") return `barcas-${fatiar(n.replace(/^Barcas\s+.*?\s[—-]\s+/i, ""))}`;
  return fatiar(`${modo}-${n}`);
}

export const COR_DO_TRILHO = {
  "metro-1": "#ff6b00", // MetrôRio, Linha 1: laranja
  "metro-2": "#00b14f", // Linha 2: verde
  "metro-4": "#ffd000", // Linha 4: amarelo
  "trem-deodoro": "#ef4444",
  "trem-santa-cruz": "#22c55e",
  "trem-japeri": "#2563eb",
  "trem-paracambi": "#38bdf8",
  "trem-belford-roxo": "#a855f7",
  "trem-saracuruna": "#f97316",
  "trem-vila-inhomirim": "#84cc16",
  "trem-guapimirim": "#eab308",
};

/** Barcas: sempre tracejadas, em azul vivo (travessia marítima, sem posição ao vivo). */
export const COR_DAS_BARCAS = { claro: "#0a6cff", escuro: "#3d9bff" };

/**
 * Rotas das barcas: a Prefeitura só publica as ESTAÇÕES (camada "Estações das Barcas"), não o trajeto na água.
 * Cada rota é a reta entre a estação-base (Praça XV) e as outras; fica marcada `aproximado: true` e o mapa avisa.
 */
export function rotasDasBarcas(estacoes) {
  const bar = estacoes.filter((e) => e.properties.modo === "barcas");
  const base = bar.find((e) => semAcento(e.properties.nome).startsWith("praca xv"));
  if (!base) return [];
  return bar
    .filter((e) => e !== base)
    .map((e) => ({
      type: "Feature",
      geometry: { type: "LineString", coordinates: [base.geometry.coordinates, e.geometry.coordinates] },
      properties: { modo: "barcas", nome: `Barcas, ${base.properties.nome} a ${e.properties.nome}`, linha: `barcas-${fatiar(e.properties.nome)}`, aproximado: true },
    }));
}

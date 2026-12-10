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
 * Estações-ponta (terminais) de metrô e trem, em nome normalizado (`fatiar`). Lista EXPLÍCITA, conferida com a
 * lista de referência do gabinete e com as pontas dos traçados da camada da Prefeitura (pgeo3):
 * - Metrô: Uruguai e Ipanema / General Osório (pontas da Linha 1), Pavuna e Botafogo (pontas da Linha 2) e
 *   Ipanema / General Osório e Jardim Oceânico (pontas da Linha 4).
 * - Trem: Central do Brasil (origem de todos os ramais), Deodoro (ponta do ramal Deodoro, que a camada traz inteiro
 *   mas o gerador esconde por sobrepor Japeri e Santa Cruz), Japeri, Paracambi, Santa Cruz, Belford Roxo,
 *   Saracuruna, Vila Inhomirim e Guapimirim.
 * A derivação automática (estações mais próximas das pontas de cada traçado) acerta todas, mas aponta também o
 * Estácio, por causa de um trecho de ligação da Linha 2 que a camada publica solto: por isso a lista é explícita.
 * O nome da estação casa se for igual ao termo ou começar com ele (a camada traz "Ipanema / General Osório" e
 * "Central do Brasil (antiga Dom Pedro II )"; "Uruguaiana", "Jardim Guapimirim" e "Acari / Fazenda Botafogo" NÃO casam).
 * Se a Prefeitura renomear uma estação da lista, o gerador avisa (e a estação deixa de ser marcada).
 */
export const TERMINAIS = {
  metro: ["uruguai", "jardim-oceanico", "pavuna", "botafogo", "ipanema-general-osorio"],
  trem: ["central-do-brasil", "deodoro", "japeri", "paracambi", "santa-cruz", "belford-roxo", "saracuruna", "vila-inhomirim", "guapimirim"],
};

/** O termo da lista que casa com a estação (ou `null`). Só vale para metrô e trem. */
export function termoDoTerminal(modo, nome) {
  const lista = TERMINAIS[modo];
  if (!lista) return null;
  const f = fatiar(nome);
  return lista.find((t) => f === t || f.startsWith(`${t}-`)) ?? null;
}

/** A estação é ponta de linha de metrô ou trem? (Estações de VLT e barcas: sempre falso.) */
export function ehTerminal(modo, nome) {
  return termoDoTerminal(modo, nome) !== null;
}

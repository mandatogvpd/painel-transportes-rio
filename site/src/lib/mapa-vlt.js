// VLT Carioca: nomes, cores e extremos de cada linha, como informados pelo gabinete em 10/12/2026 a partir da
// operação vigente da concessionária (VLTRio) e conferidos com notícias do próprio serviço. A base oficial de
// traçados da Prefeitura (trilhos.json) só tem as linhas 1, 2 e 3: a linha 4 não ganha traçado inventado.
// O sentido de um trem é inferido pela direção em que ele anda ao longo do traçado.
export const LINHAS_VLT = {
  1: { numero: 1, nome: "Linha 1", corNome: "Azul", cor: "#1f5fbf", extremos: ["Santos Dumont", "Terminal Gentileza"] },
  2: { numero: 2, nome: "Linha 2", corNome: "Verde", cor: "#1f9d4a", extremos: ["Praça XV", "Praia Formosa"] },
  3: { numero: 3, nome: "Linha 3", corNome: "Amarela", cor: "#f2c200", extremos: ["Santos Dumont", "Central"] },
  4: { numero: 4, nome: "Linha 4", corNome: "Laranja", cor: "#f07a1a", extremos: ["Praça XV", "Terminal Gentileza"], semTracado: true },
};

export const linhaDoVlt = (n) => LINHAS_VLT[Number(n)] ?? null;

/** "Santos Dumont ↔ Terminal Gentileza". */
export const trajetoDoVlt = (n) => {
  const l = linhaDoVlt(n);
  return l ? `${l.extremos[0]} ↔ ${l.extremos[1]}` : "";
};

const semAcento = (t) => String(t ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
const rad = (g) => (g * Math.PI) / 180;
const metros = (a, b) => {
  const dx = (b[0] - a[0]) * Math.cos(rad((a[1] + b[1]) / 2)) * 111_320;
  const dy = (b[1] - a[1]) * 110_540;
  return Math.hypot(dx, dy);
};
const rumoEntre = (a, b) => {
  const dx = (b[0] - a[0]) * Math.cos(rad((a[1] + b[1]) / 2));
  const dy = b[1] - a[1];
  return ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
};
const diferenca = (a, b) => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

/**
 * Para onde o trem anda: devolve o nome do extremo da linha para o qual ele se aproxima, ou null se não der para dizer.
 * `trilhos` = trilhos.json (linhas + estações). `trem` = { lat, lon, rumo }.
 */
export function sentidoDoVlt(numero, trem, trilhos) {
  const info = linhaDoVlt(numero);
  if (!info || !trilhos || !Number.isFinite(trem?.lat) || !Number.isFinite(trem?.lon) || !Number.isFinite(trem?.rumo)) return null;
  const pos = [trem.lon, trem.lat];
  const estacoes = (trilhos.estacoes?.features ?? []).filter((f) => f.properties?.modo === "vlt");
  const ext = info.extremos.map((nome) => {
    const e = estacoes.find((f) => semAcento(f.properties.nome) === semAcento(nome));
    return e ? { nome, ponto: e.geometry.coordinates } : null;
  });
  if (ext.some((x) => !x)) return null;
  // Trecho mais perto do trem (qualquer linha do VLT: elas compartilham trilhos) e direção local dele.
  let melhor = null;
  for (const f of trilhos.linhas?.features ?? []) {
    if (f.properties?.modo !== "vlt") continue;
    const partes = f.geometry.type === "MultiLineString" ? f.geometry.coordinates : [f.geometry.coordinates];
    for (const parte of partes) {
      for (let i = 0; i < parte.length - 1; i++) {
        const d = metros(pos, parte[i]);
        if (!melhor || d < melhor.d) melhor = { d, a: parte[i], b: parte[i + 1] };
      }
    }
  }
  if (!melhor || melhor.d > 250) return null;
  const frente = rumoEntre(melhor.a, melhor.b);
  const seguindoOTraçado = diferenca(frente, trem.rumo) <= 90;
  const [dx, dy] = [melhor.b[0] - melhor.a[0], melhor.b[1] - melhor.a[1]];
  const norma = Math.hypot(dx, dy) || 1;
  const passo = 300 / 111_000; // ~300 m adiante, na direção em que o trem anda
  const sinal = seguindoOTraçado ? 1 : -1;
  const adiante = [pos[0] + (sinal * dx * passo) / norma, pos[1] + (sinal * dy * passo) / norma];
  const ganhos = ext.map((x) => metros(adiante, x.ponto) - metros(pos, x.ponto));
  if (Math.abs(ganhos[0] - ganhos[1]) < 20) return null;
  return ganhos[0] < ganhos[1] ? ext[0].nome : ext[1].nome;
}

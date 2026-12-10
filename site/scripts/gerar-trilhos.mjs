// Gera public/dados/vivo/trilhos.json: traçado e estações de metrô, trem (SuperVia), VLT e barcas. Metrô, trem e VLT vêm das
// camadas oficiais da Prefeitura (pgeo3); as barcas vêm de src/lib/barcas-rotas.js (trajeto curvilíneo aproximado sobre os
// canais da Baía + estações de Niterói, que a camada do Rio não cobre). Só geometria e nome: metrô, trem e barcas não abrem
// GPS em tempo real. Se a Prefeitura não responder, o build NÃO falha: as barcas saem do mesmo jeito (usam coordenadas de
// reserva) e metrô, trem e VLT ficam como estavam no arquivo anterior, se existir (senão o mapa fica sem essas camadas).
// Uso: node scripts/gerar-trilhos.mjs [pasta de dados/vivo]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { rotasDasBarcas } from "../src/lib/barcas-rotas.js";
import { TERMINAIS, ehTerminal, idDoTrilho, termoDoTerminal } from "../src/lib/trilhos-id.js";
import { removerSobreposicao, simplificarGeometria } from "../src/lib/simplificar-linha.js";

const BASE =
  "https://pgeo3.rio.rj.gov.br/arcgis/rest/services/Transporte_Trafego/Transporte_publico/MapServer";
const aqui = dirname(fileURLToPath(import.meta.url));
const pasta = resolve(process.argv[2] ?? join(aqui, "../public/dados/vivo"));
const arquivo = join(pasta, "trilhos.json");

// camada -> modo e como ler o nome/linha. `ativa` descarta o que a própria Prefeitura marca inativo.
const LINHAS = [
  { camada: 18, modo: "metro", nome: (p) => `Metrô ${p.tipo ?? ""}`.trim() },
  { camada: 15, modo: "trem", nome: (p) => `Trem, ramal ${p.ramal ?? ""}`.trim() },
  { camada: 10, modo: "vlt", nome: (p) => `VLT ${p.nome ?? ""}`.trim(), ativa: (p) => String(p["em_operação"]) !== "0" },
];
const ESTACOES = [
  { camada: 19, modo: "metro", nome: (p) => p.nome, ativa: (p) => p.flg_ativa !== 0 },
  { camada: 16, modo: "trem", nome: (p) => p.nome, ativa: (p) => p.flg_ativa !== 0 },
  { camada: 9, modo: "vlt", nome: (p) => p.nome, ativa: (p) => String(p["em_operação"]) !== "0" },
  { camada: 1, modo: "barcas", nome: (p) => String(p.nome ?? "").replace(/^Estação das Barcas - /, ""), ativa: (p) => p.flg_ativa !== 0 },
];

async function camada(n) {
  const url = new URL(`${BASE}/${n}/query`);
  url.search = new URLSearchParams({
    where: "1=1",
    outFields: "*",
    outSR: "4326",
    f: "geojson",
    geometryPrecision: "5",
    // Sem `maxAllowableOffset`: a generalização do servidor vira laços do VLT em retas de >1 km (bug da Av.
    // Presidente Vargas). A simplificação é feita aqui, trecho a trecho (simplificar-linha.js).
  }).toString();
  const r = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!r.ok) throw new Error(`camada ${n}: HTTP ${r.status}`);
  const d = await r.json();
  if (!Array.isArray(d.features)) throw new Error(`camada ${n}: resposta fora do formato`);
  return d.features;
}

function arredondar(g) {
  const r = (v) => (Array.isArray(v) ? v.map(r) : Math.round(v * 1e5) / 1e5);
  return { type: g.type, coordinates: r(g.coordinates) };
}

/** Marca `terminal: 1` nas estações de ponta de linha de metrô e trem (lista explícita em trilhos-id.js). */
const comTerminal = (f) => (ehTerminal(f.properties.modo, f.properties.nome) ? { ...f, properties: { ...f.properties, terminal: 1 } } : f);

/** Metrô, trem e VLT lidos da Prefeitura. Lança erro se a camada não responder. */
async function lerDaPrefeitura() {
  const linhas = [];
  const estacoes = [];
  for (const def of LINHAS) {
    for (const f of await camada(def.camada)) {
      if (!f.geometry || (def.ativa && !def.ativa(f.properties ?? {}))) continue;
      const nome = def.nome(f.properties ?? {});
      // VLT: `codigo` padronizado ("VLT Linha 1"), o mesmo nome que o mapa usa para os trens ao vivo ("VLT-Linha 1" na API).
      const n = def.modo === "vlt" ? /linha\s*(\d+)/i.exec(nome)?.[1] : null;
      linhas.push({ type: "Feature", geometry: arredondar(simplificarGeometria(f.geometry, 3)), properties: { modo: def.modo, nome, linha: idDoTrilho(def.modo, nome), ...(n ? { codigo: `VLT Linha ${n}` } : {}) } });
    }
  }
  // Mesmo modal, mesmo trilho: tira o desenho em dobro (Metrô 1 e 2, ramais do trem, VLT).
  const porModo = new Map();
  for (const f of linhas) porModo.set(f.properties.modo, [...(porModo.get(f.properties.modo) ?? []), f]);
  linhas.length = 0;
  for (const grupo of porModo.values()) linhas.push(...removerSobreposicao(grupo));
  for (const def of ESTACOES) {
    for (const f of await camada(def.camada)) {
      const p = f.properties ?? {};
      if (!f.geometry || !def.nome(p) || (def.ativa && !def.ativa(p))) continue;
      estacoes.push(comTerminal({ type: "Feature", geometry: arredondar(f.geometry), properties: { modo: def.modo, nome: def.nome(p) } }));
    }
  }
  if (!linhas.length && !estacoes.length) throw new Error("nenhuma feição");
  return { linhas, estacoes };
}

/** O que o arquivo anterior tinha de metrô, trem e VLT (para não perder essas camadas se a Prefeitura cair). */
function lerAnterior() {
  if (!existsSync(arquivo)) return { linhas: [], estacoes: [] };
  try {
    const d = JSON.parse(readFileSync(arquivo, "utf8"));
    const fora = (fs) => (fs?.features ?? []).filter((f) => f?.properties?.modo !== "barcas");
    return { linhas: fora(d.linhas), estacoes: fora(d.estacoes).map(comTerminal) };
  } catch {
    return { linhas: [], estacoes: [] };
  }
}

let linhas = [];
let estacoes = [];
let aviso = null;
try {
  ({ linhas, estacoes } = await lerDaPrefeitura());
} catch (erro) {
  aviso = erro.message;
  ({ linhas, estacoes } = lerAnterior());
}
// Cada termo da lista de terminais tem de achar uma estação; se a Prefeitura renomear alguma, avisa (não falha o build).
if (!aviso) {
  const achados = new Set(estacoes.filter((f) => f.properties.terminal === 1).map((f) => `${f.properties.modo}:${termoDoTerminal(f.properties.modo, f.properties.nome)}`));
  const faltam = Object.entries(TERMINAIS).flatMap(([modo, termos]) => termos.filter((t) => !achados.has(`${modo}:${t}`)).map((t) => `${modo}:${t}`));
  if (faltam.length) console.log(`AVISO: terminais da lista sem estação na camada: ${faltam.join(", ")}`);
}
// A Prefeitura não publica o trajeto das barcas nem as estações de Niterói: trajeto curvilíneo aproximado (barcas-rotas.js).
const barcas = rotasDasBarcas(estacoes.filter((f) => f.properties.modo === "barcas"));
linhas.push(...barcas.linhas);
estacoes.push(...barcas.estacoes);
mkdirSync(pasta, { recursive: true });
const texto = JSON.stringify({
  fonte: "Prefeitura do Rio, camadas de transporte público (pgeo3.rio.rj.gov.br)",
  fonte_barcas:
    "Trajeto das barcas e estações Praça Araribóia e Charitas: aproximação desenhada sobre o mapa-base OpenStreetMap, não é dado oficial (ver src/lib/barcas-rotas.js)",
  gerado_em: new Date().toISOString().slice(0, 10),
  linhas: { type: "FeatureCollection", features: linhas },
  estacoes: { type: "FeatureCollection", features: estacoes },
});
writeFileSync(arquivo, texto);
const nTerminais = estacoes.filter((f) => f.properties.terminal === 1).length;
console.log(`trilhos.json: ${linhas.length} traçados e ${estacoes.length} estações, ${nTerminais} terminais (${(texto.length / 1024).toFixed(0)} KB)`);
if (aviso) {
  const outros = linhas.some((f) => f.properties.modo !== "barcas");
  console.log(`AVISO: Prefeitura não respondeu (${aviso}); ${outros ? "metrô, trem e VLT mantidos do arquivo anterior" : "mapa sem metrô, trem e VLT"}; as barcas saíram com as coordenadas de reserva`);
}

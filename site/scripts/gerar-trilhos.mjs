// Gera public/dados/vivo/trilhos.json: traçado e estações de metrô, trem (SuperVia), VLT e barcas, das
// camadas oficiais da Prefeitura (pgeo3). Só geometria e nome: metrô, trem e barcas não abrem GPS em
// tempo real. Se a Prefeitura não responder, o build NÃO falha: o mapa fica sem essas camadas.
// Uso: node scripts/gerar-trilhos.mjs [pasta de dados/vivo]
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { idDoTrilho, rotasDasBarcas } from "../src/lib/trilhos-id.js";
import { removerSobreposicao, simplificarGeometria } from "../src/lib/simplificar-linha.js";

const BASE =
  "https://pgeo3.rio.rj.gov.br/arcgis/rest/services/Transporte_Trafego/Transporte_publico/MapServer";
const aqui = dirname(fileURLToPath(import.meta.url));
const pasta = resolve(process.argv[2] ?? join(aqui, "../public/dados/vivo"));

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

try {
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
      estacoes.push({ type: "Feature", geometry: arredondar(f.geometry), properties: { modo: def.modo, nome: def.nome(p) } });
    }
  }
  // A Prefeitura não publica o trajeto das barcas: rota aproximada (reta) entre a Praça XV e as outras estações.
  linhas.push(...rotasDasBarcas(estacoes));
  if (!linhas.length && !estacoes.length) throw new Error("nenhuma feição");
  mkdirSync(pasta, { recursive: true });
  const texto = JSON.stringify({
    fonte: "Prefeitura do Rio, camadas de transporte público (pgeo3.rio.rj.gov.br)",
    gerado_em: new Date().toISOString().slice(0, 10),
    linhas: { type: "FeatureCollection", features: linhas },
    estacoes: { type: "FeatureCollection", features: estacoes },
  });
  writeFileSync(join(pasta, "trilhos.json"), texto);
  console.log(`trilhos.json: ${linhas.length} traçados e ${estacoes.length} estações (${(texto.length / 1024).toFixed(0)} KB)`);
} catch (erro) {
  console.log(`AVISO: mapa sem metrô, trem, VLT e barcas (${erro.message})`);
}

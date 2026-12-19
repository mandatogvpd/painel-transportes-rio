// Gera os arquivos de pontos por célula H3 do mapa ao vivo (public/dados/vivo/pontos/<célula>.json)
// a partir dos arquivos de linha que o `painel preparar-mapa` escreveu. O navegador baixa só as
// células em volta da pessoa; a localização dela não sai do aparelho.
// Uso: node scripts/gerar-pontos-h3.mjs [pasta de dados/vivo]
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { latLngToCell } from "h3-js";
import { RESOLUCAO_H3, agruparPontosPorCelula } from "../src/lib/mapa-pontos.js";
import { montarIndiceDePontos } from "../src/lib/mapa-busca-pontos.js";

const aqui = dirname(fileURLToPath(import.meta.url));
const pasta = resolve(process.argv[2] ?? join(aqui, "../public/dados/vivo"));
const dirLinhas = join(pasta, "linhas");
if (!existsSync(dirLinhas)) {
  console.log(`Sem ${dirLinhas}: o mapa fica sem "perto de mim" neste build.`);
  process.exit(0);
}
const arquivos = readdirSync(dirLinhas)
  .filter((n) => n.endsWith(".json"))
  .map((n) => JSON.parse(readFileSync(join(dirLinhas, n), "utf-8")));
const celulas = agruparPontosPorCelula(arquivos, (lat, lon) => latLngToCell(lat, lon, RESOLUCAO_H3));

const saida = join(pasta, "pontos");
rmSync(saida, { recursive: true, force: true });
mkdirSync(saida, { recursive: true });
let maior = 0;
let pontos = 0;
for (const [id, cel] of celulas) {
  const texto = JSON.stringify(cel);
  maior = Math.max(maior, texto.length);
  pontos += cel.pontos.length;
  writeFileSync(join(saida, `${id}.json`), texto);
}
// Lista das células que têm arquivo: o navegador só pede essas (célula em cima do mar não tem arquivo, e pedir
// daria 404 no console).
writeFileSync(join(pasta, "pontos-celulas.json"), JSON.stringify({ resolucao: RESOLUCAO_H3, celulas: [...celulas.keys()].sort() }));
console.log(`Pontos do mapa: ${pontos} pontos em ${celulas.size} células H3 (res. ${RESOLUCAO_H3}); maior arquivo ${(maior / 1024).toFixed(1)} KB.`);

// Índice da busca de pontos pelo nome (Rodada B, 18/12/2026): baixado pelo mapa só quando a pessoa digita na busca.
const arqBairros = join(pasta, "../mapa/bairros.json");
const bairros = existsSync(arqBairros) ? JSON.parse(readFileSync(arqBairros, "utf-8")).bairros ?? [] : [];
const indice = montarIndiceDePontos(celulas, bairros);
const textoIndice = JSON.stringify(indice);
writeFileSync(join(pasta, "pontos-busca.json"), textoIndice);
console.log(`Busca de pontos: ${indice.pontos.length} pontos, ${indice.bairros.length} bairros; ${(textoIndice.length / 1024).toFixed(0)} KB.`);

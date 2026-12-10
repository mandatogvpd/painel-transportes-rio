// Gera public/dados/mapa/bairros-linhas.json: para cada bairro, as linhas que passam nele, os pontos de ônibus com mais
// linhas e as estações (metrô, trem, VLT, barcas, BRT). Roda no build, depois de `painel preparar-mapa` e de
// gerar-trilhos.mjs. Sem os arquivos de linha, o build segue e a tela "Bairros" mostra só os nomes.
// Uso: node scripts/gerar-indice-bairros.mjs
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { indexarLinhasPorBairro } from "../src/lib/mapa-bairros-indice.js";

const aqui = dirname(fileURLToPath(import.meta.url));
const dados = resolve(join(aqui, "../public/dados"));
const ler = (c) => JSON.parse(readFileSync(c, "utf-8"));
const dirLinhas = join(dados, "vivo/linhas");
const arqBairros = join(dados, "mapa/bairros.json");
if (!existsSync(dirLinhas) || !existsSync(arqBairros)) {
  console.log("Sem linhas ou bairros: a tela Bairros fica sem a lista de linhas neste build.");
  process.exit(0);
}
const bairros = ler(arqBairros).bairros;
const arquivosDeLinha = readdirSync(dirLinhas).filter((n) => n.endsWith(".json")).map((n) => ler(join(dirLinhas, n)));

const estacoes = [];
const arqTrilhos = join(dados, "vivo/trilhos.json");
if (existsSync(arqTrilhos)) {
  for (const f of ler(arqTrilhos).estacoes?.features ?? []) {
    const [lon, lat] = f.geometry.coordinates;
    estacoes.push({ nome: f.properties.nome, modo: f.properties.modo, lon, lat });
  }
}
// Estações do BRT: nome do cadastro de embarques + coordenada do cadastro oficial.
const arqBrt = join(dados, "brt/estacoes.json");
const arqCoord = join(dados, "brt/coordenadas.json");
if (existsSync(arqBrt) && existsSync(arqCoord)) {
  const est = ler(arqBrt);
  const coord = ler(arqCoord).estacoes ?? {};
  const iServ = est.colunas.indexOf("servico_jae");
  const iDesc = est.colunas.indexOf("descricao_servico_jae");
  const iModo = est.colunas.indexOf("modo");
  const vistos = new Set();
  for (const l of est.linhas) {
    const c = coord[l[iServ]];
    if (l[iModo] !== "BRT" || !c || vistos.has(l[iServ])) continue;
    vistos.add(l[iServ]);
    estacoes.push({ nome: l[iDesc], modo: "brt", lon: c[1], lat: c[0] });
  }
}

const indice = indexarLinhasPorBairro({ bairros, arquivosDeLinha, estacoes });
const texto = JSON.stringify(indice);
writeFileSync(join(dados, "mapa/bairros-linhas.json"), texto);
const comLinhas = Object.values(indice.bairros).filter((b) => b.l.length > 0).length;
console.log(`Bairros: ${comLinhas} de ${bairros.length} com linhas; ${(texto.length / 1024).toFixed(0)} KB.`);

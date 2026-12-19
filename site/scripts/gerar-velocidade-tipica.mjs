// Gera public/dados/mapa/velocidade-tipica.json: a velocidade MEDIANA programada das linhas da cidade, a última fonte do
// "a X min daqui (estimativa)" (src/lib/mapa-estimativa.js), usada só para linha sem GTFS próprio. Sai do mesmo GTFS dos
// arquivos de linha que o `painel preparar-mapa` escreveu: para cada linha, sentido e faixa horária, comprimento do traçado ÷
// duração da viagem-modelo. Nenhum número digitado. Uso: node scripts/gerar-velocidade-tipica.mjs [pasta de dados]
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { velocidadesProgramadas, medianaVelocidade } from "../src/lib/velocidade-tipica.js";

const aqui = dirname(fileURLToPath(import.meta.url));
const dados = resolve(process.argv[2] ?? join(aqui, "../public/dados"));
const dirLinhas = join(dados, "vivo", "linhas");
if (!existsSync(dirLinhas)) {
  console.log(`Sem ${dirLinhas}: sem velocidade típica neste build.`);
  process.exit(0);
}
const amostras = [];
let linhas = 0;
for (const n of readdirSync(dirLinhas).filter((x) => x.endsWith(".json"))) {
  const v = velocidadesProgramadas(JSON.parse(readFileSync(join(dirLinhas, n), "utf-8")));
  if (v.length) linhas += 1;
  amostras.push(...v);
}
const mediana = medianaVelocidade(amostras);
if (mediana == null) {
  console.log("Velocidade típica: sem amostra plausível; o arquivo não foi gerado.");
  process.exit(0);
}
mkdirSync(join(dados, "mapa"), { recursive: true });
writeFileSync(
  join(dados, "mapa", "velocidade-tipica.json"),
  JSON.stringify({ mediana_kmh: Math.round(mediana * 10) / 10, faixas: amostras.length, linhas, fonte: "GTFS (arquivos de linha do mapa)" }),
);
console.log(`Velocidade típica: ${mediana.toFixed(1)} km/h (mediana de ${amostras.length} faixas de ${linhas} linhas).`);

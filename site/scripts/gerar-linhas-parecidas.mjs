// Gera public/dados/mapa/parecidas.json: para cada linha, até 5 linhas parecidas pelos pontos, pelo traçado e pelos terminais em
// comum (GTFS oficial dos arquivos de linha que o `painel preparar-mapa` escreveu). Usado no cartão da linha do mapa e na página
// /linha/<código>/. Uso: node scripts/gerar-linhas-parecidas.mjs [pasta de dados]
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { calcularParecidas, resumoDaLinha } from "../src/lib/linhas-parecidas.js";

const aqui = dirname(fileURLToPath(import.meta.url));
const dados = resolve(process.argv[2] ?? join(aqui, "../public/dados"));
const dirLinhas = join(dados, "vivo", "linhas");
if (!existsSync(dirLinhas)) {
  console.log(`Sem ${dirLinhas}: sem "linhas parecidas" neste build.`);
  process.exit(0);
}
const resumos = readdirSync(dirLinhas)
  .filter((n) => n.endsWith(".json"))
  .map((n) => resumoDaLinha(JSON.parse(readFileSync(join(dirLinhas, n), "utf-8"))))
  .filter((r) => r.codigo);
const linhas = calcularParecidas(resumos);
mkdirSync(join(dados, "mapa"), { recursive: true });
const texto = JSON.stringify({ colunas: ["codigo", "pontos_comuns", "pct_pontos", "pct_tracado", "terminal_comum"], linhas });
writeFileSync(join(dados, "mapa", "parecidas.json"), texto);
console.log(`Linhas parecidas: ${Object.keys(linhas).length} de ${resumos.length} linhas com sugestão (${(texto.length / 1024).toFixed(0)} KB).`);

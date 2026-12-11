// Gera o índice de nomes de logradouros (public/dados/mapa/logradouros.json) a partir dos pontos de ônibus por célula H3
// (public/dados/vivo/pontos/*.json, gerados por gerar-pontos-h3.mjs). Serve às sugestões instantâneas do campo de endereço de
// Casa e Trabalho (src/lib/mapa-endereco-local.js): o navegador baixa este arquivo pequeno só quando a pessoa abre o campo.
// Só nomes públicos do GTFS e coordenadas dos pontos; nenhum dado de pessoa.
// Uso: node scripts/gerar-indice-logradouros.mjs   (rodar depois de gerar-pontos-h3.mjs)
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { agruparLogradouros } from "../src/lib/mapa-endereco-local.js";

const aqui = dirname(fileURLToPath(import.meta.url));
const publico = resolve(process.argv[2] ?? join(aqui, "../public/dados"));
const dirPontos = join(publico, "vivo/pontos");
if (!existsSync(dirPontos)) {
  console.log(`Sem ${dirPontos}: o campo de endereço fica só com bairros, estações e lugares conhecidos neste build.`);
  process.exit(0);
}
const pontos = [];
for (const nome of readdirSync(dirPontos).filter((n) => n.endsWith(".json"))) {
  const celula = JSON.parse(readFileSync(join(dirPontos, nome), "utf-8"));
  // Ponto = [id, nome, lat, lon, linhas]
  for (const p of celula.pontos ?? []) pontos.push([p[1], p[2], p[3]]);
}
const indice = agruparLogradouros(pontos);
mkdirSync(join(publico, "mapa"), { recursive: true });
const texto = JSON.stringify(indice);
writeFileSync(join(publico, "mapa/logradouros.json"), texto);
console.log(`Logradouros: ${indice.itens.length} nomes a partir de ${pontos.length} pontos (${(texto.length / 1024).toFixed(0)} KB).`);

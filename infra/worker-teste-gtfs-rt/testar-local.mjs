// Confere o decodificador do index.js contra um arquivo GTFS-RT salvo (sem Cloudflare).
// Uso: node infra/worker-teste-gtfs-rt/testar-local.mjs caminho/do/feed.bin
// O tempo mostrado é do Node neste computador: serve de pista, NÃO é a CPU da Cloudflare.
import { readFileSync } from "node:fs";
import { decodificarFeed, montarRetrato } from "./index.js";

const caminho = process.argv[2];
if (!caminho) {
  console.error("Uso: node testar-local.mjs caminho/do/feed.bin");
  process.exit(1);
}
const bytes = new Uint8Array(readFileSync(caminho));

const inicio = performance.now();
const feed = decodificarFeed(bytes);
const ms = performance.now() - inicio;

const agoraS = Math.floor(Date.now() / 1000);
const retrato = montarRetrato(feed, agoraS);
const sentidos = { 0: 0, 1: 0, sem: 0 };
for (const v of feed.veiculos) sentidos[v.sentido === 0 || v.sentido === 1 ? v.sentido : "sem"] += 1;
const semPosicao = feed.veiculos.filter((v) => !Number.isFinite(v.lat) || !Number.isFinite(v.lon)).length;

console.log(
  JSON.stringify(
    {
      arquivo: caminho,
      bytes: bytes.length,
      veiculos: feed.veiculos.length,
      rotas_distintas: retrato.rotas,
      sentidos,
      sem_posicao: semPosicao,
      cabecalho_timestamp: feed.timestamp,
      retrato_compacto_bytes: retrato.bytes.length,
      decodificar_ms_no_node: Number(ms.toFixed(2)),
    },
    null,
    2,
  ),
);

// Repete para ver o tempo "a quente" (o JIT do Node já otimizou); o primeiro valor é o mais parecido
// com uma execução nova na Cloudflare.
const tempos = [];
for (let i = 0; i < 10; i += 1) {
  const t = performance.now();
  decodificarFeed(bytes);
  tempos.push(performance.now() - t);
}
console.log("10 repetições (ms):", tempos.map((t) => t.toFixed(2)).join(" "));

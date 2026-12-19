// Extras da página /linha/<código>/ lidos no build (Rodada B, 18/12/2026): o esboço do traçado (SVG estático, sem mapa) e as linhas
// parecidas. Sem o arquivo do mapa ao vivo (build sem `painel preparar-mapa`), a página sai sem esses blocos, sem erro.
import fs from "node:fs";
import path from "node:path";
import { esbocoDoTracado } from "./linha-esboco.js";
import { motivoDaParecida } from "./linhas-parecidas.js";

const pasta = path.resolve(process.cwd(), "public", "dados");
const lerJson = (arquivo: string): unknown => {
  try {
    return JSON.parse(fs.readFileSync(arquivo, "utf-8"));
  } catch {
    return null;
  }
};

export function esbocoDaLinha(codigo: string) {
  if (!/^[A-Za-z0-9_-]{1,20}$/.test(codigo)) return null;
  const dados = lerJson(path.join(pasta, "vivo", "linhas", `${codigo}.json`)) as { sentidos?: unknown[] } | null;
  return dados ? esbocoDoTracado(dados) : null;
}

let parecidas: Record<string, [string, number, number, number, number][]> | null = null;
let nomes: Map<string, string> | null = null;

/** [{ codigo, nome, motivo }] (até 5) ou []. Só entram linhas que têm página própria (`existe`). */
export function parecidasDaLinha(codigo: string, existe: (c: string) => boolean) {
  parecidas ??= ((lerJson(path.join(pasta, "mapa", "parecidas.json")) as { linhas?: typeof parecidas } | null)?.linhas ?? {}) as NonNullable<typeof parecidas>;
  nomes ??= new Map(
    (((lerJson(path.join(pasta, "mapa", "lista-linhas.json")) as { linhas?: unknown[][] } | null)?.linhas ?? []) as unknown[][]).map((l) => [String(l[0]), String(l[1] ?? "")]),
  );
  return (parecidas[codigo] ?? []).filter((p) => existe(p[0])).map((p) => ({ codigo: p[0], nome: nomes!.get(p[0]) ?? "", motivo: motivoDaParecida(p) }));
}

// Lê, no build, os resumos das fontes diárias gerados pelo robô (site/public/dados/<aba>/*.json).
// Os números são somas e médias das fontes oficiais, feitas no pipeline; aqui só se formata.
import fs from "node:fs";
import path from "node:path";

export interface Periodo {
  inicio: string;
  fim: string;
}

export interface Resumo {
  colunas: string[];
  linhas: unknown[][];
  periodo?: Periodo | null;
  dias?: number;
  tipos?: string[];
  [extra: string]: unknown;
}

export function lerResumo(caminho: string): Resumo | null {
  const arquivo = path.resolve(process.cwd(), "public", "dados", caminho);
  if (!fs.existsSync(arquivo)) return null;
  return JSON.parse(fs.readFileSync(arquivo, "utf-8")) as Resumo;
}

/** Linhas como objetos ({coluna: valor}), mais fáceis de usar nas páginas. */
export function registros<T = Record<string, unknown>>(r: Resumo | null): T[] {
  if (!r) return [];
  return r.linhas.map((l) => Object.fromEntries(r.colunas.map((c, i) => [c, l[i]])) as T);
}

const nf = (casas: number) =>
  new Intl.NumberFormat("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });

export function inteiro(v: unknown): string {
  return typeof v === "number" ? nf(0).format(v) : "—";
}

export function decimal(v: unknown, casas = 1): string {
  return typeof v === "number" ? nf(casas).format(v) : "—";
}

export function reais(v: unknown): string {
  return typeof v === "number"
    ? v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
    : "—";
}

/** Número grande abreviado para cartões: 1,3 mi, 52 mil. */
export function compacto(v: unknown): string {
  if (typeof v !== "number") return "—";
  const a = Math.abs(v);
  if (a >= 1e9) return `${nf(1).format(v / 1e9)} bi`;
  if (a >= 1e6) return `${nf(1).format(v / 1e6)} mi`;
  if (a >= 1e4) return `${nf(0).format(v / 1e3)} mil`;
  return nf(0).format(v);
}

export function percentual(parte: unknown, total: unknown, casas = 1): string {
  if (typeof parte !== "number" || typeof total !== "number" || total === 0) return "—";
  return `${nf(casas).format((parte / total) * 100)}%`;
}

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** "2026-10" → "out/26". */
export function mesCurto(codigo: unknown): string {
  const [a, m] = String(codigo).split("-");
  return `${MESES[Number(m) - 1]}/${a.slice(2)}`;
}

/**
 * Índices dos meses que o período pega pela metade (só o primeiro e o último podem estar assim).
 * Os gráficos por mês pintam esses meses de outro jeito e não os contam como pico nem vale.
 */
export function mesesParciais(codigos: string[], p?: Periodo | null): number[] {
  if (!p?.inicio || !p?.fim) return [];
  const fim = new Date(`${p.fim.slice(0, 10)}T12:00:00Z`);
  const amanha = new Date(fim.getTime() + 86_400_000);
  const parciais = new Set<string>();
  if (p.inicio.slice(8, 10) !== "01") parciais.add(p.inicio.slice(0, 7));
  if (amanha.getUTCMonth() === fim.getUTCMonth()) parciais.add(p.fim.slice(0, 7));
  return codigos.flatMap((c, i) => (parciais.has(c) ? [i] : []));
}

export function dataBR(iso?: string | null): string {
  if (!iso) return "—";
  const [a, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
}

export function periodoBR(p?: Periodo | null): string {
  return p ? `de ${dataBR(p.inicio)} a ${dataBR(p.fim)}` : "sem dado no período";
}

/** Variação percentual entre dois totais, com sinal: "+4,2%". */
export function variacao(atual: unknown, anterior: unknown): string {
  if (typeof atual !== "number" || typeof anterior !== "number" || anterior === 0) return "—";
  const v = ((atual - anterior) / anterior) * 100;
  return `${v > 0 ? "+" : v < 0 ? "−" : ""}${nf(1).format(Math.abs(v))}%`;
}

/** Soma valores por chave (ex.: embarques por mês somando os modos). */
export function somarPor<T extends Record<string, unknown>>(
  lista: T[],
  chave: keyof T,
  valor: keyof T,
): { chave: string; valor: number }[] {
  const m = new Map<string, number>();
  for (const r of lista) {
    const k = String(r[chave]);
    m.set(k, (m.get(k) ?? 0) + (Number(r[valor]) || 0));
  }
  return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([chave, valor]) => ({ chave, valor }));
}

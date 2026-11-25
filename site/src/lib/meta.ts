// Lê, no build, o resumo gerado pelo robô (site/public/dados/meta.json).
import fs from "node:fs";
import path from "node:path";

export interface FonteMeta {
  nome: string;
  descricao: string;
  tipo: "diaria" | "retrato";
  frequencia: string;
  tabelas_origem: string[];
  observacoes: string[];
  primeira_data?: string | null;
  ultima_data?: string | null;
  dias?: number;
  versao_de?: string | null;
  versoes?: number;
}

export interface Meta {
  gerado_em: string;
  fontes: FonteMeta[];
  iqt: { trimestres: string[]; ultimo: string | null; trimestres_com_agregados?: string[] };
  ultima_execucao: { inicio: string; fim: string; situacoes: Record<string, string> } | null;
}

export function lerMeta(): Meta | null {
  const arquivo = path.resolve(process.cwd(), "public", "dados", "meta.json");
  if (!fs.existsSync(arquivo)) return null;
  return JSON.parse(fs.readFileSync(arquivo, "utf-8")) as Meta;
}

const meses = [
  "jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez",
];

export function dataBR(iso?: string | null): string {
  if (!iso) return "—";
  const [a, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
}

export function dataCurta(iso?: string | null): string {
  if (!iso) return "—";
  const [a, m, d] = iso.slice(0, 10).split("-");
  return `${Number(d)} ${meses[Number(m) - 1]} ${a}`;
}

export function trimestreBR(codigo?: string | null): string {
  if (!codigo) return "—";
  const [ano, tri] = codigo.split("T");
  return `${tri}º trimestre de ${ano}`;
}

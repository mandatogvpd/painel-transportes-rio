// Lê, no build, o IQT por consórcio e por empresa (sociedade consorciada) gerado pelo robô
// (site/public/dados/iqt/por_consorcio.json e por_sociedade.json). Os números são os publicados
// pela SMTR; aqui só se organiza a tabela, nada é recalculado.
import fs from "node:fs";
import path from "node:path";

export type Nivel = "consorcio" | "sociedade";

export interface Nota {
  iqt: number;
  servicos: number;
  km: number; // milhões de km planejados no trimestre
}

export interface Linha {
  nome: string;
  porTrimestre: Record<string, Nota>;
}

export interface Tabela {
  trimestres: string[]; // do mais antigo ao mais recente
  linhas: Linha[]; // da maior nota à menor no último trimestre
}

/** Abaixo disso a nota é destacada (com ícone e texto, nunca só com cor). */
export const NOTA_DE_ALERTA = 0.8;

export function lerTabela(nivel: Nivel): Tabela | null {
  const arquivo = path.resolve(process.cwd(), "public", "dados", "iqt", `por_${nivel}.json`);
  if (!fs.existsSync(arquivo)) return null;
  const bruto = JSON.parse(fs.readFileSync(arquivo, "utf-8")) as {
    colunas: string[];
    linhas: (string | number)[][];
  };
  const col = (nome: string) => bruto.colunas.indexOf(nome);
  const [iTri, iNome, iServ, iIqt, iKm] = [
    col("trimestre"),
    col(nivel),
    col("n_servicos"),
    col("iqt"),
    col("km_planejada_milhoes"),
  ];

  const porNome = new Map<string, Linha>();
  const trimestres = new Set<string>();
  for (const l of bruto.linhas) {
    const tri = String(l[iTri]);
    const nome = String(l[iNome]);
    trimestres.add(tri);
    const linha = porNome.get(nome) ?? { nome, porTrimestre: {} };
    linha.porTrimestre[tri] = { iqt: Number(l[iIqt]), servicos: Number(l[iServ]), km: Number(l[iKm]) };
    porNome.set(nome, linha);
  }

  const ordem = [...trimestres].sort();
  const ultimo = ordem[ordem.length - 1];
  const linhas = [...porNome.values()].sort((a, b) => {
    const na = a.porTrimestre[ultimo]?.iqt ?? -1; // quem não tem o último trimestre vai para o fim
    const nb = b.porTrimestre[ultimo]?.iqt ?? -1;
    return nb - na || a.nome.localeCompare(b.nome, "pt-BR");
  });
  return { trimestres: ordem, linhas };
}

export function numeroBR(valor: number, casas = 2): string {
  return valor.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });
}

/** "2T/2026": curto, para cabeçalho de coluna. */
export function trimestreCurto(codigo: string): string {
  const [ano, tri] = codigo.split("T");
  return `${tri}T/${ano}`;
}

/**
 * Variação entre os dois últimos trimestres, em pontos de nota (a diferença das notas de duas
 * casas publicadas, arredondada para evitar ruído de ponto flutuante).
 */
export function variacao(linha: Linha, trimestres: string[]): number | null {
  if (trimestres.length < 2) return null;
  const atual = linha.porTrimestre[trimestres[trimestres.length - 1]];
  const anterior = linha.porTrimestre[trimestres[trimestres.length - 2]];
  if (!atual || !anterior) return null;
  return Math.round((atual.iqt - anterior.iqt) * 100) / 100;
}

import type { Cidade, FrotaDaLinha, LinhaLanding, Periodos } from "./landing";
import type { Posicao } from "./compartilhar-texto";

/** Uma parte de texto: comum ou em negrito azul. */
export type Parte = string | { b: string };

export interface Achado {
  lead: string;
  partes: Parte[];
}

export interface PosicoesDaLinha {
  nota: Posicao | null;
  km: Posicao | null;
  ar: Posicao | null;
  intervalo: Posicao | null;
}

export interface SentidoDaLinha {
  chave: "ida" | "volta" | "circular";
  rotulo: string;
  registrado_min: number;
  planejado_min: number;
  pct_acima_do_dobro: number;
  intervalos: number;
}

export declare function sentidosDaLinha(linha: LinhaLanding, quando?: "manha" | "tarde"): SentidoDaLinha[];
export declare function sumarioDaLinha(d: { linha: LinhaLanding; posicoes: PosicoesDaLinha; frota: FrotaDaLinha | null }): Parte[];
export declare function achadosDaLinha(d: { linha: LinhaLanding; posicoes: PosicoesDaLinha; frota: FrotaDaLinha | null }): Achado[];
export declare function situacaoDaLinha(d: { positivos: string[]; atencao: string[] }): string;
export declare function fontesDaLinha(d: { linha: LinhaLanding; periodos: Periodos; frota: FrotaDaLinha | null }): [string, string, string][];
export declare function sumarioDaCidade(c: Cidade): Parte[];
export declare function achadosDaCidade(c: Cidade, f: { compacto: (v: unknown) => string; inteiro: (v: unknown) => string }): Achado[];
export declare function fontesDaCidade(c: Cidade): [string, string, string][];

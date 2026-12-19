// Tipos de landing-comum.js.
export type TipoDia = "dia_util" | "sabado" | "domingo";
export type LinhaRanking = [number, string, string | null, string | null, number];
export type Planejado = Record<string, Record<string, [string, string, number][]>>;

export declare const FUSO: string;
export declare const TIPOS_DIA: { chave: TipoDia; rotulo: string }[];
export declare function pct(v: unknown, casas?: number): string;
export declare function numero(v: unknown, casas?: number): string;
export declare function dataBR(iso?: string | null, curta?: boolean): string;
export declare function periodoBR(p?: { inicio: string; fim: string } | null): string;
export declare function trimestreBR(codigo?: string | null): string;
export declare function horaRio(iso?: string | null): string;
export declare function minutosRio(ms: number): number;
export declare function tipoDeDiaRio(ms: number): TipoDia;
export declare function partidasPlanejadasAgora(
  planejado: Planejado | null | undefined,
  tipo: string,
  agora: number,
): Record<string, { inicio: string; fim: string; partidas: number }> | null;
export interface Empate {
  valor: number;
  quantidade: number;
}
export declare function recortarRanking(
  ordem: LinhaRanking[],
  tamanho: number,
): {
  unica: boolean;
  melhores: LinhaRanking[];
  piores: LinhaRanking[];
  empateMelhores: Empate | null;
  empatePiores: Empate | null;
};
export declare function posicaoNoRanking(
  ordem: LinhaRanking[],
  codigo: string,
): { posicao: number; total: number; valor: number } | null;
export declare function suaLinhaNoRecorte(
  ordem: LinhaRanking[],
  recorte: { melhores: LinhaRanking[]; piores: LinhaRanking[] } | null,
  codigo: string | null | undefined,
): { lado: "melhores" | "piores"; linha: LinhaRanking } | { semPosicao: true } | null;
export declare function valorDoRanking(chave: string, valor: unknown): string;
export declare function esperaComparada(razao: unknown): string;
export declare function esperaPorExtenso(razao: unknown): string;
export declare function horarioDoPico(par: unknown): string;
export declare const LIMITE_RUIM: { maior: number; menor: number };
export declare function numeroRuim(fracao: unknown, sentido: "maior" | "menor"): boolean;
export declare function periodosComPoucoServico(
  ate60: unknown,
  total: unknown,
): { destaque: string; resto: string; texto: string } | null;

// Tipos de compartilhar-texto.js.
import type { Ar, Cidade, Intervalo, Km } from "./landing";

export interface Posicao {
  posicao: number;
  total: number;
}
export interface DadosDaLinha {
  codigo: string;
  nome: string | null;
  consorcio?: string | null;
  nota: { trimestre: string; nota: number } | null;
  posNota: Posicao | null;
  ar: Ar | null;
  posAr: Posicao | null;
  km: Km | null;
  posKm: Posicao | null;
  intervalo: Intervalo | null;
  posIntervalo: Posicao | null;
  /** Pico da tarde (sem posição: o ranking é só da manhã). Opcional: dados antigos não têm. */
  intervaloTarde?: Intervalo | null;
  frota: { veiculosDia: number } | null;
  url: string;
}
export interface Metrica {
  chave: string;
  rotulo: string;
  valor: string;
  unidade: string;
  posicao: string | null;
}
export declare function metricasDaLinha(d: Omit<DadosDaLinha, "codigo" | "nome" | "url">): Metrica[];
export declare function textoWhatsAppDaLinha(d: DadosDaLinha): string;
export declare function textoWhatsAppDaCidade(c: Cidade & { url: string }): string;
export declare function metricasDaCidade(c: Cidade): Metrica[];
export declare function destaquesDaLinha(
  d: Pick<DadosDaLinha, "nota" | "posNota" | "posAr" | "posKm" | "posIntervalo">,
  tamanho?: number,
): { positivos: string[]; atencao: string[] };
export declare function textoSeguro(texto: unknown): string;
export declare function urlWhatsApp(texto: string): string;
export declare function urlCurta(url: string): string;

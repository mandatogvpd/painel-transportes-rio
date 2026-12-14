// Tipos de hero-mapa.js.
export type FormatoDosQuadros = "paisagem" | "retrato";

export declare const HERO_MAPA: {
  alturaVh: number;
  lerp: number;
  dprMaximo: number;
  proporcaoMaxima: number;
  limiteRetrato: number;
  cortina: number;
  acabamento: {
    /** Desfoque do mapa, em px CSS (0 desliga). */
    desfoquePx: number;
    /** Grão e linhas finas por cima do mapa; `opacidade` 0 desliga. Ambos de 0 a 1. */
    ruido: { opacidade: number; linhas: number };
  };
};

export declare function progressoDaSecao(
  topoDaSecao: number,
  alturaDaSecao: number,
  alturaDoPalco: number,
  topoDoPalco?: number,
): number;
export declare function progressoDaCortina(
  topoDaSecao: number,
  alturaDaSecao: number,
  alturaDoPalco: number,
  cortina: number,
  topoDoPalco?: number,
): number;
export declare function aproximar(atual: number, alvo: number, fator: number, folga?: number): number;
export declare function quadroDoProgresso(progresso: number, total: number): number;
export declare function formatoDaTela(
  larguraTela: number,
  alturaTela: number,
  limiteRetrato: number,
  temRetrato: boolean,
): FormatoDosQuadros;
export declare function enquadrar(
  larguraTela: number,
  alturaTela: number,
  larguraImagem: number,
  alturaImagem: number,
  proporcaoMaxima?: number,
  foco?: number,
): { x: number; y: number; largura: number; altura: number };
export declare function pastaDosQuadros(tema: string, formato: FormatoDosQuadros): string;
export declare function urlDoQuadro(pasta: string, numero: number, versao: string): string;
export declare function temaDisponivel(pedido: string, disponiveis: string[]): string | null;
export declare function ordemDeCarga(total: number, primeiros?: number[], passoMinimo?: number): number[];
export declare function quadroMaisProximo(carregados: ArrayLike<unknown>, numero: number): number | null;

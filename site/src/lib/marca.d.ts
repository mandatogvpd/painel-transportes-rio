// Tipos de marca.js (logo do Gabinete em curvas, gerada no build).
export declare const CORES_MARCA: Record<"azul" | "branca", { nome: string; sub: string }>;
export declare function lerArquivoDeFonte(relativo: string): unknown;
export declare function lerFonte(pacote: string, arquivo: string): unknown;
export declare function escrever(
  fonte: unknown,
  texto: string,
  x: number,
  y: number,
  tamanho: number,
  espacamento?: number,
): { caminho: unknown; fim: number };
export declare function desenhoMarca(alinhar?: "esquerda" | "centro"): {
  caixa: { x: number; y: number; largura: number; altura: number };
  caminhos: string[];
};
export declare function caminhosMarca(variante?: "azul" | "branca", alinhar?: "esquerda" | "centro"): string;
export declare function logoSvg(opcoes?: {
  variante?: "azul" | "branca";
  alinhar?: "esquerda" | "centro";
  classe?: string;
}): string;
export declare function iconeSvg(lado?: number, opcoes?: { mascaravel?: boolean }): string;
export declare const CORES_COMISSAO: Record<"marinho" | "branca", string>;
export declare function desenhoComissao(): { caixa: { largura: number; altura: number }; caminhos: string[] };
export declare function comissaoSvg(variante?: "marinho" | "branca"): string;

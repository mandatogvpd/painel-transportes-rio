// Tipos de linha-esboco.js (usado no build da página /linha/<código>/).
export interface Esboco {
  largura: number;
  altura: number;
  caminhos: { sentido: number; d: string }[];
  origem: { x: number; y: number; nome: string | null };
  destino: { x: number; y: number; nome: string | null };
}
export declare function rarear<T>(coords: T[], maximo: number): T[];
export declare function esbocoDoTracado(dadosLinha: unknown, opcoes?: { largura?: number; altura?: number; margem?: number; maxPontos?: number }): Esboco | null;

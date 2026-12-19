// Tipos de linhas-parecidas.js.
export type Parecida = [codigo: string, pontosComuns: number, pctPontos: number, pctTracado: number, terminalComum: number];
export declare const PASSO_CELULA: number;
export declare const RAIO_TERMINAL_M: number;
export declare const MAXIMO_PARECIDAS: number;
export declare function celulasDoTracado(coords: [number, number][], passo?: number): Set<string>;
export declare function resumoDaLinha(dados: unknown): { codigo: string; nome: string; pontos: Set<string>; celulas: Set<string>; terminais: { lat: number; lon: number }[] };
export declare function calcularParecidas(resumos: ReturnType<typeof resumoDaLinha>[], maximo?: number): Record<string, Parecida[]>;
export declare function motivoDaParecida(p: Parecida): string;

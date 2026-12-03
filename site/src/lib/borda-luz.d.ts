// Tipos de borda-luz.js.
export declare const PROXIMIDADE: number;
export declare function distanciaAoRetangulo(x: number, y: number, largura: number, altura: number): number;
export declare function forcaDaBorda(distancia: number, proximidade?: number): number;
export declare function ligarBordaLuz(seletor?: string, proximidade?: number): void;

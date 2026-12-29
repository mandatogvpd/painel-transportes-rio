// Tipos de logo-no-ponto.js (logo provisória do projeto).
export declare const CAIXA_LOGO: { largura: number; altura: number };
export declare const PINO_LOGO: string;
export declare const LETRAS_LOGO: string;
export declare const PONTO_LOGO: { x: number; y: number; raio: number };
export declare const CAIXA_LOGO_HORIZONTAL: { largura: number; altura: number };
export declare const LETRAS_LOGO_HORIZONTAL: string;
export declare const PONTO_LOGO_HORIZONTAL: { x: number; y: number; raio: number };
export declare const CORES_LOGO: { "fundo-claro": string; "fundo-escuro": string };
export declare const CIANO_LOGO: string;
export declare const MARINHO_ICONE: string;
export type FormatoDoIcone = "comum" | "cheio" | "mascaravel";
export declare function iconeSvg(lado?: number, opcoes?: { formato?: FormatoDoIcone }): string;
export declare function desenhosLogoNoPonto(versao?: "fundo-claro" | "fundo-escuro", opcoes?: { horizontal?: boolean }): string;
export declare function logoNoPontoSvg(versao?: "fundo-claro" | "fundo-escuro", opcoes?: { horizontal?: boolean }): string;

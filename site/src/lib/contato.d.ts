export declare const ORIGENS: readonly string[];
export declare const VERSAO_CONSENTIMENTO: string;
export declare function lerNome(bruto: unknown): string | null;
export declare function lerTelefone(bruto: unknown): string | null;
export declare function lerEmail(bruto: unknown): { valor: string | null } | null;
export declare function lerLinha(bruto: unknown): string | null;
export declare function mascararTelefone(bruto: unknown): string;
export declare function lerCadastro(campos: {
  nome?: unknown;
  telefone?: unknown;
  email?: unknown;
}):
  | { ok: true; nome: string; telefone: string; email: string | null }
  | { ok: false; campo: "nome" | "telefone" | "email" };

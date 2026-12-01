// Tipos de compartilhar.js (imagens de compartilhamento geradas no build).
export declare function quebrar(peso: number, conteudo: string, tamanho: number, limite: number, maximo: number): string[];
export declare function imagemLinha(dados: {
  codigo: string;
  nome: string | null;
  consorcio: string | null;
  linhaNota: string | null;
  linhaData: string;
}): Uint8Array<ArrayBuffer>;
export declare function imagemGeral(dados: {
  titulo: string;
  subtitulo: string;
  linhaData: string;
}): Uint8Array<ArrayBuffer>;
export declare function iconePng(lado?: number): Uint8Array<ArrayBuffer>;

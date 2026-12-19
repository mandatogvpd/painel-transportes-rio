// Tipos de compartilhar.js (imagens de compartilhamento do link, geradas no build).
/** Um item da faixa de dados da imagem: rótulo em caixa alta, valor e, opcional, um detalhe ao lado do valor. */
export interface ItemDaFaixa {
  rotulo: string;
  valor: string;
  detalhe?: string;
}
export declare function quebrar(fonte: unknown, conteudo: string, tamanho: number, limite: number, maximo: number): string[];
export declare function imagemLinha(dados: {
  codigo: string;
  nome: string | null;
  faixa: ItemDaFaixa[];
}): Uint8Array<ArrayBuffer>;
export declare function imagemGeral(dados: {
  /** Rótulo amarelo da capa (padrão: "Mapa de Transportes do Rio"). */
  rotulo?: string;
  titulo: string;
  subtitulo: string;
  faixa: ItemDaFaixa[];
}): Uint8Array<ArrayBuffer>;
export declare function iconePng(lado?: number, opcoes?: { mascaravel?: boolean }): Uint8Array<ArrayBuffer>;

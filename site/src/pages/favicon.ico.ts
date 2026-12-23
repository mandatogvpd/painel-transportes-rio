// Ícone clássico (/favicon.ico): navegadores antigos e leitores de feed pedem esse endereço sozinhos.
// O arquivo .ico guarda o ícone em PNG (formato aceito desde o Windows Vista) nos tamanhos de aba, barra de tarefas e atalho.
import type { APIRoute } from "astro";
import { iconePng } from "../lib/compartilhar.js";

const TAMANHOS = [16, 32, 48];

export const GET: APIRoute = () => {
  const pngs = TAMANHOS.map((lado) => Buffer.from(iconePng(lado)));
  const cabeca = Buffer.alloc(6 + 16 * pngs.length);
  cabeca.writeUInt16LE(1, 2); // tipo: ícone
  cabeca.writeUInt16LE(pngs.length, 4);
  let inicio = cabeca.length;
  pngs.forEach((png, i) => {
    const p = 6 + 16 * i;
    cabeca[p] = TAMANHOS[i]; // largura
    cabeca[p + 1] = TAMANHOS[i]; // altura
    cabeca.writeUInt16LE(1, p + 4); // planos
    cabeca.writeUInt16LE(32, p + 6); // bits por pixel
    cabeca.writeUInt32LE(png.length, p + 8);
    cabeca.writeUInt32LE(inicio, p + 12); // onde começa a imagem
    inicio += png.length;
  });
  return new Response(Buffer.concat([cabeca, ...pngs]), { headers: { "Content-Type": "image/x-icon" } });
};

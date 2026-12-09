// Ícone clássico (/favicon.ico): navegadores antigos e leitores de feed pedem esse endereço sozinhos.
// O arquivo .ico guarda o mesmo PNG do ícone do site (formato aceito desde o Windows Vista).
import type { APIRoute } from "astro";
import { iconePng } from "../lib/compartilhar.js";

export const GET: APIRoute = () => {
  const png = Buffer.from(iconePng(48));
  const cabeca = Buffer.alloc(22);
  cabeca.writeUInt16LE(1, 2); // tipo: ícone
  cabeca.writeUInt16LE(1, 4); // uma imagem
  cabeca[6] = 48; // largura
  cabeca[7] = 48; // altura
  cabeca.writeUInt16LE(1, 10); // planos
  cabeca.writeUInt16LE(32, 12); // bits por pixel
  cabeca.writeUInt32LE(png.length, 14);
  cabeca.writeUInt32LE(22, 18); // onde começa a imagem
  return new Response(Buffer.concat([cabeca, png]), { headers: { "Content-Type": "image/x-icon" } });
};

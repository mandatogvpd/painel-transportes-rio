// Imagem de compartilhamento do mapa ao vivo (/mapa/). Antes o mapa usava a do painel, que dizia "Painel de Transportes do Rio".
import type { APIRoute } from "astro";
import { imagemGeral } from "../lib/compartilhar.js";

export const GET: APIRoute = () => {
  const png = imagemGeral({
    rotulo: "Gabinete do Vereador Pedro Duarte",
    titulo: "Mapa ao vivo",
    subtitulo: "Onde estão os ônibus, o BRT e o VLT do Rio agora, com metrô, trem e barcas no mesmo mapa.",
    faixa: [
      { rotulo: "Posições", valor: "Ao vivo" },
      { rotulo: "Fonte", valor: "GPS da Prefeitura do Rio" },
    ],
  });
  return new Response(png, { headers: { "Content-Type": "image/png" } });
};

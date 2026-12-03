// Imagem de compartilhamento da página inicial e da lista de linhas, com a data do dado.
import type { APIRoute } from "astro";
import { imagemGeral } from "../lib/compartilhar.js";
import { dataDoDadoEmPartes, lerLanding } from "../lib/landing";

export const GET: APIRoute = () => {
  const { dados } = lerLanding();
  const png = imagemGeral({
    titulo: "Como está a sua linha?",
    subtitulo:
      "Ônibus rodando agora, quilometragem cumprida, ar-condicionado, movimento por horário e a nota de cada linha de ônibus do Rio.",
    faixa: [dataDoDadoEmPartes(null, dados?.periodos ?? null), { rotulo: "Fonte", valor: "Prefeitura do Rio" }],
  });
  return new Response(png, { headers: { "Content-Type": "image/png" } });
};

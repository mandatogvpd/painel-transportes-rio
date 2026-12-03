// Imagem de compartilhamento do painel completo (todas as páginas do layout Base.astro), com a data do
// dado mais recente. Antes, o link do painel ia para o WhatsApp sem imagem.
import type { APIRoute } from "astro";
import { imagemGeral } from "../lib/compartilhar.js";
import { dataDoDadoEmPartes, lerLanding } from "../lib/landing";

export const GET: APIRoute = () => {
  const { dados } = lerLanding();
  const png = imagemGeral({
    rotulo: "Gabinete do Vereador Pedro Duarte",
    titulo: "Painel de Transportes do Rio",
    subtitulo: "Dados abertos da Prefeitura do Rio sobre ônibus, BRT e vans, explicados para qualquer pessoa.",
    faixa: [dataDoDadoEmPartes(null, dados?.periodos ?? null), { rotulo: "Fonte", valor: "Prefeitura do Rio" }],
  });
  return new Response(png, { headers: { "Content-Type": "image/png" } });
};

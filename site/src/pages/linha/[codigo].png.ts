// Imagem de compartilhamento de cada linha (/linha/249.png), gerada no build com a data do dado.
import type { APIRoute, GetStaticPaths } from "astro";
import { imagemLinha } from "../../lib/compartilhar.js";
import { lerLanding, linhasEmOrdem, metaDaLinha } from "../../lib/landing";
import type { LinhaLanding } from "../../lib/landing";

export const getStaticPaths = (() => {
  const { dados } = lerLanding();
  return linhasEmOrdem(dados).map((linha) => ({ params: { codigo: linha.codigo }, props: { linha } }));
}) satisfies GetStaticPaths;

export const GET: APIRoute = ({ props }) => {
  const { linha } = props as { linha: LinhaLanding };
  const { dados } = lerLanding();
  const { textoImagem } = metaDaLinha(linha, dados!.periodos);
  const png = imagemLinha({
    codigo: linha.codigo,
    nome: linha.nome,
    consorcio: linha.consorcio,
    linhaNota: textoImagem.linhaNota,
    linhaData: textoImagem.linhaData,
  });
  return new Response(png, { headers: { "Content-Type": "image/png" } });
};

// Arquivos da logo do Gabinete (em curvas), gerados no build a partir de src/lib/marca.js:
// /marca/pedroduarte-azul.svg (fundo claro), /marca/pedroduarte-branca.svg (fundo azul) e as
// versões centralizadas (-centro). Ficam em arquivo próprio para o navegador baixar uma vez só.
import type { APIRoute, GetStaticPaths } from "astro";
import { logoSvg } from "../../lib/marca.js";

const VARIANTES = ["azul", "branca"] as const;
const ALINHAMENTOS = ["esquerda", "centro"] as const;

export const getStaticPaths = (() =>
  VARIANTES.flatMap((variante) =>
    ALINHAMENTOS.map((alinhar) => ({
      params: { arquivo: `pedroduarte-${variante}${alinhar === "centro" ? "-centro" : ""}` },
      props: { variante, alinhar },
    })),
  )) satisfies GetStaticPaths;

export const GET: APIRoute = ({ props }) => {
  const { variante, alinhar } = props as { variante: (typeof VARIANTES)[number]; alinhar: (typeof ALINHAMENTOS)[number] };
  return new Response(logoSvg({ variante, alinhar }), {
    headers: { "Content-Type": "image/svg+xml; charset=utf-8" },
  });
};

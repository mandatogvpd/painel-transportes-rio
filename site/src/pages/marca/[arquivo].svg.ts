// Arquivos da logo oficial 2027 (lida de src/assets/marca/PD_PRETO.svg por src/lib/marca.js):
// /marca/pd2027-preta.svg (fundo claro), /marca/pd2027-branca.svg (fundo escuro) e as versões -centro.
// Os nomes antigos (/marca/pedroduarte-azul.svg e -branca.svg) seguem gerados, já com a logo nova, para páginas
// guardadas em cache ou links externos; o site só usa os nomes pd2027-*, que nenhum navegador tem com a logo antiga.
import type { APIRoute, GetStaticPaths } from "astro";
import { logoSvg } from "../../lib/marca.js";

const VARIANTES = ["azul", "branca"] as const;
const ALINHAMENTOS = ["esquerda", "centro"] as const;

export const getStaticPaths = (() =>
  VARIANTES.flatMap((variante) =>
    ALINHAMENTOS.flatMap((alinhar) =>
      [`pedroduarte-${variante}`, `pd2027-${variante === "branca" ? "branca" : "preta"}`].map((nome) => ({
        params: { arquivo: `${nome}${alinhar === "centro" ? "-centro" : ""}` },
        props: { variante, alinhar },
      })),
    ),
  )) satisfies GetStaticPaths;

export const GET: APIRoute = ({ props }) => {
  const { variante, alinhar } = props as { variante: (typeof VARIANTES)[number]; alinhar: (typeof ALINHAMENTOS)[number] };
  return new Response(logoSvg({ variante, alinhar }), {
    headers: { "Content-Type": "image/svg+xml; charset=utf-8" },
  });
};

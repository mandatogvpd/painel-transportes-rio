// Logo da Comissão de Assuntos Urbanos em arquivo próprio (gerada no build a partir do SVG oficial, src/lib/marca.js):
// /marca/comissao-marinho.svg (fundo claro) e /marca/comissao-branca.svg (fundo escuro). Usada no Menu do mapa
// (MenuRapido.jsx, ilha React, que não lê arquivos do build).
import type { APIRoute, GetStaticPaths } from "astro";
import { comissaoSvg } from "../../lib/marca.js";

const VARIANTES = ["marinho", "branca"] as const;

export const getStaticPaths = (() => VARIANTES.map((variante) => ({ params: { variante } }))) satisfies GetStaticPaths;

export const GET: APIRoute = ({ params }) =>
  new Response(comissaoSvg(params.variante as (typeof VARIANTES)[number]), {
    headers: { "Content-Type": "image/svg+xml; charset=utf-8" },
  });

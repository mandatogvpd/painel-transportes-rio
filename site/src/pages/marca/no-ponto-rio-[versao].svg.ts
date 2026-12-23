// Arquivos da logo provisória do projeto: /marca/no-ponto-rio-fundo-claro.svg e /marca/no-ponto-rio-fundo-escuro.svg.
import type { APIRoute, GetStaticPaths } from "astro";
import { logoNoPontoSvg } from "../../lib/logo-no-ponto.js";

const VERSOES = ["fundo-claro", "fundo-escuro"] as const;

export const getStaticPaths = (() => VERSOES.map((versao) => ({ params: { versao } }))) satisfies GetStaticPaths;

export const GET: APIRoute = ({ params }) =>
  new Response(logoNoPontoSvg(params.versao as (typeof VERSOES)[number]), {
    headers: { "Content-Type": "image/svg+xml; charset=utf-8" },
  });

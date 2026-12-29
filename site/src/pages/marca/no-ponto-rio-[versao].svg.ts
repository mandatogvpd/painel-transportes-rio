// Arquivos da logo provisória do projeto: /marca/no-ponto-rio-fundo-claro.svg e /marca/no-ponto-rio-fundo-escuro.svg, e os mesmos em
// uma linha só (/marca/no-ponto-rio-horizontal-fundo-claro.svg e -escuro.svg).
import type { APIRoute, GetStaticPaths } from "astro";
import { logoNoPontoSvg } from "../../lib/logo-no-ponto.js";

const CORES = ["fundo-claro", "fundo-escuro"] as const;
const VERSOES = CORES.flatMap((cor) => [
  { versao: cor, cor, horizontal: false },
  { versao: `horizontal-${cor}`, cor, horizontal: true },
]);

export const getStaticPaths = (() => VERSOES.map(({ versao, ...props }) => ({ params: { versao }, props }))) satisfies GetStaticPaths;

export const GET: APIRoute = ({ props }) =>
  new Response(logoNoPontoSvg(props.cor as (typeof CORES)[number], { horizontal: props.horizontal }), {
    headers: { "Content-Type": "image/svg+xml; charset=utf-8" },
  });

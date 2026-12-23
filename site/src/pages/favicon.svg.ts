// Ícone do site (aba do navegador): o pino da logo No Ponto Rio, gerado no build (src/lib/logo-no-ponto.js).
import type { APIRoute } from "astro";
import { iconeSvg } from "../lib/logo-no-ponto.js";

export const GET: APIRoute = () =>
  new Response(iconeSvg(64), { headers: { "Content-Type": "image/svg+xml; charset=utf-8" } });

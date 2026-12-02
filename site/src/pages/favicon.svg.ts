// Ícone do site (aba do navegador): "p" regular e "d" bold da logo, gerado no build (src/lib/marca.js).
import type { APIRoute } from "astro";
import { iconeSvg } from "../lib/marca.js";

export const GET: APIRoute = () =>
  new Response(iconeSvg(64), { headers: { "Content-Type": "image/svg+xml; charset=utf-8" } });

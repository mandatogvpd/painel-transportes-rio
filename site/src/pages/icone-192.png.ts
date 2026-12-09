// Ícone do site em 192 px (manifesto do site, para o atalho no celular).
import type { APIRoute } from "astro";
import { iconePng } from "../lib/compartilhar.js";

export const GET: APIRoute = () => new Response(iconePng(192), { headers: { "Content-Type": "image/png" } });

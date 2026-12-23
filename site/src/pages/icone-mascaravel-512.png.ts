// Ícone "maskable" em 512 px (manifesto do app: o Android recorta no formato do aparelho; a marca fica na zona segura).
import type { APIRoute } from "astro";
import { iconePng } from "../lib/compartilhar.js";

export const GET: APIRoute = () => new Response(iconePng(512, { formato: "mascaravel" }), { headers: { "Content-Type": "image/png" } });

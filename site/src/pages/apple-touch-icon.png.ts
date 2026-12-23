// Ícone para a tela inicial do celular (quando a pessoa salva o site como atalho). Quadrado cheio: o iPhone arredonda sozinho.
import type { APIRoute } from "astro";
import { iconePng } from "../lib/compartilhar.js";

export const GET: APIRoute = () => new Response(iconePng(180, { formato: "cheio" }), { headers: { "Content-Type": "image/png" } });

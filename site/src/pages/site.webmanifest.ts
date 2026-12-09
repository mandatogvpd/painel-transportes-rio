// Manifesto do site: nome, cores e ícones para quem salva o endereço como atalho no celular.
import type { APIRoute } from "astro";

export const GET: APIRoute = () =>
  new Response(
    JSON.stringify({
      name: "Painel de Transportes do Rio",
      short_name: "Transportes Rio",
      description: "Dados abertos da Prefeitura do Rio sobre ônibus, BRT e vans, explicados para qualquer pessoa.",
      lang: "pt-BR",
      start_url: "/",
      display: "browser",
      background_color: "#FFFFFF",
      theme_color: "#0E2C4F",
      icons: [
        { src: "/icone-192.png", sizes: "192x192", type: "image/png" },
        { src: "/icone-512.png", sizes: "512x512", type: "image/png" },
      ],
    }),
    { headers: { "Content-Type": "application/manifest+json; charset=utf-8" } },
  );

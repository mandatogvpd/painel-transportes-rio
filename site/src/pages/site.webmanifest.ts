// Manifesto do app (PWA, Rodada B, 18/12/2026): quem instala no celular abre direto no mapa ao vivo (o uso recorrente: as mesmas
// linhas e o mesmo ponto), em tela cheia sem a barra do navegador. Atalhos (toque longo no ícone): Mapa ao vivo e Painel de dados.
// Ícones comuns (com canto) e "maskable" (quadrado cheio, marca na zona segura); o ?v= é o mesmo do favicon e avisa o app instalado que o ícone mudou. O service worker é public/sw.js.
import type { APIRoute } from "astro";
import { NOME, NOME_CURTO } from "../lib/identidade.js";

export const MANIFESTO = {
  id: "/",
  name: NOME,
  short_name: NOME_CURTO,
  description: "Ônibus, BRT, VLT e vans do Rio ao vivo, com dados abertos da Prefeitura explicados para qualquer pessoa.",
  lang: "pt-BR",
  dir: "ltr",
  start_url: "/mapa/",
  scope: "/",
  display: "standalone",
  orientation: "any",
  background_color: "#07101E",
  theme_color: "#0E2C4F",
  categories: ["navigation", "travel", "utilities"],
  icons: [
    { src: "/icone-192.png?v=noponto", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/icone-512.png?v=noponto", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "/icone-mascaravel-192.png?v=noponto", sizes: "192x192", type: "image/png", purpose: "maskable" },
    { src: "/icone-mascaravel-512.png?v=noponto", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
  shortcuts: [
    {
      name: "Mapa ao vivo",
      short_name: "Mapa",
      description: "Ônibus, BRT e VLT agora, perto de você",
      url: "/mapa/",
      icons: [{ src: "/icone-192.png?v=noponto", sizes: "192x192", type: "image/png" }],
    },
    {
      name: "Painel de dados",
      short_name: "Painel",
      description: "Como andam as linhas, com os números oficiais",
      url: "/painel/",
      icons: [{ src: "/icone-192.png?v=noponto", sizes: "192x192", type: "image/png" }],
    },
  ],
};

export const GET: APIRoute = () =>
  new Response(JSON.stringify(MANIFESTO), { headers: { "Content-Type": "application/manifest+json; charset=utf-8" } });

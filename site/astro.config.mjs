// @ts-check
import { defineConfig } from "astro/config";
import react from "@astrojs/react";

// Endereço definitivo é ajustado na publicação (publicar.json).
// React só nas "ilhas" animadas (títulos, números, cartões, botões, menu); tabelas e gráficos
// continuam em HTML estático.
export default defineConfig({
  site: "https://painel-transportes-rio.pages.dev",
  trailingSlash: "ignore",
  build: { format: "directory" },
  compressHTML: true,
  integrations: [react()],
});

// @ts-check
import { defineConfig } from "astro/config";

// Endereço definitivo é ajustado na publicação (publicar.json).
export default defineConfig({
  site: "https://painel-transportes-rio.pages.dev",
  trailingSlash: "ignore",
  build: { format: "directory" },
  compressHTML: true,
});

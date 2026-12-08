// @ts-check
import { defineConfig } from "astro/config";
import react from "@astrojs/react";

// Endereço do site: domínio próprio mapatransportes.com (os links, o QR Code e as imagens de compartilhamento usam este valor).
// React só nas "ilhas" animadas (títulos, números, cartões, botões, menu); tabelas e gráficos
// continuam em HTML estático.
export default defineConfig({
  site: "https://mapatransportes.com",
  trailingSlash: "ignore",
  build: { format: "directory" },
  compressHTML: true,
  integrations: [react()],
});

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
  vite: {
    build: {
      rolldownOptions: {
        output: {
          // Junta os pedaços miúdos de bibliotecas em poucos arquivos: menos requisições no carregamento (cada uma custa
          // uma ida e volta numa rede lenta). Só entram módulos que as ilhas já usam juntas.
          codeSplitting: {
            groups: [
              { name: "vendor-react", test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/, priority: 30 },
              // (sem grupo para os ícones: cada tela leva só os dela; antes, os ícones de todas as telas do mapa entravam na abertura)
              { name: "vendor-motion", test: /node_modules[\\/](motion|motion-dom|motion-utils|framer-motion)[\\/]/, priority: 20 },
            ],
          },
        },
      },
    },
  },
});

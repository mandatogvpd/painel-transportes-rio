// Logo PROVISÓRIA do projeto (23/12/2026): "NO / PONTO / RIO", com o pino no "O" de RIO e o ponto ciano. Vetorizada da imagem que o
// gabinete enviou ("PONTO RIO"); o "NO" de cima usa o N e o O do próprio desenho. Quando a Comunicação mandar o SVG final, troque só
// os três valores abaixo (caixa, letras e ponto): a barra do topo e os arquivos /marca/no-ponto-rio-*.svg acompanham.
import { NOME } from "./identidade.js";

export const CAIXA_LOGO = { largura: 456, altura: 387 };
export const LETRAS_LOGO =
  "M21 3L45.7 3L74.8 55.8L78.5 3L105 3L98.4 109.9L73.7 109.9L44.2 56L41.1 109.9L14.8 109.9ZM160.5 1.5C186.3 1.5 208 18.4 208 51.4C208 93 180.9 111.7 154.3 111.7C128.6 111.7 106.6 94.9 106.6 61.2C106.6 21.8 131.8 1.5 160.5 1.5ZM159.6 30.2C161.9 30.2 179.2 31.2 179.2 53.7C179.2 74.4 167.9 82.9 155.1 82.9C153.7 82.9 135.4 82.4 135.4 59.4C135.4 39.4 145.9 30.2 159.6 30.2ZM14.3 125.1L56.5 125.1C82.8 125.1 94.6 142.8 94.6 162.4C94.6 187.2 79.1 205.9 51.6 205.9L37.9 205.9L36.4 231.9L8.5 231.9ZM40.7 152.1L54.2 152.1C60.5 152.1 66.4 157.9 66.4 164.4C66.4 177.4 54.2 178.8 54.1 178.8L39.2 178.8ZM150.7 123.5C176.5 123.5 198.2 140.4 198.2 173.4C198.2 215 171.1 233.7 144.5 233.7C118.8 233.7 96.8 216.9 96.8 183.2C96.8 143.8 122 123.5 150.7 123.5ZM149.8 152.2C152.1 152.2 169.4 153.2 169.4 175.7C169.4 196.4 158.1 204.9 145.3 204.9C143.9 204.9 125.6 204.4 125.6 181.4C125.6 161.4 136.1 152.2 149.8 152.2ZM204.9 125L229.6 125L258.7 177.8L262.4 125L358.1 125L356.6 152.4L331.2 152.4L326.4 231.9L298.5 231.9L303 152.4L287.2 152.4L282.3 231.9L257.6 231.9L228.1 178L225 231.9L198.7 231.9ZM407.1 123.5C432.7 123.5 454.5 140.5 454.5 173.4C454.5 216 426.1 233.7 401.1 233.7C375.6 233.7 353.1 217.4 353.1 183C353.1 145.8 376.6 123.5 407.1 123.5ZM406.1 152.2C410.6 152.2 425.7 154.8 425.7 176C425.7 193.9 416.1 204.9 402 204.9C395.9 204.9 381.9 201.6 381.9 181.2C381.9 165.1 389.5 152.2 406.1 152.2ZM7.6 247.1L49.8 247.1C75.1 247.1 88 259 88 279.5C88 306.6 66.8 312.6 67.4 312.6L87.9 354L57.6 354L39.1 316.1L31.3 316.1L29.3 354L1.2 354ZM34 274L49.1 274C53.5 274 59.8 275.3 59.8 282.9C59.8 290.9 51.6 291.9 49 291.9L33 291.9ZM100.5 247L127.8 247L122 354L94.1 354ZM130.9 303.2C130.9 270.9 157.2 247 187.1 247C214.5 247 237 268 237 296.6C237 325.7 218.4 340.2 190.8 375.1C182.1 386.2 178.7 390.1 171.1 378.8C147.4 343.2 130.9 329.4 130.9 303.2ZM185.5 270.3C202.5 270.3 214.1 283.7 214.1 298.5C214.1 315.1 200.1 330.2 182.2 330.2C166.3 330.2 153.8 318.1 153.8 301.9C153.8 284.2 168.8 270.3 185.5 270.3Z";
export const PONTO_LOGO = { x: 183.8, y: 300.3, raio: 16.8 };

/** Cor das letras: marinho em fundo claro, branco em fundo escuro. O ponto é ciano nas duas. */
export const CORES_LOGO = { "fundo-claro": "#081b45", "fundo-escuro": "#ffffff" };
export const CIANO_LOGO = "#00bce8";

/** Arquivo SVG completo (fundo transparente) de uma das versões de CORES_LOGO. */
export function logoNoPontoSvg(versao = "fundo-claro") {
  const { largura, altura } = CAIXA_LOGO;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${largura} ${altura}" width="${largura}" height="${altura}" role="img" aria-label="${NOME}">` +
    `<path fill="${CORES_LOGO[versao]}" fill-rule="evenodd" d="${LETRAS_LOGO}"/>` +
    `<circle cx="${PONTO_LOGO.x}" cy="${PONTO_LOGO.y}" r="${PONTO_LOGO.raio}" fill="${CIANO_LOGO}"/></svg>`
  );
}

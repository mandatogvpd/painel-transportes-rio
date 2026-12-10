// Marcador próprio das estações-ponta (terminais) de metrô e trem no mapa ao vivo (MapLibre).
//
// Fonte: `tril` (a mesma das estações comuns), filtrando `terminal == 1` (marcado por scripts/gerar-trilhos.mjs com a
// lista explícita `TERMINAIS` de src/lib/trilhos-id.js). Desenho (de baixo para cima):
//   1. `term-halo`  : disco claro (branco no tema claro, marinho no escuro) um pouco maior que o anel, separa o
//                     marcador dos traçados e do mapa-base;
//   2. `term-aro`   : círculo vazado, preenchido com o tom do tema e com anel grosso na cor do modal (metrô laranja,
//                     trem azul: `cores.modos`);
//   3. `term-miolo` : miolo cheio na cor do modal, o que dá o "anel duplo" e o torna reconhecível entre as estações
//                     comuns (`tril-e` tem raio de 2,5 a 5 px; o terminal tem de 5,5 a 10 px, fora o anel);
//   4. `term-nome`  : nome da estação em negrito (Noto Sans Bold), a partir do zoom 11,5, sem sumir por colisão.
// Os círculos aparecem desde o zoom 10 (as estações comuns, só desde o 11), então as pontas das linhas servem de marco
// quando se olha a cidade inteira. Os terminais saem da camada `tril-e` (e do nome `tril-e-nome`) para não duplicar.
//
// Uso (em instalarCamadas, depois de criar `tril-e` e `tril-e-nome`):
//   instalarTerminais(map, cores);                      // logo acima dos nomes das estações comuns
//   instalarTerminais(map, cores, { antes: "v-cluster" }); // ou por baixo de uma camada à escolha (id)
// e, no alvo de clique/toque, incluir `ID_CAMADAS_TERMINAIS` (as feições trazem `modo`, `nome` e `terminal`, iguais
// às de `tril-e`; o clique abre o mesmo cartão da estação). Idempotente: o "style.load" pode repetir a chamada.

// Fontes do estilo do mapa (as mesmas de mapa-estilo.js: FONTE_MAPA e FONTE_NEGRITO).
const FONTE_NEGRITO = ["Noto Sans Bold"];

/** Camadas do marcador, de cima para baixo no clique/toque (o nome por último: só serve de reforço). */
export const ID_CAMADAS_TERMINAIS = ["term-miolo", "term-aro", "term-halo", "term-nome"];

/** Zoom em que o marcador aparece e em que o nome entra. */
export const ZOOM_TERMINAL = 10;
export const ZOOM_NOME_TERMINAL = 11.5;

const SO_TERMINAIS = ["all", ["==", ["geometry-type"], "Point"], ["==", ["get", "terminal"], 1]];
const SEM_TERMINAIS = ["all", ["==", ["geometry-type"], "Point"], ["!=", ["get", "terminal"], 1]];

// Raio (px) do círculo do anel, por zoom: pares zoom, valor. O anel grosso sai por fora desse raio (metade da largura).
const RAIO_ARO = ["interpolate", ["linear"], ["zoom"], 10, 5.5, 12, 6.5, 14, 8, 16, 9.5, 18, 10.5];
const LARGURA_ARO = ["interpolate", ["linear"], ["zoom"], 10, 2.6, 14, 3.2, 18, 3.8];
const RAIO_MIOLO = ["interpolate", ["linear"], ["zoom"], 10, 2.2, 12, 2.7, 14, 3.4, 16, 4.1, 18, 4.6];
const RAIO_HALO = ["interpolate", ["linear"], ["zoom"], 10, 8.2, 12, 9.3, 14, 11, 16, 12.8, 18, 14];

// "Central do Brasil (antiga Dom Pedro II )" -> "Central do Brasil": corta o parêntese (e o espaço antes dele).
const NOME_CURTO = [
  "case",
  ["in", "(", ["get", "nome"]],
  ["slice", ["get", "nome"], 0, ["-", ["index-of", "(", ["get", "nome"]], 1]],
  ["get", "nome"],
];

/**
 * Instala as camadas dos terminais de metrô e trem. `cores` é `CORES.claro` ou `CORES.escuro` (de mapa-estilo.js):
 * usa `aro` (tom do tema), `neutro` (texto de apoio) e `modos` (cor de cada modal). Devolve `true` se instalou,
 * `false` se não deu (sem a fonte `tril`) ou se já estava instalado. `opcoes.antes`: id da camada logo acima da qual
 * o marcador deve ficar (padrão: acima de `tril-e-nome`, ou no topo se ela não existir).
 */
export function instalarTerminais(map, cores, opcoes = {}) {
  if (!map.getSource("tril")) return false;
  const ids = map.getStyle().layers.map((l) => l.id);
  // As estações comuns não desenham o terminal por baixo do marcador próprio.
  if (ids.includes("tril-e")) map.setFilter("tril-e", SEM_TERMINAIS);
  if (ids.includes("tril-e-nome")) map.setFilter("tril-e-nome", SEM_TERMINAIS);
  if (ids.includes("term-aro")) return false;

  const escuro = cores.tema === "escuro";
  const corDoModo = ["match", ["get", "modo"], "metro", cores.modos.metro, "trem", cores.modos.trem, cores.neutro];
  const corTexto = escuro ? "#e8f0fb" : "#0e2c4f";
  // Fica logo acima das estações comuns e dos nomes delas, abaixo do traçado escolhido e dos veículos.
  const i = ids.indexOf("tril-e-nome");
  const antes = opcoes.antes && ids.includes(opcoes.antes) ? opcoes.antes : i >= 0 ? ids[i + 1] : undefined;
  const add = (camada) => map.addLayer({ source: "tril", filter: SO_TERMINAIS, ...camada }, antes);

  add({ id: "term-halo", type: "circle", minzoom: ZOOM_TERMINAL, paint: { "circle-radius": RAIO_HALO, "circle-color": cores.aro, "circle-opacity": 0.92 } });
  add({
    id: "term-aro",
    type: "circle",
    minzoom: ZOOM_TERMINAL,
    paint: { "circle-radius": RAIO_ARO, "circle-color": cores.aro, "circle-stroke-color": corDoModo, "circle-stroke-width": LARGURA_ARO, "circle-opacity": 1, "circle-stroke-opacity": 1 },
  });
  add({ id: "term-miolo", type: "circle", minzoom: ZOOM_TERMINAL, paint: { "circle-radius": RAIO_MIOLO, "circle-color": corDoModo, "circle-opacity": 1 } });
  add({
    id: "term-nome",
    type: "symbol",
    minzoom: ZOOM_NOME_TERMINAL,
    layout: {
      "text-field": NOME_CURTO,
      "text-font": FONTE_NEGRITO,
      "text-size": ["interpolate", ["linear"], ["zoom"], 11.5, 11, 14, 12.5, 17, 14],
      "text-offset": ["step", ["zoom"], ["literal", [0, 1.15]], 14, ["literal", [0, 1.3]], 16, ["literal", [0, 1.45]]],
      "text-anchor": "top",
      "text-max-width": 8,
      // O nome do terminal sempre aparece (há poucos na tela); quem fica por cima dele são só os veículos, que vêm depois.
      "text-allow-overlap": true,
    },
    paint: { "text-color": corTexto, "text-halo-color": cores.aro, "text-halo-width": 2, "text-halo-blur": 0.3 },
  });
  return true;
}

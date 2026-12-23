// Identidade 2027 nas peças geradas (polimento da Rodada C, 19/12/2026; revisão com a skill /pd-brandbook-id-com):
// imagens de compartilhar, cartão de Stories e relatório executivo. Confere o texto-fonte das peças, que não mudam por dado.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ler = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("imagens de compartilhar: logo do No Ponto Rio na capa e a do Pedro Duarte no pé, sem o nome antigo nem rótulo do Gabinete solto", () => {
  for (const arq of ["../src/pages/mapa.png.ts", "../src/pages/painel.png.ts"]) {
    assert.doesNotMatch(ler(arq), /Gabinete do Vereador Pedro Duarte/, `${arq}: rótulo antigo`);
  }
  const imagens = ler("../src/lib/compartilhar.js");
  assert.match(imagens, /desenhosLogoNoPonto\("fundo-escuro"\)/);
  assert.match(imagens, /function pe\([\s\S]*logoAssinatura\(fimDoTexto\)/);
  assert.doesNotMatch(ler("../src/components/CabecaComum.astro"), /Painel de Transportes do Rio/, "alternateName antigo");
});

test("cartão de Stories: chamada aponta para onde o QR leva (landing ou página da linha), não para o painel", () => {
  assert.match(ler("../src/pages/index.astro"), /chamada: "Busque a sua linha no Mapa"/);
  assert.match(ler("../src/pages/linha/[codigo].astro"), /chamada: "Veja a linha completa"/);
  const stories = ler("../src/lib/cartao-stories.js");
  assert.match(stories, /import \{ ASSINATURA \} from "\.\/identidade\.js";/);
  assert.match(stories, /"Archivo Variable"/, "títulos em Archivo (decisão de 17/12/2026)");
  assert.match(stories, /"Source Sans 3"/);
  assert.doesNotMatch(stories, /Comfortaa|Tusker|Arturm/);
});

test("relatório: logo do No Ponto Rio e assinatura na capa; nome do projeto no alto das folhas seguintes", () => {
  const capa = ler("../src/components/relatorio/NtCapa.astro");
  assert.match(capa, /nt-capa__logo" src="\/marca\/no-ponto-rio-fundo-escuro\.svg" alt=\{NOME\}/);
  assert.match(capa, /nt-capa__assinatura">\{ASSINATURA\}/);
  assert.match(ler("../src/lib/relatorio-paginas.ts"), /`\$\{NOME\} · \$\{cabecalho\}`/);
});

test("mapa: boas-vindas e Menu com a logo do projeto (a Poppins do nome digitado saiu)", () => {
  assert.match(ler("../src/components/ilhas/BoasVindas.jsx"), /bv-capa__logo" src="\/marca\/no-ponto-rio-fundo-escuro\.svg" alt=\{NOME\}/);
  assert.match(ler("../src/components/ilhas/MenuRapido.jsx"), /no-ponto-rio-fundo-claro\.svg[\s\S]*pd2027-preta\.svg/, "o projeto antes do Pedro");
  assert.doesNotMatch(ler("../src/layouts/Mapa.astro") + ler("../src/styles/global.css"), /poppins/i);
});

test("relatório: quadro forte em azul escuro #003A5D e paleta só com cores do guia", () => {
  const css = ler("../src/styles/relatorio.css");
  assert.match(css, /--nt-azul-escuro: #003a5d;/i);
  assert.match(css, /\.nt-caixa--escura \{[^}]*background: var\(--nt-azul-escuro\);/s);
  assert.doesNotMatch(css, /#0d3567|#0b4f92|#02b2ea|#08e0e9/i, "paleta do manual antigo");
});

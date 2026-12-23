// Rodada C, commit C1 (19/12/2026): "Denuncie aqui!" (WhatsApp da Mobilização por variável pública) e atalho de
// roubo/furto no fluxo de relatos. Rodar: npm --prefix site run testar
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  LINK_DELEGACIA_ONLINE,
  ORIENTACAO_ROUBO,
  TELEFONE_EMERGENCIA,
  WHATSAPP_MOBILIZACAO,
  canaisDeDenuncia,
  dataHoraRio,
  normalizarWhatsApp,
  textoDenuncia,
} from "../src/lib/mapa-denuncia.js";
import { NOME } from "../src/lib/identidade.js";
import { IDS_DE_RELATO, TIPOS_DE_RELATO, contarRelatos } from "../src/lib/mapa-relatos.js";
import { gravarRelato, lerRelatos } from "../../functions/_lib/relatos.js";

const ler = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const T = Date.parse("2026-12-19T14:05:00-03:00");

test("WhatsApp: só dígitos, ganha o 55 com DDD + número; tamanho fora do padrão vira vazio (sem link quebrado)", () => {
  assert.equal(normalizarWhatsApp("(21) 99999-0000"), "5521999990000");
  assert.equal(normalizarWhatsApp("5521999990000"), "5521999990000", "já com o 55: fica como está");
  assert.equal(normalizarWhatsApp("+55 21 3333-0000"), "552133330000");
  assert.equal(normalizarWhatsApp(""), "");
  assert.equal(normalizarWhatsApp(undefined), "");
  assert.equal(normalizarWhatsApp("190"), "", "número curto não é WhatsApp");
  assert.equal(WHATSAPP_MOBILIZACAO, "", "nos testes não há variável do build: o canal fica desligado");
});

test("mensagem pronta no formato combinado com a Mobilização; nome e bairro só quando preenchidos", () => {
  assert.equal(dataHoraRio(T), "19/12/2026 às 14:05");
  const cheio = textoDenuncia({ linha: "474", nomeLinha: "Jacaré ↔ Copacabana", ponto: "Rua X, 10", relato: " Não parou\n no ponto ", nome: "Fulana ", bairro: "Méier", agoraMs: T });
  assert.equal(
    cheio,
    [
      `Olá! Vim pelo ${NOME} para registrar uma denúncia.`,
      "",
      "• Linha: 474 (Jacaré ↔ Copacabana)",
      "• Ponto: Rua X, 10",
      "• Data/hora: 19/12/2026 às 14:05",
      "• O que aconteceu: Não parou no ponto",
      "",
      "• Nome: Fulana",
      "• Bairro: Méier",
    ].join("\n"),
  );
  const minimo = textoDenuncia({ linha: "474", nome: "  ", agoraMs: T });
  assert.match(minimo, /• O que aconteceu: $/);
  assert.doesNotMatch(minimo, /Ponto:|Nome:|Bairro:/);
  assert.match(textoDenuncia({ linha: "474", bairro: "Méier", agoraMs: T }), /\n\n• Bairro: Méier$/);
  assert.ok(textoDenuncia({ linha: "474", relato: "a".repeat(5000), agoraMs: T }).length < 900, "relato longo é cortado: o link não cresce sem limite");
  assert.match(textoDenuncia({ ponto: "Terminal", agoraMs: T }), /Linha: \(diga qual era\)/, "cartão do ponto pede a linha");
});

test("sem PUBLIC_WHATSAPP_MOBILIZACAO: só avisa que o canal entra em breve, sem mandar para outro lugar", () => {
  assert.deepEqual(canaisDeDenuncia({ texto: "x", numeroMobilizacao: "" }), { mobilizacao: null, emBreve: true });
});

test("com o número: abre o WhatsApp da Mobilização já preenchido", () => {
  const texto = textoDenuncia({ linha: "232", ponto: "Praça", agoraMs: T });
  const c = canaisDeDenuncia({ texto, numeroMobilizacao: "5521999990000" });
  assert.equal(c.emBreve, false);
  assert.ok(c.mobilizacao.href.startsWith("https://wa.me/5521999990000?text="));
  assert.equal(decodeURIComponent(c.mobilizacao.href.split("text=")[1]), texto);
});

test("orientação de roubo/furto: 190, Delegacia Online e o aviso de que o mapa não substitui o boletim", () => {
  assert.equal(TELEFONE_EMERGENCIA, "190");
  assert.equal(LINK_DELEGACIA_ONLINE, "https://delegaciaonline.pcivil.rj.gov.br/");
  assert.match(ORIENTACAO_ROUBO.emergencia, /190/);
  assert.match(ORIENTACAO_ROUBO.registro, /Polícia Civil/);
  assert.match(ORIENTACAO_ROUBO.aviso, /não substitui o boletim de ocorrência/);
});

test("roubo_furto é um tipo de relato válido (servidor e aparelho), marcado para abrir a orientação antes", async () => {
  assert.ok(IDS_DE_RELATO.includes("roubo_furto"));
  assert.equal(TIPOS_DE_RELATO.find((t) => t.id === "roubo_furto").orientacao, true);
  assert.deepEqual(contarRelatos([{ tipo: "roubo_furto", em: T - 1000 }], T), { total: 1, porTipo: { roubo_furto: 1 } });
  const linhas = [];
  const RELATOS = {
    prepare: (sql) => ({
      bind: (...a) => ({
        run: async () => {
          if (sql.startsWith("INSERT")) linhas.push({ linha: a[0], tipo: a[1], criado_em: a[2] });
        },
        all: async () => ({ results: [{ tipo: "roubo_furto", n: linhas.filter((l) => l.tipo === "roubo_furto").length }] }),
        first: async () => (sql.includes("COUNT") ? { n: 0 } : null),
      }),
    }),
  };
  const req = new Request("https://x.test/api/relatos-linha", { method: "POST", headers: { Origin: "https://x.test" }, body: JSON.stringify({ linha: "474", tipo: "roubo_furto" }) });
  assert.equal((await gravarRelato({ request: req, env: { RELATOS }, agoraMs: T })).status, 200);
  const r = await (await lerRelatos({ request: new Request("https://x.test/api/relatos-linha?linha=474"), env: { RELATOS }, agoraMs: T })).json();
  assert.deepEqual(r.porTipo, { roubo_furto: 1 });
});

test("telas: chip Roubo/furto no relato, Denuncie aqui! nos cartões da linha e do ponto, sem número digitado no código", () => {
  const relato = ler("../src/components/ilhas/RelatoLinha.jsx");
  assert.match(relato, /mvl-relato__chip--roubo/);
  assert.match(relato, /OrientacaoRoubo/);
  assert.match(relato, /t\.orientacao && !votados\.has\(t\.id\) \? onRoubo\(\)/, "na grade completa, roubo/furto abre a orientação em vez de enviar direto");
  assert.match(relato, /\(roubo \|\| votados\.has\('roubo_furto'\)\) && \(/, "com o aviso dado, o 190 e a Delegacia Online continuam à mão");
  assert.match(ler("../src/components/ilhas/DenuncieAqui.jsx"), /Desfazer meu aviso/);
  assert.doesNotMatch(ler("../src/components/ilhas/CartaoLinha.jsx"), /Cobrar melhoria/, "o canal único é o Denuncie aqui!");
  // Polimento da Rodada C: o "Denuncie aqui!" é o rodapé do bloco de Participação (RelatoLinha), que recebe linha, nome e ponto.
  assert.match(ler("../src/components/ilhas/CartaoLinha.jsx"), /<RelatoLinha linha=\{linha\} rotuloLinha=\{rotulo\} nomeLinha=\{nomeLinha\} ponto=\{pontoSelecionado\?\.nome/);
  assert.match(relato, /<DenuncieAqui linha=\{linha\} nomeLinha=\{nomeLinha\} ponto=\{ponto\} aberto=\{denuncia\}/);
  assert.match(relato, /Outro assunto: Denuncie aqui!/, "a grade do \"Outro\" também leva ao Denuncie aqui!");
  assert.match(ler("../src/components/ilhas/PertoDeMim.jsx"), /<DenuncieAqui ponto=\{pontoSel\.nome\} comRoubo \/>/);
  const comp = ler("../src/components/ilhas/DenuncieAqui.jsx");
  assert.match(comp, /Denuncie aqui!/);
  assert.match(comp, /Enviar denúncia no WhatsApp/);
  assert.match(comp, /O canal direto da equipe de Mobilização entra em breve/);
  assert.match(comp, /Seu nome <small>\(opcional\)/);
  assert.match(comp, /Seu bairro <small>\(opcional\)/);
  assert.match(comp, /O site não guarda nada do que você escreve aqui/);
  assert.doesNotMatch(comp, /localStorage|sessionStorage|fetch\(/, "os campos não são guardados nem enviados pelo site");
  for (const arq of ["../src/components/ilhas/DenuncieAqui.jsx", "../src/lib/mapa-denuncia.js"]) {
    assert.doesNotMatch(ler(arq), /wa\.me\/\d/, `${arq}: número de WhatsApp digitado no código`);
  }
});

test("contraste AA do botão e do atalho, nos dois temas", async () => {
  const { contraste } = await import("../src/lib/mapa-pilula.js");
  assert.ok(contraste("#0e2c4f", "#ffda00") >= 4.5, "texto marinho no amarelo");
  assert.ok(contraste("#ffffff", "#b42318") >= 4.5, "Ligar 190");
  assert.ok(contraste("#b42318", "#ffffff") >= 4.5, "roubo/furto no claro");
  assert.ok(contraste("#ffa89d", "#0e1d33") >= 4.5, "roubo/furto no escuro (painel do mapa)");
  assert.ok(contraste("#ffa89d", "#432121") >= 4.5, "título da orientação no fundo de alerta escuro");
  const css = ler("../src/styles/mapa-denuncia.css");
  assert.match(css, /\.mvd-botao \{[^}]*background: #ffda00;[^}]*\}/s);
  // A única animação é a entrada curta da gaveta (polimento da Rodada C), desligada com "reduzir movimento".
  assert.equal((css.match(/@keyframes/g) ?? []).length, 1);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.mvd-gaveta\[open\] \{ animation: none; \}/);
});

test("variáveis documentadas no OPERACAO e repassadas pelo fluxo de publicação", () => {
  const op = ler("../../docs/OPERACAO.md");
  assert.match(op, /PUBLIC_WHATSAPP_MOBILIZACAO/);
  const pub = ler("../../.github/workflows/publicar.yml");
  assert.match(pub, /PUBLIC_WHATSAPP_MOBILIZACAO: \$\{\{ vars\.PUBLIC_WHATSAPP_MOBILIZACAO \}\}/);
});

// Rodada C, commit C1 (19/12/2026): "Denuncie aqui!" (WhatsApp da Mobilização por variável pública, 1746 sempre) e atalho de
// roubo/furto no fluxo de relatos. Rodar: npm --prefix site run testar
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  LINK_1746,
  LINK_DELEGACIA_ONLINE,
  ORIENTACAO_ROUBO,
  TELEFONE_EMERGENCIA,
  WHATSAPP_MOBILIZACAO,
  canaisDeDenuncia,
  dataHoraRio,
  normalizarWhatsApp,
  textoDenuncia,
} from "../src/lib/mapa-denuncia.js";
import { IDS_DE_RELATO, TIPOS_DE_RELATO, contarRelatos } from "../src/lib/mapa-relatos.js";
import { gravarRelato, lerRelatos } from "../../functions/_lib/relatos.js";

const ler = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const T = Date.parse("2026-12-19T14:05:00-03:00");

test("WhatsApp: só dígitos, ganha o 55 com DDD + número; tamanho fora do padrão vira vazio (sem link quebrado)", () => {
  assert.equal(normalizarWhatsApp("(21) 99999-0000"), "5521999990000");
  assert.equal(normalizarWhatsApp("+55 21 3333-0000"), "552133330000");
  assert.equal(normalizarWhatsApp(""), "");
  assert.equal(normalizarWhatsApp(undefined), "");
  assert.equal(normalizarWhatsApp("1746"), "", "número curto não é WhatsApp");
  assert.equal(WHATSAPP_MOBILIZACAO, "", "nos testes não há variável do build: o canal fica desligado");
});

test("texto pronto leva linha, ponto (quando há) e data/hora do Rio; nada sobre a pessoa", () => {
  assert.equal(dataHoraRio(T), "19/12/2026 às 14:05");
  const t = textoDenuncia({ linha: "474", nomeLinha: "Jacaré ↔ Copacabana", ponto: "Rua X, 10", agoraMs: T });
  assert.match(t, /Linha: 474 \(Jacaré ↔ Copacabana\)/);
  assert.match(t, /Ponto: Rua X, 10/);
  assert.match(t, /Quando: 19\/12\/2026 às 14:05/);
  assert.match(t, /O que aconteceu: $/);
  const semPonto = textoDenuncia({ linha: "474", agoraMs: T });
  assert.doesNotMatch(semPonto, /Ponto:/);
  assert.match(textoDenuncia({ ponto: "Terminal", agoraMs: T }), /Linha: \(diga qual era\)/, "cartão do ponto pede a linha");
});

test("sem PUBLIC_WHATSAPP_MOBILIZACAO: encaminha ao 1746 e avisa que o canal entra em breve", () => {
  const c = canaisDeDenuncia({ texto: "x", numeroMobilizacao: "", numero1746: "" });
  assert.equal(c.mobilizacao, null);
  assert.equal(c.emBreve, true);
  assert.deepEqual(c.alternativas.map((a) => a.href), [LINK_1746, "tel:1746"]);
  for (const a of c.alternativas) assert.doesNotMatch(a.href, /wa\.me\/\?|undefined|null/);
});

test("com o número: abre o WhatsApp da Mobilização já preenchido, e o 1746 continua como alternativa", () => {
  const texto = textoDenuncia({ linha: "232", ponto: "Praça", agoraMs: T });
  const c = canaisDeDenuncia({ texto, numeroMobilizacao: "5521999990000", numero1746: "" });
  assert.equal(c.emBreve, false);
  assert.ok(c.mobilizacao.href.startsWith("https://wa.me/5521999990000?text="));
  assert.equal(decodeURIComponent(c.mobilizacao.href.split("text=")[1]), texto);
  assert.ok(c.alternativas.some((a) => a.href === LINK_1746));
  const com1746 = canaisDeDenuncia({ texto, numeroMobilizacao: "", numero1746: "552100000000" });
  assert.ok(com1746.alternativas.some((a) => a.id === "zap1746" && a.href.startsWith("https://wa.me/552100000000?text=")));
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
  assert.match(relato, /t\.orientacao \? onRoubo\(\)/, "na grade completa, roubo/furto abre a orientação em vez de enviar direto");
  // Polimento da Rodada C: o "Denuncie aqui!" é o rodapé do bloco de Participação (RelatoLinha), que recebe linha, nome e ponto.
  assert.match(ler("../src/components/ilhas/CartaoLinha.jsx"), /<RelatoLinha linha=\{linha\} rotuloLinha=\{rotulo\} nomeLinha=\{nomeLinha\} ponto=\{pontoSelecionado\?\.nome/);
  assert.match(relato, /<DenuncieAqui linha=\{linha\} nomeLinha=\{nomeLinha\} ponto=\{ponto\} aberto=\{denuncia\}/);
  assert.match(relato, /Outro assunto: Denuncie aqui!/, "a grade do \"Outro\" também leva ao Denuncie aqui!");
  assert.match(ler("../src/components/ilhas/PertoDeMim.jsx"), /<DenuncieAqui ponto=\{pontoSel\.nome\} comRoubo \/>/);
  const comp = ler("../src/components/ilhas/DenuncieAqui.jsx");
  assert.match(comp, /Denuncie aqui!/);
  assert.match(comp, /O canal direto da equipe de Mobilização entra em breve/);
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
  assert.match(op, /PUBLIC_WHATSAPP_1746/);
  const pub = ler("../../.github/workflows/publicar.yml");
  assert.match(pub, /PUBLIC_WHATSAPP_MOBILIZACAO: \$\{\{ vars\.PUBLIC_WHATSAPP_MOBILIZACAO \}\}/);
});

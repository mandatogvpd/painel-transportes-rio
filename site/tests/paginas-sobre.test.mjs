// Páginas "Sobre" (revisão de 22/12/2026): os textos precisam acompanhar o que o código faz e o que o gabinete decidiu.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { EMAIL_OFICIAL } from "../src/lib/identidade.js";
import { TELEFONE_EMERGENCIA } from "../src/lib/mapa-denuncia.js";

const ler = (c) => readFileSync(new URL(`../${c}`, import.meta.url), "utf-8").replace(/\r\n/g, "\n");
const pagina = (n) => ler(`src/pages/${n}.astro`).replace(/\s+/g, " ");

test("como-calculamos: sem rascunho nem proposta, com pós-pico, estimativas e ressalva do comboio", () => {
  const t = pagina("como-calculamos");
  assert.doesNotMatch(t, /rascunho|\(proposta\)|uma proposta|precisam de aprovação|Nada é estimado/i);
  for (const r of [/posPico/, /a X min daqui/, /ônibus previstos/, /indício de comboio/, /ônibus extras/]) assert.match(t, r);
});

test("sobre-os-dados: sem jargão interno, com o Sistema RIO no relatório do IQT", () => {
  const t = pagina("sobre-os-dados");
  assert.doesNotMatch(t, /deste painel vêm|histórico público do repositório/);
  assert.match(t, /histórico de versões do projeto/);
  assert.match(t, /linhas do Sistema RIO, agrupadas sob o Consórcio Santa Cruz/);
  assert.match(t, /IDT, ainda não teve resultados publicados/);
  assert.doesNotMatch(ler("../pipeline/src/painel/fontes.py"), /\(landing\)/);
});

test("fonte do IQT: página oficial da SMTR, sem link para o repositório (que vai ser fechado)", () => {
  for (const n of ["sobre-os-dados", "consorcios", "qualidade"]) {
    const t = pagina(n);
    assert.doesNotMatch(t, /github\.com/, n);
    assert.match(t, /https:\/\/transportes\.prefeitura\.rio\/indicequalidadesppo\//, n);
  }
});

test("privacidade e termos: uma página só, privacidade primeiro, índice no topo e /termos/ redirecionando", () => {
  const t = pagina("privacidade");
  assert.match(t, /titulo="Privacidade e Termos de Uso"/);
  assert.match(t, /Atualizado em 23\/12\/2026 · \{GABINETE\} · LGPD \(Lei 13\.709\/2018\)/);
  assert.match(t, /mostrarResumo=\{false\}/, "sem subtítulo embaixo do título");
  assert.equal(EMAIL_OFICIAL, "falecomigo@pedroduarte.rio");
  assert.equal(t.split("mailto:${EMAIL_OFICIAL}").length - 1, 2, "e-mail oficial na Privacidade e nos Termos");
  assert.doesNotMatch(t, /canais oficiais divulgados|Plataforma|funcionar erros/);
  assert.ok(t.indexOf('id="privacidade"') > 0 && t.indexOf('id="privacidade"') < t.indexOf('id="termos"'));
  assert.match(t, /href="#privacidade">Privacidade<.*href="#termos">Termos de Uso</);
  assert.ok(!existsSync(new URL("../src/pages/termos.astro", import.meta.url)));
  const r = ler("public/_redirects");
  assert.match(r, /^\/termos {2}\/privacidade\/#termos {2}301$/m);
  assert.match(r, /^\/termos\/ {2}\/privacidade\/#termos {2}301$/m);
  for (const c of ["src/components/landing/Rodape.astro", "src/layouts/Base.astro"]) assert.match(ler(c), /<a href="\/privacidade\/">Privacidade e Termos<\/a>/, c);
});

test("privacidade: diz o que o Gabinete recebe, o que fica no aparelho e os direitos, sem jargão técnico", () => {
  const t = pagina("privacidade").split("---").slice(2).join("---");
  assert.doesNotMatch(t, /localStorage|\/api\/|Photon|Nominatim|OSRM|service worker|meus-gastos:|painel-mapa|hash|1746|entra em breve|não estiver ativo/i);
  for (const r of [/consentimento/, /art\. 7º, I/, /Denuncie aqui!/, /seu nome e seu bairro/, /tocar em enviar no WhatsApp/, /só se você autorizar na conversa/, /atualizações e convites de eventos do mandato/, /Meus gastos/, /Favoritos/, /sem internet/, /Tô no ponto!/, /cerca de 11 metros/, /só o texto digitado/, /um voto por hora/, /contagem diária/, /Delegacia Online/, /não grava cookies/, /Cloudflare/, /OpenFreeMap/, /exclusão/, /menor/]) assert.match(t, r);
  assert.ok(t.includes(TELEFONE_EMERGENCIA));
});

test("termos: licenças decididas, estimativas, tarifas, relatos, 190 e foro", () => {
  const t = pagina("privacidade").split('id="termos"')[1];
  assert.doesNotMatch(t, /sem previsão de chegada|referências de reportagens|1746/);
  for (const r of [/>MIT</, /CC BY 4\.0/, /logo do Diário do Rio, que pertence ao jornal/, /a X min daqui/, /IQT/, /fontes públicas e atos oficiais vigentes à época do cadastro/, /não são verificados pelo Gabinete/, /não substitui a ligação para o 190 nem o boletim de ocorrência/, /foro da Comarca da Capital/]) assert.match(t, r);
});

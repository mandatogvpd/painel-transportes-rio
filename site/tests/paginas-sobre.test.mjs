// Páginas "Sobre" (revisão de 22/12/2026): os textos precisam acompanhar o que o código faz e o que o gabinete decidiu.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CHAVES } from "../src/lib/mapa-gastos-armazem.js";
import { LINK_DELEGACIA_ONLINE, TELEFONE_EMERGENCIA } from "../src/lib/mapa-denuncia.js";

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

test("privacidade: cita todas as chaves do Meus gastos em uso e os recursos que tratam dados", () => {
  const t = pagina("privacidade");
  for (const chave of Object.values(CHAVES)) assert.ok(t.includes(chave), chave);
  assert.doesNotMatch(t, /meus-gastos:rotina|O que tá rolando|1746|Feed de Denúncias/);
  for (const r of [/painel-mapa-pontos-favoritos/, /service worker/, /nunca guarda/, /Tô no ponto!/, /busca principal/, /Como tá a linha\?/, /um voto por hora/, /contagem diária anônima/, /Denuncie aqui!/, /Delegacia Online/]) assert.match(t, r);
  assert.ok(t.includes(TELEFONE_EMERGENCIA) && LINK_DELEGACIA_ONLINE);
});

test("termos: licenças decididas, estimativas, relatos e 190", () => {
  const t = pagina("termos");
  assert.doesNotMatch(t, /sem previsão de chegada|referências de reportagens|1746/);
  for (const r of [/>MIT</, /CC BY 4\.0/, /logo do Diário do Rio pertence ao jornal/, /a X min daqui/, /fontes públicas e atos oficiais vigentes à época do cadastro/, /não são verificados pelo Gabinete/, /não substitui a ligação para o 190 nem o boletim de ocorrência/]) assert.match(t, r);
});

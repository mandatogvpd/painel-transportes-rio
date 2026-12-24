// Lacres da fiscalização (24/12/2026): registro não é ônibus, e registro sem baixa não prova que o ônibus siga lacrado.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const ler = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const pagina = ler("../src/pages/fiscalizacao.astro");
const frota = ler("../src/pages/frota.astro");

test("fiscalização: o número principal é o de ônibus diferentes, com os registros ao lado", () => {
  assert.match(pagina, /valor: inteiro\(lacres\.onibus_sem_baixa\), rotulo: `ônibus com lacre sem baixa no registro \(\$\{inteiro\(lacres\.registros_sem_baixa\)\} registros\)`/);
  assert.match(pagina, /titulo="Ônibus lacrados por mês"/);
  assert.match(pagina, /titulo="Lacres sem baixa, por consórcio"/);
  assert.equal(pagina.match(/colunas: \["(?:Mês|Consórcio)", "Ônibus diferentes", "Registros de lacre"\]/g).length, 2);
});

test("gráfico por consórcio: uma série só, porque o número ao lado da barra soma as séries", () => {
  const grafico = pagina.slice(pagina.indexOf('titulo="Lacres sem baixa, por consórcio"'));
  assert.equal(grafico.match(/\{ nome: "/g).length, 1);
});

test("nenhuma tela chama registro de lacração nem afirma que o ônibus segue lacrado", () => {
  for (const [nome, t] of [["fiscalizacao", pagina], ["frota", frota]]) {
    assert.doesNotMatch(t, /lacraç(ão|ões)/i, nome);
    assert.doesNotMatch(t, /ainda lacrado/i, nome);
    assert.match(t.replace(/\s+/g, " "), /isso não prova que o ônibus siga lacrado/, nome);
  }
});

const dado = (nome) => new URL(`../public/dados/fiscalizacao/${nome}.json`, import.meta.url);
const semDados = !existsSync(dado("lacres_resumo"));
test("dados do build: registros somam o total; ônibus nunca passam dos registros", { skip: semDados && "sem dados no build" }, () => {
  const resumo = JSON.parse(readFileSync(dado("lacres_resumo"), "utf8"));
  assert.ok(resumo.onibus_sem_baixa <= resumo.registros_sem_baixa && resumo.onibus <= resumo.registros);
  for (const nome of ["lacres_mes", "lacres_consorcio"]) {
    const { colunas, linhas } = JSON.parse(readFileSync(dado(nome), "utf8"));
    const soma = (c) => linhas.reduce((s, l) => s + l[colunas.indexOf(c)], 0);
    assert.equal(soma("registros"), resumo.registros, nome);
    assert.equal(soma("registros_sem_baixa"), resumo.registros_sem_baixa, nome);
    assert.ok(soma("onibus_sem_baixa") >= resumo.onibus_sem_baixa, nome);
  }
});

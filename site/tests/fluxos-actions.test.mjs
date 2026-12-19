// Fluxo "Verificar" (.github/workflows/verificar.yml): o job em Windows (conta em dobro nos minutos do GitHub) só roda
// quando o coletor do IQT muda ou na execução manual, e é pulado por "if" (check "Skipped", aceito como aprovado),
// nunca por filtro de caminhos no "on:" (check pendente para sempre). Ver docs/OPERACAO.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const fluxo = fs.readFileSync(path.resolve("../.github/workflows/verificar.yml"), "utf8").replace(/\r\n/g, "\n");
const vigiados = new RegExp(fluxo.match(/^ *VIGIADOS='(.*)'$/m)[1]);

test("o job em Windows depende da decisão do robô e roda na dúvida", () => {
  const job = fluxo.slice(fluxo.indexOf("  coletor-windows:"), fluxo.indexOf("  site:"));
  assert.match(job, /needs: robo/);
  assert.match(job, /if: \$\{\{ !cancelled\(\) && needs\.robo\.outputs\.coletor != 'false' \}\}/);
  assert.match(fluxo, /coletor: \$\{\{ steps\.coletor\.outputs\.rodar \}\}/);
  assert.match(fluxo, /workflow_dispatch:/);
  // O passo começa em RODAR=true: execução manual, branch nova ou commit anterior sumido rodam o teste.
  assert.match(fluxo, /RODAR=true\n/);
});

test("sem filtro de caminhos que deixaria o check pendente", () => {
  const on = fluxo.slice(fluxo.indexOf("\non:"), fluxo.indexOf("\npermissions:"));
  assert.doesNotMatch(on, /^\s+paths:/m);
});

test("arquivos do coletor disparam o teste; o resto não", () => {
  for (const a of [
    "infra/coletor-iqt/coletar-iqt.ps1",
    "infra/coletor-iqt/instalar.ps1",
    "scripts/coletar-iqt.py",
    "pipeline/src/painel/iqt.py",
    "pipeline/tests/test_coletor_powershell.py",
    "pipeline/tests/test_coletar_iqt_py.py",
    "pipeline/tests/servidor_falso.py",
    "pipeline/uv.lock",
    ".github/workflows/verificar.yml",
  ]) {
    assert.ok(vigiados.test(a), a);
    assert.ok(fs.existsSync(path.resolve("..", a)), `${a} existe`);
  }
  for (const a of ["site/src/pages/index.astro", "pipeline/src/painel/iqt_extra.py", "scripts/coletar-iqt.pyc", "docs/OPERACAO.md"]) {
    assert.ok(!vigiados.test(a), a);
  }
});

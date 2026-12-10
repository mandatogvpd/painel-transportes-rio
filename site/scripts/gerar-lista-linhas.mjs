// Gera public/dados/mapa/lista-linhas.json: uma lista leve de todas as linhas com traçado (tela "Todas as linhas", selos de
// ar-condicionado e "melhor opção agora"). Cruza os arquivos de linha do mapa (nome), o BRT (brt.json), o VLT (trilhos.json) e a
// qualidade da landing (linhas.json: % de viagens com ar e nota IQT). Só lê arquivos já gerados; roda no build (construir-site.sh).
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nomePadraoDoVlt } from '../src/lib/mapa-pilula.js';
import { tipoDaLinha } from '../src/lib/mapa-lista-linhas.js';
import { LINHAS_VLT, trajetoDoVlt } from '../src/lib/mapa-vlt.js';
import { numeroDaLinhaVlt } from '../src/lib/mapa-pilula.js';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'dados');
const ler = (c) => (existsSync(c) ? JSON.parse(readFileSync(c, 'utf8')) : null);

const brt = new Set((ler(join(raiz, 'vivo', 'brt.json'))?.linhas ?? []).map((l) => l.codigo));
const qualidade = ler(join(raiz, 'landing', 'linhas.json'))?.linhas ?? {};
const pasta = join(raiz, 'vivo', 'linhas');
const lista = [];
for (const arq of existsSync(pasta) ? readdirSync(pasta) : []) {
  if (!arq.endsWith('.json')) continue;
  const d = JSON.parse(readFileSync(join(pasta, arq), 'utf8'));
  const q = qualidade[d.codigo];
  lista.push([d.codigo, d.nome ?? '', tipoDaLinha(d.codigo, brt.has(d.codigo)), q?.ar?.pct_com_ar != null ? Math.round(q.ar.pct_com_ar * 1000) / 1000 : null, q?.nota?.nota ?? null]);
}
// VLT: as linhas vêm do traçado oficial (trilhos.json), sem arquivo de linha.
const vistos = new Set();
for (const f of ler(join(raiz, 'vivo', 'trilhos.json'))?.linhas?.features ?? []) {
  if (f.properties.modo !== 'vlt') continue;
  const nome = nomePadraoDoVlt(f.properties.nome);
  if (vistos.has(nome)) continue;
  vistos.add(nome);
  lista.push([nome, trajetoDoVlt(numeroDaLinhaVlt(nome)).replace(' ↔ ', ' - ') || 'VLT Carioca', 'vlt', null, null]);
}
// As 4 linhas do VLT Carioca informadas pelo gabinete (a 4 não tem traçado próprio na base oficial, mas existe na operação).
for (const l of Object.values(LINHAS_VLT)) {
  const nome = `VLT Linha ${l.numero}`;
  if (!vistos.has(nome)) lista.push([nome, trajetoDoVlt(l.numero).replace(' ↔ ', ' - '), 'vlt', null, null]);
}
mkdirSync(join(raiz, 'mapa'), { recursive: true });
writeFileSync(join(raiz, 'mapa', 'lista-linhas.json'), JSON.stringify({ colunas: ['codigo', 'nome', 'tipo', 'ar', 'nota'], linhas: lista }));
console.log(`lista-linhas.json: ${lista.length} linhas`);

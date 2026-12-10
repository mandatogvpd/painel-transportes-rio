// Textos e agrupamentos das telas Bairros e BRT do Menu do mapa. Peças puras (sem DOM), testadas em tests/mapa-menu-telas.test.mjs.

/** Minutos desde a meia-noite -> "3h20" (passou de 24h = madrugada seguinte: 1453 -> "0h13"). */
export function horaCurta(minutos) {
  const m = ((Math.round(minutos) % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return mm ? `${h}h${String(mm).padStart(2, '0')}` : `${h}h`;
}

/** { u: [ini, fim], ... } -> "dia útil das 3h20 às 0h13" (ou "" sem horário no GTFS). */
export function horarioDoDia(horario) {
  const u = horario?.u;
  if (!u || u.length < 2) return '';
  return `dia útil das ${horaCurta(u[0])} às ${horaCurta(u[1])}`;
}

/** "Santa Cruz - Terminal Alvorada" -> "Santa Cruz ↔ Terminal Alvorada" (só o primeiro " - ", que separa as pontas). */
export function trajetoComSeta(nome) {
  return String(nome ?? '').replace(/\s+-\s+/, ' ↔ ');
}

const sem = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Bairros agrupados por região, regiões e bairros em ordem alfabética; `filtro` busca no nome (sem acento). */
export function agruparBairros(bairros, filtro = '') {
  const f = sem(filtro).trim();
  const grupos = new Map();
  for (const b of bairros ?? []) {
    if (f && !sem(b.nome).includes(f)) continue;
    const regiao = b.regiao || 'Outros';
    if (!grupos.has(regiao)) grupos.set(regiao, []);
    grupos.get(regiao).push(b);
  }
  return [...grupos.entries()]
    .sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'))
    .map(([regiao, itens]) => ({ regiao, itens: itens.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')) }));
}

export const textoLinhas = (n) => (n === 1 ? '1 linha' : `${n} linhas`);

// Variantes de linha: SV774, SN639 ou SP864 são a linha 774, 639 ou 864 com outro trajeto ou horário, e
// no Jaé as linhas do Sistema RIO levam um "R" no fim (809R). Nos rankings de quantidade (embarques e
// multas) elas entram somadas na linha principal, a mesma regra da Nota Técnica. Notas e porcentagens
// não se somam: nesses rankings cada variante conta sozinha.

/** "SV774" → "774"; "809R" → "809"; o que não é variante volta igual ("LECD150", "C3101"). */
export function linhaPrincipal(codigo) {
  const c = String(codigo ?? "");
  return /^S[A-Z]*(\d+)R?$/.exec(c)?.[1] ?? /^(\d+)R$/.exec(c)?.[1] ?? c;
}

/**
 * Soma os `campos` das variantes na linha principal e ordena pelo primeiro campo, do maior para o menor.
 * Só junta linhas do mesmo modo. `variantes` traz os códigos somados, além do principal.
 * @template T
 * @param {T[]} linhas  cada uma com `servico` (e, se houver, `modo` e `descricao`)
 * @param {string[]} campos
 * @returns {(T & { variantes: string[] })[]}
 */
export function somarVariantes(linhas, campos) {
  const grupos = new Map();
  for (const l of linhas) {
    const base = linhaPrincipal(l.servico);
    const chave = `${l.modo ?? ""}|${base}`;
    if (!grupos.has(chave)) grupos.set(chave, { base, partes: [] });
    grupos.get(chave).partes.push(l);
  }
  return [...grupos.values()]
    .map(({ base, partes }) => {
      // Nome e descrição: os da linha principal; se ela não aparece, os da variante maior.
      const dona = partes.find((p) => p.servico === base) ?? [...partes].sort((a, b) => (b[campos[0]] ?? 0) - (a[campos[0]] ?? 0))[0];
      const somas = Object.fromEntries(campos.map((c) => [c, partes.reduce((s, p) => s + (p[c] ?? 0), 0)]));
      return { ...dona, ...somas, servico: base, variantes: partes.map((p) => p.servico).filter((s) => s !== base).sort() };
    })
    .sort((a, b) => b[campos[0]] - a[campos[0]]);
}

/** "864 + SP864"; com mais de uma variante, "685 + 3 variantes". */
export function nomeComVariantes(l) {
  const v = l.variantes ?? [];
  return v.length === 0 ? l.servico : v.length === 1 ? `${l.servico} + ${v[0]}` : `${l.servico} + ${v.length} variantes`;
}

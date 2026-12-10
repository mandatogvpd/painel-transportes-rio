// Carrega (uma vez só) a lista leve de linhas do build (public/dados/mapa/lista-linhas.json): nome, tipo, % com ar e nota IQT.
let promessa = null;

/** -> Promise<{ lista: [[codigo, nome, tipo, ar, nota]], porCodigo: Map }> (vazio se o arquivo não existir). */
export function carregarListaDeLinhas() {
  promessa ??= fetch('/dados/mapa/lista-linhas.json')
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      const lista = d?.linhas ?? [];
      return { lista, porCodigo: new Map(lista.map((l) => [l[0], { nome: l[1], tipo: l[2], ar: l[3], nota: l[4] }])) };
    })
    .catch(() => ({ lista: [], porCodigo: new Map() }));
  return promessa;
}

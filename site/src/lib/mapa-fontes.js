// Fluidez do mapa ao vivo, Etapa 2 (plano de 17/12/2026): cada fonte do mapa só recebe `setData` quando o dado dela mudou.
//
// Antes, todo retrato novo (a cada 12 s) regravava ~12 fontes, inclusive as que não mudam (trilhos, traçado, pontos, bairro).
// O gravador lembra, por fonte, as dependências da última gravação (comparadas uma a uma, por identidade). A lembrança é
// presa ao OBJETO da fonte: na troca de tema o estilo é refeito, as fontes nascem de novo e tudo é regravado uma vez.

const mesmas = (a, b) => a.length === b.length && a.every((x, i) => Object.is(x, b[i]));

export function criarGravadorDeFontes() {
  let ultimas = new WeakMap();
  /** true se `deps` mudou desde a última vez para a fonte `id` (e guarda as novas). Sem a fonte no mapa, false. */
  const mudou = (map, id, deps) => {
    const fonte = map.getSource(id);
    if (!fonte) return false;
    const antes = ultimas.get(fonte);
    if (antes && mesmas(antes, deps)) return false;
    ultimas.set(fonte, deps);
    return true;
  };
  return {
    mudou,
    /** Chama `setData(montar())` só se `deps` mudou. Devolve true se gravou. */
    gravar(map, id, deps, montar) {
      if (!mudou(map, id, deps)) return false;
      map.getSource(id).setData(montar());
      return true;
    },
    /** Esquece tudo (a próxima chamada de cada fonte grava). */
    esquecer() {
      ultimas = new WeakMap();
    },
  };
}

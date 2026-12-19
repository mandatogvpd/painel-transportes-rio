// Estimativa de lotação (Etapa 4, Rodada C, 19/12/2026): gancho pronto e DESLIGADO. Só aparece com PUBLIC_EXIBIR_LOTACAO=1 no
// build, depois que a equipe validar o método nas linhas do estudo (docs/ESTUDO-LOTACAO.md). Peças puras (tests/mapa-lotacao.test.mjs).
// Duas partes, sempre com o rótulo "estimativa experimental":
// - típica: índice por hora dos dias úteis = embarques do Jaé ÷ viagens ÷ capacidade média dos ônibus (arquivo futuro
//   /dados/mapa/lotacao.json, gerado pelo robô só depois da validação; até lá não existe e o bloco não mostra nada);
// - ao vivo: soma dos relatos "Lotado" da última hora (os mesmos do "Como tá a linha?"), sem guardar quem avisou.
// Nada de dado individual de cartão.

export const ROTULO_LOTACAO = "estimativa experimental";
export const LIMITES_LOTACAO = { media: 0.5, alta: 1.0 }; // provisórios (pipeline/src/painel/lotacao.py)

/** Liga só com "1" (ou "true"); vazio, "0" ou qualquer outro valor = desligado. */
export function lotacaoLigada(valor) {
  return ["1", "true"].includes(String(valor ?? "").trim().toLowerCase());
}

const env = (() => {
  try {
    return import.meta.env ?? {};
  } catch {
    return {};
  }
})();
export const EXIBIR_LOTACAO = lotacaoLigada(env.PUBLIC_EXIBIR_LOTACAO);

export function nivelDaLotacao(indice) {
  if (typeof indice !== "number" || !Number.isFinite(indice)) return null;
  if (indice < LIMITES_LOTACAO.media) return "Baixa";
  return indice <= LIMITES_LOTACAO.alta ? "Média" : "Alta";
}

/** Relatos "Lotado" da última hora (porTipo vem de buscarRelatos). */
export const lotadosNaUltimaHora = (relatos) => relatos?.porTipo?.lotado ?? 0;

/** "Costuma ir cheio às 7h" a partir de { horas: { "7": 1.2, ... } } da linha; null sem dado. */
export function lotacaoTipica(linhaLotacao, hora) {
  const indice = linhaLotacao?.horas?.[String(hora)];
  const nivel = nivelDaLotacao(indice);
  return nivel ? { hora, indice, nivel } : null;
}

export function textoLotacao({ tipica, lotados }) {
  const partes = [];
  if (tipica) partes.push(`Costuma ir com lotação ${tipica.nivel.toLowerCase()} às ${tipica.hora}h nos dias úteis`);
  if (lotados) partes.push(`${lotados} ${lotados === 1 ? "relato" : "relatos"} de "Lotado" na última hora`);
  return partes.length ? `${partes.join(" · ")} (${ROTULO_LOTACAO})` : "";
}

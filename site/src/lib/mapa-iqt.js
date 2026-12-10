// Faixas de cor da nota (IQT) da Prefeitura. A cor nunca vai sozinha: sempre acompanha o texto do nível.
// ≥ 0,80 verde · 0,60 a 0,79 amarelo · 0,40 a 0,59 laranja · abaixo de 0,40 vermelho.
export function nivelDoIqt(nota) {
  if (typeof nota !== "number" || !Number.isFinite(nota)) return null;
  if (nota >= 0.8) return { nivel: "otimo", texto: "Boa" };
  if (nota >= 0.6) return { nivel: "medio", texto: "Regular" };
  if (nota >= 0.4) return { nivel: "baixo", texto: "Baixa" };
  return { nivel: "ruim", texto: "Muito baixa" };
}

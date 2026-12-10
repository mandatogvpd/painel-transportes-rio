// Faixas de cor da nota (IQT) da Prefeitura. A cor nunca vai sozinha: sempre acompanha o texto do nível.
// ≥ 0,80 verde · 0,61 a 0,79 amarelo/âmbar · ≤ 0,60 vermelho (vermelho-alaranjado de 0,50 a 0,60, vermelho
// de 0,45 a 0,49 e vermelho intenso abaixo de 0,45). Nada de amarelo para nota ≤ 0,60.
export function nivelDoIqt(nota) {
  if (typeof nota !== "number" || !Number.isFinite(nota)) return null;
  const n = Math.round(nota * 100) / 100; // a nota é mostrada com 2 casas: a faixa segue o que se lê
  if (n >= 0.8) return { nivel: "otimo", texto: "Boa" };
  if (n >= 0.61) return { nivel: "medio", texto: "Regular" };
  if (n >= 0.5) return { nivel: "baixo", texto: "Baixa" };
  if (n >= 0.45) return { nivel: "ruim", texto: "Muito baixa" };
  return { nivel: "critico", texto: "Crítica" };
}

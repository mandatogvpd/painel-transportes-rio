// Linhas que hoje são do Sistema RIO (operadores GTU e TUSE), pelo cadastro da SMTR que o robô lê todo dia.
// O relatório do IQT ainda as publica sob o Consórcio Santa Cruz, de onde saíram em 24 e 30/08/2026.
import { lerLanding } from "./landing";

/** Código da linha → operador de hoje ("809" → "GTU"). */
export function linhasDoSistemaRio(): Record<string, string> {
  const linhas = lerLanding().dados?.linhas ?? {};
  return Object.fromEntries(Object.entries(linhas).filter(([, l]) => l.sistema === "RIO").map(([codigo, l]) => [codigo, l.consorcio ?? "Sistema RIO"]));
}

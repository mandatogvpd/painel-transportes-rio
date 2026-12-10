// Memória das boas-vindas do mapa (primeira visita): só no aparelho (localStorage), nada vai para servidor.
import { armazemPadrao } from "./mapa-armazem.js";

export const CHAVE_BOAS_VINDAS = "mapa-boas-vindas";

/** true se a pessoa ainda não viu as boas-vindas neste aparelho. Sem armazenamento não dá para lembrar: não mostra. */
export function precisaDeBoasVindas(armazem = armazemPadrao()) {
  try {
    return armazem?.getItem(CHAVE_BOAS_VINDAS) !== "1";
  } catch {
    return false;
  }
}

export function marcarBoasVindasVistas(armazem = armazemPadrao()) {
  try {
    armazem?.setItem(CHAVE_BOAS_VINDAS, "1");
  } catch {
    /* vale só nesta visita */
  }
}

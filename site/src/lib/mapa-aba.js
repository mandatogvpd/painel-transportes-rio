// Volta à aba do mapa: quando vale buscar um retrato novo e quando avisar. Puro, para testar em Node.
//
// Regras (rodada de 14/12/2026): sair e voltar logo não faz nada (o ciclo normal segue, sem piscar aviso nem pedido
// novo); numa ausência longa o pedido é silencioso (a tela continua como está e, quando o retrato chega, os ônibus
// deslizam direto da leitura anterior real para a atual); o aviso "Atualizando..." só aparece se o sinal na tela
// já está atrasado de verdade ou se o pedido demora.

export const AUSENCIA_CURTA_MS = 15_000; // fora por menos que isso: nada a fazer
export const LEITURA_FRESCA_MS = 12_000; // a última leitura tem menos que isso: nada a fazer
export const SINAL_ATRASADO_MS = 60_000; // a leitura na tela tem mais que isso: avisa já
export const PEDIDO_LENTO_MS = 4_000; // o pedido silencioso passou disso sem resposta: avisa "Atualizando..."
export const PEDIDO_MUITO_LENTO_MS = 10_000; // e passou disso: avisa "demorando" com o botão

/**
 * `ausenteMs`: há quanto tempo a aba estava escondida (null = a aba não estava escondida: nada a fazer).
 * `idadeLeituraMs`: há quanto tempo o último retrato foi aplicado (Infinity = nenhum).
 */
export function decidirVoltaDaAba({ ausenteMs, idadeLeituraMs }) {
  if (ausenteMs == null || ausenteMs < AUSENCIA_CURTA_MS || idadeLeituraMs < LEITURA_FRESCA_MS) {
    return { buscar: false, avisarJa: false };
  }
  return { buscar: true, avisarJa: idadeLeituraMs > SINAL_ATRASADO_MS };
}

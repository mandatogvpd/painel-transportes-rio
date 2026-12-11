// Armazenamento do "Meus gastos": 100% em localStorage, neste aparelho. Nada é enviado a servidor algum.
// As funções recebem o `armazem` (padrão: localStorage) para poderem ser testadas sem navegador. Navegador sem
// localStorage, cota cheia ou JSON corrompido nunca quebram a tela: a leitura devolve o valor padrão e a gravação
// devolve false (a tela avisa que o que foi feito vale só enquanto a página estiver aberta).
import { limitarDias, normalizarCombos, normalizarLancamentos } from "./mapa-tarifas.js";

export const PREFIXO_CHAVES = "meus-gastos:";
export const CHAVES = {
  lancamentos: `${PREFIXO_CHAVES}lancamentos`, // { v: 1, itens: [{ id, valor, rotulo, em }] }
  combos: `${PREFIXO_CHAVES}combos`, // { v: 1, ida: { trechos: [{ id, modal }] }, volta: { trechos }, extras: [{ id, nome, trechos }] }
  dias: `${PREFIXO_CHAVES}dias`, // { v: 1, dias: 1 a 7 }
};
// Chave da versão anterior (rotina "Casa → Trabalho → Casa" com a marca "mais de 3 h"). Não é mais lida: é apagada ao abrir a tela.
export const CHAVE_ROTINA_ANTIGA = `${PREFIXO_CHAVES}rotina`;

import { armazemPadrao } from "./mapa-armazem.js"; // nunca lança: sem localStorage, usa a memória da página

function lerJson(chave, armazem) {
  try {
    const texto = (armazem ?? armazemPadrao())?.getItem(chave);
    return texto == null ? null : JSON.parse(texto);
  } catch {
    return null;
  }
}

function gravarJson(chave, valor, armazem) {
  try {
    const a = armazem ?? armazemPadrao();
    if (!a) return false;
    a.setItem(chave, JSON.stringify({ v: 1, ...valor }));
    return true;
  } catch {
    return false;
  }
}

export const lerLancamentos = (armazem) => normalizarLancamentos(lerJson(CHAVES.lancamentos, armazem));
export const gravarLancamentos = (lista, armazem) => gravarJson(CHAVES.lancamentos, { itens: lista }, armazem);

/** Os combos salvos (Ida, Volta e trajetos extras). Sem nada salvo ou com dado corrompido: combos vazios. */
export const lerCombos = (armazem) => normalizarCombos(lerJson(CHAVES.combos, armazem));
export const gravarCombos = (combos, armazem) => gravarJson(CHAVES.combos, { ida: combos.ida, volta: combos.volta, extras: combos.extras }, armazem);

export const lerDias = (armazem) => limitarDias(lerJson(CHAVES.dias, armazem)?.dias);
export const gravarDias = (dias, armazem) => gravarJson(CHAVES.dias, { dias: limitarDias(dias) }, armazem);

/** Apaga a rotina da versão anterior, que não é mais usada. Nunca lança erro. */
export function removerRotinaAntiga(armazem) {
  try {
    (armazem ?? armazemPadrao())?.removeItem?.(CHAVE_ROTINA_ANTIGA);
  } catch {
    /* sem armazenamento: nada a apagar */
  }
}

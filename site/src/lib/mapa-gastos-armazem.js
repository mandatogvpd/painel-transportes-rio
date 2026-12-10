// Armazenamento do "Meus gastos": 100% em localStorage, neste aparelho. Nada é enviado a servidor algum.
// As funções recebem o `armazem` (padrão: localStorage) para poderem ser testadas sem navegador. Navegador sem
// localStorage, cota cheia ou JSON corrompido nunca quebram a tela: a leitura devolve o valor padrão e a gravação
// devolve false (a tela avisa que o que foi feito vale só enquanto a página estiver aberta).
import { limitarDias, normalizarLancamentos, normalizarRotina, rotinaPadrao } from "./mapa-tarifas.js";

export const PREFIXO_CHAVES = "meus-gastos:";
export const CHAVES = {
  lancamentos: `${PREFIXO_CHAVES}lancamentos`, // { v: 1, itens: [{ id, valor, rotulo, em }] }
  rotina: `${PREFIXO_CHAVES}rotina`, // { v: 1, origem, trechos: [{ id, modal, destino, intervalo }] }
  dias: `${PREFIXO_CHAVES}dias`, // { v: 1, dias: 1 a 7 }
};

const armazemPadrao = () => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null; // acessar localStorage pode lançar erro (cookies bloqueados, modo restrito)
  }
};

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

export const lerRotina = (armazem) => normalizarRotina(lerJson(CHAVES.rotina, armazem) ?? rotinaPadrao());
export const gravarRotina = (rotina, armazem) => gravarJson(CHAVES.rotina, { origem: rotina.origem, trechos: rotina.trechos }, armazem);

export const lerDias = (armazem) => limitarDias(lerJson(CHAVES.dias, armazem)?.dias);
export const gravarDias = (dias, armazem) => gravarJson(CHAVES.dias, { dias: limitarDias(dias) }, armazem);

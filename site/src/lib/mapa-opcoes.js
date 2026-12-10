// Preferências do mapa (Camadas > "Aparência" e interruptores). Ficam só neste aparelho (localStorage); sem rede.
import { armazemPadrao } from "./mapa-armazem.js";

const CHAVE = "mapa-opcoes";

export const OPCOES_PADRAO = {
  soMinhas: false, // só os ônibus das linhas marcadas com ★
  tracadoMinhas: false, // desenha por onde passam as linhas marcadas com ★
  mapa3d: false,
  detalhado: true, // ônibus: pílula completa (selo + ícone + número + seta); false = simples (cápsula com o número)
  realista: false, // ônibus em 3D de verdade (blocos com volume, na cor da linha); o padrão continua sendo a pílula
  tema: "auto", // 'auto' | 'claro' | 'escuro'
};

export function lerOpcoes(armazem = armazemPadrao()) {
  try {
    const bruto = JSON.parse(armazem?.getItem(CHAVE) ?? "{}");
    const o = { ...OPCOES_PADRAO };
    for (const k of Object.keys(OPCOES_PADRAO)) if (typeof bruto[k] === typeof OPCOES_PADRAO[k]) o[k] = bruto[k];
    if (!["auto", "claro", "escuro"].includes(o.tema)) o.tema = "auto";
    return o;
  } catch {
    return { ...OPCOES_PADRAO };
  }
}

export function guardarOpcoes(opcoes, armazem = armazemPadrao()) {
  try {
    armazem?.setItem(CHAVE, JSON.stringify(opcoes));
  } catch {
    /* navegador sem armazenamento: vale só nesta visita */
  }
}

/** Aparelho que não aguenta prédios em 3D: pouca memória ou poucos núcleos. */
export const aparelhoFraco = (nav = globalThis.navigator) => Boolean(nav && ((nav.deviceMemory && nav.deviceMemory <= 2) || (nav.hardwareConcurrency && nav.hardwareConcurrency <= 2)));

/** Tema guardado pela barra do topo ('painel-tema': 'dark' | 'light') -> 'escuro' | 'claro' | 'auto'. */
export function temaDaBarra(armazem = armazemPadrao()) {
  try {
    const t = armazem?.getItem("painel-tema");
    return t === "dark" ? "escuro" : t === "light" ? "claro" : "auto";
  } catch {
    return "auto";
  }
}

/** Aplica o tema na página e no armazenamento da barra do topo. 'auto' segue o aparelho. */
export function definirTemaDaPagina(tema, doc = document, armazem = armazemPadrao(), claroDoAparelho = () => !matchMedia("(prefers-color-scheme: dark)").matches) {
  try {
    if (tema === "auto") armazem.removeItem("painel-tema");
    else armazem.setItem("painel-tema", tema === "escuro" ? "dark" : "light");
  } catch {
    /* sem armazenamento */
  }
  const escuro = tema === "escuro" || (tema === "auto" && !claroDoAparelho());
  doc.documentElement.dataset.theme = escuro ? "dark" : "light";
  doc.querySelector("[data-alternar-tema]")?.setAttribute("aria-pressed", String(escuro));
}

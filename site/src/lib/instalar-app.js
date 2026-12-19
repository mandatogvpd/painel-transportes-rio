// "Instalar no celular" (PWA, Rodada B, 18/12/2026): decide o que o botão do Menu do mapa faz. Peça pura (testada em
// tests/rodada-b-app.test.mjs).
// - "pedido": o navegador ofereceu a instalação (Android/Chrome, evento beforeinstallprompt guardado em CabecaComum.astro);
// - "ios": iPhone ou iPad no Safari, que não tem o pedido: mostra o caminho "Compartilhar → Adicionar à Tela de Início";
// - null: já está instalado (aberto como app) ou o navegador não permite instalar: o botão não aparece.

export const PASSOS_IOS = "No Safari, toque em Compartilhar e depois em Adicionar à Tela de Início.";

export function modoDeInstalar({ temPedido = false, agente = "", tocavel = 0, instalado = false } = {}) {
  if (instalado) return null;
  if (temPedido) return "pedido";
  // iPadOS se apresenta como Mac: o que distingue é a tela de toque.
  const ios = /iPhone|iPad|iPod/.test(agente) || (/Macintosh/.test(agente) && tocavel > 1);
  // No iOS, só o Safari adiciona à Tela de Início (Chrome, Firefox e Edge do iPhone dizem CriOS, FxiOS, EdgiOS).
  if (ios && /Safari/.test(agente) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(agente)) return "ios";
  return null;
}

/** Lê o estado do navegador (só no cliente). */
export function estadoDoNavegador() {
  if (typeof window === "undefined") return {};
  return {
    temPedido: !!window.__pedidoInstalar,
    agente: navigator.userAgent ?? "",
    tocavel: navigator.maxTouchPoints ?? 0,
    instalado: window.matchMedia?.("(display-mode: standalone)").matches || navigator.standalone === true,
  };
}

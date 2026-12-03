// Validação do contato de quem quer acompanhar as atualizações do painel e os novos painéis e levantamentos
// de dados do mandato (Fase 3: captação de contatos, sem envio de e-mails; não é aviso por linha). Usado
// pelo formulário (site/src/lib/captacao.ts) e pela função que recebe o envio
// (functions/api/contato.js), para as duas pontas aceitarem exatamente a mesma coisa.
// Testes: site/tests/acoes.test.mjs (só com dados fictícios, como @example.com).

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Lê o que a pessoa digitou: um e-mail ou um WhatsApp com DDD (com ou sem +55, parênteses e traços).
 * Devolve { tipo, valor } já normalizado (e-mail em minúsculas; WhatsApp só com dígitos, com o 55 na
 * frente) ou null se não for nenhum dos dois.
 */
export function lerContato(bruto) {
  const texto = String(bruto ?? "").trim();
  if (!texto || texto.length > 120) return null;
  if (texto.includes("@")) {
    return EMAIL.test(texto) ? { tipo: "email", valor: texto.toLowerCase() } : null;
  }
  let digitos = texto.replace(/\D/g, "");
  if ((digitos.length === 12 || digitos.length === 13) && digitos.startsWith("55")) digitos = digitos.slice(2);
  // DDD (2 dígitos, 11 a 99) + celular de 9 dígitos começando em 9, ou fixo de 8 dígitos.
  if (!/^[1-9][1-9](9\d{8}|[2-8]\d{7})$/.test(digitos)) return null;
  return { tipo: "whatsapp", valor: `55${digitos}` };
}

/** Versão do texto de consentimento mostrado na tela (guardada junto do contato, para a LGPD). */
export const VERSAO_CONSENTIMENTO = "2026-12-03-painel-rascunho-3";

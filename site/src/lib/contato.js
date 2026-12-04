// Validação do cadastro de quem quer acompanhar as atualizações do painel e os novos painéis e levantamentos
// de dados do mandato (Fase 3: captação de contatos, sem envio de e-mails). Usado pelo formulário
// (site/src/lib/captacao.ts) e pela função que recebe o envio (functions/api/contato.js), para as duas
// pontas aceitarem exatamente a mesma coisa.
// Campos (decisão de 04/12/2026): Nome obrigatório, Telefone (WhatsApp) obrigatório, E-mail opcional.
// Testes: site/tests/acoes.test.mjs (só com dados fictícios, como @example.com).

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/** Letras (com acento), espaço, apóstrofo, ponto e hífen; começa e termina com letra. */
const NOME = /^[\p{L}\p{M}][\p{L}\p{M}\s'’.-]{0,78}[\p{L}\p{M}.]$/u;

/** Onde o cadastro foi feito: o cartão "Acompanhe os próximos painéis" ou a janela de compartilhar. */
export const ORIGENS = ["card_acompanhe", "pos_compartilhamento"];

/** Nome: obrigatório, de 2 a 80 caracteres, só letras e sinais comuns de nome. Devolve o texto limpo ou null. */
export function lerNome(bruto) {
  const texto = String(bruto ?? "")
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .trim();
  return NOME.test(texto) ? texto : null;
}

/**
 * Telefone (WhatsApp) brasileiro com DDD, com ou sem +55, parênteses e traços. Devolve só os dígitos com
 * o 55 na frente ("5521999990000") ou null: DDD de 11 a 99 e celular de 9 dígitos começando em 9, ou
 * fixo de 8 dígitos.
 */
export function lerTelefone(bruto) {
  const texto = String(bruto ?? "").trim();
  if (!texto || texto.length > 30 || texto.includes("@")) return null;
  let digitos = texto.replace(/\D/g, "");
  if ((digitos.length === 12 || digitos.length === 13) && digitos.startsWith("55")) digitos = digitos.slice(2);
  if (!/^[1-9][1-9](9\d{8}|[2-8]\d{7})$/.test(digitos)) return null;
  return `55${digitos}`;
}

/**
 * E-mail (opcional). Vazio é válido e vira null; preenchido, precisa ter o formato certo (em minúsculas).
 * Devolve { valor } (valor pode ser null) ou null quando preenchido com formato inválido.
 */
export function lerEmail(bruto) {
  const texto = String(bruto ?? "").trim();
  if (!texto) return { valor: null };
  if (texto.length > 120 || !EMAIL.test(texto)) return null;
  return { valor: texto.toLowerCase() };
}

/**
 * Lê os três campos de uma vez. Sucesso: { ok: true, nome, telefone, email } (email null se vazio).
 * Falha: { ok: false, campo: "nome" | "telefone" | "email" } com o primeiro campo inválido.
 */
export function lerCadastro({ nome, telefone, email } = {}) {
  const n = lerNome(nome);
  if (!n) return { ok: false, campo: "nome" };
  const t = lerTelefone(telefone);
  if (!t) return { ok: false, campo: "telefone" };
  const e = lerEmail(email);
  if (!e) return { ok: false, campo: "email" };
  return { ok: true, nome: n, telefone: t, email: e.valor };
}

/** Código de linha como a pessoa vê (249, SP803, 2336…): letras, números e hífen. Qualquer outra coisa vira null. */
export function lerLinha(bruto) {
  const texto = String(bruto ?? "").trim();
  return /^[A-Za-z0-9-]{1,12}$/.test(texto) ? texto : null;
}

/**
 * Máscara de telefone enquanto a pessoa digita: "(21) 99999-9999" (celular) ou "(21) 2222-3333" (fixo).
 * Aceita colar com +55, espaços e traços; no máximo 11 dígitos (DDD + número).
 */
export function mascararTelefone(bruto) {
  let d = String(bruto ?? "").replace(/\D/g, "");
  if (d.length > 11 && d.startsWith("55")) d = d.slice(2);
  d = d.slice(0, 11);
  if (!d) return "";
  if (d.length <= 2) return `(${d}`;
  const resto = d.slice(2);
  const meio = d.length > 10 ? 5 : 4;
  return `(${d.slice(0, 2)}) ${resto.slice(0, meio)}${resto.length > meio ? `-${resto.slice(meio)}` : ""}`;
}

/** Versão do texto de consentimento mostrado na tela (guardada junto do cadastro, para a LGPD). */
export const VERSAO_CONSENTIMENTO = "2026-12-04-painel-rascunho-5";

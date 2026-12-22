// "Denuncie aqui!" e atalho de roubo/furto (Etapa 3, Rodada C, 19/12/2026). Peças puras, sem DOM (tests/mapa-denuncia.test.mjs).
//
// Canais (conferidos em 19/12/2026; nada de número inventado):
// - Mobilização do mandato: WhatsApp da equipe, só quando a variável pública PUBLIC_WHATSAPP_MOBILIZACAO existir no build
//   (decisão 6 do plano: o número vem depois). Vazia: o botão só avisa que o canal entra em breve, sem mandar para outro
//   lugar (decisão de 22/12/2026: nenhum canal concorrente no site, para o contato chegar à equipe).
// - Roubo/furto: 190 (Polícia Militar, emergência) e a Delegacia Online da Polícia Civil do RJ (endereço do menu
//   "Delegacia Online" do site oficial policiacivil.rj.gov.br). O mapa NÃO substitui o registro de ocorrência.
// Privacidade: a mensagem leva só linha, ponto e data/hora. Nada de nome, telefone ou posição de GPS da pessoa.

import { NOME } from "./identidade.js";

export const TELEFONE_EMERGENCIA = "190";
export const LINK_DELEGACIA_ONLINE = "https://delegaciaonline.pcivil.rj.gov.br/";

/** Só dígitos; com 10 ou 11 dígitos (DDD + número) ganha o 55 do Brasil. Fora de 12–13 dígitos: inválido (""). */
export function normalizarWhatsApp(bruto) {
  let d = String(bruto ?? "").replace(/\D/g, "");
  if (d.length === 10 || d.length === 11) d = `55${d}`;
  return d.length === 12 || d.length === 13 ? d : "";
}

const env = (() => {
  try {
    return import.meta.env ?? {};
  } catch {
    return {};
  }
})();

/** Número do build (vazio = canal ainda não configurado). */
export const WHATSAPP_MOBILIZACAO = normalizarWhatsApp(env.PUBLIC_WHATSAPP_MOBILIZACAO);

const doisDigitos = (n) => String(n).padStart(2, "0");

/** "19/12/2026 às 14:05", no horário do Rio (o aparelho pode estar em outro fuso). */
export function dataHoraRio(agoraMs = Date.now()) {
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date(agoraMs))
      .map((p) => [p.type, p.value]),
  );
  return `${partes.day}/${partes.month}/${partes.year} às ${doisDigitos(partes.hour)}:${doisDigitos(partes.minute)}`;
}

/**
 * Texto já preenchido da denúncia: linha (com o nome, quando há), ponto (quando há) e data/hora. Termina com o espaço para a pessoa
 * contar o que aconteceu. Sem linha (cartão do ponto), pede para ela dizer qual era.
 */
export function textoDenuncia({ linha = "", nomeLinha = "", ponto = "", agoraMs = Date.now() } = {}) {
  const partes = [`Denúncia pelo ${NOME}`];
  partes.push(linha ? `Linha: ${linha}${nomeLinha ? ` (${nomeLinha})` : ""}` : "Linha: (diga qual era)");
  if (ponto) partes.push(`Ponto: ${ponto}`);
  partes.push(`Quando: ${dataHoraRio(agoraMs)}`);
  partes.push("O que aconteceu: ");
  return partes.join("\n");
}

export const linkWhatsAppPara = (numero, texto) => (numero ? `https://wa.me/${numero}?text=${encodeURIComponent(texto)}` : null);

/**
 * Canal da denúncia: o WhatsApp da Mobilização, com a mensagem pronta. `numeroMobilizacao`: o do build (vazio = ainda não há).
 * -> { mobilizacao: { href } | null, emBreve: boolean }
 */
export function canaisDeDenuncia({ texto, numeroMobilizacao = WHATSAPP_MOBILIZACAO } = {}) {
  const mobilizacao = numeroMobilizacao ? { href: linkWhatsAppPara(numeroMobilizacao, texto) } : null;
  return { mobilizacao, emBreve: !mobilizacao };
}

/** Orientação objetiva para roubo ou furto (mesma em linha e ponto). */
export const ORIENTACAO_ROUBO = {
  titulo: "Roubo ou furto",
  emergencia: `Em perigo agora? Ligue ${TELEFONE_EMERGENCIA} (Polícia Militar).`,
  registro: "Registre a ocorrência na Polícia Civil: na Delegacia Online ou em qualquer delegacia.",
  aviso: "O mapa não substitui o boletim de ocorrência. O aviso aqui só alerta quem espera esta linha, sem guardar quem avisou.",
};

// "Denuncie aqui!" e atalho de roubo/furto (Etapa 3, Rodada C, 19/12/2026). Peças puras, sem DOM (tests/mapa-denuncia.test.mjs).
//
// Canais (conferidos em 19/12/2026; nada de número inventado):
// - Mobilização do mandato: WhatsApp da equipe, só quando a variável pública PUBLIC_WHATSAPP_MOBILIZACAO existir no build
//   (decisão 6 do plano: número definido em 23/12/2026, cadastrado nas variáveis do repositório). Vazia: o botão só avisa que o canal entra em breve, sem mandar para outro
//   lugar (decisão de 22/12/2026: nenhum canal concorrente no site, para o contato chegar à equipe).
// - Roubo/furto: 190 (Polícia Militar, emergência) e a Delegacia Online da Polícia Civil do RJ (endereço do menu
//   "Delegacia Online" do site oficial policiacivil.rj.gov.br). O mapa NÃO substitui o registro de ocorrência.
// Privacidade: a mensagem leva linha, ponto e data/hora e, só se a pessoa preencher, o relato, o nome e o bairro. O site não guarda
// nem envia nada disso: os campos só montam o texto do WhatsApp. Nunca telefone ou posição de GPS.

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

/** Tamanho máximo de cada campo da gaveta (o texto vai no endereço do wa.me, que não pode crescer sem limite). */
export const LIMITES_DENUNCIA = { relato: 600, nome: 60, bairro: 60 };

/** Uma linha só, sem espaços sobrando: cada item da mensagem ocupa a própria linha, para a equipe (e o robô dela) ler fácil. */
const limpar = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max).trim();

/**
 * Mensagem pronta da denúncia (formato combinado com a Mobilização em 23/12/2026; a 1ª frase identifica a origem). Ponto, nome e
 * bairro só entram quando existem. Sem linha (cartão do ponto), pede para a pessoa dizer qual era. Mudou aqui? Avise a equipe do robô.
 */
export function textoDenuncia({ linha = "", nomeLinha = "", ponto = "", relato = "", nome = "", bairro = "", agoraMs = Date.now() } = {}) {
  const partes = [`Olá! Vim pelo ${NOME} para registrar uma denúncia.`, ""];
  partes.push(`• Linha: ${linha ? `${linha}${nomeLinha ? ` (${nomeLinha})` : ""}` : "(diga qual era)"}`);
  if (ponto) partes.push(`• Ponto: ${ponto}`);
  partes.push(`• Data/hora: ${dataHoraRio(agoraMs)}`);
  partes.push(`• O que aconteceu: ${limpar(relato, LIMITES_DENUNCIA.relato)}`);
  const pessoa = [["Nome", limpar(nome, LIMITES_DENUNCIA.nome)], ["Bairro", limpar(bairro, LIMITES_DENUNCIA.bairro)]].filter(([, v]) => v);
  if (pessoa.length) partes.push("", ...pessoa.map(([r, v]) => `• ${r}: ${v}`));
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

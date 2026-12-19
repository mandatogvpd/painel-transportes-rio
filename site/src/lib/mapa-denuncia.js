// "Denuncie aqui!" e atalho de roubo/furto (Etapa 3, Rodada C, 19/12/2026). Peças puras, sem DOM (tests/mapa-denuncia.test.mjs).
//
// Canais (conferidos em 19/12/2026; nada de número inventado):
// - Mobilização do mandato: WhatsApp da equipe, só quando a variável pública PUBLIC_WHATSAPP_MOBILIZACAO existir no build
//   (decisão 6 do plano: o número vem depois). Vazia: o botão leva ao 1746 e diz que o canal direto entra em breve.
// - 1746 da Prefeitura: site oficial (1746.rio) e telefone 1746 (ligação de dentro do município). O WhatsApp do 1746 só
//   aparece com PUBLIC_WHATSAPP_1746 no build: em 19/12/2026 não deu para conferir o número numa página oficial, então ele
//   fica de fora até a equipe confirmar (docs/OPERACAO.md, "Rodada C").
// - Roubo/furto: 190 (Polícia Militar, emergência) e a Delegacia Online da Polícia Civil do RJ (endereço do menu
//   "Delegacia Online" do site oficial policiacivil.rj.gov.br). O mapa NÃO substitui o registro de ocorrência.
// Privacidade: a mensagem leva só linha, ponto e data/hora. Nada de nome, telefone ou posição de GPS da pessoa.

export const LINK_1746 = "https://1746.rio/";
export const TELEFONE_1746 = "1746";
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

/** Números do build (vazios = canal ainda não configurado). */
export const WHATSAPP_MOBILIZACAO = normalizarWhatsApp(env.PUBLIC_WHATSAPP_MOBILIZACAO);
export const WHATSAPP_1746 = normalizarWhatsApp(env.PUBLIC_WHATSAPP_1746);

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
  const partes = ["Denúncia pelo Mapa de Transportes do Rio"];
  partes.push(linha ? `Linha: ${linha}${nomeLinha ? ` (${nomeLinha})` : ""}` : "Linha: (diga qual era)");
  if (ponto) partes.push(`Ponto: ${ponto}`);
  partes.push(`Quando: ${dataHoraRio(agoraMs)}`);
  partes.push("O que aconteceu: ");
  return partes.join("\n");
}

export const linkWhatsAppPara = (numero, texto) => (numero ? `https://wa.me/${numero}?text=${encodeURIComponent(texto)}` : null);

/**
 * Canais que o botão mostra, na ordem. `numeroMobilizacao` / `numero1746`: os do build (vazios = sem esse canal).
 * -> { mobilizacao: { href } | null, emBreve: boolean, alternativas: [{ id, rotulo, href, externo }] }
 */
export function canaisDeDenuncia({ texto, numeroMobilizacao = WHATSAPP_MOBILIZACAO, numero1746 = WHATSAPP_1746 } = {}) {
  const mobilizacao = numeroMobilizacao ? { href: linkWhatsAppPara(numeroMobilizacao, texto) } : null;
  const alternativas = [
    { id: "site1746", rotulo: "Site do 1746", href: LINK_1746, externo: true },
    { id: "tel1746", rotulo: "Ligar 1746", href: `tel:${TELEFONE_1746}`, externo: false },
  ];
  if (numero1746) alternativas.push({ id: "zap1746", rotulo: "WhatsApp do 1746", href: linkWhatsAppPara(numero1746, texto), externo: true });
  return { mobilizacao, emBreve: !mobilizacao, alternativas };
}

/** Orientação objetiva para roubo ou furto (mesma em linha e ponto). */
export const ORIENTACAO_ROUBO = {
  titulo: "Roubo ou furto",
  emergencia: `Em perigo agora? Ligue ${TELEFONE_EMERGENCIA} (Polícia Militar).`,
  registro: "Registre a ocorrência na Polícia Civil: na Delegacia Online ou em qualquer delegacia.",
  aviso: "O mapa não substitui o boletim de ocorrência. O aviso aqui só alerta quem espera esta linha, sem guardar quem avisou.",
};

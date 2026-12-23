// Nome, assinatura e endereços da marca num lugar só (22/12/2026). O nome oficial é "No Ponto Rio", com
// espaços (decisão de 23/12/2026; o endereço continua mapatransportes.com até a compra de noponto.rio). Mudou aqui, o site inteiro acompanha (abas, imagens de compartilhar, relatório, app instalável). Fora daqui, só o
// public/sw.js repete o nome, porque ele não passa pelo build (tests/identidade-unica.test.mjs avisa se ficar diferente).

export const NOME = "No Ponto Rio";
/** Nome curto embaixo do ícone do app instalado (até 15 letras). */
export const NOME_CURTO = "No Ponto Rio";
export const GABINETE = "Gabinete do Vereador Pedro Duarte";
/** Slogan aprovado em 22/12/2026. Ainda não aparece em nenhuma tela: entra na barra do topo ("Logo | Slogan") junto com a logo definitiva da Comunicação. */
export const SLOGAN = "De olho no transporte";
/** Frase de quem faz, aprovada em 22/12/2026, igual no site, no relatório e no cartão de Stories. A Comissão de Assuntos Urbanos
 *  aparece só aqui, em texto, como cargo do Pedro: sem logo. */
export const ASSINATURA = "Idealizado pelo mandato do vereador Pedro Duarte, presidente da Comissão de Assuntos Urbanos";
/** Canal oficial do mandato (23/12/2026): dúvidas, demandas, sugestões e pedidos de privacidade e exclusão (LGPD). */
export const EMAIL_OFICIAL = "falecomigo@pedroduarte.rio";
export const INSTAGRAM_PEDRO = "https://www.instagram.com/pedroduarterio/";

// Compartilhar no WhatsApp com um toque: texto curto e pronto, só com o que o painel tem (nada estimado).
import { numero, pct } from "./landing-comum.js";

/** Texto: linha, nota IQT, ar-condicionado (quando existem) e o link direto da linha no mapa ao vivo. */
export function textoWhatsApp({ linha, nome = "", cartao = null, link }) {
  const partes = [`Linha ${linha}${nome ? `, ${nome}` : ""}: acompanhe ao vivo no mapa.`];
  const dados = [];
  if (cartao?.nota?.nota != null) dados.push(`nota IQT ${numero(cartao.nota.nota, 2)} (de 0 a 1)`);
  if (cartao?.ar?.pct_com_ar != null) dados.push(`ar-condicionado em ${pct(cartao.ar.pct_com_ar)} das viagens`);
  if (dados.length) partes.push(dados.join(" · "));
  partes.push(link);
  return partes.join("\n");
}

export const linkWhatsApp = (texto) => `https://wa.me/?text=${encodeURIComponent(texto)}`;

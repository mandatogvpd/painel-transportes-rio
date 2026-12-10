// "Cobrar melhoria desta linha": texto pronto (WhatsApp, copiar, 1746) já com os números oficiais da linha e os relatos da última hora.
// Só o que o painel tem: nada estimado. Peça pura, testada em tests/mapa-cobrar.test.mjs.
import { numero, pct } from "./landing-comum.js";
import { nivelDoIqt } from "./mapa-iqt.js";
import { TIPOS_DE_RELATO, contarRelatos } from "./mapa-relatos.js";

export const LINK_1746 = "https://1746.rio/";

/** { texto, fatos: [..] }: o que se cobra e em que dados se apoia. `relatos`: { total, porTipo }. */
export function textoDeCobranca({ linha, nome = "", cartao = null, relatos = null, link = "" }) {
  const fatos = [];
  if (cartao?.nota?.nota != null) {
    const n = nivelDoIqt(cartao.nota.nota);
    fatos.push(`nota IQT ${numero(cartao.nota.nota, 2)} de 0 a 1${n ? ` (${n.texto.toLowerCase()})` : ""}`);
  }
  if (cartao?.ar?.pct_com_ar != null) fatos.push(`ar-condicionado em ${pct(cartao.ar.pct_com_ar)} das viagens`);
  const e = cartao?.intervalo?.ida ?? cartao?.intervalo?.volta;
  if (e) fatos.push(`na prática a cada ${Math.round(e.registrado_min)} min no pico da manhã, contra ${Math.round(e.planejado_min)} min previstos`);
  if (relatos?.total) {
    const partes = TIPOS_DE_RELATO.filter((t) => relatos.porTipo?.[t.id]).map((t) => `${relatos.porTipo[t.id]} "${t.rotulo.toLowerCase()}"`);
    fatos.push(`${relatos.total} ${relatos.total === 1 ? "relato" : "relatos"} de passageiros na última hora (${partes.join(", ")})`);
  }
  const abertura = `Cobro melhoria na linha ${linha}${nome ? ` (${nome})` : ""}.`;
  const corpo = fatos.length ? `Dados oficiais e relatos: ${fatos.join("; ")}.` : "Peço que a Prefeitura e o consórcio revejam o serviço desta linha.";
  return { texto: [abertura, corpo, link].filter(Boolean).join("\n"), fatos };
}
export { contarRelatos };

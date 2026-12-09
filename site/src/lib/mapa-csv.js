// Download do CSV do retrato ao vivo (uma linha por linha de ônibus, só contagens), direto do navegador.
import { csvDoRetrato } from "./mapa-alertas.js";

export const nomeDoCsv = (vivo) => `mapa-ao-vivo-${vivo.gerado_em.slice(0, 16).replace(/[:T]/g, "-")}.csv`;

export function baixarCsv(vivo) {
  const blob = new Blob([csvDoRetrato(vivo)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nomeDoCsv(vivo);
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

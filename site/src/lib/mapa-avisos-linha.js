// Avisos que podem afetar a linha aberta: boletins de interdição do COR-Rio cujo título cita um bairro por onde a linha passa
// (ou uma ponta do trajeto). É só um cruzamento de nomes: o aviso mostra o título do COR sem resumir, diz POR QUE aparece
// ("passa por Flamengo") e leva ao boletim original. Nada é estimado sobre atraso.
const sem = (t) => String(t ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const escapar = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Termos de busca da linha: pontas do trajeto e bairros por onde passa (mínimo 4 letras). */
export function termosDaLinha({ nomeLinha = "", bairros = [] }) {
  const pontas = String(nomeLinha).split(/\s+[-–↔]\s+/).map((x) => x.trim());
  return [...new Set([...bairros.map((b) => b.nome ?? b), ...pontas])].filter((t) => sem(t).length >= 4);
}

/** Avisos vigentes cujo título cita algum termo: [{ ...aviso, motivo: "Flamengo" }]. */
export function avisosQueAfetam(avisos, termos) {
  const prontos = termos.map((t) => ({ t, re: new RegExp(`(^|[^a-z0-9])${escapar(sem(t))}([^a-z0-9]|$)`) }));
  const achados = [];
  for (const a of avisos ?? []) {
    const titulo = sem(a.titulo);
    const m = prontos.find((p) => p.re.test(titulo));
    if (m) achados.push({ ...a, motivo: m.t });
  }
  return achados;
}

// Ranking completo de cada critério em CSV (para o Excel: separador ";" e vírgula decimal), gerado
// no build a partir de landing/rankings.json. Linha sem dado ou sem amostra mínima não entra.
import type { APIRoute, GetStaticPaths } from "astro";
import { lerLanding, periodoBR } from "../../../lib/landing";
import type { ChaveRanking } from "../../../lib/landing";
import { NOME } from "../../../lib/identidade.js";
import { valorDoRanking } from "../../../lib/landing-comum.js";

const CHAVES: ChaveRanking[] = ["intervalo", "cumprimento", "ar"];

export const getStaticPaths = (() => CHAVES.map((chave) => ({ params: { chave } }))) satisfies GetStaticPaths;

const celula = (v: unknown) => {
  const t = String(v ?? "");
  return /[";\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

export const GET: APIRoute = ({ params }) => {
  const chave = params.chave as ChaveRanking;
  const r = lerLanding().rankings?.[chave];
  const linhas = [
    ["Posição", "Linha", "Nome", "Consórcio", "Valor"],
    ...(r?.ordem ?? []).map((l) => [l[0], l[1], l[2], l[3], valorDoRanking(chave, l[4])]),
    [],
    [`Critério: ${r?.criterio ?? "—"}`],
    [`Período: ${periodoBR(r?.periodo)}`],
    [`Amostra mínima: ${r?.amostra_minima ?? "—"}`],
    [`Fonte: dados abertos da Prefeitura do Rio, organizados pelo ${NOME}.`],
  ];
  const csv = "﻿" + linhas.map((l) => l.map(celula).join(";")).join("\r\n") + "\r\n";
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8" } });
};

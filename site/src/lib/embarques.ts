// Prepara, no build, os dados do painel de embarques (abas Demanda e BRT) a partir dos resumos do
// robô (site/public/dados/demanda/*.json). Só reorganiza: nada é recalculado além de somas.
import { lerResumo, mesCurto, mesesParciais, periodoBR, registros } from "./paineis";

export interface LinhaEmbarque {
  id: string; // "modo|servico_jae": a chave do arquivo linhas_mensal.json
  servico: string;
  descricao: string;
  modo: string;
  consorcio: string;
  embarques: number;
  media: number;
  anterior: number | null;
  perfil: number[];
}

export function dadosEmbarques(modoFixo?: string) {
  const resumo = lerResumo("demanda/linhas.json");
  const linhas: LinhaEmbarque[] = registros<{
    modo: string;
    consorcio: string;
    servico_jae: string;
    descricao_servico_jae: string;
    embarques: number;
    media_dia: number;
    embarques_28_dias_antes: number | null;
    perfil_hora: number[];
  }>(resumo)
    .filter((l) => !modoFixo || l.modo === modoFixo)
    .map((l) => ({
      id: `${l.modo}|${l.servico_jae}`,
      servico: l.servico_jae,
      descricao: l.descricao_servico_jae,
      modo: l.modo,
      consorcio: l.consorcio,
      embarques: l.embarques,
      media: l.media_dia,
      anterior: l.embarques_28_dias_antes,
      perfil: l.perfil_hora,
    }));

  const mensal = lerResumo("demanda/mensal.json");
  const regMensal = registros<{ mes: string; modo: string; embarques: number }>(mensal);
  const codigos = [...new Set(regMensal.map((r) => r.mes))].sort();
  const mensalPorModo: Record<string, number[]> = {};
  for (const r of regMensal) {
    if (modoFixo && r.modo !== modoFixo) continue;
    (mensalPorModo[r.modo] ??= codigos.map(() => 0))[codigos.indexOf(r.mes)] += r.embarques;
  }

  const horasPorModo: Record<string, number[]> = {};
  for (const r of registros<{ modo: string; hora: number; media_dia: number }>(lerResumo("demanda/horas.json"))) {
    if (modoFixo && r.modo !== modoFixo) continue;
    (horasPorModo[r.modo] ??= Array(24).fill(0))[r.hora] += r.media_dia;
  }
  const horasTotal = Array.from({ length: 24 }, (_, h) =>
    Object.values(horasPorModo).reduce((s, v) => s + v[h], 0),
  );

  const semanaPorModo: Record<string, number[]> = {};
  for (const r of registros<{ dia_semana: number; modo: string; media_dia: number }>(lerResumo("demanda/semana.json"))) {
    if (modoFixo && r.modo !== modoFixo) continue;
    (semanaPorModo[r.modo] ??= Array(7).fill(0))[r.dia_semana] += r.media_dia;
  }

  return {
    linhas,
    meses: codigos.map(mesCurto),
    mesesParciais: mesesParciais(codigos, mensal?.periodo),
    mensalPorModo,
    horasPorModo,
    horasTotal,
    semanaPorModo,
    periodoMensal: periodoBR(mensal?.periodo),
  };
}

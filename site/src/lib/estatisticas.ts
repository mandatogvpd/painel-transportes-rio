// Resumos do IQT calculados pelo painel a partir das notas publicadas pela SMTR (nada é estimado:
// são médias, contagens e distribuições das notas oficiais de cada serviço). Cada gráfico que usa
// estes números diz na descrição que é "média simples" ou "ponderada pela km planejada".
import { INDICADORES, NOTA_DE_ALERTA, type Chave, type Servico } from "./linhas";

export interface ResumoTrimestre {
  trimestre: string;
  servicos: number;
  mediaSimples: number | null;
  mediaPonderada: number | null;
  abaixo: number;
  indicadores: Record<Chave, number | null>;
}

const media = (v: number[]) => (v.length ? v.reduce((s, x) => s + x, 0) / v.length : null);
const arred = (v: number | null, casas = 2) => (v === null ? null : Math.round(v * 10 ** casas) / 10 ** casas);

export function resumoDoTrimestre(servicos: Servico[], trimestre: string): ResumoTrimestre {
  const lista = servicos.filter((s) => s.trimestre === trimestre);
  const comNota = lista.filter((s) => s.notas.iqt !== null);
  const pesos = comNota.filter((s) => s.km !== null && (s.km as number) > 0);
  const somaKm = pesos.reduce((s, x) => s + (x.km as number), 0);
  const indicadores = {} as Record<Chave, number | null>;
  for (const c of [...INDICADORES, "iqt"] as Chave[]) {
    indicadores[c] = arred(media(lista.map((s) => s.notas[c]).filter((v): v is number => v !== null)));
  }
  return {
    trimestre,
    servicos: lista.length,
    mediaSimples: arred(media(comNota.map((s) => s.notas.iqt as number))),
    mediaPonderada: somaKm
      ? arred(pesos.reduce((s, x) => s + (x.notas.iqt as number) * (x.km as number), 0) / somaKm)
      : null,
    abaixo: comNota.filter((s) => (s.notas.iqt as number) < NOTA_DE_ALERTA).length,
    indicadores,
  };
}

/** Quantos serviços em cada faixa de 0,05 de IQT (para o histograma). */
export function histograma(servicos: Servico[], trimestre: string, passo = 0.05) {
  const notas = servicos
    .filter((s) => s.trimestre === trimestre && s.notas.iqt !== null)
    .map((s) => s.notas.iqt as number);
  const minimo = Math.floor(Math.min(...notas) / passo) * passo;
  const faixas: { inicio: number; fim: number; quantidade: number }[] = [];
  for (let a = minimo; a < 1 + 1e-9; a += passo) {
    const ini = Math.round(a * 100) / 100;
    const fim = Math.round((a + passo) * 100) / 100;
    faixas.push({
      inicio: ini,
      fim,
      // A última faixa inclui o 1,00 (e os raros acima de 1,00 publicados pela SMTR).
      quantidade: notas.filter((n) => n >= ini - 1e-9 && (fim >= 1 ? true : n < fim - 1e-9)).length,
    });
  }
  return faixas;
}

/** Média simples de cada indicador por consórcio (serviços do consórcio no trimestre). */
export function indicadoresPorConsorcio(servicos: Servico[], trimestre: string) {
  const porConsorcio = new Map<string, Servico[]>();
  for (const s of servicos) {
    if (s.trimestre !== trimestre || !s.consorcio) continue;
    porConsorcio.set(s.consorcio, [...(porConsorcio.get(s.consorcio) ?? []), s]);
  }
  return [...porConsorcio.entries()]
    .map(([nome, lista]) => ({
      nome,
      servicos: lista.length,
      valores: INDICADORES.map((c) =>
        arred(media(lista.map((s) => s.notas[c]).filter((v): v is number => v !== null))),
      ),
    }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

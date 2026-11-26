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

export interface PerfilConsorcio {
  nome: string;
  servicos: number;
  /** Serviços com IQT abaixo de 0,80 (só os que têm IQT). */
  abaixo: number;
  comIqt: number;
  /** Cada indicador (e o IQT): média dos serviços ponderada pela km planejada; N.A. fica de fora. */
  notas: Record<string, number | null>;
}

function ponderada(lista: Servico[], chave: string): number | null {
  let soma = 0;
  let peso = 0;
  for (const s of lista) {
    const v = s.notas[chave as keyof typeof s.notas];
    if (v === null || v === undefined || !s.km) continue;
    soma += v * s.km;
    peso += s.km;
  }
  return peso > 0 ? Math.round((soma / peso) * 1000) / 1000 : null;
}

/**
 * Nota de cada indicador por consórcio: média dos serviços ponderada pela km planejada, a mesma
 * lógica da nota oficial por consórcio (conferido: o IQT calculado assim bate com o publicado pela
 * SMTR, com a mesma quantidade de serviços). A SMTR NÃO publica os sete indicadores por consórcio:
 * estes são calculados pelo painel a partir das notas de cada serviço, e a página diz isso.
 * `geral` = todos os serviços com consórcio informado no trimestre.
 */
export function perfilPorConsorcio(servicos: Servico[], trimestre: string) {
  const chaves = [...INDICADORES, "iqt"] as string[];
  const doTri = servicos.filter((s) => s.trimestre === trimestre && s.consorcio);
  const montar = (nome: string, lista: Servico[]): PerfilConsorcio => {
    const comIqt = lista.filter((s) => s.notas.iqt !== null);
    return {
      nome,
      servicos: lista.length,
      comIqt: comIqt.length,
      abaixo: comIqt.filter((s) => (s.notas.iqt as number) < NOTA_DE_ALERTA).length,
      notas: Object.fromEntries(chaves.map((c) => [c, ponderada(lista, c)])),
    };
  };
  const porConsorcio = new Map<string, Servico[]>();
  for (const s of doTri) porConsorcio.set(s.consorcio as string, [...(porConsorcio.get(s.consorcio as string) ?? []), s]);
  return {
    consorcios: [...porConsorcio.entries()]
      .map(([nome, lista]) => montar(nome, lista))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    geral: montar("Todos os consórcios", doTri),
  };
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

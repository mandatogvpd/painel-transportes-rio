// "Universo" de cada cartão do painel: de quando a quando são os números, até que dia a fonte tem dado,
// de onde vêm e o que se está contando (linha, viagem, validação, auto de infração...). Pedido da equipe
// (dezembro de 2026): "cada cartão está numa data" e ninguém sabia por quê. Cada fonte chega com um
// atraso diferente, então cada cartão passa a dizer o seu.
//
// Nada é calculado aqui: as datas saem do período gravado em cada resumo (site/public/dados/<aba>/*.json)
// e do meta.json do robô (o mesmo do quadro "Situação dos dados"). Sem a data, o campo some.
import { lerMeta, dataBR, trimestreBR, type Meta } from "./meta";
import { trimestreCurto } from "./linhas";

export interface Universo {
  /** Do que fala esta linha, quando o mesmo bloco mistura fontes (ex.: "Autuações", "Lacres"). */
  sobre?: string;
  /** Período coberto pelos números do cartão, já escrito ("05/11/2026 a 02/12/2026", "3T/2026"). */
  periodo?: string;
  /** Até que dia (ou trimestre) a fonte tem dado, já escrito. */
  dadosAte?: string;
  /** De onde vêm os números. */
  fonte?: string;
  /** O que cada número conta. */
  conta?: string;
}

/** Nomes curtos das fontes, os mesmos em todo o painel. */
export const FONTES = {
  jae: "SMTR – bilhetagem do Jaé",
  jaeReceita: "SMTR – pagamentos do Jaé às empresas",
  subsidio: "SMTR – apuração do subsídio",
  operacao: "SMTR – operação por faixa horária (subsídio)",
  viagens: "SMTR – viagens válidas do monitoramento (GPS)",
  autuacoes: "SMTR – autuações disciplinares",
  lacres: "SMTR – lacres da fiscalização",
  iqt: "SMTR – relatórios trimestrais do IQT",
  cadastroVeiculos: "SMTR – licenciamento de veículos",
  cadastroEstacoes: "SMTR – cadastro de linhas e estações",
  bairros: "Data.Rio – bairros",
} as const;

/** Nome no meta.json de cada fonte diária ou retrato que alimenta o painel. */
export type NomeFonte =
  | "jae_hexagono_dia"
  | "jae_hexagono_linha_dia"
  | "jae_mapa_resumo_dia"
  | "jae_linha_hora_dia"
  | "jae_linha_tipo_dia"
  | "jae_receita_dia"
  | "subsidio_operacao_servico_dia"
  | "subsidio_valor_servico_dia"
  | "subsidio_pico_servico_dia"
  | "autuacoes_servico_dia"
  | "viagens_servico_dia"
  | "regularidade_servico_dia"
  | "viagens_tipo_servico_dia"
  | "lacres"
  | "cadastro_servico_operadora"
  | "cadastro_servicos"
  | "bairros";

let cache: Meta | null | undefined;
function meta(): Meta | null {
  if (cache === undefined) cache = lerMeta();
  return cache;
}

/** Último dia com dado da fonte no meta.json (fonte diária: última data; retrato: data da versão). */
export function ultimaDataDaFonte(nome: NomeFonte): string | null {
  const f = meta()?.fontes.find((x) => x.nome === nome);
  if (!f) return null;
  return (f.tipo === "diaria" ? f.ultima_data : f.versao_de) ?? null;
}

/** "Dados até" de uma fonte do meta.json, já em dd/mm/aaaa. */
export function dadosAteDaFonte(nome: NomeFonte): string | undefined {
  const d = ultimaDataDaFonte(nome);
  return d ? dataBR(d) : undefined;
}

/** Último trimestre do IQT lido pelo robô, como o painel o escreve ("3T/2026"). */
export function dadosAteDoIqt(): string | undefined {
  const u = meta()?.iqt.ultimo;
  return u ? trimestreCurto(u) : undefined;
}

/** Período {inicio, fim} de um resumo, escrito "dd/mm/aaaa a dd/mm/aaaa". */
export function periodoCurto(p?: { inicio: string; fim: string } | null): string | undefined {
  return p ? `${dataBR(p.inicio)} a ${dataBR(p.fim)}` : undefined;
}

/** Primeiro e último mês ("2026-10") de uma lista, escritos "out/2026 a nov/2026". */
export function periodoDeMeses(meses: string[]): string | undefined {
  const ord = [...new Set(meses.filter(Boolean))].sort();
  if (ord.length === 0) return undefined;
  const nome = (m: string) => {
    const [a, n] = m.split("-");
    return `${["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"][Number(n) - 1]}/${a}`;
  };
  return ord.length === 1 ? nome(ord[0]) : `${nome(ord[0])} a ${nome(ord[ord.length - 1])}`;
}

/** Período de trimestres do IQT ("4T/2024 a 3T/2026" ou só "3T/2026"). */
export function periodoDeTrimestres(trimestres: string[]): string | undefined {
  if (trimestres.length === 0) return undefined;
  const [a, b] = [trimestres[0], trimestres[trimestres.length - 1]];
  return a === b ? trimestreCurto(a) : `${trimestreCurto(a)} a ${trimestreCurto(b)}`;
}

/**
 * Monta o universo de um cartão. `periodo` aceita o período de um resumo ({inicio, fim}) ou um texto
 * pronto; `ate` aceita o nome da fonte no meta.json ou um texto pronto. Campo sem dado fica de fora.
 */
export function universo(op: {
  sobre?: string;
  periodo?: { inicio: string; fim: string } | string | null;
  ate?: NomeFonte | { texto: string | undefined };
  fonte?: string;
  conta?: string;
}): Universo {
  const periodo = typeof op.periodo === "string" ? op.periodo : periodoCurto(op.periodo);
  const dadosAte = op.ate === undefined ? undefined : typeof op.ate === "string" ? dadosAteDaFonte(op.ate) : op.ate.texto;
  const u: Universo = {};
  if (op.sobre) u.sobre = op.sobre;
  if (periodo) u.periodo = periodo;
  if (dadosAte) u.dadosAte = dadosAte;
  if (op.fonte) u.fonte = op.fonte;
  if (op.conta) u.conta = op.conta;
  return u;
}

/**
 * Até quando vai cada grupo de fontes, para a explicação do alto do painel. A data de cada grupo é a
 * mais recente entre as suas fontes no meta.json; grupo sem dado fica de fora.
 */
export function datasPorFonte(): { fonte: string; ate: string; frequencia: string }[] {
  const m = meta();
  if (!m) return [];
  const grupos: { fonte: string; nomes: NomeFonte[] }[] = [
    { fonte: "Embarques no Jaé (bilhetagem)", nomes: ["jae_linha_hora_dia", "jae_linha_tipo_dia", "jae_hexagono_dia"] },
    { fonte: "Pagamentos do Jaé às empresas", nomes: ["jae_receita_dia"] },
    { fonte: "Subsídio (apuração da SMTR)", nomes: ["subsidio_valor_servico_dia", "subsidio_operacao_servico_dia"] },
    { fonte: "Viagens do monitoramento (GPS)", nomes: ["viagens_servico_dia"] },
    { fonte: "Autuações (multas)", nomes: ["autuacoes_servico_dia"] },
    { fonte: "Lacres da fiscalização", nomes: ["lacres"] },
  ];
  const saida: { fonte: string; ate: string; frequencia: string }[] = [];
  for (const g of grupos) {
    const fontes = m.fontes.filter((f) => (g.nomes as string[]).includes(f.nome));
    const datas = fontes
      .map((f) => (f.tipo === "diaria" ? f.ultima_data : f.versao_de))
      .filter((d): d is string => !!d)
      .sort();
    if (datas.length === 0) continue;
    saida.push({ fonte: g.fonte, ate: dataBR(datas[datas.length - 1]), frequencia: fontes[0].frequencia });
  }
  if (m.iqt.ultimo) saida.push({ fonte: "Nota das linhas (IQT)", ate: trimestreBR(m.iqt.ultimo), frequencia: "trimestral" });
  return saida;
}

/**
 * Universos do painel de embarques (abas Demanda e BRT, ilha PainelEmbarques): mês a mês, período recente
 * e dia da semana, cada um com o período do seu resumo. Cada número é uma validação na catraca.
 */
export function universosEmbarques(lerPeriodo: (arquivo: string) => { inicio: string; fim: string } | null | undefined, conta: string) {
  const base = { ate: "jae_linha_hora_dia" as const, fonte: FONTES.jae, conta };
  return {
    mensal: universo({ ...base, periodo: lerPeriodo("demanda/mensal.json") }),
    recente: universo({ ...base, periodo: lerPeriodo("demanda/linhas.json") }),
    semana: universo({ ...base, periodo: lerPeriodo("demanda/semana.json") }),
  };
}

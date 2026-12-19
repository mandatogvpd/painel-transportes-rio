// Lê, no build, os arquivos da landing gerados pelo robô (site/public/dados/landing/*.json; ver
// pipeline/src/painel/landing.py e docs/METODOLOGIA-LANDING.md). Aqui só se lê e formata: nenhum
// número é calculado de novo.
import fs from "node:fs";
import path from "node:path";
import { dataBR, numero, pct, periodoBR, posicaoNoRanking, trimestreBR } from "./landing-comum.js";
import type { LinhaRanking, Planejado } from "./landing-comum.js";

export interface PeriodoLanding {
  inicio: string;
  fim: string;
  dias?: Record<string, number>;
  dias_de_referencia?: Record<string, string>;
}

export interface Km {
  pct: number | null;
  km_planejada: number;
  km_rodada_limitada: number;
  dias: number;
  faixas: number;
  faixas_ate_60: number;
}

export interface Ar {
  pct_com_ar: number | null;
  viagens: number;
  com_ar: number;
  ar_com_problema: number;
  sem_ar: number;
  outros: number;
}

export interface IntervaloSentido {
  registrado_min: number;
  planejado_min: number;
  intervalos: number;
  pct_acima_do_dobro: number;
  faixas: number;
  faixas_sem_partida: number;
}

export interface Intervalo {
  razao?: number;
  ida?: IntervaloSentido;
  volta?: IntervaloSentido;
  circular?: IntervaloSentido;
}

export interface Comboio {
  faixas_avaliadas: number;
  faixas_com_indicio: number;
  pct_faixas: number;
  recorrente: boolean;
}

export interface Movimento {
  dias_com_embarque: number;
  dia_util?: number[];
  sabado?: number[];
  domingo?: number[];
}

export interface LinhaLanding {
  codigo: string;
  nome: string | null;
  consorcio: string | null;
  sistema: string;
  codigo_jae: string | null;
  km: Km | null;
  ar: Ar | null;
  /** Pico da manhã (6h às 8h59), o que o ranking usa. */
  intervalo: Intervalo | null;
  /** Pico da tarde (15h às 17h59), calculado como o da manhã. Só na página da linha, sem ranking. */
  intervalo_tarde?: Intervalo | null;
  /** Pós-pico (9h às 11h59, Rodada C), calculado como os picos. Só comparação: sem ranking. */
  intervalo_pos_pico?: Intervalo | null;
  /** Indício de comboio na saída (faixas de pico com a mediana na metade do programado, sem saída a mais). */
  comboio?: Comboio | null;
  movimento: Movimento | null;
  nota: { trimestre: string; nota: number } | null;
  planejado: Planejado | null;
}

export interface Periodos {
  km: PeriodoLanding | null;
  ar: PeriodoLanding | null;
  intervalo: PeriodoLanding | null;
  movimento: PeriodoLanding | null;
  nota: string | null;
}

export interface Criterios {
  dias: number;
  dias_minimos: number;
  viagens_minimas_ar: number;
  intervalos_minimos: number;
  intervalo_planejado_maximo_min: number;
  pico_manha: [number, number];
  pico_tarde?: [number, number];
  pico_pos?: [number, number];
  comboio?: { mediana_maxima: number; partidas_minimas: number; faixas_minimas: number; recorrente: number };
}

export interface DadosLinhas {
  periodos: Periodos;
  criterios: Criterios;
  tipos_viagem: Record<string, { viagens: number; categoria: string }>;
  linhas: Record<string, LinhaLanding>;
}

export interface Cidade {
  periodos: Periodos;
  total_de_linhas: number;
  km_pct: number | null;
  ar_pct_com_ar: number | null;
  embarques_por_dia_onibus: Record<string, number> | null;
  nota_media_ponderada_km: number | null;
  /** Faixas horárias (todas as linhas) e quantas rodaram 60% ou menos do km planejado. */
  km_faixas?: { faixas: number; ate_60: number; pct_ate_60: number | null } | null;
  /** Viagens apuradas da cidade em cada categoria de ar-condicionado. */
  ar_viagens?: {
    viagens: number;
    com_ar: number;
    ar_com_problema: number;
    sem_ar: number;
    outros: number;
  } | null;
  /** Intervalos do pico da manhã (dias úteis) e quantos passaram do dobro do planejado. */
  intervalo_pico?: { intervalos: number; acima_do_dobro: number; pct_acima_do_dobro: number | null } | null;
  /** Média de embarques em ônibus em cada hora (0 a 23), por tipo de dia. */
  embarques_por_hora_onibus?: Record<string, number[]> | null;
}

export type ChaveRanking = "intervalo" | "cumprimento" | "ar";

export interface Ranking {
  titulo: string;
  criterio: string;
  amostra_minima: string;
  maior_e_melhor: boolean;
  periodo: PeriodoLanding | null;
  linhas_ranqueadas: number;
  tamanho: number;
  colunas: string[];
  ordem: LinhaRanking[];
}

export type Rankings = Record<ChaveRanking, Ranking>;

function ler<T>(arquivo: string): T | null {
  const caminho = path.resolve(process.cwd(), "public", "dados", "landing", arquivo);
  if (!fs.existsSync(caminho)) return null;
  return JSON.parse(fs.readFileSync(caminho, "utf-8")) as T;
}

let cache: { dados: DadosLinhas | null; cidade: Cidade | null; rankings: Rankings | null } | undefined;

/** Os arquivos da landing (lidos uma vez por build; são os mesmos para as 400 e tantas páginas). */
export function lerLanding() {
  cache ??= {
    dados: ler<DadosLinhas>("linhas.json"),
    cidade: ler<Cidade>("cidade.json"),
    rankings: ler<Rankings>("rankings.json"),
  };
  return cache;
}

/** Subsídio apurado e cortado × desempenho de cada linha no último mês completo (Rodada C; landing.py). */
export interface SubsidioDaLinha {
  valor_apurado: number;
  viagens_apuradas: number;
  viagens_pagas: number;
  viagens_nao_pagas: number;
  pct_viagens_nao_pagas: number | null;
  viagens_com_glosa: number;
  valor_glosado_tecnologia: number;
  km_planejada: number;
  km_apurada: number;
  pct_km: number | null;
  faixas: number;
  faixas_ate_60: number;
  pct_faixas_ate_60: number | null;
  nome: string | null;
  consorcio: string | null;
}
export interface SubsidioDesempenho {
  periodo: { inicio: string; fim: string; mes: string };
  dados_ate: { valor: string; operacao: string };
  fonte: string;
  linhas: Record<string, SubsidioDaLinha>;
}
let subsidioCache: SubsidioDesempenho | null | undefined;
/** landing/subsidio_desempenho.json (só no build; não vai para a abertura de nenhuma página). */
export function lerSubsidioDesempenho(): SubsidioDesempenho | null {
  if (subsidioCache === undefined) subsidioCache = ler<SubsidioDesempenho>("subsidio_desempenho.json");
  return subsidioCache;
}

/** Ônibus que rodaram na linha: média por dia no período (viagens/linhas.json, o mesmo número da aba Subsídio). */
export interface FrotaDaLinha {
  /** Ônibus diferentes que fizeram viagens na linha em um dia, em média no período. */
  veiculosDia: number;
  /** Viagens por dia, em média no período. */
  viagensDia: number;
  periodo: { inicio: string; fim: string };
  dias: number;
}

let frotaCache: Map<string, FrotaDaLinha> | undefined;

/**
 * Quantos ônibus rodam em cada linha. A frota cadastrada por linha não está nos dados abertos da SMTR: o dado
 * aberto é a contagem de veículos distintos que fizeram viagens na linha em cada dia
 * (`COUNT(DISTINCT id_veiculo)`, pipeline/src/painel/consultas/viagens_servico_dia.sql), e o robô já
 * guarda a média do período em `viagens/linhas.json`. Aqui só se lê.
 */
export function lerFrotaPorLinha(): Map<string, FrotaDaLinha> {
  if (frotaCache) return frotaCache;
  frotaCache = new Map();
  const caminho = path.resolve(process.cwd(), "public", "dados", "viagens", "linhas.json");
  if (!fs.existsSync(caminho)) return frotaCache;
  const bruto = JSON.parse(fs.readFileSync(caminho, "utf-8")) as {
    periodo: { inicio: string; fim: string };
    dias?: number;
    colunas: string[];
    linhas: (string | number | null)[][];
  };
  const col = (nome: string) => bruto.colunas.indexOf(nome);
  const [iServico, iVeiculos, iViagens] = [col("servico"), col("veiculos_dia"), col("viagens_dia")];
  if (iServico < 0 || iVeiculos < 0) return frotaCache;
  for (const l of bruto.linhas) {
    const veiculos = l[iVeiculos];
    if (typeof veiculos !== "number") continue;
    frotaCache.set(String(l[iServico]), {
      veiculosDia: veiculos,
      viagensDia: typeof l[iViagens] === "number" ? (l[iViagens] as number) : 0,
      periodo: bruto.periodo,
      dias: bruto.dias ?? 0,
    });
  }
  return frotaCache;
}

/**
 * Posição da nota da Prefeitura (IQT) da linha entre as linhas do painel com nota no último
 * trimestre. Mesma regra dos rankings: quem tem a mesma nota fica na mesma posição (1º, 2º, 2º, 4º).
 */
export function posicaoDaNota(
  dados: DadosLinhas | null,
  codigo: string,
): { posicao: number; total: number } | null {
  const nota = dados?.linhas[codigo]?.nota?.nota;
  if (!dados || typeof nota !== "number") return null;
  const notas = Object.values(dados.linhas)
    .map((l) => l.nota?.nota)
    .filter((n): n is number => typeof n === "number");
  return { posicao: 1 + notas.filter((n) => n > nota).length, total: notas.length };
}

/** Posição da linha na nota e nos três rankings (null onde ela não entrou: sem dado ou sem amostra). */
export function posicoesDaLinha(dados: DadosLinhas | null, rankings: Rankings | null, codigo: string) {
  const noRanking = (chave: ChaveRanking) => (rankings ? posicaoNoRanking(rankings[chave].ordem, codigo) : null);
  const cortar = (p: { posicao: number; total: number } | null) => (p ? { posicao: p.posicao, total: p.total } : null);
  return {
    nota: posicaoDaNota(dados, codigo),
    km: cortar(noRanking("cumprimento")),
    ar: cortar(noRanking("ar")),
    intervalo: cortar(noRanking("intervalo")),
  };
}

/** Linhas em ordem de código (a mesma da busca e da lista de linhas). */
export function linhasEmOrdem(dados: DadosLinhas | null): LinhaLanding[] {
  if (!dados) return [];
  return Object.values(dados.linhas).sort((a, b) =>
    a.codigo.localeCompare(b.codigo, "pt-BR", { numeric: true }),
  );
}

/** Data mais recente entre os indicadores que a linha tem (para "Dados até ..."). */
export function dataDoDado(linha: LinhaLanding | null, periodos: Periodos | null): string | null {
  if (!periodos) return null;
  const fins = [
    (!linha || linha.km) && periodos.km?.fim,
    (!linha || linha.ar) && periodos.ar?.fim,
    (!linha || linha.intervalo || linha.intervalo_tarde) && periodos.intervalo?.fim,
    (!linha || linha.movimento) && periodos.movimento?.fim,
  ].filter((f): f is string => typeof f === "string");
  return fins.length ? fins.sort().at(-1)! : null;
}

/** "Dados até 23/11/2026" ou, sem indicador diário, o trimestre da nota. */
export function textoDataDoDado(linha: LinhaLanding | null, periodos: Periodos | null): string {
  const fim = dataDoDado(linha, periodos);
  if (fim) return `Dados até ${dataBR(fim)}`;
  const tri = linha?.nota?.trimestre ?? periodos?.nota;
  return tri ? `Dados do ${trimestreBR(tri)}` : "Sem dado no período";
}

/** A mesma data de `textoDataDoDado`, separada em rótulo e valor ("Dados até" + "23/11/2026"), para a faixa do cartão. */
export function dataDoDadoEmPartes(linha: LinhaLanding | null, periodos: Periodos | null): { rotulo: string; valor: string } {
  const fim = dataDoDado(linha, periodos);
  if (fim) return { rotulo: "Dados até", valor: dataBR(fim) };
  const tri = linha?.nota?.trimestre ?? periodos?.nota;
  return tri ? { rotulo: "Dados do", valor: trimestreBR(tri) } : { rotulo: "Dados", valor: "sem dado no período" };
}

/** Nome do sistema sem sigla (o Sistema Rio é o novo modelo; o resto é o sistema atual). */
export function nomeDoSistema(sistema: string): string | null {
  return sistema === "RIO" ? "Sistema Rio (novo modelo de ônibus)" : null;
}

/** Título, descrição e imagem de compartilhamento de uma linha. */
export function metaDaLinha(linha: LinhaLanding, periodos: Periodos | null) {
  const temas = [
    "quantos ônibus estão rodando agora",
    linha.km && "quanto da viagem planejada foi feita",
    linha.ar && "quantas viagens tiveram ar-condicionado",
    linha.movimento && "a que horas mais gente embarca",
    linha.nota && "a nota da Prefeitura",
  ].filter(Boolean) as string[];
  const lista = temas.length > 1 ? `${temas.slice(0, -1).join(", ")} e ${temas.at(-1)}` : temas[0];
  const nome = linha.nome ? ` (${linha.nome})` : "";
  const consorcio = linha.consorcio ? `, do consórcio ${linha.consorcio}` : "";
  return {
    titulo: `Como está a linha ${linha.codigo}?`,
    descricao: `Linha ${linha.codigo}${nome}${consorcio}: ${lista}. ${textoDataDoDado(linha, periodos)}, com dados abertos da Prefeitura do Rio.`,
    imagem: `/linha/${linha.codigo}.png`,
    /** Faixa de dados da imagem do link (/linha/<código>.png): consórcio, nota e data do dado. */
    faixaImagem: [
      ...(linha.consorcio ? [{ rotulo: "Consórcio", valor: linha.consorcio }] : []),
      ...(linha.nota
        ? [
            {
              rotulo: "Nota da Prefeitura",
              valor: numero(linha.nota.nota, 2),
              detalhe: `de 1 · ${trimestreBR(linha.nota.trimestre)}`,
            },
          ]
        : []),
      dataDoDadoEmPartes(linha, periodos),
    ] as { rotulo: string; valor: string; detalhe?: string }[],
  };
}

export { dataBR, numero, pct, periodoBR, trimestreBR };

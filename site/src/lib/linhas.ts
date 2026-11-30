// Lógica da tabela de notas por linha (IQT): filtro, ordenação, variação, CSV e ranking.
// Não usa nada do navegador nem do Node, para rodar igual no build e na página.
// Os números são os publicados pela SMTR; nada é recalculado, só organizado.

export const INDICADORES = ["ia", "ifpa", "imf", "ir", "id", "iac", "isu"] as const;
export type Indicador = (typeof INDICADORES)[number];
export type Chave = Indicador | "iqt";

export const NOTA_DE_ALERTA = 0.8;

export interface Servico {
  trimestre: string;
  servico: string;
  consorcio: string | null;
  /** Empresas que operam o serviço hoje (cadastro da SMTR), separadas por "; ". Não vem do IQT. */
  empresas: string | null;
  /** De onde veio `empresas`: "cadastro" (operadoras da SMTR) ou "receita" (quem recebeu pelas passagens). */
  empresasFonte: string | null;
  km: number | null;
  notas: Record<Chave, number | null>;
}

export interface Bruto {
  colunas: string[];
  linhas: (string | number | null)[][];
}

export function paraServicos(bruto: Bruto): Servico[] {
  const col = (nome: string) => bruto.colunas.indexOf(nome);
  const iTri = col("trimestre");
  const iServ = col("servico");
  const iCons = col("consorcio"); // só existe de 2026 em diante
  const iEmp = col("empresas");
  const iEmpFonte = col("empresas_fonte");
  const iKm = col("km_planejada");
  const iNotas = [...INDICADORES, "iqt" as const].map((c) => [c, col(c)] as const);
  return bruto.linhas.map((l) => {
    const notas = {} as Record<Chave, number | null>;
    for (const [c, i] of iNotas) notas[c] = l[i] === null || l[i] === undefined ? null : Number(l[i]);
    return {
      trimestre: String(l[iTri]),
      servico: String(l[iServ]),
      consorcio: iCons >= 0 && l[iCons] ? String(l[iCons]) : null,
      empresas: iEmp >= 0 && l[iEmp] ? String(l[iEmp]) : null,
      empresasFonte: iEmpFonte >= 0 && l[iEmpFonte] ? String(l[iEmpFonte]) : null,
      km: l[iKm] === null || l[iKm] === undefined ? null : Number(l[iKm]),
      notas,
    };
  });
}

export function trimestresDe(servicos: Servico[]): string[] {
  return [...new Set(servicos.map((s) => s.trimestre))].sort();
}

// ---------------------------------------------------------------- formatação

export function numeroBR(valor: number, casas = 2): string {
  return valor.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });
}

export function trimestreCurto(codigo: string): string {
  const [ano, tri] = codigo.split("T");
  return `${tri}T/${ano}`;
}

function esc(texto: string): string {
  return texto
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

// ---------------------------------------------------------------- filtro e ordenação

export type Faixa = "todas" | "abaixo" | "entre" | "acima";

export const FAIXAS: Record<Faixa, string> = {
  todas: "Todas as notas",
  abaixo: "Abaixo de 0,80",
  entre: "De 0,80 a 0,89",
  acima: "0,90 ou mais",
};

export function naFaixa(iqt: number | null, faixa: Faixa): boolean {
  if (faixa === "todas") return true;
  if (iqt === null) return false;
  if (faixa === "abaixo") return iqt < NOTA_DE_ALERTA;
  if (faixa === "entre") return iqt >= NOTA_DE_ALERTA && iqt < 0.9;
  return iqt >= 0.9;
}

export interface Filtro {
  trimestre: string;
  busca: string;
  faixa: Faixa;
  consorcio: string; // "" = todos
  /** Uma empresa; o serviço entra se ela estiver entre as empresas dele. "" ou ausente = todas. */
  empresa?: string;
}

/** Separa o campo `empresas` ("A; B") nas empresas individuais. */
export function listaDeEmpresas(s: Servico): string[] {
  return s.empresas ? s.empresas.split("; ").filter(Boolean) : [];
}

export function filtrar(servicos: Servico[], f: Filtro): Servico[] {
  const busca = f.busca.trim().toLowerCase();
  return servicos.filter(
    (s) =>
      s.trimestre === f.trimestre &&
      (busca === "" ||
        s.servico.toLowerCase().includes(busca) ||
        (s.empresas ?? "").toLowerCase().includes(busca)) &&
      naFaixa(s.notas.iqt, f.faixa) &&
      (f.consorcio === "" || s.consorcio === f.consorcio) &&
      (!f.empresa || listaDeEmpresas(s).includes(f.empresa)),
  );
}

export type ChaveOrdem = "servico" | "consorcio" | "empresas" | "km" | "variacao" | Chave;

function valorDe(
  s: Servico,
  chave: ChaveOrdem,
  variacao?: Map<string, number | null>,
): string | number | null {
  if (chave === "servico") return s.servico;
  if (chave === "consorcio") return s.consorcio;
  if (chave === "empresas") return s.empresas;
  if (chave === "km") return s.km;
  if (chave === "variacao") return variacao?.get(`${s.trimestre}|${s.servico}`) ?? null;
  return s.notas[chave];
}

const comparaTexto = new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" });

/**
 * Ordena sem mexer na lista original. Valores vazios (N.A., sem consórcio, sem variação) vão
 * sempre para o fim. Para ordenar pela variação, passe o mapa de `variacoes()`.
 */
export function ordenar(
  lista: Servico[],
  chave: ChaveOrdem,
  dir: "asc" | "desc",
  variacao?: Map<string, number | null>,
): Servico[] {
  const sinal = dir === "asc" ? 1 : -1;
  return [...lista].sort((a, b) => {
    const va = valorDe(a, chave, variacao);
    const vb = valorDe(b, chave, variacao);
    if (va === null && vb === null) return comparaTexto.compare(a.servico, b.servico);
    if (va === null) return 1;
    if (vb === null) return -1;
    const c =
      typeof va === "number" && typeof vb === "number"
        ? va - vb
        : comparaTexto.compare(String(va), String(vb));
    return c !== 0 ? c * sinal : comparaTexto.compare(a.servico, b.servico);
  });
}

// ---------------------------------------------------------------- variação

/** Variação do IQT em relação ao trimestre anterior, por serviço (chave "trimestre|serviço"). */
export function variacoes(servicos: Servico[]): Map<string, number | null> {
  const trimestres = trimestresDe(servicos);
  const iqtDe = new Map(servicos.map((s) => [`${s.trimestre}|${s.servico}`, s.notas.iqt]));
  const saida = new Map<string, number | null>();
  for (const s of servicos) {
    const i = trimestres.indexOf(s.trimestre);
    const anterior = i > 0 ? iqtDe.get(`${trimestres[i - 1]}|${s.servico}`) : undefined;
    const atual = s.notas.iqt;
    saida.set(
      `${s.trimestre}|${s.servico}`,
      atual === null || anterior === undefined || anterior === null
        ? null
        : Math.round((atual - anterior) * 100) / 100,
    );
  }
  return saida;
}

// ---------------------------------------------------------------- linha da tabela (HTML)

function celulaNota(v: number | null, destaque: boolean): string {
  if (v === null) return '<span title="não aplicável: fica fora da média">N.A.</span>';
  const texto = numeroBR(v);
  const acima = v > 1 ? `<sup title="Valor acima de 1,00, como publicado pela SMTR">*</sup><span class="visualmente-oculto"> (acima de 1,00, como publicado)</span>` : "";
  if (destaque && v < NOTA_DE_ALERTA) {
    return `<span class="nota nota--baixa"><span aria-hidden="true">⚠</span> ${texto}<span class="visualmente-oculto"> (abaixo de ${numeroBR(NOTA_DE_ALERTA)})</span></span>`;
  }
  return destaque ? `<span class="nota">${texto}</span>${acima}` : `${texto}${acima}`;
}

export function celulaVariacao(v: number | null | undefined): string {
  if (v === null || v === undefined) return '<span title="sem nota do mesmo serviço no trimestre anterior">—</span>';
  if (v > 0)
    return `<span class="variacao variacao--sobe"><span aria-hidden="true">▲</span> +${numeroBR(v)}<span class="visualmente-oculto"> (subiu)</span></span>`;
  if (v < 0)
    return `<span class="variacao variacao--desce"><span aria-hidden="true">▼</span> −${numeroBR(Math.abs(v))}<span class="visualmente-oculto"> (caiu)</span></span>`;
  return `<span class="variacao"><span aria-hidden="true">＝</span> ${numeroBR(0)}<span class="visualmente-oculto"> (igual)</span></span>`;
}

/** Empresa(s) do serviço. † marca as que vêm da receita (o cadastro não resolveu o serviço). */
function celulaEmpresa(s: Servico): string {
  if (!s.empresas) return '<span title="nem o cadastro da SMTR nem os pagamentos do Jaé informam a empresa deste serviço">—</span>';
  if (s.empresasFonte === "receita")
    return `${esc(s.empresas)} <span title="Sem vínculo ativo no cadastro da SMTR: empresa(s) que receberam pelas passagens deste serviço no trimestre do relatório"><span aria-hidden="true">†</span><span class="visualmente-oculto"> (pela receita, não pelo cadastro)</span></span>`;
  return esc(s.empresas);
}

/** Uma linha <tr>. O mesmo texto serve ao build (sem JavaScript) e à página (com filtros). */
export function linhaHtml(s: Servico, variacao: number | null | undefined): string {
  const notas = INDICADORES.map((c) => `<td class="num">${celulaNota(s.notas[c], false)}</td>`).join("");
  return (
    `<tr><th scope="row" class="sigla">${esc(s.servico)}</th>` +
    `<td>${s.consorcio ? esc(s.consorcio) : '<span title="o relatório deste trimestre não informa o consórcio">—</span>'}</td>` +
    `<td>${celulaEmpresa(s)}</td>` +
    `<td class="num">${s.km === null ? "—" : numeroBR(s.km)}</td>` +
    notas +
    `<td class="num">${celulaNota(s.notas.iqt, true)}</td>` +
    `<td class="num">${celulaVariacao(variacao)}</td></tr>`
  );
}

// ---------------------------------------------------------------- CSV

/** CSV para Excel em português: ";" como separador, vírgula decimal e BOM no começo. */
export function csv(lista: Servico[], variacao: Map<string, number | null>): string {
  const campo = (v: string | number | null) => (v === null ? "" : String(v));
  const num = (v: number | null) => (v === null ? "N.A." : numeroBR(v).replace(".", ""));
  const cab = ["trimestre", "servico", "consorcio", "empresas", "empresas_fonte", "km_planejada", ...INDICADORES.map((i) => i.toUpperCase()), "IQT", "variacao_iqt"];
  const linhas = lista.map((s) => {
    const v = variacao.get(`${s.trimestre}|${s.servico}`);
    return [
      s.trimestre,
      s.servico,
      campo(s.consorcio),
      campo(s.empresas),
      campo(s.empresasFonte),
      s.km === null ? "" : numeroBR(s.km).replace(/\./g, ""),
      ...INDICADORES.map((i) => num(s.notas[i])),
      num(s.notas.iqt),
      v === null || v === undefined ? "" : numeroBR(v).replace(".", ""),
    ]
      .map((x) => `"${String(x).replaceAll('"', '""')}"`)
      .join(";");
  });
  return "﻿" + [cab.map((x) => `"${x}"`).join(";"), ...linhas].join("\r\n") + "\r\n";
}

// ---------------------------------------------------------------- ranking

export interface Ranking {
  itens: Servico[];
  /** Empate na borda da lista: quantos serviços têm a mesma nota e quantos aparecem. */
  empate: { valor: number; quantidade: number; mostrados: number } | null;
}

/**
 * Os `limite` piores ou melhores serviços em uma nota. Serviços sem nota (N.A.) ficam de fora.
 * Empate na borda: entra todo mundo se couber em `maxLista`; senão mostra os de maior km
 * planejada e informa quantos empataram (muitas notas máximas são 1,00, por exemplo).
 */
export function ranking(
  lista: Servico[],
  chave: Chave,
  lado: "piores" | "melhores",
  limite = 10,
  maxLista = 20,
): Ranking {
  const sinal = lado === "piores" ? 1 : -1;
  const comNota = lista
    .filter((s) => s.notas[chave] !== null)
    .sort(
      (a, b) =>
        sinal * ((a.notas[chave] as number) - (b.notas[chave] as number)) ||
        (b.km ?? 0) - (a.km ?? 0) ||
        comparaTexto.compare(a.servico, b.servico),
    );
  if (comNota.length === 0) return { itens: [], empate: null };
  const corte = comNota[Math.min(limite, comNota.length) - 1].notas[chave] as number;
  const antes = comNota.filter((s) => sinal * ((s.notas[chave] as number) - corte) < 0);
  const empatados = comNota.filter((s) => s.notas[chave] === corte);
  if (antes.length + empatados.length <= maxLista) {
    return { itens: [...antes, ...empatados], empate: null };
  }
  const mostrados = Math.max(limite - antes.length, 0);
  return {
    itens: [...antes, ...empatados.slice(0, mostrados)],
    empate: { valor: corte, quantidade: empatados.length, mostrados },
  };
}

// "Meus gastos" (Menu do mapa): tarifas de 2026, regra de integração do Jaé e contas de gasto. Tudo roda no
// aparelho, sem servidor, e as funções daqui são puras (sem DOM nem localStorage), por isso testáveis no Node.
// O armazenamento fica em mapa-gastos-armazem.js; a tela, em components/ilhas/MeusGastos.jsx.
//
// TARIFAS E FONTES. Os valores abaixo foram INFORMADOS PELO GABINETE em 10/12/2026; conferir no ato oficial.
// O Painel não verificou os decretos nem as deliberações: os números e os nomes dos atos são os que o gabinete passou.
//  - Ônibus, BRT e VLT municipais: R$ 5,00 (Decreto Rio nº 57.473/2025).
//  - Trem (SuperVia): R$ 7,60 (Deliberação Agetransp nº 1.687/2025).
//  - MetrôRio: R$ 7,90 (Decreto Estadual nº 50.208/2026).
//  - Barcas (Araribóia, Cocotá e Paquetá): R$ 5,00 (Decreto Estadual nº 50.087/2026). Nota do gabinete: Charitas
//    custa R$ 7,70, e a Tarifa Social estadual, R$ 5,00. Esses dois valores ficam na nota recolhível das barcas, não como transporte do combo.
//  - Regra do Jaé (Bilhete Único Carioca): transportes.prefeitura.rio/integracoes (informada pelo gabinete).
//
// REGRA DO JAÉ (corrigida; a antiga "1 tarifa a cada 4 viagens" foi removida). Cada TRAJETO (uma ida OU uma volta,
// numa janela de até 3 horas) paga UMA tarifa de R$ 5,00, que cobre:
//   - até 2 viagens municipais (ônibus, VLT, vans), ou
//   - até 3 viagens municipais se o trajeto incluir BRT.
// Ida e volta são trajetos diferentes: ida + volta integradas no dia = 2 tarifas = R$ 10,00 por dia.
//
// COMBOS DE TRAJETO (rodada de 11/12/2026; substitui a antiga "sequência do dia" com a marca "mais de 3 h depois").
// A pessoa monta BLOCOS independentes: a IDA (ex.: Casa → Trabalho), a VOLTA (ex.: Trabalho → Casa) e, se quiser, até
// 4 trajetos EXTRAS com nome (faculdade, academia...). Cada bloco é uma lista ordenada de transportes e vale
// UM trajeto, isto é, UMA janela de 3 horas: por isso não há marca de intervalo. Dentro do bloco (agruparTrajetos):
//   1. Transporte MUNICIPAL (ônibus, BRT, VLT) entra na tarifa aberta se couber no limite: no máximo 2 viagens, ou 3 se
//      alguma delas (contando a nova) for BRT. Se estourar, a tarifa fecha e esse transporte abre outra. O BRT entra na
//      conta quando chega: ônibus + ônibus + BRT cabem juntos (limite 3).
//   2. Metrô, trem e barcas NÃO integram: pagam a tarifa própria, cada um, e fecham a tarifa municipal aberta. O ônibus
//      seguinte abre outra. Descontos de integração entre esses modais e o ônibus, se existirem, não entram na conta.
// Exemplos: Ida = Ônibus + Metrô = R$ 5,00 + R$ 7,90 = R$ 12,90; Volta = BRT + Ônibus + Ônibus = R$ 5,00 (3 viagens com BRT).
// O total do dia é Ida + Volta + extras, e o "Dia completo" lança esse total de uma vez no histórico.
//
// DATAS. "Hoje", "semana" e "mês" usam a data de Brasília (America/Sao_Paulo), não a do aparelho. A semana vai de
// segunda a domingo. Os valores em dinheiro são somados em centavos (inteiros) para não acumular erro de ponto flutuante.

export const FUSO = "America/Sao_Paulo";
export const SEMANAS_NO_MES = 52 / 12; // 52 semanas por ano / 12 meses
export const VALOR_MAXIMO = 9999.99; // maior valor aceito em um lançamento avulso
export const LIMITE_LANCAMENTOS = 2000; // acima disso, os mais antigos saem (protege o espaço do aparelho)
export const MAX_TRANSPORTES_POR_TRAJETO = 6; // transportes de uma ida, de uma volta ou de um trajeto extra
export const MAX_TRAJETOS_EXTRAS = 4; // trajetos extras com nome (faculdade, academia...)
export const NOME_MAXIMO_TRAJETO = 24; // letras do nome de um trajeto extra

// Regra do Jaé (Bilhete Único Carioca). Fonte: transportes.prefeitura.rio/integracoes (informada pelo gabinete).
export const TARIFA_MUNICIPAL = 5;
export const VIAGENS_POR_TARIFA_JAE = 2; // viagens municipais cobertas por uma tarifa em um trajeto sem BRT
export const VIAGENS_POR_TARIFA_JAE_COM_BRT = 3; // idem, se o trajeto incluir BRT
export const JANELA_JAE_HORAS = 3; // duração do trajeto (ida OU volta) para a integração

/** Transportes que a pessoa pode escolher em cada trajeto. `municipal`: entra na integração do Jaé; `brt`: libera a 3ª viagem. */
export const MODAIS_TARIFA = [
  { id: "onibus", rotulo: "Ônibus", tarifa: TARIFA_MUNICIPAL, municipal: true, brt: false },
  { id: "brt", rotulo: "BRT", tarifa: TARIFA_MUNICIPAL, municipal: true, brt: true },
  { id: "vlt", rotulo: "VLT", tarifa: TARIFA_MUNICIPAL, municipal: true, brt: false },
  { id: "metro", rotulo: "Metrô", tarifa: 7.9, municipal: false, brt: false },
  { id: "trem", rotulo: "Trem", tarifa: 7.6, municipal: false, brt: false },
  { id: "barcas", rotulo: "Barcas", tarifa: 5, municipal: false, brt: false },
];

/** Botões de um toque do bloco "Lançar um gasto". */
export const ATALHOS_LANCAMENTO = [
  { id: "municipal", rotulo: "Ônibus/BRT/VLT", valor: TARIFA_MUNICIPAL },
  { id: "trem", rotulo: "Trem (SuperVia)", valor: 7.6 },
  { id: "metro", rotulo: "MetrôRio", valor: 7.9 },
  { id: "barcas", rotulo: "Barcas", valor: 5 },
];

/** Tarifas das barcas que não têm botão próprio (nota recolhível). Informadas pelo gabinete em 10/12/2026. */
export const OUTRAS_TARIFAS_BARCAS = [
  { id: "charitas", rotulo: "Barcas, linha Charitas", valor: 7.7 },
  { id: "social", rotulo: "Tarifa Social estadual", valor: 5 },
];

// ------------------------------------------------------------------------------------------------ dinheiro

const formatoReais = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/** 12.5 -> "R$ 12,50". */
export const reais = (v) => formatoReais.format(Number.isFinite(v) ? v : 0);

const emCentavos = (v) => Math.round((Number(v) || 0) * 100);
const deCentavos = (c) => c / 100;

/**
 * Lê o que a pessoa digitou ("12,50", "R$ 1.234,56", "5.5", "7"). Devolve { valor } ou { erro } (texto pronto para a tela).
 * Vírgula é o decimal do Brasil; o ponto vale como milhar quando tem 3 dígitos depois dele ("1.234" = 1234)
 * e como decimal nos outros casos ("12.50"). Aceita até 2 casas decimais, mais que zero e no máximo R$ 9.999,99.
 */
export function lerValor(texto) {
  const bruto = String(texto ?? "").replace(/R\$/gi, "").replace(/\s/g, "");
  if (bruto === "") return { erro: "Digite um valor, como 12,50." };
  if (/^[-−]/.test(bruto)) return { erro: "O valor precisa ser maior que zero." };
  if (!/^\d[\d.,]*$/.test(bruto)) return { erro: "Use só números, vírgula ou ponto, como 12,50." };
  let inteiro;
  let decimal = "";
  const virgula = bruto.lastIndexOf(",");
  if (virgula >= 0) {
    inteiro = bruto.slice(0, virgula);
    decimal = bruto.slice(virgula + 1);
    if (!/^(\d{1,3}(\.\d{3})+|\d+)$/.test(inteiro) || !/^\d{1,2}$/.test(decimal)) {
      return { erro: /^\d{3,}$/.test(decimal) ? "Use no máximo 2 casas depois da vírgula, como 12,50." : "Número inválido. Use um formato como 12,50." };
    }
    inteiro = inteiro.replace(/\./g, "");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(bruto)) {
    inteiro = bruto.replace(/\./g, "");
  } else if (/^\d+(\.\d{1,2})?$/.test(bruto)) {
    [inteiro, decimal = ""] = bruto.split(".");
  } else {
    return { erro: "Número inválido. Use um formato como 12,50." };
  }
  const valor = Number(`${inteiro}.${decimal || "0"}`);
  if (!Number.isFinite(valor)) return { erro: "Número inválido. Use um formato como 12,50." };
  if (valor <= 0) return { erro: "O valor precisa ser maior que zero." };
  if (valor > VALOR_MAXIMO) return { erro: `O valor máximo é ${reais(VALOR_MAXIMO)}.` };
  return { valor: Math.round(valor * 100) / 100 };
}

export const AVISO_FONTES = "Valores e regras informados pelo gabinete em 10/12/2026; conferir no ato oficial. O Painel não verificou os decretos.";

/** "De onde vêm as tarifas": cada item com o ato informado pelo gabinete. */
export const FONTES_TARIFAS = [
  { id: "municipal", titulo: `Ônibus, BRT e VLT: ${reais(TARIFA_MUNICIPAL)}`, ato: "Decreto Rio nº 57.473/2025" },
  { id: "trem", titulo: `Trem (SuperVia): ${reais(7.6)}`, ato: "Deliberação Agetransp nº 1.687/2025" },
  { id: "metro", titulo: `MetrôRio: ${reais(7.9)}`, ato: "Decreto Estadual nº 50.208/2026" },
  {
    id: "barcas",
    titulo: `Barcas (Araribóia, Cocotá e Paquetá): ${reais(5)}`,
    ato: "Decreto Estadual nº 50.087/2026",
    nota: `Charitas custa ${reais(7.7)} e a Tarifa Social estadual, ${reais(5)}.`,
  },
  { id: "jae", titulo: "Integração do Jaé (Bilhete Único Carioca)", ato: "transportes.prefeitura.rio/integracoes" },
];

// ------------------------------------------------------------------------------------------------ datas (Brasília)

const formatoData = new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit" });
const formatoMes = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, month: "long" });
const formatoDiaHora = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** Data civil de Brasília de um instante (Date ou texto ISO): { ano, mes (1 a 12), dia }; null se a data for inválida. */
export function dataEmBrasilia(instante) {
  const d = instante instanceof Date ? instante : new Date(instante);
  if (Number.isNaN(d.getTime())) return null;
  const p = Object.fromEntries(formatoData.formatToParts(d).map((x) => [x.type, x.value]));
  return { ano: Number(p.year), mes: Number(p.month), dia: Number(p.day) };
}

const numeroDoDia = ({ ano, mes, dia }) => Math.round(Date.UTC(ano, mes - 1, dia) / 86_400_000);
/** Dia da semana com a segunda-feira em 0 (e o domingo em 6), a partir do número do dia. */
const posicaoNaSemana = (numero) => (new Date(numero * 86_400_000).getUTCDay() + 6) % 7;

/** "Dezembro até agora": o mês atual (de Brasília) por extenso, com a primeira letra maiúscula. */
export function rotuloDoMes(agora = new Date()) {
  const nome = formatoMes.format(agora instanceof Date ? agora : new Date(agora));
  return `${nome.charAt(0).toUpperCase()}${nome.slice(1)} até agora`;
}

/** "10/12, 14:32" (data e hora de Brasília) para o histórico. Instante inválido -> "". */
export function dataHoraCurta(instante) {
  const d = instante instanceof Date ? instante : new Date(instante);
  if (Number.isNaN(d.getTime())) return "";
  const p = Object.fromEntries(formatoDiaHora.formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}, ${p.hour}:${p.minute}`;
}

// ------------------------------------------------------------------------------------------------ lançamentos

/** Identificador curto e único o bastante para um aparelho só. */
export function novoId() {
  const uuid = globalThis.crypto?.randomUUID?.();
  return uuid ? uuid.slice(0, 13) : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/** { id, valor (reais, 2 casas), rotulo, em (ISO) }. `valor` já deve ter passado por lerValor ou vir de um atalho. */
export function criarLancamento({ valor, rotulo }, agora = new Date(), id = novoId()) {
  return { id, valor: Math.round(Number(valor) * 100) / 100, rotulo: String(rotulo ?? "").trim().slice(0, 40) || "Outro valor", em: agora.toISOString() };
}

/** Acrescenta um lançamento (lista nova). Acima do limite, descarta os mais antigos. */
export function adicionarLancamento(lista, lancamento) {
  const nova = [...lista, lancamento];
  return nova.length > LIMITE_LANCAMENTOS ? nova.slice(nova.length - LIMITE_LANCAMENTOS) : nova;
}

export const removerLancamento = (lista, id) => lista.filter((l) => l.id !== id);

/** Tira o lançamento mais recente (por data; em empate, o último incluído). */
export function desfazerUltimo(lista) {
  let alvo = -1;
  let melhor = -Infinity;
  lista.forEach((l, i) => {
    const t = new Date(l.em).getTime();
    if (t >= melhor) {
      melhor = t;
      alvo = i;
    }
  });
  if (alvo < 0) alvo = lista.length - 1;
  return lista.filter((_, i) => i !== alvo);
}

/** Do mais recente para o mais antigo (cópia). */
export function maisRecentesPrimeiro(lista) {
  return lista.map((l, i) => [l, i]).sort(([a, i], [b, j]) => new Date(b.em).getTime() - new Date(a.em).getTime() || j - i).map(([l]) => l);
}

/** Aceita qualquer coisa vinda do armazenamento e devolve só lançamentos válidos (valor, data e texto conferidos). */
export function normalizarLancamentos(bruto) {
  const itens = Array.isArray(bruto) ? bruto : Array.isArray(bruto?.itens) ? bruto.itens : [];
  const vistos = new Set();
  const lista = [];
  for (const l of itens) {
    if (!l || typeof l !== "object" || typeof l.em !== "string" || Number.isNaN(new Date(l.em).getTime())) continue;
    const valor = Number(l.valor);
    if (!Number.isFinite(valor) || valor <= 0 || valor > VALOR_MAXIMO) continue;
    const id = typeof l.id === "string" && l.id && !vistos.has(l.id) ? l.id : novoId();
    vistos.add(id);
    lista.push({ id, valor: Math.round(valor * 100) / 100, rotulo: String(l.rotulo ?? "").trim().slice(0, 40) || "Outro valor", em: new Date(l.em).toISOString() });
  }
  return lista.length > LIMITE_LANCAMENTOS ? lista.slice(lista.length - LIMITE_LANCAMENTOS) : lista;
}

function somarCentavos(lista, noPeriodo) {
  let c = 0;
  for (const l of lista) {
    const data = dataEmBrasilia(l.em);
    if (data && noPeriodo(data)) c += emCentavos(l.valor);
  }
  return c;
}

/** Quanto foi lançado no mês de `agora` (data de Brasília). */
export function totalDoMes(lista, agora = new Date()) {
  const a = dataEmBrasilia(agora);
  return deCentavos(somarCentavos(lista, (d) => d.ano === a.ano && d.mes === a.mes));
}

/** Quanto foi lançado na semana de `agora`, de segunda a domingo (data de Brasília). */
export function totalDaSemana(lista, agora = new Date()) {
  const hoje = numeroDoDia(dataEmBrasilia(agora));
  const inicio = hoje - posicaoNaSemana(hoje);
  return deCentavos(somarCentavos(lista, (d) => {
    const n = numeroDoDia(d);
    return n >= inicio && n <= inicio + 6;
  }));
}

/** Quanto foi lançado hoje (data de Brasília). */
export function totalDeHoje(lista, agora = new Date()) {
  const hoje = numeroDoDia(dataEmBrasilia(agora));
  return deCentavos(somarCentavos(lista, (d) => numeroDoDia(d) === hoje));
}

/** { mes, semana, hoje, rotuloMes } em reais, para o cartão-resumo. */
export function totaisDosLancamentos(lista, agora = new Date()) {
  return { mes: totalDoMes(lista, agora), semana: totalDaSemana(lista, agora), hoje: totalDeHoje(lista, agora), rotuloMes: rotuloDoMes(agora) };
}

// ------------------------------------------------------------------------------------------------ transportes de um trajeto

const modalPorId = new Map(MODAIS_TARIFA.map((m) => [m.id, m]));
export const modalDe = (id) => modalPorId.get(id) ?? null;

/** Quantas viagens municipais uma tarifa do Jaé cobre no trajeto: 2, ou 3 se o trajeto tiver BRT. */
export const limiteDoTrajeto = (temBrt) => (temBrt ? VIAGENS_POR_TARIFA_JAE_COM_BRT : VIAGENS_POR_TARIFA_JAE);

/**
 * Agrupa os transportes de UM trajeto (uma ida, uma volta ou um extra: uma janela de 3 h), na ordem, em tarifas cobradas.
 * Cada item: { modal }. Devolve uma lista de { tipo: 'jae' | 'proprio', indices (posições dos itens), modais, viagens, temBrt,
 * limite, tarifa, integrado (true se mais de uma viagem divide a tarifa) }. Modal desconhecido é ignorado.
 * A regra completa está no cabeçalho deste arquivo.
 */
export function agruparTrajetos(trechos) {
  const trajetos = [];
  let aberto = null; // tarifa municipal que ainda pode receber viagens
  (trechos ?? []).forEach((trecho, indice) => {
    const m = modalDe(trecho?.modal);
    if (!m) return;
    if (!m.municipal) {
      aberto = null;
      trajetos.push({ tipo: "proprio", indices: [indice], modais: [m.id], viagens: 1, temBrt: false, limite: 1, tarifa: m.tarifa, integrado: false });
      return;
    }
    const cabe = aberto && aberto.indices.length + 1 <= limiteDoTrajeto(aberto.temBrt || m.brt);
    if (cabe) {
      aberto.indices.push(indice);
      aberto.modais.push(m.id);
      aberto.temBrt = aberto.temBrt || m.brt;
    } else {
      aberto = { tipo: "jae", indices: [indice], modais: [m.id], viagens: 1, temBrt: m.brt, limite: 0, tarifa: TARIFA_MUNICIPAL, integrado: false };
      trajetos.push(aberto);
    }
  });
  for (const t of trajetos) {
    if (t.tipo !== "jae") continue;
    t.viagens = t.indices.length;
    t.limite = limiteDoTrajeto(t.temBrt);
    t.integrado = t.viagens > 1;
  }
  return trajetos;
}

/**
 * O gasto de um trajeto (ou de uma sequência de transportes). `trajetos` são as tarifas cobradas; `semIntegracao` é o que
 * a pessoa pagaria se cada transporte cobrasse a sua tarifa; `economia` é a diferença (o que a integração do Jaé poupa).
 * Valores em reais.
 */
export function calcularDia(trechos) {
  const trajetos = agruparTrajetos(trechos);
  const total = trajetos.reduce((c, t) => c + emCentavos(t.tarifa), 0);
  const separado = trajetos.reduce((c, t) => c + t.modais.reduce((s, id) => s + emCentavos(modalDe(id).tarifa), 0), 0);
  return {
    trajetos,
    cobrancas: trajetos.length,
    viagens: trajetos.reduce((n, t) => n + t.viagens, 0),
    total: deCentavos(total),
    semIntegracao: deCentavos(separado),
    economia: deCentavos(separado - total),
    integracaoAplicada: trajetos.some((t) => t.integrado),
    temMunicipal: trajetos.some((t) => t.tipo === "jae"),
  };
}

/** O gasto de UM bloco do combo (ida, volta ou extra): calcularDia mais `vazio` (nenhum transporte escolhido). */
export function calcularTrajeto(trechos) {
  const r = calcularDia(trechos);
  return { ...r, vazio: r.viagens === 0 };
}

/** Dias por semana: inteiro de 1 a 7 (o padrão é 5). */
export function limitarDias(dias) {
  if (dias == null || dias === "") return 5;
  const n = Math.floor(Number(dias));
  return Number.isFinite(n) ? Math.min(7, Math.max(1, n)) : 5;
}

/** O gasto de um dia projetado para a semana (dias por semana) e para o mês (52/12 semanas). Valores em reais. */
export function projetarDia(totalDoDia, diasPorSemana) {
  const dias = limitarDias(diasPorSemana);
  const semanal = emCentavos(totalDoDia) * dias;
  return { dias, diario: deCentavos(emCentavos(totalDoDia)), semanal: deCentavos(semanal), mensal: deCentavos(Math.round(semanal * SEMANAS_NO_MES)) };
}

// ------------------------------------------------------------------------------------------------ combos de trajeto

/** Combos: { ida: { trechos }, volta: { trechos }, extras: [{ id, nome, trechos }] }; cada trecho é { id, modal }. */
export const combosVazios = () => ({ ida: { trechos: [] }, volta: { trechos: [] }, extras: [] });

/** O que a pessoa montou: pelo menos um transporte em algum bloco. */
export const temCombo = (combos) => [combos?.ida, combos?.volta, ...(combos?.extras ?? [])].some((b) => (b?.trechos?.length ?? 0) > 0);

/** Há algo para o "Limpar tudo" apagar (lançamentos, transportes escolhidos ou trajetos extras)? */
export const temAlgoParaLimpar = (lancamentos, combos) => lancamentos.length > 0 || temCombo(combos) || (combos?.extras?.length ?? 0) > 0;

/** Nome de um trajeto extra na tela: o que a pessoa escreveu, ou "Outro trajeto N" (N começa em 1). */
export const nomeDoExtra = (nome, posicao) => String(nome ?? "").trim() || `Outro trajeto ${posicao + 1}`;

/** Acrescenta um transporte ao fim do trajeto (lista nova). Transporte desconhecido ou trajeto cheio: devolve a mesma lista. */
export function adicionarTransporte(trechos, modal, id = novoId()) {
  if (!modalPorId.has(modal) || trechos.length >= MAX_TRANSPORTES_POR_TRAJETO) return trechos;
  return [...trechos, { id, modal }];
}

export const removerTransporte = (trechos, id) => trechos.filter((t) => t.id !== id);

/** Um trajeto extra novo (sem transportes), com nome opcional. */
export const novoExtra = (nome = "") => ({ id: novoId(), nome: String(nome).slice(0, NOME_MAXIMO_TRAJETO), trechos: [] });

/**
 * O gasto do dia a partir dos combos: o valor isolado da Ida, da Volta e de cada extra (a regra do Jaé vale dentro de cada
 * um, que é uma janela de 3 h) e o total do dia (Ida + Volta + extras), mais a projeção por semana e por mês.
 */
export function calcularCombos(combos, diasPorSemana) {
  const ida = calcularTrajeto(combos.ida.trechos);
  const volta = calcularTrajeto(combos.volta.trechos);
  const extras = combos.extras.map((e, i) => ({ id: e.id, nome: nomeDoExtra(e.nome, i), ...calcularTrajeto(e.trechos) }));
  const blocos = [ida, volta, ...extras];
  const total = blocos.reduce((c, b) => c + emCentavos(b.total), 0);
  const separado = blocos.reduce((c, b) => c + emCentavos(b.semIntegracao), 0);
  return {
    ida,
    volta,
    extras,
    trajetosMontados: blocos.filter((b) => !b.vazio).length,
    total: deCentavos(total),
    semIntegracao: deCentavos(separado),
    economia: deCentavos(separado - total),
    integracaoAplicada: blocos.some((b) => b.integracaoAplicada),
    ...projetarDia(deCentavos(total), diasPorSemana),
  };
}

/** Rótulo do lançamento de um combo no histórico ("Combo Ida"). `qual`: 'ida' | 'volta' | 'dia' | id de um extra. */
export function rotuloDoCombo(qual, nomeDoExtraEscolhido = "") {
  if (qual === "ida") return "Combo Ida";
  if (qual === "volta") return "Combo Volta";
  if (qual === "dia") return "Combo Dia completo";
  return `Combo ${String(nomeDoExtraEscolhido).trim()}`.trim();
}

/** Valor e rótulo de um botão "+ Lançar ...": { valor, rotulo }, ou null se o bloco está vazio ou não existe. */
export function itemDoCombo(combos, qual) {
  const c = calcularCombos(combos, 5);
  let valor;
  let nome = "";
  if (qual === "ida") valor = c.ida.vazio ? 0 : c.ida.total;
  else if (qual === "volta") valor = c.volta.vazio ? 0 : c.volta.total;
  else if (qual === "dia") valor = c.trajetosMontados > 0 ? c.total : 0;
  else {
    const e = c.extras.find((x) => x.id === qual);
    if (!e) return null;
    valor = e.vazio ? 0 : e.total;
    nome = e.nome;
  }
  return valor > 0 ? { valor, rotulo: rotuloDoCombo(qual, nome) } : null;
}

/** O lançamento de 1 toque de um combo (um só no histórico, com o valor certo), ou null se não há o que lançar. */
export function lancamentoDoCombo(combos, qual, agora = new Date(), id = novoId()) {
  const item = itemDoCombo(combos, qual);
  return item ? criarLancamento(item, agora, id) : null;
}

// ------------------------------------------------------------------------------------------------ "Limpar tudo" / "Desfazer"

/**
 * O botão do cabeçalho de "Meus gastos" é um só: "Limpar tudo" enquanto há o que apagar e "Desfazer" logo depois de limpar
 * (`apagado` guarda a cópia do que foi apagado). Sem nada para apagar nem para desfazer, não aparece (null).
 */
export function botaoDoCabecalho({ temAlgo, apagado }) {
  if (apagado) return "desfazer";
  return temAlgo ? "limpar" : null;
}

/** Limpar tudo: devolve o estado novo (sem lançamentos nem combos; os dias por semana ficam) e a cópia para o "Desfazer". */
export function limparTudo({ lancamentos, combos, dias }) {
  return { depois: { lancamentos: [], combos: combosVazios(), dias }, copia: { lancamentos, combos, dias } };
}

/** Aceita qualquer coisa vinda do armazenamento. Sem nada válido, devolve combos vazios. */
export function normalizarCombos(bruto) {
  if (!bruto || typeof bruto !== "object") return combosVazios();
  const vistos = new Set();
  const idUnico = (id) => {
    const certo = typeof id === "string" && id && !vistos.has(id) ? id : novoId();
    vistos.add(certo);
    return certo;
  };
  const trechos = (lista) => {
    const saida = [];
    for (const t of Array.isArray(lista) ? lista : []) {
      if (!t || typeof t !== "object" || !modalPorId.has(t.modal)) continue;
      saida.push({ id: idUnico(t.id), modal: t.modal });
      if (saida.length >= MAX_TRANSPORTES_POR_TRAJETO) break;
    }
    return saida;
  };
  const extras = (Array.isArray(bruto.extras) ? bruto.extras : [])
    .filter((e) => e && typeof e === "object")
    .slice(0, MAX_TRAJETOS_EXTRAS)
    .map((e) => ({ id: idUnico(e.id), nome: String(e.nome ?? "").slice(0, NOME_MAXIMO_TRAJETO), trechos: trechos(e.trechos) }));
  return { ida: { trechos: trechos(bruto.ida?.trechos) }, volta: { trechos: trechos(bruto.volta?.trechos) }, extras };
}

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
//    custa R$ 7,70, e a Tarifa Social estadual, R$ 5,00. Esses dois valores ficam na nota recolhível das barcas, não como modal da rotina.
//  - Regra do Jaé (Bilhete Único Carioca): transportes.prefeitura.rio/integracoes (informada pelo gabinete).
//
// REGRA DO JAÉ (corrigida; a antiga "1 tarifa a cada 4 viagens" foi removida). Cada TRAJETO (uma ida OU uma volta,
// numa janela de até 3 horas) paga UMA tarifa de R$ 5,00, que cobre:
//   - até 2 viagens municipais (ônibus, VLT, vans), ou
//   - até 3 viagens municipais se o trajeto incluir BRT.
// Ida e volta são trajetos diferentes: ida + volta integradas no dia = 2 tarifas = R$ 10,00 por dia.
//
// COMO A SEQUÊNCIA DO DIA VIRA TRAJETOS (agruparTrajetos). A pessoa monta uma lista ordenada de TRECHOS, e cada seta
// de "Casa → Trabalho → Faculdade → Casa" é um trecho (3 setas = 3 trechos), cada um com o seu modal. Percorremos os
// trechos na ordem:
//   1. Trecho MUNICIPAL (ônibus, BRT, VLT) entra no trajeto aberto se o trajeto continuar dentro do limite:
//      no máximo 2 trechos, ou 3 se algum deles (contando o novo) for BRT. Se estourar o limite, o trajeto fecha
//      e esse trecho abre outro. O BRT entra na conta quando chega: ônibus + ônibus + BRT cabem juntos (limite 3).
//   2. Trecho que a pessoa marcou como "mais de 3 horas depois do anterior" (intervalo: true) abre um trajeto novo:
//      é assim que a volta para casa, horas depois da ida, vira outro trajeto. Sem marca, o painel não sabe a hora
//      e considera que os trechos seguidos cabem na mesma janela de 3 horas.
//   3. Trecho de metrô, trem ou barcas NÃO integra: paga a tarifa própria, sozinho, e fecha o trajeto municipal
//      aberto. O ônibus seguinte abre um trajeto novo. Descontos de integração entre esses modais e o ônibus, se
//      existirem, não entram na conta.
// Exemplos (sem BRT):
//   - Casa →(ônibus) Trabalho →(ônibus) Faculdade →(ônibus) Casa: 2 trajetos (os 2 primeiros trechos juntos; o terceiro
//     sozinho) = 2 tarifas = R$ 10,00 por dia.
//   - Casa →(ônibus) Trabalho →(ônibus) Casa, com a volta marcada "mais de 3 horas depois": 2 trajetos (ida e volta)
//     = R$ 10,00. Sem a marca, os 2 trechos caberiam numa janela só (1 tarifa); por isso a rotina de exemplo já marca a volta.
//
// DATAS. "Hoje", "semana" e "mês" usam a data de Brasília (America/Sao_Paulo), não a do aparelho. A semana vai de
// segunda a domingo. Os valores em dinheiro são somados em centavos (inteiros) para não acumular erro de ponto flutuante.

export const FUSO = "America/Sao_Paulo";
export const SEMANAS_NO_MES = 52 / 12; // 52 semanas por ano / 12 meses
export const VALOR_MAXIMO = 9999.99; // maior valor aceito em um lançamento avulso
export const LIMITE_LANCAMENTOS = 2000; // acima disso, os mais antigos saem (protege o espaço do aparelho)
export const MAX_TRECHOS = 12; // trechos de um dia na rotina

// Regra do Jaé (Bilhete Único Carioca). Fonte: transportes.prefeitura.rio/integracoes (informada pelo gabinete).
export const TARIFA_MUNICIPAL = 5;
export const VIAGENS_POR_TARIFA_JAE = 2; // viagens municipais cobertas por uma tarifa em um trajeto sem BRT
export const VIAGENS_POR_TARIFA_JAE_COM_BRT = 3; // idem, se o trajeto incluir BRT
export const JANELA_JAE_HORAS = 3; // duração do trajeto (ida OU volta) para a integração

/** Modais da rotina (seletor "Meio de transporte"). `municipal`: entra na integração do Jaé; `brt`: libera a 3ª viagem. */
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

// ------------------------------------------------------------------------------------------------ sequência do dia

const modalPorId = new Map(MODAIS_TARIFA.map((m) => [m.id, m]));
export const modalDe = (id) => modalPorId.get(id) ?? null;

/** Quantas viagens municipais uma tarifa do Jaé cobre no trajeto: 2, ou 3 se o trajeto tiver BRT. */
export const limiteDoTrajeto = (temBrt) => (temBrt ? VIAGENS_POR_TARIFA_JAE_COM_BRT : VIAGENS_POR_TARIFA_JAE);

/**
 * Agrupa os trechos do dia (na ordem) em trajetos cobrados. Cada trecho: { modal, intervalo? }.
 * Devolve uma lista de trajetos { tipo: 'jae' | 'proprio', indices (posições dos trechos), modais, viagens, temBrt, limite,
 * tarifa, integrado (true se mais de uma viagem divide a tarifa) }. Trecho com modal desconhecido é ignorado.
 * A regra completa está no cabeçalho deste arquivo.
 */
export function agruparTrajetos(trechos) {
  const trajetos = [];
  let aberto = null; // trajeto municipal que ainda pode receber trechos
  (trechos ?? []).forEach((trecho, indice) => {
    const m = modalDe(trecho?.modal);
    if (!m) return;
    if (!m.municipal) {
      aberto = null;
      trajetos.push({ tipo: "proprio", indices: [indice], modais: [m.id], viagens: 1, temBrt: false, limite: 1, tarifa: m.tarifa, integrado: false });
      return;
    }
    const cabe = aberto && !trecho.intervalo && aberto.indices.length + 1 <= limiteDoTrajeto(aberto.temBrt || m.brt);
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
 * O gasto de um dia. `semIntegracao` é o que a pessoa pagaria se cada trecho cobrasse a sua tarifa; `economia` é a diferença
 * (o que a integração do Jaé poupa no dia). Valores em reais.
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

/** Dias por semana: inteiro de 1 a 7 (o padrão é 5). */
export function limitarDias(dias) {
  if (dias == null || dias === "") return 5;
  const n = Math.floor(Number(dias));
  return Number.isFinite(n) ? Math.min(7, Math.max(1, n)) : 5;
}

/** O gasto do dia projetado para a semana (dias por semana) e para o mês (52/12 semanas). Valores em reais. */
export function calcularProjecao(trechos, diasPorSemana) {
  const dia = calcularDia(trechos);
  const dias = limitarDias(diasPorSemana);
  const semanal = emCentavos(dia.total) * dias;
  return { dia, dias, diario: dia.total, semanal: deCentavos(semanal), mensal: deCentavos(Math.round(semanal * SEMANAS_NO_MES)) };
}

// ------------------------------------------------------------------------------------------------ rotina (texto e leitura)

export const ORIGEM_PADRAO = "Casa";

/** Rotina que aparece na primeira vez: Casa → Trabalho → Casa, a volta horas depois (2 trajetos = R$ 10,00). */
export function rotinaPadrao() {
  return {
    origem: ORIGEM_PADRAO,
    trechos: [
      { id: novoId(), modal: "onibus", destino: "Trabalho", intervalo: false },
      { id: novoId(), modal: "onibus", destino: "Casa", intervalo: true },
    ],
  };
}

/** Nome de uma parada na tela: o que a pessoa escreveu, ou "Parada N" (a 0 é a de saída). */
export const nomeDaParada = (nome, posicao) => String(nome ?? "").trim() || (posicao === 0 ? "Saída" : `Parada ${posicao}`);

/** As paradas do dia, em ordem: a saída e o destino de cada trecho. */
export const paradasDaRotina = (rotina) => [rotina.origem, ...rotina.trechos.map((t) => t.destino)].map((n, i) => nomeDaParada(n, i));

/** "Casa → Trabalho → Faculdade" para um trajeto, a partir das paradas da rotina. */
export function rotaDoTrajeto(trajeto, paradas) {
  const primeiro = trajeto.indices[0];
  const ultimo = trajeto.indices[trajeto.indices.length - 1];
  return paradas.slice(primeiro, ultimo + 2).join(" → ");
}

/** Aceita qualquer coisa vinda do armazenamento. Sem rotina válida, devolve a padrão; lista vazia de trechos é válida. */
export function normalizarRotina(bruto) {
  if (!bruto || typeof bruto !== "object" || !Array.isArray(bruto.trechos)) return rotinaPadrao();
  const vistos = new Set();
  const trechos = [];
  for (const t of bruto.trechos) {
    if (!t || typeof t !== "object" || !modalPorId.has(t.modal)) continue;
    const id = typeof t.id === "string" && t.id && !vistos.has(t.id) ? t.id : novoId();
    vistos.add(id);
    trechos.push({ id, modal: t.modal, destino: String(t.destino ?? "").slice(0, 24), intervalo: t.intervalo === true });
  }
  const origem = typeof bruto.origem === "string" ? bruto.origem.slice(0, 24) : ORIGEM_PADRAO;
  return { origem, trechos: trechos.slice(0, MAX_TRECHOS) };
}

/** Troca o trecho de lugar com o vizinho (-1 sobe, +1 desce). Fora dos limites, devolve a mesma lista. */
export function moverTrecho(trechos, indice, passo) {
  const alvo = indice + passo;
  if (indice < 0 || indice >= trechos.length || alvo < 0 || alvo >= trechos.length) return trechos;
  const nova = [...trechos];
  [nova[indice], nova[alvo]] = [nova[alvo], nova[indice]];
  return nova;
}

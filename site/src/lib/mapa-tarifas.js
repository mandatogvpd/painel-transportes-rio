// Calculadora "Quanto você gasta de passagem": 100% no aparelho, sem servidor. Os valores abaixo são os que
// conseguimos conferir em reportagens sobre os atos oficiais; CADA valor pode ser corrigido pela pessoa na tela,
// e o que não conferimos (trem, barcas) começa vazio, em vez de chutar. Nada é estimado pelo painel.
//
// Fontes (consultadas em 09/12/2026):
//  - Ônibus, BRT, VLT e vans municipais: R$ 5,00 desde 04/01/2026 (decreto da Prefeitura do Rio, dez/2025).
//    Diário do Transporte, 30/12/2025: diariodotransporte.com.br/2025/12/30/aumento-de-tarifas-de-onibus-e-vlt-no-rio-de-janeiro-paes-define-valor-em-r-5/
//  - MetrôRio: R$ 7,90 (passageiro comum), Brasil de Fato, 12/01/2026: brasildefato.com.br/2026/01/12/rio-tem-aumento-na-tarifa-dos-transportes-e-no-repasse-as-empresas-de-onibus/
//  - Integração municipal (Jaé): por uma tarifa, até 4 viagens (2 de ida e 2 de volta) entre ônibus, BRT e VLT em até 20 h.
//    Diário do Transporte, 20/08/2026. Confirme as regras no site do Jaé (jae.com.br).
//  - Trem (SuperVia) e barcas: valor não conferido; informe o que você paga.

export const MODAIS_TARIFA = [
  { id: "onibus", rotulo: "Ônibus", tarifa: 5, municipal: true },
  { id: "brt", rotulo: "BRT", tarifa: 5, municipal: true },
  { id: "vlt", rotulo: "VLT", tarifa: 5, municipal: true },
  { id: "metro", rotulo: "Metrô", tarifa: 7.9, municipal: false },
  { id: "trem", rotulo: "Trem", tarifa: null, municipal: false },
  { id: "barcas", rotulo: "Barcas", tarifa: null, municipal: false },
];

export const VIAGENS_POR_TARIFA_JAE = 4;
export const SEMANAS_NO_MES = 52 / 12; // 52 semanas por ano / 12 meses

/**
 * `uso`: { dias: dias por semana (0 a 7), viagens: { modal: viagens por dia }, integracao: bool }
 * `tarifas`: { modal: valor em reais ou null }
 * Devolve { diario, semanal, mensal, semValor: [modais usados sem tarifa informada] }.
 * Com integração, as viagens municipais do dia (ônibus, BRT, VLT) pagam uma tarifa a cada 4 viagens.
 */
export function calcularGasto(uso, tarifas) {
  const dias = Math.min(7, Math.max(0, Number(uso.dias) || 0));
  let diario = 0;
  const semValor = [];
  const municipais = MODAIS_TARIFA.filter((m) => m.municipal);
  const viagens = (id) => Math.max(0, Math.floor(Number(uso.viagens?.[id]) || 0));
  if (uso.integracao) {
    const totalMunicipal = municipais.reduce((t, m) => t + viagens(m.id), 0);
    if (totalMunicipal > 0) {
      const t = tarifas[municipais[0].id];
      if (t == null) semValor.push("municipal");
      else diario += Math.ceil(totalMunicipal / VIAGENS_POR_TARIFA_JAE) * t;
    }
  }
  for (const m of MODAIS_TARIFA) {
    if (uso.integracao && m.municipal) continue;
    const n = viagens(m.id);
    if (!n) continue;
    const t = tarifas[m.id];
    if (t == null || Number.isNaN(t)) semValor.push(m.id);
    else diario += n * t;
  }
  const semanal = diario * dias;
  return { diario, semanal, mensal: semanal * SEMANAS_NO_MES, semValor };
}

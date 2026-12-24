// Regras da landing "Como está a sua linha?" usadas no build, nas ilhas e nos testes
// (site/tests/landing.test.mjs). Sem dependências. Regras em docs/METODOLOGIA-LANDING.md.

export const FUSO = "America/Sao_Paulo"; // horário do Rio

export const TIPOS_DIA = [
  { chave: "dia_util", rotulo: "Dia útil" },
  { chave: "sabado", rotulo: "Sábado" },
  { chave: "domingo", rotulo: "Domingo" },
];

const nf = (casas) =>
  new Intl.NumberFormat("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });

/** 0,912 → "91,2%". */
export function pct(v, casas = 1) {
  return typeof v === "number" ? `${nf(casas).format(v * 100)}%` : "—";
}

/** 12.5 → "12,5"; inteiros sem casas. */
export function numero(v, casas = 0) {
  return typeof v === "number" ? nf(casas).format(v) : "—";
}

/** "2026-11-23" → "23/11/2026"; com `curta`, "23/11". */
export function dataBR(iso, curta = false) {
  if (!iso) return "—";
  const [a, m, d] = String(iso).slice(0, 10).split("-");
  return curta ? `${d}/${m}` : `${d}/${m}/${a}`;
}

/** Período "de 27/10 a 23/11/2026" (o ano aparece uma vez quando é o mesmo). */
export function periodoBR(p) {
  if (!p) return "sem dado no período";
  const mesmoAno = String(p.inicio).slice(0, 4) === String(p.fim).slice(0, 4);
  return `de ${dataBR(p.inicio, mesmoAno)} a ${dataBR(p.fim)}`;
}

/** "2026T3" → "3º trimestre de 2026". */
export function trimestreBR(codigo) {
  if (!codigo) return "—";
  const [ano, tri] = String(codigo).split("T");
  return `${tri}º trimestre de ${ano}`;
}

/** Horário do Rio de um instante ISO: "14:32". */
export function horaRio(iso) {
  const ms = Date.parse(iso ?? "");
  if (!Number.isFinite(ms)) return "—";
  return new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" }).format(ms);
}

/** Minutos desde a meia-noite, no horário do Rio. */
export function minutosRio(ms) {
  const partes = new Intl.DateTimeFormat("en-GB", {
    timeZone: FUSO,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(ms);
  const h = Number(partes.find((p) => p.type === "hour")?.value);
  const m = Number(partes.find((p) => p.type === "minute")?.value);
  return h * 60 + m;
}

/**
 * Tipo de dia pelo dia da semana no Rio. Feriado não é detectado aqui (no calendário da SMTR, ele
 * segue o quadro de domingo): por isso a tela sempre diz qual quadro está usando.
 */
export function tipoDeDiaRio(ms) {
  const dia = new Intl.DateTimeFormat("en-US", { timeZone: FUSO, weekday: "short" }).format(ms);
  if (dia === "Sat") return "sabado";
  if (dia === "Sun") return "domingo";
  return "dia_util";
}

const minutos = (hhmm) => {
  const [h, m] = String(hhmm).split(":").map(Number);
  return h * 60 + m;
};

/**
 * Partidas planejadas na faixa horária que contém `agora` (minutos desde a meia-noite), por sentido.
 * `planejado` = { tipo_de_dia: { sentido: [[inicio "HH:MM", fim "HH:MM", partidas], ...] } }.
 * Devolve null quando não há quadro para esse tipo de dia.
 */
export function partidasPlanejadasAgora(planejado, tipo, agora) {
  const quadro = planejado?.[tipo];
  if (!quadro) return null;
  const saida = {};
  for (const [sentido, faixas] of Object.entries(quadro)) {
    const faixa = faixas.find(([ini, fim]) => {
      const a = minutos(ini);
      const b = minutos(fim);
      return a <= b ? agora >= a && agora <= b : agora >= a || agora <= b; // faixa que vira a meia-noite
    });
    if (faixa) saida[sentido] = { inicio: faixa[0], fim: faixa[1], partidas: faixa[2] };
  }
  return Object.keys(saida).length ? saida : null;
}

/** Quantas linhas do ranking têm este valor. */
function empatadas(ordem, valor) {
  return ordem.filter((l) => l[4] === valor).length;
}

/**
 * Recorte do ranking: os `tamanho` melhores e os `tamanho` piores, sem repetir linha. Com até
 * `tamanho` linhas, vai tudo numa lista só. Linhas de `ordem`: [posição, código, nome, consórcio,
 * valor], da melhor para a pior. Se a borda de um recorte cai num empate, avisa quantas empatam.
 */
export function recortarRanking(ordem, tamanho) {
  const n = ordem.length;
  if (n <= tamanho) return { unica: true, melhores: ordem, piores: [], empateMelhores: null, empatePiores: null };
  const melhores = ordem.slice(0, tamanho);
  const quantosPiores = Math.min(tamanho, n - tamanho);
  const inicioPiores = n - quantosPiores;
  const piores = ordem.slice(inicioPiores).reverse();
  // Só há aviso quando o empate esconde linhas (as do meio, que não aparecem em nenhuma lista).
  const ocultas = inicioPiores > tamanho;
  const bordaMelhores = ordem[tamanho - 1][4];
  const empateMelhores =
    ocultas && ordem[tamanho][4] === bordaMelhores
      ? { valor: bordaMelhores, quantidade: empatadas(ordem, bordaMelhores) }
      : null;
  const bordaPiores = ordem[inicioPiores][4];
  const empatePiores =
    ocultas && ordem[inicioPiores - 1][4] === bordaPiores
      ? { valor: bordaPiores, quantidade: empatadas(ordem, bordaPiores) }
      : null;
  return { unica: false, melhores, piores, empateMelhores, empatePiores };
}

/** Posição de uma linha no ranking, ou null se ela não entrou (sem dado ou sem amostra). */
/**
 * "11ª linha" das listas de ranking (Rodada B, 18/12/2026), com a linha da página ou a pedida em ?linha=:
 * - null: sem linha, ou ela já aparece numa das listas mostradas (lá ela fica destacada);
 * - { lado: "melhores" | "piores", linha }: fora das listas, com a posição real dela no ranking, mostrada depois de "⋯" na lista
 *   da metade em que ela está;
 * - { semPosicao: true }: a linha não entrou no ranking (sem a amostra mínima): nunca uma posição inventada.
 */
export function suaLinhaNoRecorte(ordem, recorte, codigo) {
  if (!codigo) return null;
  const i = ordem.findIndex((l) => l[1] === codigo);
  if (i < 0) return { semPosicao: true };
  const mostradas = recorte ? [...recorte.melhores, ...recorte.piores] : ordem;
  if (mostradas.some((l) => l[1] === codigo)) return null;
  return { lado: i < ordem.length / 2 || !recorte?.piores.length ? "melhores" : "piores", linha: ordem[i] };
}

export function posicaoNoRanking(ordem, codigo) {
  const linha = ordem.find((l) => l[1] === codigo);
  return linha ? { posicao: linha[0], total: ordem.length, valor: linha[4] } : null;
}

/** Valor do ranking como aparece na tela: porcentagem ou "+30%" (intervalo registrado comparado ao programado). */
export function valorDoRanking(chave, valor) {
  if (typeof valor !== "number") return "—";
  return chave === "intervalo" ? esperaComparada(valor) : pct(valor);
}

/** Intervalo registrado ÷ programado, dito como diferença na espera: 1,6 → "+60%" (60% mais tempo
 *  entre um ônibus e outro), 0,5 → "−50%", 1,0 → "0%" (igual ao programado). */
export function esperaComparada(razao) {
  if (typeof razao !== "number") return "—";
  const dif = Math.round((razao - 1) * 100);
  if (dif === 0) return "0%";
  return `${dif > 0 ? "+" : "−"}${Math.abs(dif)}%`;
}

/** O mesmo número de `esperaComparada`, por extenso, para quem não lê o sinal: 0,48 → "52% menos tempo entre
 *  um ônibus e outro que o programado (ônibus passando mais seguido)". O sinal segue a mesma conta
 *  (registrado ÷ programado − 1): "−" é intervalo menor que o programado; "+", maior. É o intervalo entre
 *  saídas registradas, não o tempo de espera no ponto (ver /como-calculamos/#intervalo). */
export function esperaPorExtenso(razao) {
  if (typeof razao !== "number") return "sem dado";
  const dif = Math.round((razao - 1) * 100);
  if (dif === 0) return "o mesmo tempo entre um ônibus e outro que o programado";
  return dif < 0
    ? `${Math.abs(dif)}% menos tempo entre um ônibus e outro que o programado (ônibus passando mais seguido)`
    : `${dif}% mais tempo entre um ônibus e outro que o programado (ônibus demorando mais)`;
}

/**
 * Quando um número da landing é "ruim" e passa a aparecer em vermelho (cor `--alerta`, sempre com o texto
 * ao lado dizendo o que é). Regra única do site, para a barra e o número ficarem de acordo:
 *  - "maior é melhor" (trajeto rodado, viagens com ar): ruim abaixo de 70%;
 *  - "menor é melhor" (espera longa, horas com poucos ônibus, ar com problema): ruim acima de 25%.
 * Ajustar aqui muda o site inteiro.
 */
export const LIMITE_RUIM = { maior: 0.7, menor: 0.25 };

/** @param {unknown} fracao  0 a 1; @param {"maior"|"menor"} sentido */
export function numeroRuim(fracao, sentido) {
  if (typeof fracao !== "number" || !Number.isFinite(fracao)) return false;
  return sentido === "menor" ? fracao > LIMITE_RUIM.menor : fracao < LIMITE_RUIM.maior;
}

/** Horário de um pico pelo par do robô (hora inicial e hora final, esta exclusiva): [15, 18] → "15h às 17h59".
 *  Devolve "" se o par não é de horas inteiras em ordem (por exemplo, dados antigos sem o pico da tarde). */
export function horarioDoPico(par) {
  if (!Array.isArray(par) || par.length !== 2 || !par.every(Number.isInteger) || par[0] >= par[1]) return "";
  return `${par[0]}h às ${par[1] - 1}h59`;
}

/**
 * Frase simples sobre os períodos do dia (as "faixas horárias" da Prefeitura, que são blocos de horas) em que
 * a linha rodou menos de 60% do previsto, para a página da linha e o relatório. A frase completa é
 * `Em ${destaque}${resto}`; a tela põe o `destaque` em negrito. Em vez de "32 de 448 faixas", diz "1 de cada
 * 14 períodos do dia"; os números de verdade ficam entre parênteses. Sem conta inventada: só muda a forma de dizer
 * a mesma fração. Devolve null se os números não fazem sentido.
 * @param {unknown} abaixo60  períodos com menos de 60% do previsto
 * @param {unknown} total  todos os períodos conferidos
 * @returns {{ destaque: string, resto: string, texto: string } | null}
 */
export function periodosComPoucoServico(abaixo60, total) {
  if (!Number.isFinite(abaixo60) || !Number.isFinite(total) || total <= 0 || abaixo60 < 0 || abaixo60 > total) return null;
  const regra = "a linha rodou menos de 60% do previsto";
  const efeito = "nessas horas, passaram bem menos ônibus";
  const dos = `${numero(abaixo60)} de ${numero(total)}`;
  const fracao = abaixo60 / total;
  let destaque;
  let resto = ` (${dos}), ${regra}: ${efeito}.`;
  if (abaixo60 === 0) {
    destaque = `nenhum dos ${numero(total)} períodos do dia`;
    resto = `, ${regra}.`;
  } else if (fracao >= 0.9) {
    destaque = "quase todos os períodos do dia";
  } else if (fracao > 0.5) {
    destaque = "mais da metade dos períodos do dia";
  } else if (fracao < 0.05) {
    // Fração muito pequena: "1 de cada 149" não ajuda; os números de verdade dizem mais.
    destaque = `apenas ${numero(abaixo60)} dos ${numero(total)} períodos do dia`;
    resto = `, ${regra}: ${efeito}.`;
  } else {
    const um = Math.round(total / abaixo60);
    if (um <= 2) {
      destaque = "cerca de metade dos períodos do dia";
    } else {
      destaque = `${Number.isInteger(total / abaixo60) ? "" : "cerca de "}1 de cada ${numero(um)} períodos do dia`;
    }
  }
  return { destaque, resto, texto: `Em ${destaque}${resto}` };
}

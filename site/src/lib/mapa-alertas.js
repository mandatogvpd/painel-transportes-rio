// Alertas operacionais do mapa ao vivo. Só fatos medidos nos dados oficiais, sempre com ícone e
// texto (nunca só cor) e sem converter distância em minutos. Regras em docs/METODOLOGIA-MAPA.md.
import { distanciaReta, posicoesPossiveis, prepararTracado, textoDistancia } from "./mapa-pontos.js";
import { decodificarPolilinha } from "./mapa-vivo.js";

/** O maior vão só vira atenção quando ocupa esta fração do traçado do sentido (decisão de 09/12/2026). */
export const FRACAO_VAO_ATENCAO = 0.5;
/** Fração da mediana habitual abaixo da qual a frota é "abaixo do normal" (decisão de 09/12/2026). */
export const FRACAO_FROTA_ABAIXO = 0.5;
/** Medianas menores que isto não geram alerta: metade de 3 ônibus (1,5) é ruído, não sinal. */
export const MEDIANA_MINIMA = 4;
const FUSO = "America/Sao_Paulo";
const DIAS_NO_PLURAL = ["segundas-feiras", "terças-feiras", "quartas-feiras", "quintas-feiras", "sextas-feiras", "sábados", "domingos"];

/** Dia da semana (segunda = 0) e hora cheia no horário do Rio, para ler a matriz `habitual`. */
export function diaEHoraRio(ms) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: FUSO, weekday: "short", hour: "2-digit", hourCycle: "h23" });
  const partes = f.formatToParts(ms);
  const dia = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(partes.find((p) => p.type === "weekday")?.value);
  const hora = Number(partes.find((p) => p.type === "hour")?.value);
  return { dia, hora };
}

/** Data (AAAA-MM-DD) no horário do Rio. */
export function dataRio(ms) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit" }).format(ms);
}

/**
 * Qual linha da matriz `habitual` vale agora. `calendario` = { dias_especiais: {"AAAA-MM-DD": "domingo"}, ate }
 * (calendário da SMTR lido no build; feriado e ponto facultativo seguem o quadro de domingo, como no
 * resto do painel). Sem calendário, ou com a data além da validade dele, devolve null: não dá para
 * saber se hoje é feriado, e um falso alarme na cidade inteira é pior que ficar calado.
 */
export function quadroDoDia(ms, diaSemana, calendario) {
  const hoje = dataRio(ms);
  if (!calendario || typeof calendario.dias_especiais !== "object" || !calendario.dias_especiais) return null;
  if (!calendario.ate || hoje > calendario.ate) return null;
  const tipo = calendario.dias_especiais[hoje];
  if (!tipo) return { dia: diaSemana, feriado: false };
  if (tipo === "domingo") return { dia: 6, feriado: true };
  if (tipo === "sabado") return { dia: 5, feriado: true };
  return null;
}

/**
 * Mediana habitual de ônibus (8 semanas, mesmo dia da semana e mesma hora) da linha agora, ou null quando não há base para comparar
 * (sem matriz, sem calendário válido, hora sem dado). Mesma leitura do alertaFrota, para quem precisa do número (Radar).
 */
export function medianaHabitual({ habitual, agoraMs, calendario }) {
  if (!Array.isArray(habitual) || !Number.isFinite(agoraMs)) return null;
  const { dia: diaSemana, hora } = diaEHoraRio(agoraMs);
  const quadro = quadroDoDia(agoraMs, diaSemana, calendario);
  if (!quadro) return null;
  const mediana = habitual[quadro.dia]?.[hora];
  return Number.isFinite(mediana) ? mediana : null;
}

/**
 * Alerta "frota abaixo do normal": `agora` ônibus com sinal contra a mediana habitual (8 semanas,
 * mesmo dia da semana e mesma hora). Devolve null quando não dá para comparar (sem referência,
 * mediana pequena) ou quando a frota não está abaixo de 50% da mediana. `habitual` é a matriz 7 x 24
 * do arquivo da linha.
 */
export function alertaFrota({ habitual, agora, agoraMs, calendario }) {
  if (!Array.isArray(habitual) || !Number.isFinite(agoraMs)) return null;
  const { dia: diaSemana, hora } = diaEHoraRio(agoraMs);
  const quadro = quadroDoDia(agoraMs, diaSemana, calendario);
  if (!quadro) return null;
  const { dia, feriado } = quadro;
  const mediana = habitual[dia]?.[hora];
  if (!Number.isFinite(mediana) || mediana < MEDIANA_MINIMA) return null;
  if (agora >= mediana * FRACAO_FROTA_ABAIXO) return null;
  const num = (n) => String(Math.round(n * 10) / 10).replace(".", ",");
  return {
    id: "frota",
    tipo: "frota",
    nivel: "atencao",
    titulo: "Frota abaixo do normal",
    curto: `${num(agora)} agora · habitual ${num(mediana)}`,
    linha: `${num(agora)} ônibus rodando agora · o normal nesta hora é ${num(mediana)}`,
    detalhe: `Mediana das últimas 8 semanas, ${feriado ? `feriado com quadro de ${DIAS_NO_PLURAL[dia]}` : DIAS_NO_PLURAL[dia]} às ${String(hora).padStart(2, "0")}h · ônibus com sinal de GPS`,
    texto: `${num(agora)} ônibus com sinal agora · o normal é ${num(mediana)} (${feriado ? `feriado, quadro de ${DIAS_NO_PLURAL[dia]}` : DIAS_NO_PLURAL[dia]}, ${String(hora).padStart(2, "0")}h, últimas 8 semanas).`,
  };
}

/**
 * Maior distância, medida pelo traçado, entre dois ônibus seguidos de um sentido.
 * `veiculos`: [{lat, lon}]. Devolve { metros, quantos, foraDoTracado } ou null com menos de 2
 * ônibus no traçado. Se o ônibus cabe em dois trechos do traçado (linha que passa duas vezes pelo
 * mesmo lugar), usa o primeiro: o vão pode sair menor, nunca maior que o real.
 */
export function maiorVao(tracado, veiculos) {
  const posicoes = [];
  let fora = 0;
  for (const v of veiculos) {
    const p = posicoesPossiveis(tracado, v.lat, v.lon);
    if (p.length) posicoes.push(Math.min(...p));
    else fora += 1;
  }
  if (posicoes.length < 2) return null;
  posicoes.sort((a, b) => a - b);
  let maior = 0;
  for (let i = 1; i < posicoes.length; i++) maior = Math.max(maior, posicoes[i] - posicoes[i - 1]);
  return { metros: maior, quantos: posicoes.length, foraDoTracado: fora, fracao: tracado.total > 0 ? maior / tracado.total : 0 };
}

/** Traçados preparados por sentido ({0: t, 1: t}) a partir do arquivo da linha. */
export function tracadosPreparados(dadosLinha) {
  const saida = {};
  for (const s of dadosLinha?.sentidos ?? []) {
    const coords = decodificarPolilinha(s.tracado ?? "");
    if (coords.length > 1) saida[s.id] = prepararTracado(coords);
  }
  return saida;
}

const NOME_SENTIDO = { 0: "ida", 1: "volta" };

/**
 * Alertas de uma linha. `veiculos`: [{lat, lon, sentido}] da linha no retrato. `faixas`: partidas
 * programadas agora por sentido (`partidasPlanejadasAgora`) ou null. Cada alerta:
 * { id, tipo: 'vao' | 'sem_sinal' | 'frota', nivel: 'info' | 'atencao', titulo, texto, linha, detalhe }.
 * Polimento da Rodada C (19/12/2026): `titulo` curto, `linha` = uma frase de passageiro e `detalhe` = o método, em letra
 * menor. `texto` (a frase completa de antes) continua para leitores de tela e para o Radar.
 * `frota` (opcional) = { habitual, agoraMs }: só vale com o retrato íntegro (quem chama decide).
 */
export function alertasDaLinha({ veiculos, tracados, faixas, frota }) {
  const alertas = [];
  const comPartida = faixas && Object.values(faixas).some((f) => f.partidas > 0);
  if (veiculos.length === 0) {
    if (comPartida) {
      alertas.push({
        id: "sem-sinal",
        tipo: "sem_sinal",
        nivel: "atencao",
        titulo: "Sem sinal",
        curto: "nenhum ônibus nos últimos 5 min",
        linha: "Nenhum ônibus desta linha mandou sinal nos últimos 5 minutos",
        detalhe: "Há saídas previstas nesta faixa horária pelo quadro oficial · GPS da Prefeitura",
        texto: "Nenhum ônibus desta linha com sinal nos últimos 5 minutos, numa faixa horária com partidas programadas.",
      });
    }
    // Com zero ônibus, a frota também está abaixo do normal: o número lado a lado mostra o tamanho.
    const f = frota && alertaFrota({ ...frota, agora: 0 });
    if (f) alertas.push(f);
    return alertas;
  }
  const f = frota && alertaFrota({ ...frota, agora: new Set(veiculos.map((v) => v.ordem ?? `${v.lat},${v.lon}`)).size });
  if (f) alertas.push(f);
  for (const sentido of [0, 1]) {
    const t = tracados?.[sentido];
    if (!t) continue;
    const vao = maiorVao(t, veiculos.filter((v) => v.sentido === sentido));
    if (vao) {
      alertas.push({
        id: `vao-${sentido}`,
        tipo: "vao",
        nivel: vao.fracao >= FRACAO_VAO_ATENCAO ? "atencao" : "info",
        titulo: `${vao.fracao >= FRACAO_VAO_ATENCAO ? "Trecho longo sem ônibus" : "Espaço entre ônibus"} (${sentido === 0 ? "Ida" : "Volta"})`,
        linha: `${textoDistancia(vao.metros)} vazios entre dois ônibus · ${Math.round(vao.fracao * 100)}% do trajeto`,
        detalhe: `${vao.quantos} ônibus com sinal neste sentido · medido pelo traçado oficial (${textoDistancia(t.total)})`,
        curto: `${sentido === 0 ? "Ida" : "Volta"}: ${textoDistancia(vao.metros)} (${Math.round(vao.fracao * 100)}%)`,
        texto: `Maior trecho sem ônibus na ${NOME_SENTIDO[sentido]}: ${textoDistancia(vao.metros)} de ${textoDistancia(t.total)} do traçado (${Math.round(vao.fracao * 100)}%), medido entre dois ônibus seguidos (${vao.quantos} ônibus no traçado).`,
      });
    }
  }
  return alertas;
}

/** Linhas da tabela "Ver dados": uma por linha do retrato, com a contagem por sentido. */
/**
 * O que entra na caixa amarela "Avisos da linha" do cartão (ajuste de 19/12/2026): só alerta real (nível "atencao": trecho sem ônibus
 * com 50% ou mais do trajeto, frota abaixo do normal, sem sinal com quadro ativo, possível comboio). O espaço entre ônibus menor que
 * 50% é fato neutro ("info") e não abre a caixa (antes aparecia até "10 m vazios · 0% do trajeto"). O Radar segue com a lista inteira.
 */
export const alertasDoCartao = (alertas) => (alertas ?? []).filter((a) => a?.nivel === "atencao");

export function linhasDoRetrato(vivo) {
  if (!vivo?.v) return [];
  const por = vivo.linhas.map((codigo, i) => ({ codigo, modo: vivo.modos?.[i] ?? "onibus", ida: 0, volta: 0, sem: 0, total: 0 }));
  for (const [i, s] of vivo.v) {
    const l = por[i];
    l[s === 0 ? "ida" : s === 1 ? "volta" : "sem"] += 1;
    l.total += 1;
  }
  return por.sort((a, b) => b.total - a.total || a.codigo.localeCompare(b.codigo, "pt-BR", { numeric: true }));
}

const ROTULO_MODO = { onibus: "Ônibus", brt: "BRT", vlt: "VLT" };

/** CSV (ponto e vírgula, com BOM, para abrir certo no Excel brasileiro). Só contagens por linha. */
export function csvDoRetrato(vivo) {
  const cab = ["Linha", "Modo", "Veículos com sinal", "Ida", "Volta", "Sem sentido"];
  const linhas = linhasDoRetrato(vivo).map((l) => [l.codigo, ROTULO_MODO[l.modo] ?? l.modo, l.total, l.ida, l.volta, l.sem]);
  const campo = (c) => (/[;"\n]/.test(String(c)) ? `"${String(c).replaceAll('"', '""')}"` : String(c));
  const meta = [`# Fonte: ${vivo?.fonte ?? ""}`, `# Leitura de ${vivo?.gerado_em ?? ""}`, `# Contagem de veículos com sinal nos últimos ${Math.round((vivo?.janela_segundos ?? 300) / 60)} minutos; sem posições nem placas`];
  return "﻿" + [...meta, cab.join(";"), ...linhas.map((l) => l.map(campo).join(";"))].join("\r\n") + "\r\n";
}

export { distanciaReta };

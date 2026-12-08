// Alertas operacionais do mapa ao vivo. Só fatos medidos nos dados oficiais, sempre com ícone e
// texto (nunca só cor) e sem converter distância em minutos. Regras em docs/METODOLOGIA-MAPA.md.
import { distanciaReta, posicoesPossiveis, prepararTracado, textoDistancia } from "./mapa-pontos.js";
import { decodificarPolilinha } from "./mapa-vivo.js";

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
  return { metros: maior, quantos: posicoes.length, foraDoTracado: fora };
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
 * { id, tipo: 'vao' | 'sem_sinal', texto }.
 */
export function alertasDaLinha({ veiculos, tracados, faixas }) {
  const alertas = [];
  const comPartida = faixas && Object.values(faixas).some((f) => f.partidas > 0);
  if (veiculos.length === 0) {
    if (comPartida) {
      alertas.push({
        id: "sem-sinal",
        tipo: "sem_sinal",
        texto: "Nenhum ônibus desta linha com sinal nos últimos 5 minutos, numa faixa horária com partidas programadas.",
      });
    }
    return alertas;
  }
  for (const sentido of [0, 1]) {
    const t = tracados?.[sentido];
    if (!t) continue;
    const vao = maiorVao(t, veiculos.filter((v) => v.sentido === sentido));
    if (vao) {
      alertas.push({
        id: `vao-${sentido}`,
        tipo: "vao",
        texto: `Maior trecho sem ônibus na ${NOME_SENTIDO[sentido]}: ${textoDistancia(vao.metros)}, medido pelo traçado entre dois ônibus seguidos (${vao.quantos} ônibus no traçado).`,
      });
    }
  }
  return alertas;
}

/** Linhas da tabela "Ver dados": uma por linha do retrato, com a contagem por sentido. */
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

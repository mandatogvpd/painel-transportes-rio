// Peças puras do "Perto de mim" do mapa ao vivo: agrupamento de pontos por célula H3 (build),
// distância ao longo do traçado e textos das chegadas. Sem DOM e sem h3-js (a função que converte
// coordenada em célula entra de fora), para testar em tests/mapa-pontos.test.mjs.
//
// Só fatos medidos: distância pelo traçado oficial (GTFS), quantos pontos da linha faltam e a idade do
// sinal. Os minutos ("a X min daqui") são estimativa rotulada, em mapa-estimativa.js.

export const RESOLUCAO_H3 = 8; // célula de ~0,46 km de lado: arquivos pequenos
export const ANEL_H3 = 1; // a célula da pessoa e as 6 vizinhas (cobre ao menos ~0,8 km em volta)
export const LIMITE_PONTO_PERTO_M = 600;
const FORA_DO_TRACADO_M = 80; // veículo mais longe que isso do traçado não entra na conta
const FOLGA_AMBIGUIDADE_M = 30;
const JANELA_PONTO_M = 2500; // a próxima parada da sequência fica perto da anterior

/**
 * Agrupa os pontos dos arquivos de linha em células. `arquivos`: [{codigo, sentidos:[{id,pontos:[id]}],
 * pontos:[{id,nome,lat,lon}]}]. `celulaDe(lat, lon)` devolve o índice H3.
 * Saída: Map celula -> { celula, linhas: [código], pontos: [[id, nome, lat, lon, [[iLinha, sentido, ordem]]]] }.
 */
export function agruparPontosPorCelula(arquivos, celulaDe) {
  const celulas = new Map();
  const porPonto = new Map(); // id -> { dados, usos: [[codigo, sentido, ordem]] }
  for (const arq of arquivos) {
    const ficha = new Map(arq.pontos.map((p) => [p.id, p]));
    for (const s of arq.sentidos) {
      s.pontos.forEach((id, i) => {
        const p = ficha.get(id);
        if (!p) return;
        let x = porPonto.get(id);
        if (!x) porPonto.set(id, (x = { p, usos: [] }));
        x.usos.push([arq.codigo, s.id, i + 1]);
      });
    }
  }
  for (const [id, { p, usos }] of porPonto) {
    const c = celulaDe(p.lat, p.lon);
    let cel = celulas.get(c);
    if (!cel) celulas.set(c, (cel = { celula: c, linhas: [], pontos: [], _i: new Map() }));
    const compactos = usos.map(([codigo, sentido, ordem]) => {
      let i = cel._i.get(codigo);
      if (i === undefined) {
        i = cel.linhas.length;
        cel._i.set(codigo, i);
        cel.linhas.push(codigo);
      }
      return [i, sentido, ordem];
    });
    cel.pontos.push([id, p.nome, p.lat, p.lon, compactos]);
  }
  for (const cel of celulas.values()) delete cel._i;
  return celulas;
}

// --- geometria ----------------------------------------------------------------------------------
const R_TERRA = 6371008.8;
const rad = (g) => (g * Math.PI) / 180;

/** Distância em linha reta (metros) entre dois pontos. */
export function distanciaReta(lat1, lon1, lat2, lon2) {
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R_TERRA * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Prepara um traçado [[lon, lat], ...]: coordenadas em metros e distância acumulada. */
export function prepararTracado(coordenadas) {
  const lat0 = coordenadas[0][1];
  const kx = Math.cos(rad(lat0)) * 111_320;
  const ky = 110_540;
  const pts = coordenadas.map(([lon, lat]) => [lon * kx, lat * ky]);
  const acum = [0];
  for (let i = 1; i < pts.length; i++) {
    acum.push(acum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  return { pts, acum, kx, ky, total: acum[acum.length - 1] };
}

function projetarNoSegmento(t, i, x, y) {
  const [ax, ay] = t.pts[i];
  const [bx, by] = t.pts[i + 1];
  const dx = bx - ax;
  const dy = by - ay;
  const c = dx * dx + dy * dy;
  const u = c === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / c));
  return { dist: Math.hypot(x - (ax + u * dx), y - (ay + u * dy)), along: t.acum[i] + u * Math.sqrt(c) };
}

/** Posições (metros desde o início) de cada ponto da sequência, sempre avançando pelo traçado. */
export function posicoesDosPontos(t, pontos) {
  const saida = [];
  let seg = 0;
  let anterior = 0;
  for (const p of pontos) {
    const x = p.lon * t.kx;
    const y = p.lat * t.ky;
    const procurar = (de, ate) => {
      let melhor = null;
      for (let i = de; i < t.pts.length - 1 && t.acum[i] <= ate; i++) {
        const r = projetarNoSegmento(t, i, x, y);
        if (!melhor || r.dist < melhor.dist) melhor = { ...r, i };
      }
      return melhor;
    };
    let r = procurar(seg, anterior + JANELA_PONTO_M);
    if (!r || r.dist > FORA_DO_TRACADO_M) r = procurar(seg, Infinity) ?? r;
    if (!r) {
      saida.push(null);
      continue;
    }
    seg = r.i;
    anterior = Math.max(anterior, r.along);
    saida.push(r.along);
  }
  return saida;
}

/**
 * Posição do veículo no traçado. Em linhas que passam duas vezes pela mesma rua, escolhe a passagem
 * mais adiantada que ainda fica antes do ponto de destino (`alongAlvo`). Null se estiver longe do traçado.
 */
export function posicaoDoVeiculo(t, lat, lon, alongAlvo) {
  const x = lon * t.kx;
  const y = lat * t.ky;
  const todos = [];
  let minimo = Infinity;
  for (let i = 0; i < t.pts.length - 1; i++) {
    const r = projetarNoSegmento(t, i, x, y);
    todos.push(r);
    if (r.dist < minimo) minimo = r.dist;
  }
  if (minimo > FORA_DO_TRACADO_M) return null;
  const candidatos = todos.filter((r) => r.dist <= minimo + FOLGA_AMBIGUIDADE_M);
  const antes = candidatos.filter((r) => r.along <= alongAlvo);
  if (antes.length) return Math.max(...antes.map((r) => r.along));
  return Math.min(...candidatos.map((r) => r.along));
}

/**
 * Posições (metros desde o início) em que um veículo pode estar no traçado: as do trecho mais
 * perto dele e as de trechos quase tão perto (linha que passa duas vezes pelo mesmo lugar).
 * Vazio se ele está longe do traçado.
 */
export function posicoesPossiveis(t, lat, lon) {
  const x = lon * t.kx;
  const y = lat * t.ky;
  const todos = [];
  let minimo = Infinity;
  for (let i = 0; i < t.pts.length - 1; i++) {
    const r = projetarNoSegmento(t, i, x, y);
    todos.push(r);
    if (r.dist < minimo) minimo = r.dist;
  }
  if (minimo > FORA_DO_TRACADO_M) return [];
  return todos.filter((r) => r.dist <= minimo + FOLGA_AMBIGUIDADE_M).map((r) => r.along);
}

/**
 * Veículos de um sentido que ainda vão passar por um ponto, do mais perto ao mais longe.
 * `veiculos`: [{lat, lon, idade, ordem}]. `alongPontos`: posição de cada ponto da sequência.
 * `indiceAlvo`: posição do ponto na sequência (0 = primeiro). Devolve
 * [{ metros, pontosAteAqui, idade, ordem }].
 */
export function chegadasAoPonto({ tracado, alongPontos, indiceAlvo, veiculos }) {
  const alvo = alongPontos[indiceAlvo];
  if (alvo == null) return [];
  const saida = [];
  for (const v of veiculos) {
    const along = posicaoDoVeiculo(tracado, v.lat, v.lon, alvo);
    if (along == null || along > alvo) continue; // longe do traçado, ou já passou
    let n = 0;
    for (let i = 0; i <= indiceAlvo; i++) if (alongPontos[i] != null && alongPontos[i] > along) n += 1;
    const c = { metros: alvo - along, pontosAteAqui: Math.max(1, n), idade: v.idade, ordem: v.ordem };
    if (v.velocidadeMs != null) c.velocidadeMs = v.velocidadeMs; // medida pelo GPS (mapa-estimativa.js, fonte 3)
    saida.push(c);
  }
  return saida.sort((a, b) => a.metros - b.metros);
}

// --- textos -------------------------------------------------------------------------------------
const decimal = (n) => n.toFixed(1).replace(".", ",");

/** "350 m" abaixo de 1 km (de 10 em 10), "1,8 km" acima. */
export function textoDistancia(metros) {
  if (metros < 1000) return `${Math.max(10, Math.round(metros / 10) * 10)} m`;
  return `${decimal(metros / 1000)} km`;
}

/** "a 4 pontos daqui" / "este é o próximo ponto dele". */
export function textoPontos(n) {
  return n <= 1 ? "este é o próximo ponto dele" : `a ${n} pontos daqui`;
}

// --- localização e preferências do aparelho -----------------------------------------------------
const NAVEGADOR_INTERNO = /(Instagram|FBAN|FBAV|FB_IAB|Messenger|WhatsApp|Line\/|MicroMessenger|TikTok|musical_ly|Snapchat|Twitter)/i;

/** Navegador embutido em aplicativo (Instagram, WhatsApp...): costuma bloquear a localização. */
export function ehNavegadorInterno(userAgent) {
  return NAVEGADOR_INTERNO.test(userAgent ?? "");
}

/** Texto para cada erro da geolocalização do navegador (códigos 1 a 3 da API). */
export function textoErroLocalizacao(codigo, interno = false) {
  if (interno) {
    return "Este navegador, aberto dentro de um aplicativo, costuma bloquear a localização. Abra o link no Chrome ou no Safari, ou escolha um ponto no mapa.";
  }
  if (codigo === 1) {
    return "A localização foi negada neste navegador. Você pode liberar nas configurações do site ou escolher um ponto no mapa.";
  }
  if (codigo === 2) return "Não foi possível descobrir onde você está agora. Escolha um ponto no mapa.";
  if (codigo === 3) return "A localização demorou demais. Tente de novo ou escolha um ponto no mapa.";
  return "Este aparelho não informa a localização. Escolha um ponto no mapa.";
}

import { armazemPadrao } from "./mapa-armazem.js";

const CHAVE_LUGARES = "painel-mapa-lugares";
const CHAVE_FAVORITAS = "painel-mapa-favoritas";

function lerJson(chave, padrao) {
  try {
    const x = JSON.parse(armazemPadrao().getItem(chave) ?? "null");
    return x ?? padrao;
  } catch {
    return padrao;
  }
}
function gravarJson(chave, valor) {
  try {
    return armazemPadrao().setItem(chave, JSON.stringify(valor)) !== false;
  } catch {
    return false; // navegador privado ou cheio: o atalho só não fica salvo
  }
}

const coordenadaValida = (p) =>
  p && Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;

/** { casa, trabalho } salvos só neste aparelho (nada vai ao servidor). Coordenadas sem excesso de precisão. */
export function lerLugares() {
  const x = lerJson(CHAVE_LUGARES, {});
  return { casa: coordenadaValida(x.casa) ? x.casa : null, trabalho: coordenadaValida(x.trabalho) ? x.trabalho : null };
}
export function salvarLugar(nome, ponto) {
  const atual = lerLugares();
  atual[nome] = ponto ? { lat: Math.round(ponto.lat * 1e4) / 1e4, lon: Math.round(ponto.lon * 1e4) / 1e4 } : null;
  gravarJson(CHAVE_LUGARES, atual);
  return atual;
}

/** Linhas favoritas: lista de códigos (no máximo 12). */
export function lerFavoritas() {
  const x = lerJson(CHAVE_FAVORITAS, []);
  return Array.isArray(x) ? x.filter((c) => typeof c === "string").slice(0, 12) : [];
}
export function alternarFavorita(codigo) {
  const atual = lerFavoritas();
  const novo = atual.includes(codigo) ? atual.filter((c) => c !== codigo) : [codigo, ...atual].slice(0, 12);
  gravarJson(CHAVE_FAVORITAS, novo);
  return novo;
}


// --- pontos favoritos e o ponto mais perto (Rodada B, 18/12/2026) ---------------------------------
const CHAVE_PONTOS_FAVORITOS = "painel-mapa-pontos-favoritos";
export const MAX_PONTOS_FAVORITOS = 12;
const PONTO_FAVORITO_VALIDO = (p) => p && typeof p.id === "string" && typeof p.cel === "string" && typeof p.nome === "string";

/** Pontos favoritos guardados só neste aparelho: [{ id, cel, nome }], o mais recente primeiro (no máximo 12). */
export function lerPontosFavoritos() {
  const x = lerJson(CHAVE_PONTOS_FAVORITOS, []);
  return Array.isArray(x) ? x.filter(PONTO_FAVORITO_VALIDO).slice(0, MAX_PONTOS_FAVORITOS) : [];
}
export const ehPontoFavorito = (lista, id) => lista.some((p) => p.id === id);
/** Guarda ou tira um ponto dos favoritos; devolve a lista nova. Só o necessário para reabrir: id, célula e nome. */
export function alternarPontoFavorito(ponto) {
  const atual = lerPontosFavoritos();
  const novo = ehPontoFavorito(atual, ponto.id)
    ? atual.filter((p) => p.id !== ponto.id)
    : [{ id: String(ponto.id), cel: String(ponto.cel), nome: String(ponto.nome) }, ...atual].slice(0, MAX_PONTOS_FAVORITOS);
  gravarJson(CHAVE_PONTOS_FAVORITOS, novo);
  return novo;
}

/** O ponto mais perto de (lat, lon) dentro do limite, ou null. `pontos`: [{ lat, lon, ... }]. */
export function pontoMaisPerto(pontos, lat, lon, limiteM = LIMITE_PONTO_PERTO_M) {
  let melhor = null;
  for (const p of pontos ?? []) {
    const dist = distanciaReta(lat, lon, p.lat, p.lon);
    if (dist <= limiteM && (!melhor || dist < melhor.dist)) melhor = { ...p, dist };
  }
  return melhor;
}

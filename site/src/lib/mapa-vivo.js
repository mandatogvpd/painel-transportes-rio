// Peças puras do mapa ao vivo (sem DOM): decodificação do traçado, filtros e GeoJSON.
// Usadas pela ilha MapaVivo.jsx e testadas em tests/mapa-vivo.test.mjs.
import { corDaLinha, distanciaDaSeta, rotuloDoVeiculo } from "./mapa-pilula.js";

// Mesmo formato dos códigos de linha da função /api/agora.
export const FORMATO_LINHA = /^[A-Za-z0-9][A-Za-z0-9 -]{0,19}$/;
export const SINAL_ANTIGO_S = 120; // acima disso o ônibus aparece esmaecido

/** Decodifica o "encoded polyline" (precisão 5) gerado em pipeline/src/painel/mapa.py. */
export function decodificarPolilinha(texto) {
  const pontos = [];
  let i = 0;
  let lat = 0;
  let lon = 0;
  const ler = () => {
    let resultado = 0;
    let deslocamento = 0;
    let byte;
    do {
      byte = texto.charCodeAt(i++) - 63;
      resultado |= (byte & 0x1f) << deslocamento;
      deslocamento += 5;
    } while (byte >= 0x20);
    return resultado & 1 ? ~(resultado >> 1) : resultado >> 1;
  };
  while (i < texto.length) {
    lat += ler();
    lon += ler();
    pontos.push([lon / 1e5, lat / 1e5]); // GeoJSON: [longitude, latitude]
  }
  return pontos;
}

/** Caixa [[oeste, sul], [leste, norte]] de uma lista de [lon, lat], ou null se vazia. */
export function limitesDe(coordenadas) {
  if (!coordenadas.length) return null;
  let oeste = Infinity;
  let sul = Infinity;
  let leste = -Infinity;
  let norte = -Infinity;
  for (const [lon, lat] of coordenadas) {
    if (lon < oeste) oeste = lon;
    if (lon > leste) leste = lon;
    if (lat < sul) sul = lat;
    if (lat > norte) norte = lat;
  }
  return [
    [oeste, sul],
    [leste, norte],
  ];
}

/**
 * Veículos do retrato de /api/vivo como GeoJSON. `linha` (código) e `sentido` (0 ou 1) filtram;
 * sem filtro, vêm todos. `deslocamentoS` soma o tempo desde que o retrato foi gerado à idade do sinal.
 */
export function veiculosGeoJson(vivo, { linha = null, sentido = null, deslocamentoS = 0, modos = null, cores = null, favoritas = null } = {}) {
  const features = [];
  const porLinha = new Map(); // i -> { cor, rot } (calculado uma vez por linha)
  const vistosDaLinha = new Map(); // i -> quantos ônibus dessa linha já entraram (o 1º de cada código ganha prioridade na colisão)
  const favs = favoritas?.length ? new Set(favoritas) : null;
  if (vivo?.v) {
    const indice = linha === null ? -1 : vivo.linhas.indexOf(linha);
    if (linha === null || indice >= 0) {
      for (const [i, s, lat, lon, rumo, idade, ordem] of vivo.v) {
        if (linha !== null && i !== indice) continue;
        if (sentido !== null && s !== sentido) continue;
        const modo = vivo.modos?.[i] ?? "onibus";
        if (modos && !modos.has(modo)) continue;
        let visual = porLinha.get(i);
        if (!visual) {
          visual = { cor: corDaLinha(vivo.linhas[i], modo, cores), rot: rotuloDoVeiculo(vivo.linhas[i], modo) };
          porLinha.set(i, visual);
        }
        const posicao = vistosDaLinha.get(i) ?? 0;
        vistosDaLinha.set(i, posicao + 1);
        features.push({
          type: "Feature",
          geometry: { type: "Point", coordinates: [lon, lat] },
          // cor: a oficial da linha (GTFS); rot: texto da pílula; d: distância da seta de rumo ao centro (px);
          // ps: ordem de colocação do rótulo (menor ganha): favoritas primeiro, depois o 1º ônibus de cada código, depois os repetidos
          // (3 ônibus iguais não escondem uma linha diferente); o sinal mais recente desempata.
          properties: { linha: vivo.linhas[i], modo, sentido: s, rumo, idade: idade + deslocamentoS, ordem: ordem ?? "", cor: visual.cor, rot: visual.rot, d: distanciaDaSeta(visual.rot, rumo), ps: prioridadeDoRotulo(favs?.has(vivo.linhas[i]) ?? false, posicao, idade + deslocamentoS) },
        });
      }
    }
  }
  return { type: "FeatureCollection", features };
}

/** Chave de ordenação do rótulo (symbol-sort-key; menor = colocado primeiro): favorita (0) antes das demais (1000), 1º ônibus de cada código antes dos repetidos, sinal mais novo antes. */
export function prioridadeDoRotulo(favorita, posicaoNaLinha, idadeS) {
  return (favorita ? 0 : 1000) + Math.min(posicaoNaLinha, 50) * 10 + Math.min(9, Math.max(0, idadeS) / 40);
}

/** Quantos veículos há por sentido numa linha: { 0, 1, sem, total }. */
export function contarDaLinha(vivo, linha) {
  const contagem = { 0: 0, 1: 0, sem: 0, total: 0 };
  const indice = vivo?.linhas?.indexOf(linha) ?? -1;
  if (indice < 0) return contagem;
  for (const linhaV of vivo.v) {
    if (linhaV[0] !== indice) continue;
    contagem[linhaV[1] === 0 || linhaV[1] === 1 ? linhaV[1] : "sem"] += 1;
    contagem.total += 1;
  }
  return contagem;
}

/** GeoJSON do traçado de cada sentido de uma linha (arquivo de dados/vivo/linhas/<código>.json). */
export function tracadosGeoJson(dadosLinha, sentidoEscolhido = null, cor = null, contorno = null) {
  const features = (dadosLinha?.sentidos ?? []).map((s) => ({
    type: "Feature",
    geometry: { type: "LineString", coordinates: decodificarPolilinha(s.tracado) },
    properties: {
      sentido: s.id,
      destino: s.destino ?? "",
      selecionado: sentidoEscolhido === null || sentidoEscolhido === s.id ? 1 : 0,
      cor: cor ?? "", // cor escolhida pela pessoa para o traçado desta linha ("" = padrão do mapa)
      contorno: contorno ?? "", // contorno reforçado quando a cor some no fundo (lib/mapa-tracado.js; "" = contorno do tema)
    },
  }));
  return { type: "FeatureCollection", features };
}

/** GeoJSON dos pontos da linha (só os dos sentidos escolhidos), na ordem do percurso. */
export function pontosGeoJson(dadosLinha, sentidoEscolhido = null, cor = "") {
  const porId = new Map((dadosLinha?.pontos ?? []).map((p) => [p.id, p]));
  const vistos = new Set();
  const features = [];
  for (const s of dadosLinha?.sentidos ?? []) {
    if (sentidoEscolhido !== null && s.id !== sentidoEscolhido) continue;
    s.pontos.forEach((id, ordem) => {
      const p = porId.get(id);
      if (!p || vistos.has(id)) return;
      vistos.add(id);
      features.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: [p.lon, p.lat] },
        properties: { id, nome: p.nome, sentido: s.id, ordem: ordem + 1, cor: cor || "" },
      });
    });
  }
  return { type: "FeatureCollection", features };
}

const FORMATO_PONTO = /^[A-Za-z0-9_-]{1,40}$/;
const FORMATO_CELULA = /^[0-9a-f]{15}$/;

/**
 * Lê o estado do endereço: ?linha=249&sentido=0 ou ?ponto=<id>&cel=<célula H3>. Valores inválidos
 * viram null. (A célula vai junto porque o arquivo de pontos é por célula: sem ela não há como
 * achar o ponto sem baixar a cidade toda.)
 */
export function lerEstadoDoEndereco(busca) {
  const p = new URLSearchParams(busca);
  const linha = (p.get("linha") ?? "").trim();
  const sentido = p.get("sentido");
  const ponto = (p.get("ponto") ?? "").trim();
  const cel = (p.get("cel") ?? "").trim();
  return {
    linha: FORMATO_LINHA.test(linha) ? linha : null,
    sentido: sentido === "0" ? 0 : sentido === "1" ? 1 : null,
    ponto: FORMATO_PONTO.test(ponto) && FORMATO_CELULA.test(cel) ? { id: ponto, cel } : null,
  };
}

/**
 * ?estacao=<nome> (Rodada B, 18/12/2026): a busca da landing leva direto à estação no mapa. Nome com até 80 letras, números,
 * espaços e pontuação simples; o resto vira null.
 */
export function lerEstacaoDoEndereco(busca) {
  const nome = (new URLSearchParams(busca).get("estacao") ?? "").trim();
  return nome && nome.length <= 80 && /^[\p{L}\p{N} .,'()/–-]+$/u.test(nome) ? nome : null;
}

/** Monta o endereço do estado (vazio se não há linha nem ponto). A linha tem prioridade. */
export function montarBusca({ linha, sentido, ponto = null }) {
  if (!linha && !ponto) return "";
  const p = new URLSearchParams();
  if (linha) {
    p.set("linha", linha);
    if (sentido === 0 || sentido === 1) p.set("sentido", String(sentido));
  } else {
    p.set("ponto", ponto.id);
    p.set("cel", ponto.cel);
  }
  return `?${p.toString()}`;
}

/** Idade do sinal em texto curto: "35 s", "2 min". */
export function textoIdade(segundos) {
  const s = Math.max(0, Math.round(segundos));
  if (s < 90) return `${s} s`;
  return `${Math.round(s / 60)} min`;
}

export const ATRASO_AVISO_S = 120; // retrato mais velho que isso já merece aviso
export const FEED_PARADO_S = 5 * 60; // o próprio feed da Prefeitura sem atualizar por tanto tempo

/**
 * Aviso de confiabilidade do retrato: null quando está tudo em dia. `agoraMs` em milissegundos.
 * Devolve { tipo: "oscilou" | "parcial" | "atrasado", idadeS, texto }; sempre com texto, para o aviso
 * não depender só de cor.
 */
export function avisoDoFeed(vivo, agoraMs) {
  if (!vivo) return null;
  const idadeS = Math.max(0, (agoraMs - Date.parse(vivo.gerado_em)) / 1000);
  if (vivo.oscilou) {
    return {
      tipo: "oscilou",
      idadeS,
      texto: `O GPS da Prefeitura oscilou e veio incompleto. O mapa mostra a última leitura completa, de há ${textoIdade(idadeS)}.`,
    };
  }
  const velhos = Object.entries(vivo.feeds ?? {}).filter(
    ([, f]) => f.dado_em && (agoraMs - Date.parse(f.dado_em)) / 1000 > FEED_PARADO_S,
  );
  if (velhos.length) {
    const [nome, f] = velhos[0];
    const idadeFeed = (agoraMs - Date.parse(f.dado_em)) / 1000;
    return {
      tipo: "atrasado",
      idadeS: idadeFeed,
      texto: `A Prefeitura não atualiza o GPS ${nome === "brt" ? "do BRT" : "dos ônibus"} há ${textoIdade(idadeFeed)}. A última leitura íntegra é dessa hora.`,
    };
  }
  if (vivo.feeds_fora_do_ar?.length) {
    return {
      tipo: "parcial",
      idadeS,
      texto: `Sem dado ${vivo.feeds_fora_do_ar.includes("brt") ? "do BRT" : "dos ônibus"} agora. O restante está no mapa (leitura de há ${textoIdade(idadeS)}).`,
    };
  }
  if (idadeS > ATRASO_AVISO_S) {
    return {
      tipo: "atrasado",
      idadeS,
      texto: `A atualização está atrasada: a última leitura íntegra é de há ${textoIdade(idadeS)}.`,
    };
  }
  return null;
}

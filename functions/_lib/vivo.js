// "Mapa ao vivo": camada de cache entre o leitor e os feeds GTFS-RT da Prefeitura.
//
// O navegador nunca chama a Prefeitura direto (os feeds não liberam CORS e não podemos repassar
// cada leitor para eles). Esta função busca os feeds de ônibus e de BRT, liga cada veículo à linha do
// painel pelo `route_id` do GTFS, guarda o resultado por 10 s e devolve um retrato compacto da
// cidade. Nenhuma placa ou identificador de viagem sai daqui: só linha, sentido, posição, rumo, a
// idade do sinal e o código do veículo no GPS da Prefeitura (decisão D3 do gabinete, 08/12/2026).
//
// O feed oficial às vezes oscila e devolve só uma fração dos veículos (observado: 120 contra ~3.000).
// Por isso a última leitura boa fica guardada e, numa queda abrupta, é ela que vai para o mapa, com
// `oscilou: true` e `retrato_de` dizendo de quando é. Regras em docs/PLANO-MAPA-AO-VIVO.md.

import { decodificarFeed } from "./gtfsrt.js";

export const FEEDS = {
  onibus: "https://dados.mobilidade.rio/gtfs/realtime/onibus/vehicle-positions",
  brt: "https://dados.mobilidade.rio/gtfs/realtime/brt/vehicle-positions",
};
// O VLT não está no GTFS-RT: vem da API Centralizada da Prefeitura (modo=vlt), a posição mais recente
// de cada trem nos últimos minutos. O código da linha já vem pronto ("VLT-Linha 1").
export const API_VLT = "https://its.mobilidade.rio/v1/geolocalizacao/veiculos";
export const FONTE = "GPS da Prefeitura do Rio (GTFS-RT, dados.mobilidade.rio)";
export const JANELA_SEGUNDOS = 5 * 60; // sinal mais velho que isso não aparece no mapa
const TOLERANCIA_FUTURO_S = 2 * 60; // relógio de equipamento adiantado
export const CACHE_SEGUNDOS = 10;
export const CACHE_ERRO_SEGUNDOS = 15;
const SWR_CLIENTE_SEGUNDOS = 10;
const CLIENTE_SEGUNDOS = 4; // o navegador reaproveita a resposta por muito pouco tempo (o mapa pede com no-store)
const TEMPO_LIMITE_MS = 8_000;
export const COLUNAS = ["linha", "sentido", "lat", "lon", "rumo", "idade", "ordem"];
// Retenção do último retrato bom: queda para menos de 40% dele, com o retrato bom de até 10 min.
export const QUEDA_ANORMAL = 0.4;
export const RETENCAO_SEGUNDOS = 10 * 60;
const CHAVE_BOM = "/api/vivo-bom"; // só no cache interno, nunca exposta
const CHAVE_ANT = "/api/vivo-ant"; // idem: a última leitura de cada veículo e a leitura real distinta anterior a ela
// Leitura anterior (item "ant" do retrato): só vale se o veículo andou de verdade entre as duas leituras e se elas são recentes.
export const DESLOCAMENTO_MINIMO_M = 15;
export const JANELA_ANTERIOR_SEGUNDOS = 3 * 60;
export const COLUNAS_ANT = ["v", "lat", "lon", "idade"];

/** Decide se `novo` é uma queda anormal em relação a `bom`. Puro, para testar. */
export function ehQuedaAnormal(novo, bom, agoraMs) {
  return Boolean(novo && bomRetido(bom, agoraMs) && novo.total < bom.total * QUEDA_ANORMAL);
}

/** O retrato bom só vale por RETENCAO_SEGUNDOS; depois disso a leitura nova é aceita como está. */
export function bomRetido(bom, agoraMs) {
  if (!bom || !(bom.total > 0)) return null;
  const idadeS = (agoraMs - Date.parse(bom.gerado_em)) / 1000;
  return idadeS >= 0 && idadeS <= RETENCAO_SEGUNDOS ? bom : null;
}

export const MENSAGENS = {
  ok: "",
  fonte_fora_do_ar: "Sem dado agora: o GPS da Prefeitura não respondeu.",
  sem_rotas: "O mapa ainda não tem a lista de linhas do GTFS.",
};

const metrosEntre = (aLat, aLon, bLat, bLon) => {
  const dLat = (bLat - aLat) * 111_320;
  const dLon = (bLon - aLon) * 111_320 * Math.cos((((aLat + bLat) / 2) * Math.PI) / 180);
  return Math.hypot(dLat, dLon);
};

/**
 * Anexa ao retrato a penúltima leitura REAL de cada veículo (a posição de antes, lida pela Prefeitura), para o mapa já abrir
 * com o ônibus deslizando entre duas posições oficiais, sem esperar dois retratos novos. Nada é calculado nem extrapolado:
 * só se guarda o que o GPS informou. `memoria`: { chave: [lat, lon, ts, latAnt, lonAnt, tsAnt] } do retrato anterior (ou null).
 * Devolve { ant, memoria }: `ant` = [[índice em v, latAnt, lonAnt, idadeAnt(s)], ...] (colunas em COLUNAS_ANT) e a memória nova.
 * Puro, para testar. `ant` só traz quem andou mais que DESLOCAMENTO_MINIMO_M e com a leitura antiga de até 3 min antes.
 */
export function anexarAnteriores(retrato, memoria, agoraMs) {
  const agoraS = Math.floor(agoraMs / 1000);
  const antes = memoria && typeof memoria === "object" ? memoria : {};
  const nova = {};
  const ant = [];
  retrato.v.forEach((linha, indice) => {
    const [i, , lat, lon, , idade, ordem] = linha;
    if (!ordem) return;
    const chave = `${retrato.linhas[i]}|${ordem}`;
    const ts = agoraS - idade;
    const velho = antes[chave];
    let entrada;
    if (!velho) entrada = [lat, lon, ts, null, null, null];
    else if (ts <= velho[2]) entrada = velho; // nenhuma leitura nova deste veículo: nada muda
    else if (metrosEntre(velho[0], velho[1], lat, lon) > DESLOCAMENTO_MINIMO_M) entrada = [lat, lon, ts, velho[0], velho[1], velho[2]];
    else entrada = [lat, lon, ts, velho[3], velho[4], velho[5]]; // ficou parado (ruído de GPS): segue valendo a anterior de antes
    nova[chave] = entrada;
    const [, , , aLat, aLon, aTs] = entrada;
    if (aTs != null && entrada[2] - aTs > 0 && entrada[2] - aTs <= JANELA_ANTERIOR_SEGUNDOS && metrosEntre(aLat, aLon, entrada[0], entrada[1]) > DESLOCAMENTO_MINIMO_M) {
      ant.push([indice, aLat, aLon, Math.max(0, agoraS - aTs)]);
    }
  });
  return { ant, memoria: nova };
}

async function buscarFeed(buscar, url) {
  const controle = new AbortController();
  const relogio = setTimeout(() => controle.abort(), TEMPO_LIMITE_MS);
  try {
    const resposta = await buscar(url, { signal: controle.signal });
    if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
    return decodificarFeed(new Uint8Array(await resposta.arrayBuffer()));
  } finally {
    clearTimeout(relogio);
  }
}

const arredondar = (x, casas) => Math.round(x * 10 ** casas) / 10 ** casas;

/**
 * Monta o retrato a partir dos feeds já decodificados.
 * `feeds`: { onibus: {timestamp, veiculos}, brt: ... } (só os que responderam).
 * `rotas`: { route_id: código da linha do painel }.
 */
export function montarRetrato({ feeds, rotas, agoraMs }) {
  const agoraS = Math.floor(agoraMs / 1000);
  const indices = new Map();
  const linhas = [];
  const modos = []; // 'onibus' | 'brt' | 'vlt', na mesma ordem de `linhas`
  const v = [];
  let semCorrespondencia = 0;
  let velhos = 0;
  const resumo = {};
  for (const [nome, feed] of Object.entries(feeds)) {
    resumo[nome] = {
      veiculos: feed.veiculos.length,
      dado_em: feed.timestamp ? new Date(feed.timestamp * 1000).toISOString() : null,
    };
    for (const x of feed.veiculos) {
      const idade = agoraS - x.ts;
      if (
        !x.ts ||
        idade > JANELA_SEGUNDOS ||
        idade < -TOLERANCIA_FUTURO_S ||
        !Number.isFinite(x.lat) ||
        !Number.isFinite(x.lon)
      ) {
        velhos += 1;
        continue;
      }
      const codigo = x.codigo || rotas[x.rota];
      if (!codigo) {
        semCorrespondencia += 1;
        continue;
      }
      let i = indices.get(codigo);
      if (i === undefined) {
        i = linhas.length;
        indices.set(codigo, i);
        linhas.push(codigo);
        modos.push(nome);
      }
      v.push([
        i,
        x.sentido === 0 || x.sentido === 1 ? x.sentido : -1,
        arredondar(x.lat, 5),
        arredondar(x.lon, 5),
        Math.round(((x.rumo % 360) + 360) % 360),
        Math.max(0, idade),
        x.ordem || "",
      ]);
    }
  }
  return {
    fonte: FONTE,
    gerado_em: new Date(agoraMs).toISOString(),
    janela_segundos: JANELA_SEGUNDOS,
    feeds: resumo,
    colunas: COLUNAS,
    linhas,
    modos,
    total: v.length,
    sem_correspondencia: semCorrespondencia,
    sinais_antigos_ou_invalidos: velhos,
    v,
  };
}

/** Posições do VLT no minuto `minuto` (ISO, UTC), já no formato dos veículos dos outros feeds. */
async function buscarVlt(buscar, agoraMs) {
  const minutos = [agoraMs - 60_000, agoraMs].map((ms) =>
    new Date(Math.floor(ms / 60_000) * 60_000).toISOString().replace(".000Z", "Z"),
  );
  const respostas = await Promise.allSettled(
    minutos.map(async (minuto) => {
      const url = new URL(API_VLT);
      url.searchParams.set("modo", "vlt");
      url.searchParams.set("minuto_utc", minuto);
      url.searchParams.set("limit", "2000");
      const controle = new AbortController();
      const relogio = setTimeout(() => controle.abort(), TEMPO_LIMITE_MS);
      try {
        const r = await buscar(url.toString(), {
          signal: controle.signal,
          headers: { Accept: "application/json" },
        });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const dados = await r.json();
        if (!dados || !Array.isArray(dados.data)) throw new Error("resposta fora do formato");
        return dados.data;
      } finally {
        clearTimeout(relogio);
      }
    }),
  );
  const boas = respostas.filter((r) => r.status === "fulfilled");
  if (!boas.length) throw new Error("API Centralizada fora do ar");
  const ultimos = new Map();
  for (const { value } of boas) {
    for (const p of value) {
      const ms = Date.parse(p?.datetime ?? "");
      if (!Number.isFinite(ms) || !p.id_veiculo || !p.servico) continue;
      const anterior = ultimos.get(p.id_veiculo);
      if (!anterior || ms > anterior.ms) ultimos.set(p.id_veiculo, { ms, p });
    }
  }
  const veiculos = [...ultimos.values()].map(({ ms, p }) => ({
    ts: Math.floor(ms / 1000),
    lat: Number(p.latitude),
    lon: Number(p.longitude),
    rumo: Number.isFinite(Number(p.direcao)) && p.direcao !== null ? Number(p.direcao) : 0,
    sentido: p.sentido === "ida" ? 0 : p.sentido === "volta" ? 1 : -1,
    codigo: String(p.servico),
    ordem: String(p.id_veiculo),
  }));
  const timestamp = veiculos.reduce((m, v) => Math.max(m, v.ts), 0);
  return { timestamp, veiculos };
}

/** Busca os feeds em paralelo. Basta um responder; só quando todos falham a resposta é erro. */
export async function consultarVivo({ rotas, agoraMs, buscar }) {
  const nomes = [...Object.keys(FEEDS), "vlt"];
  const tentativas = await Promise.allSettled(
    nomes.map((n) => (n === "vlt" ? buscarVlt(buscar, agoraMs) : buscarFeed(buscar, FEEDS[n]))),
  );
  const feeds = {};
  const falhas = [];
  tentativas.forEach((t, i) => {
    if (t.status === "fulfilled") feeds[nomes[i]] = t.value;
    else falhas.push(nomes[i]);
  });
  if (!Object.keys(feeds).length) {
    return {
      status: 502,
      corpo: { situacao: "fonte_fora_do_ar", mensagem: MENSAGENS.fonte_fora_do_ar },
    };
  }
  const corpo = montarRetrato({ feeds, rotas, agoraMs });
  corpo.situacao = "ok";
  corpo.mensagem = falhas.length
    ? `Sem dado de: ${falhas.join(", ")}. O restante está no mapa.`
    : MENSAGENS.ok;
  corpo.feeds_fora_do_ar = falhas;
  return { status: 200, corpo };
}

/** Cabeçalho para o navegador: validade curta e, se a borda estiver atrasada, mostra a anterior enquanto busca a nova. */
const paraOCliente = (segundos) => `public, max-age=${segundos}, stale-while-revalidate=${SWR_CLIENTE_SEGUNDOS}`;

/** Sem `segundosCliente`, é a cópia guardada no cache da borda (validade cheia, sem revalidação velha). */
function json(corpo, status, segundosCache, segundosCliente) {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": segundosCliente === undefined ? `public, max-age=${segundosCache}` : paraOCliente(segundosCliente),
      "X-Cache-Max-Age": String(segundosCache),
    },
  });
}

/**
 * Atende GET /api/vivo. `cache` segue a Cache API (match/put); `buscar` é o fetch; `esperar` recebe
 * promessas que podem terminar depois da resposta; `carregarRotas` devolve { route_id: código } (ou
 * null, se a lista do GTFS não existir).
 */
export async function responderVivo({ request, cache, buscar, esperar, carregarRotas, agoraMs }) {
  const url = new URL(request.url);
  const chave = new Request(`${url.origin}/api/vivo`);
  const guardada = await cache.match(chave);
  if (guardada) {
    // O cache guarda o tempo cheio; o navegador recebe a validade curta, como numa resposta nova.
    const cabecalhos = new Headers(guardada.headers);
    cabecalhos.set("Cache-Control", paraOCliente(CLIENTE_SEGUNDOS));
    return new Response(guardada.body, { status: guardada.status, headers: cabecalhos });
  }
  const rotas = await carregarRotas();
  if (!rotas) {
    return json({ situacao: "sem_rotas", mensagem: MENSAGENS.sem_rotas }, 503, CACHE_ERRO_SEGUNDOS);
  }
  const { status, corpo } = await consultarVivo({ rotas, agoraMs, buscar });
  const chaveBom = new Request(`${url.origin}${CHAVE_BOM}`);
  const bomResp = await cache.match(chaveBom);
  const bom = bomResp ? await bomResp.json().catch(() => null) : null;
  const bomValido = bomRetido(bom, agoraMs);

  if (status !== 200 && bomValido) {
    const servido = comoRetidoDeUmBom(bomValido, "A Prefeitura não respondeu agora; o mapa mostra a última leitura completa.");
    esperar(cache.put(chave, json(servido, 200, CACHE_ERRO_SEGUNDOS)));
    return json(servido, 200, CACHE_ERRO_SEGUNDOS, Math.min(CACHE_ERRO_SEGUNDOS, CLIENTE_SEGUNDOS));
  }
  if (status === 200 && ehQuedaAnormal(corpo, bomValido, agoraMs)) {
    const servido = comoRetidoDeUmBom(
      bomValido,
      `O GPS da Prefeitura oscilou e veio com só ${corpo.total} veículos; o mapa mostra a última leitura completa.`,
    );
    servido.leitura_recusada = corpo.total;
    esperar(cache.put(chave, json(servido, 200, CACHE_ERRO_SEGUNDOS)));
    return json(servido, 200, CACHE_ERRO_SEGUNDOS, Math.min(CACHE_ERRO_SEGUNDOS, CLIENTE_SEGUNDOS));
  }
  let guardarAnt = null;
  if (status === 200) {
    // Penúltima leitura real de cada veículo (ver anexarAnteriores): guardada no cache da borda entre um retrato e o seguinte.
    try {
      const chaveAnt = new Request(`${url.origin}${CHAVE_ANT}`);
      const antResp = await cache.match(chaveAnt);
      const memAnt = antResp ? await antResp.json().catch(() => null) : null;
      const { ant, memoria } = anexarAnteriores(corpo, memAnt, agoraMs);
      corpo.colunas_ant = COLUNAS_ANT;
      corpo.ant = ant;
      guardarAnt = () => esperar(cache.put(chaveAnt, json(memoria, 200, RETENCAO_SEGUNDOS)));
    } catch {
      /* sem o par de leituras o mapa só espera o próximo retrato, como antes */
    }
  }
  const segundos = status === 200 ? CACHE_SEGUNDOS : CACHE_ERRO_SEGUNDOS;
  // O cache guarda a resposta pelo tempo cheio; o navegador recebe uma validade curta.
  esperar(cache.put(chave, json(corpo, status, segundos)));
  if (status === 200) esperar(cache.put(chaveBom, json(corpo, 200, RETENCAO_SEGUNDOS)));
  guardarAnt?.();
  return json(corpo, status, segundos, Math.min(segundos, CLIENTE_SEGUNDOS));
}

function comoRetidoDeUmBom(bom, mensagem) {
  return { ...bom, oscilou: true, retrato_de: bom.gerado_em, mensagem };
}

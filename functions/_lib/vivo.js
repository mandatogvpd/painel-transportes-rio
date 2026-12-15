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
// A Prefeitura é consultada no máximo a cada CACHE_SEGUNDOS por data center. Entre CACHE_SEGUNDOS e STALE_SEGUNDOS o retrato
// guardado ainda é servido NA HORA (X-Vivo-Cache: STALE), com o `gerado_em` verdadeiro dele, enquanto o novo é buscado em segundo
// plano (waitUntil). Só sem nenhum retrato bom com menos de STALE_SEGUNDOS o leitor espera a Prefeitura (MISS).
export const CACHE_SEGUNDOS = 10;
export const STALE_SEGUNDOS = 60;
export const CACHE_ERRO_SEGUNDOS = 15;
const SWR_CLIENTE_SEGUNDOS = 10;
const CLIENTE_SEGUNDOS = 4; // o navegador reaproveita a resposta por muito pouco tempo (o ciclo do mapa pede com no-store)
export const CABECALHO_GERADO = "X-Vivo-Gerado-Em"; // hora (ms) em que o retrato guardado foi montado: é dela que sai a idade
const CHAVE_RENOVANDO = "/api/vivo-renovando"; // marca curta: um isolate já está buscando o retrato novo neste data center
const RENOVANDO_SEGUNDOS = 8;
const ANT_TTL_SEGUNDOS = 5 * 60; // a cópia da memória do "anterior" na Cache API sobrevive a isolate novo e a cold start
const MEMORIA_LOCAL_MS = 30_000; // cópia em memória do isolate: mais nova que isso dispensa ler a Cache API
const TEMPO_LIMITE_MS = 8_000;
export const COLUNAS = ["linha", "sentido", "lat", "lon", "rumo", "idade", "ordem"];
// Retenção do último retrato bom: queda para menos de 40% dele, com o retrato bom de até 10 min.
export const QUEDA_ANORMAL = 0.4;
export const RETENCAO_SEGUNDOS = 10 * 60;
const CHAVE_BOM = "/api/vivo-bom"; // só no cache interno, nunca exposta
const CHAVE_ANT = "/api/vivo-ant"; // idem: a última leitura de cada veículo e a leitura real distinta anterior a ela ({ gravada_em, memoria })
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

/**
 * Cópia guardada no cache da borda. `X-Cache-Max-Age` = até quando ela vale como nova; CABECALHO_GERADO = quando nasceu.
 * Por quanto tempo a borda a guarda: `guardarPor` ou, sem ele, retrato bom por STALE_SEGUNDOS (pode ser servido velho
 * enquanto o novo chega) e erro só pela própria validade.
 */
function paraGuardar(corpo, status, validade, geradoEm, guardarPor = status === 200 ? STALE_SEGUNDOS : validade) {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": `public, max-age=${guardarPor}`,
      "X-Cache-Max-Age": String(validade),
      [CABECALHO_GERADO]: String(geradoEm),
    },
  });
}

/** Resposta ao navegador (o corpo pode vir pronto do cache, como stream). */
function paraLeitor(corpo, status, validade, situacaoCache, idadeS, geradoEm) {
  return new Response(typeof corpo === "string" || corpo instanceof ReadableStream ? corpo : JSON.stringify(corpo), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": paraOCliente(Math.min(validade, CLIENTE_SEGUNDOS)),
      "X-Cache-Max-Age": String(validade),
      [CABECALHO_GERADO]: String(geradoEm),
      "X-Vivo-Cache": situacaoCache,
      "X-Vivo-Idade": String(Math.max(0, Math.round(idadeS))),
    },
  });
}

/** Memória do isolate (retrato em busca e cópia rápida do "anterior"). A função da Cloudflare guarda uma por isolate. */
export function criarEstadoIsolate() {
  return { emVoo: null, anterior: null };
}

/**
 * Memória do "anterior" (ver anexarAnteriores): a cópia do próprio isolate, se for recente; senão a da Cache API (que
 * sobrevive a isolate novo e a cold start); das duas, a mais nova. Memória com mais de JANELA_ANTERIOR_SEGUNDOS não serve
 * (nenhuma leitura dela formaria par válido) e é ignorada.
 */
async function lerMemoriaAnterior(cache, chaveAnt, estado, agoraMs) {
  const valida = (m) => m && m.memoria && typeof m.memoria === "object" && agoraMs - m.gravada_em <= JANELA_ANTERIOR_SEGUNDOS * 1000;
  const local = valida(estado.anterior) ? estado.anterior : null;
  if (local && agoraMs - local.gravada_em <= MEMORIA_LOCAL_MS) return local.memoria;
  let doCache = null;
  try {
    const r = await cache.match(chaveAnt);
    const lido = r ? await r.json() : null;
    // Formato antigo (antes de 14/12/2026): a memória direto, sem a hora; vale como está (a janela por veículo protege).
    doCache = lido && !("memoria" in lido) ? { gravada_em: agoraMs, memoria: lido } : lido;
  } catch {
    doCache = null;
  }
  const opcoes = [local, valida(doCache) ? doCache : null].filter(Boolean);
  if (!opcoes.length) return null;
  return opcoes.reduce((a, b) => (b.gravada_em > a.gravada_em ? b : a)).memoria;
}

/**
 * Consulta a Prefeitura e monta o retrato (com retenção do último bom e o par "anterior" de cada veículo). Devolve
 * { status, corpo, validade, geradoEm, gravado }: `gravado` é a promessa das escritas no cache, que quem chama espera (ou
 * entrega ao waitUntil). `gravarErro`: falso na busca em segundo plano, para um erro não tomar o lugar de um retrato bom.
 */
async function gerarRetrato({ origem, cache, buscar, carregarRotas, agoraMs, estado, gravarErro = true }) {
  const chave = new Request(`${origem}/api/vivo`);
  const rotas = await carregarRotas();
  if (!rotas) {
    return { status: 503, corpo: { situacao: "sem_rotas", mensagem: MENSAGENS.sem_rotas }, validade: CACHE_ERRO_SEGUNDOS, geradoEm: agoraMs, gravado: Promise.resolve() };
  }
  const { status, corpo } = await consultarVivo({ rotas, agoraMs, buscar });
  const chaveBom = new Request(`${origem}${CHAVE_BOM}`);
  const bomResp = await cache.match(chaveBom);
  const bom = bomResp ? await bomResp.json().catch(() => null) : null;
  const bomValido = bomRetido(bom, agoraMs);

  const reter = (mensagem, extra = {}) => {
    const servido = { ...comoRetidoDeUmBom(bomValido, mensagem), ...extra };
    return { status: 200, corpo: servido, validade: CACHE_ERRO_SEGUNDOS, geradoEm: agoraMs, gravado: cache.put(chave, paraGuardar(servido, 200, CACHE_ERRO_SEGUNDOS, agoraMs)) };
  };
  if (status !== 200 && bomValido) return reter("A Prefeitura não respondeu agora; o mapa mostra a última leitura completa.");
  if (status === 200 && ehQuedaAnormal(corpo, bomValido, agoraMs)) {
    return reter(`O GPS da Prefeitura oscilou e veio com só ${corpo.total} veículos; o mapa mostra a última leitura completa.`, {
      leitura_recusada: corpo.total,
    });
  }
  const gravacoes = [];
  if (status === 200) {
    // Penúltima leitura real de cada veículo (ver anexarAnteriores): na memória do isolate e, para sobreviver a isolate
    // novo, numa chave interna da Cache API.
    try {
      const chaveAnt = new Request(`${origem}${CHAVE_ANT}`);
      const memAnt = await lerMemoriaAnterior(cache, chaveAnt, estado, agoraMs);
      const { ant, memoria } = anexarAnteriores(corpo, memAnt, agoraMs);
      corpo.colunas_ant = COLUNAS_ANT;
      corpo.ant = ant;
      const guardada = { gravada_em: agoraMs, memoria };
      estado.anterior = guardada;
      gravacoes.push(
        cache.put(
          chaveAnt,
          new Response(JSON.stringify(guardada), {
            headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": `public, max-age=${ANT_TTL_SEGUNDOS}` },
          }),
        ),
      );
    } catch {
      /* sem o par de leituras o mapa só espera o próximo retrato, como antes */
    }
  }
  const validade = status === 200 ? CACHE_SEGUNDOS : CACHE_ERRO_SEGUNDOS;
  if (status === 200 || gravarErro) gravacoes.push(cache.put(chave, paraGuardar(corpo, status, validade, agoraMs)));
  // O último retrato bom fica 10 min (retenção numa queda do feed), não os 60 s do retrato servido.
  if (status === 200) gravacoes.push(cache.put(chaveBom, paraGuardar(corpo, 200, RETENCAO_SEGUNDOS, agoraMs, RETENCAO_SEGUNDOS)));
  return { status, corpo, validade, geradoEm: agoraMs, gravado: Promise.all(gravacoes) };
}

/** Guarda em `estado.emVoo` a busca em andamento e a esquece quando ela termina. */
function marcarEmVoo(estado, promessa) {
  const emVoo = promessa.finally(() => {
    if (estado.emVoo === emVoo) estado.emVoo = null;
  });
  estado.emVoo = emVoo;
  return emVoo;
}

/**
 * Um retrato em busca por isolate: quem chega enquanto ele está a caminho espera o mesmo (nada de consultas em dobro).
 * Se a busca em andamento era uma renovação que desistiu (outro isolate já estava buscando), busca por conta própria.
 */
async function gerarUmaVez(opcoes) {
  const { estado } = opcoes;
  if (estado.emVoo) {
    const r = await estado.emVoo.catch(() => null);
    if (r) return r;
  }
  return estado.emVoo ?? marcarEmVoo(estado, gerarRetrato(opcoes));
}

/**
 * Busca em segundo plano (retrato servido como STALE). Não busca se este isolate já está buscando, nem se outro isolate
 * do mesmo data center marcou que está (CHAVE_RENOVANDO, 8 s). Falha da Prefeitura aqui não apaga o retrato guardado:
 * ele segue servido até STALE_SEGUNDOS e, depois disso, o MISS cuida da retenção e do erro.
 */
async function renovar(opcoes) {
  const { origem, cache, agoraMs, estado } = opcoes;
  if (estado.emVoo) return estado.emVoo.then(() => undefined, () => undefined);
  // A busca entra em `emVoo` já agora (antes de qualquer espera), para o mesmo isolate nunca disparar duas.
  const tarefa = (async () => {
    const chaveMarca = new Request(`${origem}${CHAVE_RENOVANDO}`);
    try {
      const marca = await cache.match(chaveMarca);
      const em = Number(marca?.headers.get(CABECALHO_GERADO));
      if (em && agoraMs >= em && agoraMs - em < RENOVANDO_SEGUNDOS * 1000) return null; // outro isolate já está buscando
      await cache.put(chaveMarca, new Response("1", { headers: { "Cache-Control": `public, max-age=${RENOVANDO_SEGUNDOS}`, [CABECALHO_GERADO]: String(agoraMs) } }));
    } catch {
      /* sem a marca, no pior caso dois isolates buscam juntos */
    }
    // Só um retrato bom (novo ou retido) substitui o guardado; erro não derruba quem ainda tem um retrato de menos de 60 s.
    const r = await gerarRetrato({ ...opcoes, gravarErro: false });
    await r.gravado;
    return r;
  })();
  await marcarEmVoo(estado, tarefa).catch(() => undefined);
  return undefined;
}

/**
 * Atende GET /api/vivo. `cache` segue a Cache API (match/put); `buscar` é o fetch; `esperar` recebe promessas que podem
 * terminar depois da resposta (waitUntil); `carregarRotas` devolve { route_id: código } (ou null, se a lista do GTFS não
 * existir); `estado` é a memória do isolate (criarEstadoIsolate; sem ela, comporta-se como um isolate recém-criado).
 * Cabeçalho X-Vivo-Cache: HIT (retrato de até 10 s), STALE (10 a 60 s, o novo vem em segundo plano) ou MISS (esperou a Prefeitura).
 */
export async function responderVivo({ request, cache, buscar, esperar, carregarRotas, agoraMs, estado = criarEstadoIsolate() }) {
  const origem = new URL(request.url).origin;
  const chave = new Request(`${origem}/api/vivo`);
  const opcoes = { origem, cache, buscar, carregarRotas, agoraMs, estado };
  const guardada = await cache.match(chave);
  if (guardada) {
    const geradoEm = Number(guardada.headers.get(CABECALHO_GERADO));
    const validade = Number(guardada.headers.get("X-Cache-Max-Age")) || CACHE_SEGUNDOS;
    // Cópia sem a hora (gravada antes desta versão): não dá para saber a idade, então vale só como MISS.
    const idadeS = geradoEm > 0 ? (agoraMs - geradoEm) / 1000 : Infinity;
    if (idadeS <= validade) return paraLeitor(guardada.body, guardada.status, validade, "HIT", idadeS, geradoEm);
    if (guardada.status === 200 && idadeS <= STALE_SEGUNDOS) {
      esperar(renovar(opcoes));
      return paraLeitor(guardada.body, 200, validade, "STALE", idadeS, geradoEm);
    }
  }
  const { status, corpo, validade, geradoEm, gravado } = await gerarUmaVez(opcoes);
  esperar(gravado);
  return paraLeitor(corpo, status, validade, "MISS", (agoraMs - geradoEm) / 1000, geradoEm);
}

function comoRetidoDeUmBom(bom, mensagem) {
  return { ...bom, oscilou: true, retrato_de: bom.gerado_em, mensagem };
}

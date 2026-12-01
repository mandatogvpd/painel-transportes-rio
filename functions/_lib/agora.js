// "Ônibus agora": camada de cache entre o leitor e a API de GPS da Prefeitura.
//
// O navegador nunca chama a API da Prefeitura direto (ela não libera CORS, e não podemos repassar
// cada leitor para ela). Esta função consulta uma linha por vez, guarda a resposta por 30 s e
// devolve só números agregados: quantos veículos diferentes mandaram posição recente, por sentido,
// e o horário do dado. Nenhuma posição, placa ou número de veículo sai daqui.
// Regras em docs/METODOLOGIA-LANDING.md; operação em docs/ARQUITETURA.md.

export const API_GPS = "https://its.mobilidade.rio/v1/geolocalizacao/veiculos";
export const FONTE = "GPS da Prefeitura do Rio (its.mobilidade.rio)";
export const JANELA_MINUTOS = 5; // registro mais antigo que ainda conta como "agora"
// Minutos pedidos à API (o corrente e os 3 anteriores). A API espelha os fornecedores com cerca de
// um minuto de atraso e, às vezes, devolve um minuto vazio que meio minuto depois vem cheio (visto
// em 01/12/2026). Como cada ônibus manda posição a cada ~15 s, juntar 4 minutos evita a contagem
// baixa por uma resposta incompleta.
export const MINUTOS_CONSULTADOS = 4;
const TOLERANCIA_FUTURO_MS = 2 * 60_000; // relógio de equipamento adiantado
export const CACHE_SEGUNDOS = 30;
export const CACHE_ERRO_SEGUNDOS = 15;
const TEMPO_LIMITE_MS = 8_000;
const MAXIMO_PAGINAS = 5;
const POR_PAGINA = 5000;
const SENTIDOS = new Set(["ida", "volta", "circular"]);
// Códigos de linha: letras, números, espaço e hífen (ex.: 006, LECD126, VLT-Linha 1).
const FORMATO_LINHA = /^[A-Za-z0-9][A-Za-z0-9 -]{0,19}$/;

export const MENSAGENS = {
  ok: "",
  sem_onibus: `Nenhum ônibus desta linha mandou posição nos últimos ${JANELA_MINUTOS} minutos.`,
  sem_dado: "Sem dado agora: parte do GPS da Prefeitura está fora do ar ou atrasada.",
  fonte_fora_do_ar: "Sem dado agora: o GPS da Prefeitura não respondeu.",
  linha_invalida: "Código de linha inválido.",
  linha_desconhecida: "Linha não encontrada na lista do painel.",
};

export function normalizarLinha(texto) {
  const linha = (texto ?? "").trim();
  return FORMATO_LINHA.test(linha) ? linha : null;
}

/** Início do minuto UTC de um instante, no formato que a API pede ("2026-12-01T19:38:00Z"). */
export function minutoUtc(ms) {
  return new Date(Math.floor(ms / 60_000) * 60_000).toISOString().replace(".000Z", "Z");
}

async function buscarJson(buscar, url) {
  const controle = new AbortController();
  const relogio = setTimeout(() => controle.abort(), TEMPO_LIMITE_MS);
  try {
    const resposta = await buscar(url, {
      signal: controle.signal,
      headers: { Accept: "application/json" },
    });
    if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
    return await resposta.json();
  } finally {
    clearTimeout(relogio);
  }
}

/** Todas as posições de uma linha num minuto (segue as páginas). */
async function buscarMinuto(buscar, linha, minuto) {
  const posicoes = [];
  let fornecedores = {};
  let cursor = null;
  for (let pagina = 0; pagina < MAXIMO_PAGINAS; pagina += 1) {
    const url = new URL(API_GPS);
    url.searchParams.set("servico", linha);
    url.searchParams.set("minuto_utc", minuto);
    url.searchParams.set("limit", String(POR_PAGINA));
    if (cursor) url.searchParams.set("cursor", cursor);
    const dados = await buscarJson(buscar, url.toString());
    if (!dados || !Array.isArray(dados.data)) throw new Error("resposta fora do formato");
    posicoes.push(...dados.data);
    fornecedores = { ...fornecedores, ...(dados.providers_status ?? {}) };
    cursor = dados.next_cursor;
    if (!cursor) break;
  }
  return { posicoes, fornecedores };
}

/**
 * Conta veículos diferentes por sentido, usando a posição mais recente de cada um e só registros
 * dos últimos JANELA_MINUTOS minutos (há equipamentos que mandam horários antigos ou errados).
 */
export function contarVeiculos(posicoes, agoraMs) {
  const ultimos = new Map();
  for (const p of posicoes) {
    const ms = Date.parse(p?.datetime ?? "");
    if (!Number.isFinite(ms) || !p.id_veiculo) continue;
    if (ms < agoraMs - JANELA_MINUTOS * 60_000 || ms > agoraMs + TOLERANCIA_FUTURO_MS) continue;
    const anterior = ultimos.get(p.id_veiculo);
    if (!anterior || ms > anterior.ms) ultimos.set(p.id_veiculo, { ms, sentido: p.sentido });
  }
  const veiculos = { ida: 0, volta: 0, circular: 0, sem_sentido: 0 };
  let maisRecente = null;
  for (const { ms, sentido } of ultimos.values()) {
    veiculos[SENTIDOS.has(sentido) ? sentido : "sem_sentido"] += 1;
    if (maisRecente === null || ms > maisRecente) maisRecente = ms;
  }
  return { veiculos, total: ultimos.size, maisRecente };
}

/**
 * Consulta os últimos MINUTOS_CONSULTADOS minutos em paralelo e monta a resposta. Basta um minuto
 * responder; só quando todos falham a resposta é "fonte fora do ar".
 */
export async function consultarAgora({ linha, agoraMs, buscar }) {
  const base = {
    linha,
    fonte: FONTE,
    consultado_em: new Date(agoraMs).toISOString(),
    janela_minutos: JANELA_MINUTOS,
  };
  const minutos = Array.from({ length: MINUTOS_CONSULTADOS }, (_, i) =>
    minutoUtc(agoraMs - (MINUTOS_CONSULTADOS - 1 - i) * 60_000),
  );
  const tentativas = await Promise.allSettled(minutos.map((m) => buscarMinuto(buscar, linha, m)));
  const resultados = tentativas.filter((t) => t.status === "fulfilled").map((t) => t.value);
  if (!resultados.length) {
    return {
      status: 502,
      corpo: { ...base, situacao: "fonte_fora_do_ar", mensagem: MENSAGENS.fonte_fora_do_ar },
    };
  }
  const posicoes = resultados.flatMap((r) => r.posicoes);
  // No minuto que ainda está sendo carregado, a API marca os fornecedores como "pending". Um
  // fornecedor só conta como problema se não vier "ok" em nenhum dos minutos consultados.
  const situacoes = {};
  for (const r of resultados) {
    for (const [nome, situacao] of Object.entries(r.fornecedores)) {
      (situacoes[nome] ??= []).push(situacao);
    }
  }
  const comProblema = Object.entries(situacoes)
    .filter(([, lista]) => !lista.includes("ok"))
    .map(([nome]) => nome)
    .sort();
  const { veiculos, total, maisRecente } = contarVeiculos(posicoes, agoraMs);
  let situacao = "ok";
  // Sem ônibus recente: se a API devolveu posições (todas antigas) ou algum fornecedor está com
  // problema, o atraso é do GPS, não da linha.
  if (total === 0) situacao = comProblema.length || posicoes.length ? "sem_dado" : "sem_onibus";
  return {
    status: 200,
    corpo: {
      ...base,
      situacao,
      mensagem: MENSAGENS[situacao],
      veiculos,
      total,
      dado_mais_recente: maisRecente === null ? null : new Date(maisRecente).toISOString(),
      fornecedores_com_problema: comProblema,
    },
  };
}

function json(corpo, status, segundos) {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": `public, max-age=${segundos}`,
    },
  });
}

/**
 * Atende GET /api/agora?linha=XXX.
 * `cache` segue a Cache API (match/put); `buscar` é o fetch; `esperar` recebe promessas que podem
 * terminar depois da resposta; `codigosValidos` devolve o conjunto de linhas do painel (ou null,
 * se a lista não puder ser lida: aí vale só a checagem do formato).
 */
export async function responderAgora({ request, cache, buscar, esperar, codigosValidos, agoraMs }) {
  const url = new URL(request.url);
  const linha = normalizarLinha(url.searchParams.get("linha"));
  if (!linha) {
    return json({ situacao: "linha_invalida", mensagem: MENSAGENS.linha_invalida }, 400, 300);
  }
  const validos = await codigosValidos();
  if (validos && !validos.has(linha)) {
    const corpo = { linha, situacao: "linha_desconhecida", mensagem: MENSAGENS.linha_desconhecida };
    return json(corpo, 404, 300);
  }
  const chave = new Request(`${url.origin}/api/agora?linha=${encodeURIComponent(linha)}`);
  const guardada = await cache.match(chave);
  if (guardada) return guardada;
  const { status, corpo } = await consultarAgora({ linha, agoraMs, buscar });
  const resposta = json(corpo, status, status === 200 ? CACHE_SEGUNDOS : CACHE_ERRO_SEGUNDOS);
  esperar(cache.put(chave, resposta.clone()));
  return resposta;
}

// Worker de TESTE (fase 0 do plano do mapa ao vivo, docs/PLANO-MAPA-AO-VIVO.md).
// Não faz parte do site. Serve para responder três perguntas, a partir da Cloudflare:
//   1. A Prefeitura responde quando a chamada sai da Cloudflare (e não bloqueia o endereço)?
//   2. A decodificação do feed GTFS-RT cabe nos 10 ms de CPU do plano gratuito?
//   3. Qual o tamanho do "retrato" compacto da cidade e a idade dos sinais?
//
// Devolve só números agregados: nenhuma posição, placa ou número de ordem sai daqui. A placa
// (campo license_plate do feed) nem é lida pelo decodificador.
//
// Sem dependências: um arquivo só, para colar direto no editor da Cloudflare ou publicar com o wrangler.
// Leia o LEIA-ME.md ao lado.

const FEEDS = {
  onibus: "https://dados.mobilidade.rio/gtfs/realtime/onibus/vehicle-positions",
  brt: "https://dados.mobilidade.rio/gtfs/realtime/brt/vehicle-positions",
};
const CENTRALIZADA = "https://its.mobilidade.rio/v1/geolocalizacao/veiculos?limit=5";
const MAXIMO_REPETICOES = 50;
const BYTES_POR_VEICULO = 15; // linha u16, sentido u8, lat i32, lon i32, rumo u16, idade u16

// ---------------------------------------------------------------------------------------------
// Decodificador mínimo de protobuf para o GTFS-RT (FeedMessage > FeedEntity > VehiclePosition).
// Só lê o que o mapa precisa. Campos do GTFS-RT:
//   FeedMessage: 1 header (3 timestamp), 2 entity
//   FeedEntity: 4 vehicle
//   VehiclePosition: 1 trip, 2 position, 5 timestamp, 8 vehicle
//   TripDescriptor: 5 route_id, 6 direction_id
//   Position: 1 latitude, 2 longitude, 3 bearing (float32)
//   VehicleDescriptor: 1 id   (o campo 3, license_plate, é pulado de propósito)
// ---------------------------------------------------------------------------------------------

const texto = new TextDecoder("utf-8");

function varint(s) {
  let r = 0;
  let mult = 1;
  let byte;
  do {
    byte = s.b[s.p++];
    r += (byte & 0x7f) * mult; // multiplicação: funciona acima de 32 bits (timestamps)
    mult *= 128;
  } while (byte & 0x80);
  return r;
}

function pular(s, tipo) {
  if (tipo === 0) varint(s);
  else if (tipo === 1) s.p += 8;
  else if (tipo === 2) {
    const n = varint(s); // em duas linhas: `s.p += varint(s)` perderia o avanço do varint
    s.p += n;
  } else if (tipo === 5) s.p += 4;
  else throw new Error(`tipo de campo protobuf inesperado: ${tipo}`);
}

function lerTexto(s) {
  const n = varint(s);
  const t = texto.decode(s.b.subarray(s.p, s.p + n));
  s.p += n;
  return t;
}

function lerPosicao(s, fim, v) {
  while (s.p < fim) {
    const tag = varint(s);
    const campo = tag >>> 3;
    const tipo = tag & 7;
    if (tipo === 5 && campo >= 1 && campo <= 3) {
      const x = s.dv.getFloat32(s.p, true);
      s.p += 4;
      if (campo === 1) v.lat = x;
      else if (campo === 2) v.lon = x;
      else v.rumo = x;
    } else pular(s, tipo);
  }
}

function lerViagem(s, fim, v) {
  while (s.p < fim) {
    const tag = varint(s);
    const campo = tag >>> 3;
    const tipo = tag & 7;
    if (campo === 5 && tipo === 2) v.rota = lerTexto(s);
    else if (campo === 6 && tipo === 0) v.sentido = varint(s);
    else pular(s, tipo);
  }
}

function lerVeiculoDescritor(s, fim, v) {
  while (s.p < fim) {
    const tag = varint(s);
    const campo = tag >>> 3;
    const tipo = tag & 7;
    if (campo === 1 && tipo === 2) v.id = lerTexto(s);
    else pular(s, tipo); // inclui license_plate (campo 3): nunca lido
  }
}

function lerVehiclePosition(s, fim) {
  const v = { rota: "", sentido: -1, lat: NaN, lon: NaN, rumo: 0, ts: 0, id: "" };
  while (s.p < fim) {
    const tag = varint(s);
    const campo = tag >>> 3;
    const tipo = tag & 7;
    if (tipo === 2 && (campo === 1 || campo === 2 || campo === 8)) {
      const n = varint(s);
      const f = s.p + n;
      if (campo === 1) lerViagem(s, f, v);
      else if (campo === 2) lerPosicao(s, f, v);
      else lerVeiculoDescritor(s, f, v);
      s.p = f;
    } else if (campo === 5 && tipo === 0) v.ts = varint(s);
    else pular(s, tipo);
  }
  return v;
}

function lerEntidade(s, fim, veiculos) {
  while (s.p < fim) {
    const tag = varint(s);
    const campo = tag >>> 3;
    const tipo = tag & 7;
    if (campo === 4 && tipo === 2) {
      const n = varint(s);
      const f = s.p + n;
      veiculos.push(lerVehiclePosition(s, f));
      s.p = f;
    } else pular(s, tipo);
  }
}

function lerCabecalho(s, fim) {
  let timestamp = 0;
  while (s.p < fim) {
    const tag = varint(s);
    const campo = tag >>> 3;
    const tipo = tag & 7;
    if (campo === 3 && tipo === 0) timestamp = varint(s);
    else pular(s, tipo);
  }
  return timestamp;
}

/** Decodifica um feed GTFS-RT (Uint8Array). Devolve { timestamp, veiculos }. */
export function decodificarFeed(bytes) {
  const s = { b: bytes, p: 0, dv: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength) };
  const veiculos = [];
  let timestamp = 0;
  while (s.p < bytes.length) {
    const tag = varint(s);
    const campo = tag >>> 3;
    const tipo = tag & 7;
    if (tipo === 2 && (campo === 1 || campo === 2)) {
      const n = varint(s);
      const f = s.p + n;
      if (campo === 1) timestamp = lerCabecalho(s, f);
      else lerEntidade(s, f, veiculos);
      s.p = f;
    } else pular(s, tipo);
  }
  return { timestamp, veiculos };
}

/** Monta o "retrato" compacto que o mapa usaria (só para medir o tamanho). */
export function montarRetrato(feed, agoraS) {
  const rotas = new Map();
  const buf = new ArrayBuffer(feed.veiculos.length * BYTES_POR_VEICULO);
  const dv = new DataView(buf);
  let o = 0;
  for (const v of feed.veiculos) {
    let i = rotas.get(v.rota);
    if (i === undefined) {
      i = rotas.size;
      rotas.set(v.rota, i);
    }
    dv.setUint16(o, i);
    dv.setUint8(o + 2, v.sentido < 0 ? 255 : v.sentido);
    dv.setInt32(o + 3, Math.round(v.lat * 1e5));
    dv.setInt32(o + 7, Math.round(v.lon * 1e5));
    dv.setUint16(o + 11, Math.max(0, Math.round(v.rumo)) % 360);
    dv.setUint16(o + 13, Math.min(65535, Math.max(0, agoraS - v.ts)));
    o += BYTES_POR_VEICULO;
  }
  return { bytes: new Uint8Array(buf), rotas: rotas.size };
}

function percentil(ordenados, p) {
  if (!ordenados.length) return null;
  return ordenados[Math.min(ordenados.length - 1, Math.floor((ordenados.length - 1) * p))];
}

async function tamanhoGzip(bytes) {
  const fluxo = new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"));
  return (await new Response(fluxo).arrayBuffer()).byteLength;
}

function cabecalhosUteis(resposta) {
  const saida = {};
  for (const [nome, valor] of resposta.headers) {
    if (/^(content-type|content-length|cache-control|age|last-modified|access-control-allow-origin)$/i.test(nome)) {
      saida[nome.toLowerCase()] = valor;
    } else if (/ratelimit/i.test(nome)) saida[nome.toLowerCase()] = valor;
  }
  return saida;
}

async function testarFeed(nome, { repetir, gzip }) {
  const url = FEEDS[nome];
  const inicioRede = Date.now();
  const resposta = await fetch(url, { headers: { Accept: "application/x-protobuf" } });
  const corpo = new Uint8Array(await resposta.arrayBuffer());
  const redeMs = Date.now() - inicioRede; // relógio avança só nas esperas de rede; não mede CPU
  const base = {
    feed: nome,
    url,
    status: resposta.status,
    cabecalhos: cabecalhosUteis(resposta),
    bytes_baixados: corpo.length,
    rede_ms: redeMs,
  };
  if (!resposta.ok) return { ...base, ok: false };

  // A decodificação roda `repetir` vezes. Se o limite de CPU do plano gratuito (10 ms) estourar,
  // a Cloudflare interrompe o Worker (erro 1102): é esse o resultado do teste.
  let feed;
  for (let i = 0; i < repetir; i += 1) feed = decodificarFeed(corpo);

  const agoraS = Math.floor(Date.now() / 1000);
  const idades = feed.veiculos.map((v) => agoraS - v.ts).sort((a, b) => a - b);
  const sentidos = { 0: 0, 1: 0, sem: 0 };
  for (const v of feed.veiculos) sentidos[v.sentido === 0 || v.sentido === 1 ? v.sentido : "sem"] += 1;
  const retrato = montarRetrato(feed, agoraS);
  const resultado = {
    ...base,
    ok: true,
    repeticoes_decodificadas: repetir,
    veiculos: feed.veiculos.length,
    rotas_distintas: retrato.rotas,
    sentidos,
    idade_do_cabecalho_s: feed.timestamp ? agoraS - feed.timestamp : null,
    idade_dos_sinais_s: {
      mediana: percentil(idades, 0.5),
      p90: percentil(idades, 0.9),
      maxima: idades.length ? idades[idades.length - 1] : null,
    },
    retrato_compacto_bytes: retrato.bytes.length,
  };
  if (gzip) resultado.retrato_compacto_gzip_bytes = await tamanhoGzip(retrato.bytes);
  return resultado;
}

async function testarCentralizada() {
  const inicio = Date.now();
  const resposta = await fetch(CENTRALIZADA, { headers: { Accept: "application/json" } });
  const dados = await resposta.json().catch(() => null);
  return {
    url: CENTRALIZADA,
    status: resposta.status,
    rede_ms: Date.now() - inicio,
    cabecalhos: cabecalhosUteis(resposta),
    posicoes_na_amostra: Array.isArray(dados?.data) ? dados.data.length : null,
    fornecedores: dados?.providers_status ?? null,
  };
}

const NOTA =
  "Este Worker não mede CPU: o relógio do Worker não anda durante o processamento. O teste é: " +
  "se esta página abriu em JSON no plano GRATUITO, a decodificação coube nos 10 ms. Se aparecer " +
  "'Error 1102' (Worker exceeded resource limits), não coube. Aumente ?repetir=N para ver a margem. " +
  "Veja também Workers & Pages > este Worker > Metrics > CPU time.";

async function executar(url) {
  const repetir = Math.min(MAXIMO_REPETICOES, Math.max(1, Number(url.searchParams.get("repetir")) || 1));
  const gzip = url.searchParams.get("gzip") === "1";
  const fontes = (url.searchParams.get("fonte") ?? "onibus").split(",").filter((f) => FEEDS[f]);
  const resultados = [];
  for (const nome of fontes.length ? fontes : ["onibus"]) {
    try {
      resultados.push(await testarFeed(nome, { repetir, gzip }));
    } catch (erro) {
      resultados.push({ feed: nome, ok: false, erro: String(erro?.message ?? erro) });
    }
  }
  let centralizada = null;
  if (url.searchParams.get("centralizada") === "1") {
    try {
      centralizada = await testarCentralizada();
    } catch (erro) {
      centralizada = { ok: false, erro: String(erro?.message ?? erro) };
    }
  }
  return { consultado_em: new Date().toISOString(), nota: NOTA, resultados, centralizada };
}

export default {
  async fetch(request) {
    const corpo = await executar(new URL(request.url));
    corpo.cloudflare = { datacenter: request.cf?.colo ?? null, pais: request.cf?.country ?? null };
    return new Response(JSON.stringify(corpo, null, 2), {
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
    });
  },

  // Teste do agendamento a cada 30 s no plano gratuito (opcional; ver LEIA-ME.md, passo 5).
  // Busca, espera 30 s (tempo de relógio, não de CPU) e busca de novo. O resultado vai para os logs.
  async scheduled() {
    const url = new URL("https://teste.invalid/?fonte=onibus");
    const primeira = await executar(url);
    await new Promise((resolver) => setTimeout(resolver, 30_000));
    const segunda = await executar(url);
    const resumo = (c) => c.resultados.map((r) => ({ feed: r.feed, ok: r.ok, veiculos: r.veiculos, status: r.status }));
    console.log(JSON.stringify({ agendado: true, primeira: resumo(primeira), segunda: resumo(segunda) }));
  },
};

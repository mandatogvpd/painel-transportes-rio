// Decodificador mínimo de GTFS-Realtime (protobuf) para o feed VehiclePositions da SMTR.
// Sem dependências: lê só o que o mapa usa. Do VehicleDescriptor lê apenas o `id` (campo 1: o código
// do veículo no GPS da Prefeitura). A placa (license_plate, campo 3) nunca é lida: é pulada.
//
// Campos do GTFS-RT usados:
//   FeedMessage: 1 header (3 timestamp), 2 entity      FeedEntity: 4 vehicle
//   VehiclePosition: 1 trip, 2 position, 5 timestamp   TripDescriptor: 5 route_id, 6 direction_id
//   VehicleDescriptor (8 da VehiclePosition): 1 id
//   Position: 1 latitude, 2 longitude, 3 bearing (float32)

const texto = new TextDecoder("utf-8");

function varint(s) {
  let r = 0;
  let mult = 1;
  let byte;
  do {
    byte = s.b[s.p++];
    r += (byte & 0x7f) * mult; // multiplicação, e não deslocamento: passa de 32 bits (timestamps)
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

function lerVeiculo(s, fim, v) {
  while (s.p < fim) {
    const tag = varint(s);
    const campo = tag >>> 3;
    const tipo = tag & 7;
    if (campo === 1 && tipo === 2) v.ordem = lerTexto(s);
    else pular(s, tipo); // inclui a placa (campo 3)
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

function lerVehiclePosition(s, fim) {
  const v = { rota: "", ordem: "", sentido: -1, lat: NaN, lon: NaN, rumo: 0, ts: 0 };
  while (s.p < fim) {
    const tag = varint(s);
    const campo = tag >>> 3;
    const tipo = tag & 7;
    if (tipo === 2 && (campo === 1 || campo === 2 || campo === 8)) {
      const n = varint(s);
      const f = s.p + n;
      if (campo === 1) lerViagem(s, f, v);
      else if (campo === 2) lerPosicao(s, f, v);
      else lerVeiculo(s, f, v);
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

/** Decodifica um feed GTFS-RT (Uint8Array). Devolve { timestamp, veiculos } (tempos em segundos). */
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

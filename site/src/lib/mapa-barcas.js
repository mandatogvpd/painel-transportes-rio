// Barcas ao vivo pelo sinal AIS (contrato de /api/barcas em functions/_lib/barcas.js). Sem DOM: testável em Node.
//
// Regras de texto (decisão de 18/12/2026): sempre dizer de onde vem o sinal ("Sinal aberto de rádio marítimo (AIS) · não
// fornecido pelo Estado"), a idade do sinal, e a rota só quando o coletor a marcou como confiável. Nada de previsão de chegada
// nesta fase. Sem sinal (API desligada ou vazia), nada aparece: o traçado tracejado continua sozinho.

export const INTERVALO_BARCAS_MS = 30_000;

/** GeoJSON das barcas para a fonte `barcas-vivo`. Resposta desligada, quebrada ou vazia = coleção vazia. */
export function barcasGeoJson(resposta) {
  const lista = resposta?.ativo && Array.isArray(resposta.barcas) ? resposta.barcas : [];
  return {
    type: 'FeatureCollection',
    features: lista
      .filter((b) => Number.isFinite(b?.lat) && Number.isFinite(b?.lon))
      .map((b, i) => ({
        type: 'Feature',
        id: i,
        geometry: { type: 'Point', coordinates: [b.lon, b.lat] },
        properties: {
          nome: b.nome ?? 'Barca',
          rumo: Number.isFinite(b.rumo) ? b.rumo : 0,
          temRumo: Number.isFinite(b.rumo) ? 1 : 0,
          silenciosa: b.silenciosa ? 1 : 0,
          idade_s: Number.isFinite(b.idade_s) ? b.idade_s : null,
          de: b.rota?.de ?? '',
          para: b.rota?.para ?? '',
        },
      })),
  };
}

/** "Sinal recebido agora há pouco", "... há 40 s", "... há 3 min" (idade do sinal). */
export function textoIdade(idadeS) {
  if (!Number.isFinite(idadeS)) return 'Sinal sem hora de recebimento';
  if (idadeS < 15) return 'Sinal recebido agora há pouco';
  if (idadeS < 60) return `Sinal recebido há ${Math.round(idadeS)} s`;
  return `Sinal recebido há ${Math.round(idadeS / 60)} min`;
}

/** Linhas do cartão da barca: título, rota (se confiável), idade do sinal e o aviso da fonte. */
export function cartaoDaBarca(p, aviso) {
  const linhas = [];
  if (p.de && p.para) linhas.push(`${p.de} → ${p.para}`);
  const idade = p.idade_s === null || p.idade_s === undefined || p.idade_s === '' ? NaN : Number(p.idade_s);
  linhas.push(textoIdade(idade) + (Number(p.silenciosa) ? ' (posição pode ter mudado)' : ''));
  return { titulo: p.nome || 'Barca', linhas, aviso };
}

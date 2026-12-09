// "Seguir este ônibus": acha o veículo no retrato novo. Com código (ordem), é exato; sem código, segue o mais
// perto da última posição, na mesma linha. Sem DOM nem MapLibre (testável em Node).
// Formato de cada veículo do retrato: [índice da linha, sentido, lat, lon, rumo, idade, ordem].

const quadrado = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;

/** { lon, lat } do veículo seguido ou null (saiu do mapa). `perto` = [lon, lat] da última posição vista. */
export function acharVeiculo(vivo, { linha, ordem }, perto = null) {
  const i = vivo?.linhas?.indexOf(linha) ?? -1;
  if (i < 0) return null;
  const doDaLinha = vivo.v.filter((v) => v[0] === i);
  if (ordem) {
    const v = doDaLinha.find((x) => x[6] === ordem);
    return v ? { lon: v[3], lat: v[2] } : null;
  }
  if (!perto || !doDaLinha.length) return null;
  const melhor = doDaLinha.reduce((a, b) => (quadrado([a[3], a[2]], perto) <= quadrado([b[3], b[2]], perto) ? a : b));
  // mais de ~1,5 km de distância não é o mesmo ônibus
  return quadrado([melhor[3], melhor[2]], perto) < 0.0002 ? { lon: melhor[3], lat: melhor[2] } : null;
}

// Sinal entre o movimento suave dos ônibus (useMovimentoSuave.js) e o redesenho completo do mapa (MapaVivo.jsx).
// Enquanto a animação está desenhando a fonte dos ônibus, o redesenho completo NÃO a sobrescreve: sobrescrever com as
// posições lidas faz o ícone piscar no destino por um quadro (o worker do MapLibre processa as duas cargas em sequência).
// Com o retrato chegando a cada 12 s isso acontecia a cada leitura repetida durante um deslize.
export const animacaoDosOnibus = { ativa: false };

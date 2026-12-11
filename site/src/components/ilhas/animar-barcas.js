// Tracejado das Barcas em movimento contínuo (travessia da Baía), calmo e barato:
//  - o MapLibre não anima `line-dasharray` sozinho, então trocamos entre quadros pré-calculados do mesmo padrão deslocado;
//  - 15 quadros por segundo (um passo a cada ~66 ms), 40 passos por volta: uma volta a cada ~2,7 s;
//  - não roda em navegador automatizado (navigator.webdriver), salvo com localStorage 'mapa-barcas-anim' = '1' (teste próprio);
//  - não roda com a aba oculta, com a camada Barcas desligada nem com "reduzir movimento".
// Quem chama recebe a função que para tudo.
export const CAMADA_BARCAS = 'tril-l-barcas';
const TRACO = 2.2;
const VAO = 1.8;
const PASSOS = 40;
const INTERVALO_MS = 1000 / 15;

/** Padrão [traço, vão] deslocado de `t` (0 <= t < traço+vão), no formato aceito pelo `line-dasharray`. */
export function quadroDoTracejado(t) {
  const d = t <= VAO ? [0, t, TRACO, VAO - t] : [t - VAO, VAO, TRACO - (t - VAO), 0];
  return d.map((n) => Math.round(n * 1000) / 1000);
}
export const QUADROS = Array.from({ length: PASSOS }, (_, i) => quadroDoTracejado((i * (TRACO + VAO)) / PASSOS));

export function animarBarcas(map, { ligada = true } = {}) {
  if (!map || !ligada || typeof document === 'undefined') return () => {};
  const reduzir = matchMedia('(prefers-reduced-motion: reduce)');
  if (reduzir.matches) return () => {};
  // Navegador automatizado (testes): a animação mantém o mapa sempre desenhando e os testes esperam o "idle". Só liga com a chave de teste.
  if (navigator.webdriver && localStorage.getItem('mapa-barcas-anim') !== '1') return () => {};
  let raf = 0;
  let ultimo = 0;
  let passo = 0;
  const volta = (agora) => {
    raf = requestAnimationFrame(volta);
    if (agora - ultimo < INTERVALO_MS) return;
    ultimo = agora;
    passo = (passo + 1) % PASSOS;
    if (map.getLayer(CAMADA_BARCAS)) map.setPaintProperty(CAMADA_BARCAS, 'line-dasharray', QUADROS[passo]);
  };
  const iniciar = () => {
    if (!raf && !document.hidden && !reduzir.matches) raf = requestAnimationFrame(volta);
  };
  const parar = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  };
  const aoMudarVisibilidade = () => (document.hidden ? parar() : iniciar());
  const aoMudarMovimento = () => {
    if (reduzir.matches) {
      parar();
      if (map.getLayer(CAMADA_BARCAS)) map.setPaintProperty(CAMADA_BARCAS, 'line-dasharray', [TRACO, VAO]);
    } else iniciar();
  };
  document.addEventListener('visibilitychange', aoMudarVisibilidade);
  reduzir.addEventListener('change', aoMudarMovimento);
  iniciar();
  return () => {
    parar();
    document.removeEventListener('visibilitychange', aoMudarVisibilidade);
    reduzir.removeEventListener('change', aoMudarMovimento);
    if (map.getLayer?.(CAMADA_BARCAS)) map.setPaintProperty(CAMADA_BARCAS, 'line-dasharray', [TRACO, VAO]);
  };
}

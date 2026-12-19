// Fonte animada `v-anim` (fluidez do mapa, Etapa 1, plano de 17/12/2026).
//
// Os ônibus aparecem em duas fontes, cada uma na sua faixa de zoom, para nunca desenhar o mesmo ônibus duas vezes:
//  - `v-cidade` (com agrupamento): até o zoom ZOOM_ANIMADA. Só recebe `setData` quando chega retrato novo ou muda o filtro,
//    nunca dentro do requestAnimationFrame (refazer o índice de agrupamento a cada quadro era o maior custo do mapa).
//  - `v-anim` (sem agrupamento): do zoom ZOOM_ANIMADA para cima. Leva só os veículos da tela + 15% de margem. É nela que o
//    movimento suave escreve a cada quadro.
// A pílula (número da linha) não usa a colisão do MapLibre: a cada ~400 ms este módulo projeta os veículos da tela, escolhe quem
// mostra pílula (lib/mapa-pilulas.js) e grava `pill: 1|0` na feição; a camada da pílula ignora colisão e filtra por `pill`.
import { MARGEM_DA_TELA, PILULAS_A_CADA_MS, caixaComMargem, chaveDaFeicao, dentroDaCaixa, escolherPilulas } from '../../lib/mapa-pilulas.js';
import { ALTURA, larguraPilula } from '../../lib/mapa-pilula.js';
import { ZOOM_ANIMADA, ZOOM_PILULA, fatorDoCelular } from './mapa-estilo.js';
import { animacaoDosOnibus } from '../../lib/mapa-animacao.js';

export const FONTE_ANIMADA = 'v-anim';
export { ZOOM_ANIMADA };

/**
 * Estado compartilhado: `base` são as feições que a fonte animada mostra (posições lidas), montadas pelo redesenho do mapa
 * (MapaVivo.jsx) a cada retrato ou filtro; `posicao(feicao)` é posta pelo movimento suave enquanto ele anima (devolve
 * [lon, lat] no instante atual ou null). No modo Realista a camada da pílula tira o filtro `pill` (aplicarOnibusRealista).
 */
export const fonteAnimada = { base: [], posicao: null, pilulas: new Set(), pilulasEm: -Infinity, escritas: 0, aoEscrever: null };

const caixaDoMapa = (map) => {
  const b = map.getBounds();
  return { oeste: b.getWest(), leste: b.getEast(), sul: b.getSouth(), norte: b.getNorth() };
};

/** Recalcula quem mostra pílula entre as feições `feicoes` (já nas posições do instante). */
function recalcularPilulas(map, feicoes) {
  fonteAnimada.pilulasEm = performance.now();
  if (map.getZoom() < ZOOM_PILULA - 0.25) {
    fonteAnimada.pilulas = new Set();
    return;
  }
  const tela = caixaDoMapa(map);
  const escala = fatorDoCelular();
  const itens = [];
  for (const f of feicoes) {
    if (!dentroDaCaixa(f.geometry.coordinates, tela)) continue;
    const { x, y } = map.project(f.geometry.coordinates);
    itens.push({ chave: chaveDaFeicao(f), x, y, largura: larguraPilula(f.properties.rot) * escala, altura: ALTURA * escala, ps: Number(f.properties.ps) || 0 });
  }
  fonteAnimada.pilulas = escolherPilulas(itens);
}

/**
 * Escreve a fonte animada: as feições de `base` na tela + 15% (na posição do instante, se houver animação) com `pill`.
 * `forcarPilulas` refaz a escolha das pílulas agora (fim de gesto, retrato novo). Devolve as feições escritas.
 */
export function escreverAnimada(map, { forcarPilulas = false } = {}) {
  const fonte = map?.getSource(FONTE_ANIMADA);
  if (!fonte) return [];
  // Longe (agrupamentos), a fonte animada nem aparece: não gasta nada com ela.
  if (map.getZoom() < ZOOM_ANIMADA - 0.5) {
    if (fonteAnimada.escritas) {
      fonte.setData({ type: 'FeatureCollection', features: [] });
      fonteAnimada.escritas = 0;
      fonteAnimada.aoEscrever?.(map, []);
    }
    return [];
  }
  const caixa = caixaComMargem(caixaDoMapa(map), MARGEM_DA_TELA);
  const posicao = fonteAnimada.posicao;
  const feicoes = [];
  for (const f of fonteAnimada.base) {
    const nova = posicao ? posicao(f) : null;
    const coords = nova ?? f.geometry.coordinates;
    if (!dentroDaCaixa(coords, caixa)) continue;
    feicoes.push(nova ? { ...f, geometry: { type: 'Point', coordinates: nova } } : f);
  }
  if (forcarPilulas || performance.now() - fonteAnimada.pilulasEm >= PILULAS_A_CADA_MS) recalcularPilulas(map, feicoes);
  const escritas = feicoes.map((f) => ({ ...f, properties: { ...f.properties, pill: fonteAnimada.pilulas.has(chaveDaFeicao(f)) ? 1 : 0 } }));
  fonte.setData({ type: 'FeatureCollection', features: escritas });
  fonteAnimada.escritas = escritas.length;
  // Realista (pente-fino de 18/12/2026): os blocos 3D seguem SEMPRE esta escrita (mesmas posições, mesma área), ver MapaVivo.jsx.
  fonteAnimada.aoEscrever?.(map, escritas);
  return escritas;
}

/**
 * Sem animação rodando, a fonte animada acompanha a câmera: ao arrastar (no máximo a cada 250 ms) e ao parar, reescreve os
 * veículos da nova área e refaz as pílulas. Com a animação rodando, quem escreve é o próprio quadro dela. Idempotente por mapa.
 */
export function instalarFonteAnimada(map) {
  if (map.__mvFonteAnimada) return;
  map.__mvFonteAnimada = true;
  let ultimo = 0;
  map.on('move', () => {
    if (animacaoDosOnibus.ativa) return;
    const agora = performance.now();
    if (agora - ultimo < 250) return;
    ultimo = agora;
    escreverAnimada(map, { forcarPilulas: true });
  });
  map.on('moveend', () => {
    if (animacaoDosOnibus.ativa) {
      fonteAnimada.pilulasEm = -Infinity; // o próximo quadro da animação refaz as pílulas
      return;
    }
    escreverAnimada(map, { forcarPilulas: true });
  });
}

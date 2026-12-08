// Movimento suave dos ônibus entre duas leituras reais, pelo traçado da linha (zoom 13 ou mais,
// só o que está na tela). Pausa com a aba escondida, pula direto com `prefers-reduced-motion` e se
// desliga sozinho se o aparelho não aguenta. Regras e matemática: src/lib/mapa-movimento.js.
import { useEffect, useRef } from 'react';
import { decodificarPolilinha, veiculosGeoJson } from '../../lib/mapa-vivo.js';
import { prepararTracado } from '../../lib/mapa-pontos.js';
import { veiculosLigados } from '../../lib/mapa-camadas.js';
import {
  ZOOM_MINIMO,
  chaveDoVeiculo,
  criarControleDeFluidez,
  planejarMovimento,
  posicaoNoTrecho,
} from '../../lib/mapa-movimento.js';

const MAX_LINHAS_POR_VEZ = 40;
const lerEm = (vivo) => {
  const lidas = new Map();
  if (!vivo?.v) return lidas;
  for (const [i, sentido, lat, lon, , , ordem] of vivo.v) {
    const chave = chaveDoVeiculo(vivo.linhas[i], ordem);
    if (chave) lidas.set(chave, { lat, lon, sentido, linha: vivo.linhas[i] });
  }
  return lidas;
};

export function useMovimentoSuave({ mapaRef, estado, vivo, mapaPronto, redesenhar, semMovimento }) {
  const tracados = useRef(new Map()); // linha -> { 0: preparado, 1: preparado } | null (sem traçado)
  const leituras = useRef({ antes: null, depois: null, inicio: 0, duracao: 30_000 });
  const plano = useRef(new Map());
  const quadro = useRef(0);
  const fluidez = useRef(criarControleDeFluidez());
  const ultimo = useRef(0);

  const tracadoDe = (linha, sentido) => tracados.current.get(linha)?.[sentido] ?? null;

  const replanejar = () => {
    const { antes, depois } = leituras.current;
    plano.current = antes && depois ? planejarMovimento(antes, depois, tracadoDe) : new Map();
  };

  const parar = () => {
    cancelAnimationFrame(quadro.current);
    quadro.current = 0;
  };

  const ativo = () => {
    const map = mapaRef.current;
    return Boolean(
      map &&
        mapaPronto &&
        !document.hidden &&
        !semMovimento() &&
        !fluidez.current.desligado &&
        map.getZoom() >= ZOOM_MINIMO &&
        plano.current.size > 0,
    );
  };

  const desenhar = (f) => {
    const map = mapaRef.current;
    const e = estado.current;
    const fonte = map.getSource(e.linha ? 'v-linha' : 'v-cidade');
    if (!fonte) return;
    const b = map.getBounds();
    const folga = 0.01;
    const dentro = ([lon, lat]) => lon > b.getWest() - folga && lon < b.getEast() + folga && lat > b.getSouth() - folga && lat < b.getNorth() + folga;
    const filtro = { linha: e.linha, sentido: e.sentido, deslocamentoS: e.deslocamentoS, modos: veiculosLigados(e.camadas) };
    const base = veiculosGeoJson(e.vivo, e.linha ? filtro : { ...filtro, linha: null, sentido: null });
    const features = [];
    for (const feat of base.features) {
      if (!dentro(feat.geometry.coordinates)) continue;
      const p = feat.properties;
      const andamento = plano.current.get(chaveDoVeiculo(p.linha, p.ordem));
      features.push(andamento ? { ...feat, geometry: { type: 'Point', coordinates: posicaoNoTrecho(andamento.t, andamento.trecho, f) } } : feat);
    }
    fonte.setData({ type: 'FeatureCollection', features });
  };

  const ciclo = (agora) => {
    quadro.current = 0;
    if (!ativo()) {
      redesenhar(); // volta ao desenho completo (cada ônibus na posição lida)
      return;
    }
    const { inicio, duracao } = leituras.current;
    const f = (Date.now() - inicio) / duracao;
    if (agora - ultimo.current >= fluidez.current.intervaloMs) {
      ultimo.current = agora;
      const t0 = performance.now();
      desenhar(Math.min(f, 1));
      if (fluidez.current.registrar(performance.now() - t0)) ultimo.current = 0;
    }
    if (f >= 1) {
      plano.current = new Map();
      redesenhar(); // chegou: todos exatamente na posição da leitura
      return;
    }
    quadro.current = requestAnimationFrame(ciclo);
  };

  const iniciar = () => {
    if (!quadro.current && ativo()) quadro.current = requestAnimationFrame(ciclo);
  };

  // Leitura nova: guarda a anterior e planeja o movimento de uma até a outra.
  useEffect(() => {
    if (!vivo) return;
    const depois = lerEm(vivo);
    const anterior = leituras.current;
    const passou = anterior.depois && anterior.generoEm ? Date.parse(vivo.gerado_em) - anterior.generoEm : 30_000;
    leituras.current = {
      antes: anterior.depois,
      depois,
      generoEm: Date.parse(vivo.gerado_em),
      inicio: Date.now(),
      duracao: Math.max(10_000, Math.min(45_000, passou || 30_000)),
    };
    replanejar();
    iniciar();
    return parar;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vivo]);

  // Zoom e deslocamento: com zoom 13 ou mais, baixa os traçados das linhas que estão na tela.
  useEffect(() => {
    const map = mapaRef.current;
    if (!map || !mapaPronto) return;
    let vivoAinda = true;
    const aoMover = async () => {
      if (map.getZoom() < ZOOM_MINIMO) {
        parar();
        plano.current = new Map();
        return;
      }
      const e = estado.current;
      if (!e.vivo?.v) return;
      const b = map.getBounds();
      const faltam = new Set();
      for (const [i, , lat, lon] of e.vivo.v) {
        if (lon < b.getWest() || lon > b.getEast() || lat < b.getSouth() || lat > b.getNorth()) continue;
        const codigo = e.vivo.linhas[i];
        if (!tracados.current.has(codigo)) faltam.add(codigo);
        if (faltam.size >= MAX_LINHAS_POR_VEZ) break;
      }
      await Promise.all(
        [...faltam].map(async (codigo) => {
          tracados.current.set(codigo, null); // marca para não pedir de novo
          try {
            const r = await fetch(`/dados/vivo/linhas/${encodeURIComponent(codigo)}.json`);
            if (!r.ok) return;
            const dados = await r.json();
            const porSentido = {};
            for (const s of dados.sentidos ?? []) {
              const coords = decodificarPolilinha(s.tracado);
              if (coords.length > 1) porSentido[s.id] = prepararTracado(coords);
            }
            tracados.current.set(codigo, porSentido);
          } catch {
            /* sem traçado: o ícone só pula, como antes */
          }
        }),
      );
      if (!vivoAinda) return;
      if (faltam.size) replanejar();
      iniciar();
    };
    map.on('moveend', aoMover);
    aoMover();
    return () => {
      vivoAinda = false;
      map.off('moveend', aoMover);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapaPronto, vivo]);

  // Aba escondida: para na hora. Ao voltar, a leitura nova (que o mapa busca) recomeça tudo.
  useEffect(() => {
    const mudou = () => {
      if (document.hidden) {
        parar();
        plano.current = new Map();
        redesenhar();
      }
    };
    document.addEventListener('visibilitychange', mudou);
    return () => document.removeEventListener('visibilitychange', mudou);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

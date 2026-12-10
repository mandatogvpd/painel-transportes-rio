// Movimento suave dos ônibus entre duas leituras reais, pelo traçado da linha (zoom 13 ou mais,
// só o que está na tela). Pausa com a aba escondida, pula direto com `prefers-reduced-motion` e se
// desliga sozinho se o aparelho não aguenta. Regras e matemática: src/lib/mapa-movimento.js.
//
// Regras deste hook (bug "trava e volta"):
//  - cada veículo anima com o PRÓPRIO intervalo real entre as duas leituras dele e desacelera ao
//    chegar (nunca passa da posição lida: não extrapola);
//  - um retrato repetido (mesma hora) ou sem avanço do veículo NÃO reinicia nada: quem já está
//    andando segue andando e quem está parado continua quieto;
//  - quando chega leitura nova de verdade, a próxima etapa sai de onde o ícone está agora (sem pulo);
//  - o retrato já chega "estabilizado" (nunca volta no tempo nem no traçado): ver estabilizarRetrato.
import { useEffect, useRef } from 'react';
import { veiculosGeoJson } from '../../lib/mapa-vivo.js';
import { veiculosLigados } from '../../lib/mapa-camadas.js';
import { dadosDoRadar, marcarRadar } from '../../lib/mapa-radar.js';
import { guardarTracados, marcarPedida, temTracado, tracadoPreparado } from '../../lib/mapa-tracados.js';
import {
  ZOOM_MINIMO,
  chaveDoVeiculo,
  criarControleDeFluidez,
  planejarMovimento,
  posicaoNoTrecho,
  suavizar,
} from '../../lib/mapa-movimento.js';

const MAX_LINHAS_POR_VEZ = 40;
const PAUSA_LONGA_MS = 90_000; // entre dois retratos: mais que isso, a animação recomeça do zero
const lerEm = (vivo) => {
  const lidas = new Map();
  if (!vivo?.v) return lidas;
  for (const [i, sentido, lat, lon, , , ordem, intervaloMs] of vivo.v) {
    const chave = chaveDoVeiculo(vivo.linhas[i], ordem);
    if (chave) lidas.set(chave, { lat, lon, sentido, linha: vivo.linhas[i], intervaloMs });
  }
  return lidas;
};

export function useMovimentoSuave({ mapaRef, estado, vivo, mapaPronto, redesenhar, semMovimento, destacar }) {
  const leituras = useRef({ antes: null, depois: null });
  const plano = useRef(new Map()); // chave -> { t, trecho, inicio, duracaoMs }
  const quadro = useRef(0);
  const fluidez = useRef(criarControleDeFluidez());
  const ultimo = useRef(0);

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

  const fim = () => {
    let maior = 0;
    for (const p of plano.current.values()) maior = Math.max(maior, p.inicio + p.duracaoMs);
    return maior;
  };

  const desenhar = (agora) => {
    const map = mapaRef.current;
    const e = estado.current;
    const fonte = map.getSource(e.linha ? 'v-linha' : 'v-cidade');
    if (!fonte) return;
    const b = map.getBounds();
    const folga = 0.01;
    const dentro = ([lon, lat]) => lon > b.getWest() - folga && lon < b.getEast() + folga && lat > b.getSouth() - folga && lat < b.getNorth() + folga;
    const filtro = { linha: e.linha, sentido: e.sentido, deslocamentoS: e.deslocamentoS, modos: veiculosLigados(e.camadas), cores: e.cores };
    const base = veiculosGeoJson(e.vivo, e.linha ? filtro : { ...filtro, linha: null, sentido: null });
    const features = [];
    for (const feat of base.features) {
      if (!dentro(feat.geometry.coordinates)) continue;
      const p = feat.properties;
      const andamento = plano.current.get(chaveDoVeiculo(p.linha, p.ordem));
      if (andamento) {
        const f = suavizar((agora - andamento.inicio) / andamento.duracaoMs);
        features.push({ ...feat, geometry: { type: 'Point', coordinates: posicaoNoTrecho(andamento.t, andamento.trecho, f) } });
      } else features.push(feat);
    }
    // Radar ligado: as linhas críticas ganham aro e as outras esmaecem, também durante a animação.
    const finais = !e.linha && e.radar?.ligado ? marcarRadar(features, e.radar) : features;
    fonte.setData({ type: 'FeatureCollection', features: finais });
    if (e.radar?.ligado) map.getSource('radar')?.setData(dadosDoRadar(finais, e.radar));
    destacar?.(finais, true); // `true` = quadro da animação (a câmera do "Seguir este ônibus" acompanha por aqui)
  };

  const ciclo = (relogio) => {
    quadro.current = 0;
    if (!ativo()) {
      redesenhar(); // volta ao desenho completo (cada ônibus na posição lida)
      return;
    }
    if (relogio - ultimo.current >= fluidez.current.intervaloMs) {
      ultimo.current = relogio;
      const t0 = performance.now();
      desenhar(Date.now());
      if (fluidez.current.registrar(performance.now() - t0)) ultimo.current = 0;
    }
    if (Date.now() >= fim()) {
      plano.current = new Map();
      redesenhar(); // chegou: todos exatamente na posição da leitura
      return;
    }
    quadro.current = requestAnimationFrame(ciclo);
  };

  const iniciar = () => {
    if (!quadro.current && ativo()) quadro.current = requestAnimationFrame(ciclo);
  };

  const replanejar = () => {
    const { antes, depois } = leituras.current;
    if (!antes || !depois) return;
    const agora = Date.now();
    const novo = planejarMovimento(antes, depois, tracadoPreparado, { agora, atual: plano.current });
    // Quem não tem leitura nova mantém o plano em andamento (retrato repetido não reinicia a animação).
    for (const [chave, andamento] of plano.current) {
      const l = depois.get(chave);
      const a = antes.get(chave);
      if (l && a && l.lat === a.lat && l.lon === a.lon && !novo.has(chave) && agora < andamento.inicio + andamento.duracaoMs) novo.set(chave, andamento);
    }
    plano.current = novo;
  };

  // Leitura nova: guarda a anterior e planeja o movimento de uma até a outra.
  useEffect(() => {
    if (!vivo) return;
    // Depois de uma pausa longa (aba escondida, aparelho dormindo) a leitura antiga não serve de ponto de partida:
    // sem "antes" e sem plano, cada ônibus aparece direto no retrato novo, sem correr atrás de posições velhas.
    const geradoMs = Date.parse(vivo.gerado_em) || Date.now();
    const longaPausa = leituras.current.geradoMs && geradoMs - leituras.current.geradoMs > PAUSA_LONGA_MS;
    leituras.current = { antes: longaPausa ? null : leituras.current.depois, depois: lerEm(vivo), geradoMs };
    if (longaPausa) plano.current = new Map();
    replanejar();
    iniciar();
    // O efeito do mapa (pai) roda depois deste e redesenha cada ônibus já na posição nova; refaz o
    // quadro inicial da animação logo em seguida para não piscar no destino antes de deslizar.
    queueMicrotask(() => {
      if (ativo() && mapaRef.current?.getSource(estado.current.linha ? 'v-linha' : 'v-cidade')) desenhar(Date.now());
    });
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
        // O traçado do VLT está em trilhos.json, não no GTFS das linhas: pedir o arquivo dele dá 404.
        if (e.vivo.modos?.[i] === 'vlt' || /^VLT/i.test(codigo)) continue;
        if (!temTracado(codigo)) faltam.add(codigo);
        if (faltam.size >= MAX_LINHAS_POR_VEZ) break;
      }
      await Promise.all(
        [...faltam].map(async (codigo) => {
          marcarPedida(codigo); // para não pedir de novo
          try {
            const r = await fetch(`/dados/vivo/linhas/${encodeURIComponent(codigo)}.json`);
            if (!r.ok) return;
            guardarTracados(codigo, await r.json());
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

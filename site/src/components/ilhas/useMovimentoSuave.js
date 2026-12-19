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
//  - o retrato já chega "estabilizado" (nunca volta no tempo nem no traçado): ver estabilizarRetrato;
//  - na primeira pintura (e na volta de uma ausência longa) o ponto de partida é a penúltima leitura REAL que o /api/vivo manda em `ant`
//    (ver retratoAnterior): o ônibus já desliza entre duas posições oficiais, sem esperar mais dois retratos;
//  - arrastar, dar zoom ou clicar NÃO congela os ônibus: o movimento segue contínuo e, só se um quadro realmente custar caro durante
//    o gesto, a cadência cai de leve (nunca para); esconder a aba só pausa o relógio, e o plano segue de onde estava ao voltar.
//  - fluidez, Etapa 1 (18/12/2026): sem linha escolhida, cada quadro escreve SÓ na fonte animada `v-anim` (sem agrupamento, só a
//    tela + 15%; ver mapa-fonte-animada.js), nunca na agrupada `v-cidade`. A cadência segue o zoom (o tempo que um ônibus a 12 m/s
//    leva para andar 1 px, entre 33 e 200 ms; 80 ms com mais de 150 na tela; acima de 1.500 não anima): lib/mapa-pilulas.js.
import { useEffect, useRef } from 'react';
import { veiculosGeoJson } from '../../lib/mapa-vivo.js';
import { veiculosLigados } from '../../lib/mapa-camadas.js';
import { animacaoDosOnibus } from '../../lib/mapa-animacao.js';
import { DEMAIS_NA_TELA, intervaloDoQuadro } from '../../lib/mapa-pilulas.js';
import { FONTE_ANIMADA, ZOOM_ANIMADA, escreverAnimada, fonteAnimada } from './mapa-fonte-animada.js';
import { guardarTracados, marcarPedida, temTracado, tracadoPreparado } from '../../lib/mapa-tracados.js';
import {
  retratoAnterior,
  chaveDoVeiculo,
  criarControleDeFluidez,
  planejarMovimento,
  posicaoNoTrecho,
  suavizar,
} from '../../lib/mapa-movimento.js';

const MAX_LINHAS_POR_VEZ = 40;
const PAUSA_LONGA_MS = 30_000; // entre dois retratos: mais que isso, a animação recomeça das leituras anteriores reais (ant)
const ORCAMENTO_QUADRO_MS = 8; // durante um gesto, quadro mais caro que isso baixa a cadência (nunca congela)
const ESPERA_EM_GESTO_MS = 100;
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
  const gesto = useRef(false); // o usuário está arrastando ou dando zoom: só serve para baixar a cadência se os quadros estiverem caros
  const custoUltimo = useRef(0); // quanto custou o último quadro desenhado (ms)
  const base = useRef({ vivo: null, chave: '', cores: null, features: [] }); // feições da cidade (montadas uma vez por retrato/filtro, não por quadro)
  const carga = useRef(0); // quantos ônibus apareceram no último quadro (define a cadência)

  const parar = () => {
    cancelAnimationFrame(quadro.current);
    quadro.current = 0;
    animacaoDosOnibus.ativa = false;
    fonteAnimada.posicao = null;
  };

  const ativo = () => {
    const map = mapaRef.current;
    return Boolean(
      map &&
        mapaPronto &&
        !document.hidden &&
        !semMovimento() &&
        !fluidez.current.desligado &&
        map.getZoom() >= ZOOM_ANIMADA &&
        carga.current <= DEMAIS_NA_TELA &&
        plano.current.size > 0,
    );
  };

  const fim = () => {
    let maior = 0;
    for (const p of plano.current.values()) maior = Math.max(maior, p.inicio + p.duracaoMs);
    return maior;
  };

  // Posição de um veículo no instante `agora` (pelo plano de movimento), ou null se ele não está andando.
  const posicaoEm = (agora) => (feat) => {
    const p = feat.properties;
    const andamento = plano.current.get(chaveDoVeiculo(p.linha, p.ordem));
    if (!andamento) return null;
    return posicaoNoTrecho(andamento.t, andamento.trecho, suavizar((agora - andamento.inicio) / andamento.duracaoMs));
  };

  const desenhar = (agora) => {
    const map = mapaRef.current;
    const e = estado.current;
    // Sem linha escolhida: só a fonte animada (as feições base vêm do redesenho do mapa, já filtradas e com o Radar).
    if (!e.linha) {
      fonteAnimada.posicao = posicaoEm(agora);
      const finais = escreverAnimada(map);
      carga.current = finais.length;
      destacar?.(finais, true); // `true` = quadro da animação (a câmera do "Seguir este ônibus" acompanha por aqui)
      return;
    }
    const fonte = map.getSource('v-linha');
    if (!fonte) return;
    const b = map.getBounds();
    const folga = 0.01;
    const oeste = b.getWest() - folga;
    const leste = b.getEast() + folga;
    const sul = b.getSouth() - folga;
    const norte = b.getNorth() + folga;
    // As feições só são remontadas quando muda o retrato, o filtro ou o tempo de deslocamento (a cada ~15 s), não a cada quadro.
    const modos = veiculosLigados(e.camadas);
    const chave = [e.linha, e.sentido, Math.round(e.deslocamentoS ?? 0), [...modos].join(), e.favoritas?.join(',')].join('|');
    if (base.current.vivo !== e.vivo || base.current.chave !== chave || base.current.cores !== e.cores) {
      const filtro = { linha: e.linha, sentido: e.sentido, deslocamentoS: e.deslocamentoS, modos, cores: e.cores, favoritas: e.favoritas };
      base.current = { vivo: e.vivo, chave, cores: e.cores, features: veiculosGeoJson(e.vivo, filtro).features };
    }
    const naPosicao = posicaoEm(agora);
    const features = [];
    for (const feat of base.current.features) {
      const [lon, lat] = feat.geometry.coordinates;
      if (lon <= oeste || lon >= leste || lat <= sul || lat >= norte) continue;
      const nova = naPosicao(feat);
      features.push(nova ? { ...feat, geometry: { type: 'Point', coordinates: nova } } : feat);
    }
    carga.current = features.length;
    fonte.setData({ type: 'FeatureCollection', features });
    destacar?.(features, true);
  };

  const ciclo = (relogio) => {
    quadro.current = 0;
    if (!ativo()) {
      animacaoDosOnibus.ativa = false;
      redesenhar(); // volta ao desenho completo (cada ônibus na posição lida)
      return;
    }
    const map = mapaRef.current;
    const porZoom = intervaloDoQuadro({ lat: map.getCenter().lat, zoom: map.getZoom(), visiveis: carga.current });
    let espera = Math.max(fluidez.current.intervaloMs, porZoom ?? 200);
    // Em gesto (arrastar, zoom, pinça) o MapLibre também precisa da thread: só se o quadro estiver caro a cadência cai (10 fps), nunca para.
    if (gesto.current && custoUltimo.current > ORCAMENTO_QUADRO_MS) espera = Math.max(espera, ESPERA_EM_GESTO_MS);
    if (relogio - ultimo.current >= espera) {
      ultimo.current = relogio;
      const t0 = performance.now();
      desenhar(Date.now());
      custoUltimo.current = performance.now() - t0;
      if (fluidez.current.registrar(custoUltimo.current)) ultimo.current = 0;
    }
    if (Date.now() >= fim()) {
      plano.current = new Map();
      animacaoDosOnibus.ativa = false;
      redesenhar(); // chegou: todos exatamente na posição da leitura
      return;
    }
    quadro.current = requestAnimationFrame(ciclo);
  };

  const iniciar = () => {
    if (!quadro.current && ativo()) quadro.current = requestAnimationFrame(ciclo);
    animacaoDosOnibus.ativa = quadro.current !== 0;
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
    const primeira = !leituras.current.depois;
    const longaPausa = leituras.current.geradoMs && geradoMs - leituras.current.geradoMs > PAUSA_LONGA_MS;
    // Abertura do mapa e volta de pausa longa: parte das leituras anteriores REAIS do próprio retrato (ant), se vierem.
    const reais = primeira || longaPausa ? retratoAnterior(vivo) : null;
    leituras.current = { antes: primeira || longaPausa ? (reais ? lerEm(reais) : null) : leituras.current.depois, depois: lerEm(vivo), geradoMs };
    if (longaPausa) plano.current = new Map();
    replanejar();
    iniciar();
    // O efeito do mapa (pai) roda depois deste e redesenha cada ônibus já na posição nova; refaz o
    // quadro inicial da animação logo em seguida para não piscar no destino antes de deslizar.
    queueMicrotask(() => {
      if (ativo() && mapaRef.current?.getSource(estado.current.linha ? 'v-linha' : FONTE_ANIMADA)) desenhar(Date.now());
    });
    return parar;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vivo]);

  // Zoom e deslocamento: com zoom 13 ou mais (ZOOM_ANIMADA), baixa os traçados das linhas que estão na tela.
  useEffect(() => {
    const map = mapaRef.current;
    if (!map || !mapaPronto) return;
    let vivoAinda = true;
    const aoMover = async () => {
      carga.current = 0; // a área mudou: o próximo quadro reconta quantos estão na tela
      if (map.getZoom() < ZOOM_ANIMADA) {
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

  // Gesto do usuário (arrastar, zoom, pinça): marca o gesto só para o ciclo poder baixar a cadência se os quadros estiverem
  // caros (ver ciclo). Os ônibus não congelam. Movimentos feitos pelo código (câmera do "Seguir") não trazem originalEvent.
  useEffect(() => {
    const map = mapaRef.current;
    if (!map || !mapaPronto) return;
    let seguranca;
    const comecou = (ev) => {
      if (!ev.originalEvent) return;
      gesto.current = true;
      window.clearTimeout(seguranca);
      seguranca = window.setTimeout(() => (gesto.current = false), 4000); // nunca fica travado se o fim do gesto se perder
    };
    const terminou = () => {
      window.clearTimeout(seguranca);
      gesto.current = false;
      iniciar();
    };
    map.on('movestart', comecou);
    map.on('moveend', terminou);
    return () => {
      window.clearTimeout(seguranca);
      map.off('movestart', comecou);
      map.off('moveend', terminou);
      gesto.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapaPronto]);

  // Aba escondida: só pausa o relógio (nada é apagado). Ao voltar, o plano segue de onde estava (ele é medido em hora real); se já
  // terminou, os ônibus ficam na última leitura até o retrato novo, que o mapa busca só se a ausência foi longa.
  useEffect(() => {
    const mudou = () => {
      if (document.hidden) parar();
      else iniciar();
    };
    document.addEventListener('visibilitychange', mudou);
    return () => document.removeEventListener('visibilitychange', mudou);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

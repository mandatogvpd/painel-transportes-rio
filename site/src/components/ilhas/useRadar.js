// Dados do "Radar de atrasos e lentidão". Roda sempre (é barato): a cada retrato novo guarda onde cada ônibus estava
// (para medir o deslocamento entre duas leituras do GPS). Só quando o Radar está LIGADO baixa os arquivos das linhas
// (traçado, quadro planejado e frota habitual: ~7 MB no total, uma vez só, 6 de cada vez) e procura as linhas críticas.
// Regras: lib/mapa-radar.js e docs/METODOLOGIA-MAPA.md.
import { useEffect, useMemo, useRef, useState } from 'react';
import { tracadosPreparados } from '../../lib/mapa-alertas.js';
import { avisoDoFeed } from '../../lib/mapa-vivo.js';
import { limitarTrajetos, trajetosDaLinha, trajetosDasRetencoes } from '../../lib/mapa-congestionamento.js';
import { VELOCIDADE_RETIDO_KMH, LEITURAS_LENTAS_MIN, codigosCriticos, novaMemoriaDeMovimento, ordenarCriticas, registrarMovimentos, retencoesMedidas, situacaoCriticaDaLinha } from '../../lib/mapa-radar.js';

const SIMULTANEOS = 6;
// Cache da sessão: código -> { dados, tracados } ou null (linha sem arquivo).
const arquivos = new Map();
// Linhas do painel que não têm arquivo de traçado (rotas.json > cobertura): nem tenta baixar (evita 404 no console).
let semTracado = null;
async function carregarSemTracado() {
  if (semTracado) return semTracado;
  try {
    const r = await fetch('/dados/vivo/rotas.json');
    const j = r.ok ? await r.json() : null;
    semTracado = new Set(j?.cobertura?.painel_sem_tracado ?? []);
  } catch {
    semTracado = new Set();
  }
  return semTracado;
}

// Traçado preparado (em metros) de uma linha e sentido, se o arquivo da linha já foi baixado pelo Radar.
const tracadoDe = (linha, sentido) => arquivos.get(linha)?.tracados?.[sentido] ?? null;

export function useRadar({ ligado, vivo, indice, agora, calendario, modo = 'resumo' }) {
  const memoria = useRef(novaMemoriaDeMovimento());
  const [versaoMedidas, setVersaoMedidas] = useState(0);
  const [carregadas, setCarregadas] = useState(arquivos.size);

  // Guarda as leituras de cada retrato novo (mesmo com o Radar desligado, para ele já abrir com medidas).
  useEffect(() => {
    if (!vivo) return;
    registrarMovimentos(memoria.current, vivo);
    setVersaoMedidas((v) => v + 1);
  }, [vivo]);

  const codigos = useMemo(() => (indice ?? []).map(([c]) => c).filter((c) => !/^VLT/i.test(c)), [indice]);

  // Baixa os arquivos das linhas (só com o Radar ligado).
  useEffect(() => {
    if (!ligado || !codigos.length) return undefined;
    let cancelado = false;
    let fila = [];
    let feitas = 0;
    const trabalhador = async () => {
      while (!cancelado && fila.length) {
        const codigo = fila.shift();
        try {
          const r = await fetch(`/dados/vivo/linhas/${encodeURIComponent(codigo)}.json`);
          if (r.ok) {
            const dados = await r.json();
            arquivos.set(codigo, { dados, tracados: tracadosPreparados(dados) });
          } else arquivos.set(codigo, null);
        } catch {
          arquivos.set(codigo, null);
        }
        feitas += 1;
        if (feitas % 15 === 0 || !fila.length) setCarregadas(arquivos.size);
      }
    };
    carregarSemTracado()
      .then((fora) => {
        for (const c of fora) if (!arquivos.has(c)) arquivos.set(c, null);
        fila = codigos.filter((c) => !arquivos.has(c));
        return Promise.all(Array.from({ length: SIMULTANEOS }, trabalhador));
      })
      .then(() => !cancelado && setCarregadas(arquivos.size));
    return () => {
      cancelado = true;
    };
  }, [ligado, codigos]);

  const criticas = useMemo(() => {
    if (!ligado || !vivo) return [];
    const integro = !avisoDoFeed(vivo, agora);
    const achadas = [];
    for (const codigo of codigos) {
      const a = arquivos.get(codigo);
      if (!a) continue;
      const c = situacaoCriticaDaLinha({ linha: codigo, vivo, dadosLinha: a.dados, tracados: a.tracados, agoraMs: agora, calendario, retratoIntegro: integro });
      if (c) achadas.push(c);
    }
    return ordenarCriticas(achadas);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ligado, vivo, codigos, carregadas, agora, calendario]);

  // Retenção medida: fica de fora quem está parado nas pontas do traçado (terminal); precisa do traçado baixado (carregadas).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const retencoes = useMemo(() => (ligado ? retencoesMedidas(memoria.current, agora, { tracadoDe }) : []), [ligado, versaoMedidas, agora, carregadas]);

  // Trajetos congestionados (modo "Trajetos congestionados"): só calcula quando esse modo está ligado.
  const trajetos = useMemo(() => {
    if (!ligado || modo !== 'trajetos' || !vivo) return [];
    const integro = !avisoDoFeed(vivo, agora);
    const achados = [];
    for (const codigo of codigos) {
      const a = arquivos.get(codigo);
      if (!a) continue;
      achados.push(...trajetosDaLinha({ linha: codigo, vivo, dadosLinha: a.dados, tracados: a.tracados, agoraMs: agora, calendario, retratoIntegro: integro }));
    }
    achados.push(...trajetosDasRetencoes(retencoes, tracadoDe));
    return limitarTrajetos(achados); // só as 15 anomalias mais graves da cidade
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ligado, modo, vivo, codigos, carregadas, agora, calendario, retencoes]);
  const medidos = useMemo(() => {
    let n = 0;
    // medido de verdade = andou (acima de 5 km/h) ou já ficou lento nos intervalos seguidos que a regra pede
    for (const m of memoria.current.values()) if (m.par && (m.par.kmh >= VELOCIDADE_RETIDO_KMH || (m.lentas ?? 0) >= LEITURAS_LENTAS_MIN)) n += 1;
    return n;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [versaoMedidas]);
  const codigosCrit = useMemo(() => codigosCriticos(criticas), [criticas]);
  const analisadas = codigos.filter((c) => arquivos.get(c)).length;

  return { criticas, retencoes, trajetos, codigosCriticos: codigosCrit, medidos, analisadas, totalDeLinhas: codigos.length, carregando: ligado && arquivos.size < codigos.length };
}

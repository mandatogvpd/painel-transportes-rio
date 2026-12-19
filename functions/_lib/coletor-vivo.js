// Etapa 3 da fluidez (18/12/2026): coletor contínuo do mapa ao vivo num Cloudflare Durable Object (Worker `coletor-vivo/`).
//
// Um alarme a cada INTERVALO_MS busca os feeds da Prefeitura (GTFS-RT de ônibus e BRT, API Centralizada do VLT), aplica as
// mesmas regras do /api/vivo (privacidade, retenção numa queda anormal do feed) e guarda na memória do objeto o retrato pronto
// e a leitura anterior de cada veículo. O /api/vivo lê esse retrato em milissegundos: o leitor nunca espera a Prefeitura e o
// `ant` já vem preenchido na abertura. Sem o binding (local, prévia), o /api/vivo segue no fluxo antigo (vivo-do.js).
//
// Este arquivo é puro (sem APIs da Cloudflare): o ciclo recebe `buscar` e o relógio, e devolve o estado novo. A classe do
// Durable Object (coletor-vivo/src/index.js) só cuida do alarme, da memória e do armazenamento.

import {
  COLUNAS_ANT,
  JANELA_ANTERIOR_SEGUNDOS,
  MENSAGENS,
  STALE_SEGUNDOS,
  anexarAnteriores,
  bomRetido,
  consultarVivo,
  ehQuedaAnormal,
} from "./vivo.js";

export const INTERVALO_MS = 9_000; // entre 8 e 10 s (plano de fluidez, Etapa 3)
export const PERSISTIR_A_CADA_MS = 60_000; // o estado vai para o armazenamento do objeto a cada minuto (sobrevive a reinício)
export const ROTAS_VALIDADE_MS = 10 * 60_000;
export const NOME_DO_OBJETO = "rio"; // um coletor só para a cidade
export const CAMINHO_RETRATO = "/retrato";
export const CAMINHO_GARANTIR = "/garantir";
export const CABECALHO_GERADO = "X-Vivo-Gerado-Em";

/**
 * Gancho da Etapa 4 (casar cada veículo com o traçado no servidor). Hoje devolve o retrato como está, para não gastar CPU
 * do objeto antes da hora. Quando a Etapa 4 vier, ela entra aqui: recebe o corpo pronto e devolve o corpo com as colunas novas.
 */
export function prepararParaOMapa(corpo) {
  return corpo;
}

/**
 * Um ciclo do coletor. `estado`: { bom, memoria } (o último retrato bom e a memória do "anterior"). Devolve o retrato a servir
 * (ou null, se não houver nenhum bom para mostrar) e o estado novo. Mesmas regras do /api/vivo:
 * - Prefeitura fora do ar ou queda abrupta (menos de 40% do último bom, com o bom de até 10 min): serve o bom, com `oscilou`.
 * - Leitura boa: anexa a leitura anterior real de cada veículo (`ant`) e vira o novo bom.
 */
export async function cicloDoColetor({ rotas, agoraMs, buscar, estado = {}, preparar = prepararParaOMapa }) {
  const bomValido = bomRetido(estado.bom ?? null, agoraMs);
  const memoriaValida =
    estado.memoria && agoraMs - (estado.memoria.gravada_em ?? 0) <= JANELA_ANTERIOR_SEGUNDOS * 1000 ? estado.memoria.memoria : null;
  if (!rotas) {
    return { servir: bomValido ? retido(bomValido, MENSAGENS.sem_rotas) : null, estado: { bom: bomValido, memoria: estado.memoria ?? null }, situacao: "sem_rotas" };
  }
  const { status, corpo } = await consultarVivo({ rotas, agoraMs, buscar });
  if (status !== 200) {
    return {
      servir: bomValido ? retido(bomValido, "A Prefeitura não respondeu agora; o mapa mostra a última leitura completa.") : null,
      estado: { bom: bomValido, memoria: estado.memoria ?? null },
      situacao: "fonte_fora_do_ar",
    };
  }
  if (ehQuedaAnormal(corpo, bomValido, agoraMs)) {
    return {
      servir: {
        ...retido(bomValido, `O GPS da Prefeitura oscilou e veio com só ${corpo.total} veículos; o mapa mostra a última leitura completa.`),
        leitura_recusada: corpo.total,
      },
      estado: { bom: bomValido, memoria: estado.memoria ?? null },
      situacao: "queda_anormal",
    };
  }
  const { ant, memoria } = anexarAnteriores(corpo, memoriaValida, agoraMs);
  corpo.colunas_ant = COLUNAS_ANT;
  corpo.ant = ant;
  const pronto = preparar(corpo);
  return { servir: pronto, estado: { bom: pronto, memoria: { gravada_em: agoraMs, memoria } }, situacao: "ok" };
}

function retido(bom, mensagem) {
  return { ...bom, oscilou: true, retrato_de: bom.gerado_em, mensagem };
}

/** O retrato guardado no objeto ainda serve ao leitor? (até STALE_SEGUNDOS, a mesma régua do /api/vivo) */
export function retratoServivel(geradoEm, agoraMs) {
  const idadeS = (agoraMs - geradoEm) / 1000;
  return Number.isFinite(idadeS) && idadeS >= -5 && idadeS <= STALE_SEGUNDOS;
}

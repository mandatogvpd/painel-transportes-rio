// Casa e Trabalho por endereço digitado.
// 1) Sugestões locais (lugares conhecidos, bairros, estações e nomes de ruas dos pontos de ônibus): instantâneas, nada sai do
//    aparelho. Ver `mapa-endereco-local.js`.
// 2) Endereço completo (rua e número ou CEP): o texto digitado vai ao nosso /api/enderecos, que consulta a base oficial da
//    Prefeitura (IPP), o CEP e, por último, o OpenStreetMap, em paralelo e com cache na borda. Só o texto digitado é enviado:
//    nada de localização, identificação ou histórico.
//    A busca sai sozinha depois de uma pausa na digitação (DEBOUNCE_MS), cancelando a anterior (AbortController), com cache em
//    memória por termo normalizado durante a sessão. Lógica pura em `criarBuscadorEnderecos` (testada sem DOM).
import { buscarNoMapa } from "./mapa-camadas.js";
import { normalizarTermo, sugerirDestinos, sugerirLogradouros } from "./mapa-endereco-local.js";

export { normalizarTermo };
export const CAIXA_DO_RIO = { oeste: -43.8, sul: -23.1, leste: -43.08, norte: -22.74 };
/** Pausa na digitação antes de ir à rede (entre 220 e 250 ms: rápido o bastante, sem uma busca por tecla). */
export const DEBOUNCE_MS = 240;
/** Tamanho do termo aceito por /api/enderecos (o mesmo do servidor, functions/_lib/enderecos.js). */
export const TERMO_MIN = 3;
export const TERMO_MAX = 120;
/** Quantos termos ficam guardados na memória da sessão (os mais antigos saem primeiro). */
export const LIMITE_CACHE = 80;

/** Endereço completo costuma ter número ("Rua Voluntários da Pátria, 120"). */
export function pareceEndereco(texto) {
  const t = String(texto ?? "").trim();
  return (t.length >= 5 && /\d/.test(t) && /[a-zá-ú]{3}/i.test(t)) || /^\d{5}-?\d{3}\b/.test(t);
}

const PREFIXO_DE_RUA = /^(r|rua|av|avenida|estr?|estrada|trav|travessa|pc|pca|praca|lgo|largo|al|alameda|rod|rodovia)\.?\s+[a-z]{3}/;

/**
 * Vale ir ao servidor sozinho (sem a pessoa tocar no botão)? Só com cara de endereço: tem número ou CEP, ou começa por "Rua",
 * "Avenida" etc. Texto solto de bairro ou lugar fica só nas sugestões locais.
 */
export function deveBuscarRemoto(texto) {
  if (pareceEndereco(texto)) return true;
  const t = normalizarTermo(texto);
  return t.length >= 8 && PREFIXO_DE_RUA.test(t);
}

/**
 * Sugestões locais, sem rede. `fontes`: { bairros, estacoes, destinos, logradouros } (todas opcionais; null vira lista vazia).
 * Ordem: quem começa pelo termo primeiro; em empate, lugares conhecidos, bairros, estações e ruas dos pontos de ônibus.
 * Ruas só entram se o nome não repetir o de um bairro, estação ou lugar já na lista.
 */
export function sugestoesLocais(texto, { bairros, estacoes, destinos, logradouros } = {}, limite = 4) {
  bairros = bairros ?? [];
  estacoes = estacoes ?? [];
  const t = String(texto ?? "").trim();
  if (t.length < 2) return [];
  const r = buscarNoMapa(t, { bairros, estacoes }, limite);
  const q = normalizarTermo(t);
  const itens = [
    ...sugerirDestinos(t, destinos, 3),
    ...r.bairros.map((b) => ({ tipo: "bairro", nome: b.nome, detalhe: "bairro", lat: b.centro[1], lon: b.centro[0] })),
    ...r.estacoes.map((e) => ({ tipo: "estacao", nome: e.nome, detalhe: "estação", lat: e.centro[1], lon: e.centro[0] })),
  ];
  const nomes = new Set(itens.map((x) => normalizarTermo(x.nome)));
  for (const x of sugerirLogradouros(t, logradouros, limite)) if (!nomes.has(normalizarTermo(x.nome))) itens.push(x);
  const comeca = (x) => (normalizarTermo(x.nome).startsWith(q) ? 0 : 1);
  return itens.sort((a, b) => comeca(a) - comeca(b)).slice(0, limite * 2);
}

export function dentroDoRio(lat, lon) {
  return lat >= CAIXA_DO_RIO.sul && lat <= CAIXA_DO_RIO.norte && lon >= CAIXA_DO_RIO.oeste && lon <= CAIXA_DO_RIO.leste;
}

export const TEXTO_PRECISAO = {
  numero: "número da porta",
  rua: "só a rua: arraste o pino para ajustar",
  aproximado: "aproximado: arraste o pino para ajustar",
};

/**
 * Busca o endereço pelo nosso servidor (`/api/enderecos`), que consulta a base oficial da Prefeitura (IPP), o CEP e, por último,
 * o OpenStreetMap. `buscar` é injetável (testes); `signal` cancela o pedido. Devolve só resultados dentro do Rio.
 */
export async function buscarEndereco(texto, buscar = fetch, { signal } = {}) {
  const q = String(texto).trim();
  if (q.length < TERMO_MIN || q.length > TERMO_MAX) return []; // o servidor recusa o que está fora destes limites: nem pergunta
  const r = await buscar(`/api/enderecos?${new URLSearchParams({ q })}`, { headers: { Accept: "application/json" }, signal });
  if (r.status === 429) throw Object.assign(new Error("HTTP 429"), { limitado: true }); // limite por IP: o buscador trata sem alarde
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = await r.json();
  return (Array.isArray(j?.resultados) ? j.resultados : [])
    .map((x) => ({
      nome: String(x.nome ?? "").trim(),
      detalhe: String(x.detalhe ?? "").trim(),
      lat: Number(x.lat),
      lon: Number(x.lon),
      precisao: ["numero", "rua", "aproximado"].includes(x.precisao) ? x.precisao : "aproximado",
    }))
    .filter((x) => x.nome && Number.isFinite(x.lat) && Number.isFinite(x.lon) && dentroDoRio(x.lat, x.lon));
}

/** Chave do cache da sessão: termo normalizado; CEP com ou sem hífen é o mesmo termo. */
export function chaveDeBusca(texto) {
  return normalizarTermo(texto).replace(/^(\d{5})-(\d{3})/, "$1$2");
}

/** Cache com limite (LRU simples sobre Map): ao passar do limite, sai o que ficou mais tempo sem uso. */
export function criarCacheLimitado(limite = LIMITE_CACHE) {
  const m = new Map();
  return {
    get(chave) {
      if (!m.has(chave)) return undefined;
      const v = m.get(chave);
      m.delete(chave);
      m.set(chave, v);
      return v;
    },
    set(chave, valor) {
      m.delete(chave);
      m.set(chave, valor);
      while (m.size > limite) m.delete(m.keys().next().value);
    },
    has: (chave) => m.has(chave),
    get size() {
      return m.size;
    },
  };
}

/** Cache de toda a sessão (módulo): reabrir o campo de endereço não repete busca já feita. Some ao recarregar a página. */
export const cacheDaSessao = criarCacheLimitado();

/**
 * Buscador com pausa (debounce), cancelamento e cache. Cada `pedir`:
 *  - cancela o pedido anterior (AbortController) e a pausa anterior;
 *  - se o termo normalizado já está no cache, responde na hora (sem rede, sem pausa);
 *  - senão avisa `aoCarregar(true)`, espera `debounceMs` (ou vai direto, com `imediato`) e consulta;
 *  - resposta de um pedido que já foi trocado por outro NUNCA chega a `aoResultado` (mas fica guardada no cache, que é só
 *    por termo e continua valendo).
 * `agendar`/`desagendar` são injetáveis (testes sem relógio de verdade). `consultar` troca a busca (testes).
 */
export function criarBuscadorEnderecos({ buscar = fetch, cache = cacheDaSessao, debounceMs = DEBOUNCE_MS, agendar = setTimeout, desagendar = clearTimeout, consultar = buscarEndereco } = {}) {
  let relogio = null;
  let controle = null;
  let geracao = 0;
  const parar = () => {
    if (relogio !== null) desagendar(relogio);
    relogio = null;
    controle?.abort();
    controle = null;
  };
  return {
    pedir(texto, { aoCarregar, aoResultado, aoErro, imediato = false } = {}) {
      parar();
      const minha = ++geracao;
      const chave = chaveDeBusca(texto);
      const guardado = cache.get(chave);
      if (guardado) {
        aoCarregar?.(false);
        aoResultado?.(guardado, { cache: true });
        return;
      }
      aoCarregar?.(true);
      const executar = async () => {
        relogio = null;
        const meu = new AbortController();
        controle = meu;
        try {
          const lista = await consultar(texto, buscar, { signal: meu.signal });
          cache.set(chave, lista);
          if (minha !== geracao) return;
          controle = null;
          aoCarregar?.(false);
          aoResultado?.(lista, { cache: false });
        } catch (erro) {
          if (minha !== geracao || meu.signal.aborted) return;
          controle = null;
          aoCarregar?.(false);
          // 429 (limite por IP): sem erro na tela e sem guardar no cache; a busca local da lista continua como está e o termo
          // pode ser tentado de novo depois.
          if (erro?.limitado) aoResultado?.([], { cache: false, limitado: true });
          else aoErro?.(erro);
        }
      };
      if (imediato) executar();
      else relogio = agendar(executar, debounceMs);
    },
    /** Cancela pausa e pedido em andamento (campo vazio, texto sem cara de endereço, tela fechada). Nenhum callback é chamado. */
    cancelar() {
      geracao += 1;
      parar();
    },
  };
}

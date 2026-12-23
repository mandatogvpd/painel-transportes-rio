// Camadas do mapa ao vivo: o que a pessoa pode ligar e desligar, e as cores e avisos de cada modo.
// Sem React nem MapLibre, para testar em Node. As cores vêm da paleta validada dos gráficos
// (--g1..--g7, em `global.css`) e passam pelo contorno do próprio ícone para ter contraste nos dois
// temas; cada modo também se distingue pelo traço (cheio, tracejado) e pelo nome, nunca só pela cor.

export const CAMADAS = [
  { id: "onibus", rotulo: "Ônibus", tipo: "veiculos" },
  { id: "brt", rotulo: "BRT", tipo: "veiculos" },
  { id: "vlt", rotulo: "VLT", tipo: "veiculos+trilho", aovivo: true },
  { id: "metro", rotulo: "Metrô", tipo: "trilho", aovivo: false },
  { id: "trem", rotulo: "Trem", tipo: "trilho", aovivo: false },
  { id: "barcas", rotulo: "Barcas", tipo: "trilho", aovivo: false },
  { id: "pontos", rotulo: "Pontos de ônibus", tipo: "pontos" },
];

export const NOMES_DO_MODO = { metro: "Metrô", trem: "Trem (SuperVia)", vlt: "VLT", barcas: "Barcas" };

export const COR_DO_MODO = {
  // Cor "do modal" (símbolo na lista de camadas e nas estações). Cada linha de metrô e ramal de trem tem a sua,
  // em trilhos-id.js (COR_DO_TRILHO); as barcas são sempre azul vivo tracejado.
  claro: { metro: "#ff6b00", trem: "#2563eb", vlt: "#2f9a4b", barcas: "#0a6cff" },
  escuro: { metro: "#ff8a3d", trem: "#5b8def", vlt: "#5ccb78", barcas: "#3d9bff" },
};

// Veículos ao vivo: cada modal tem cor própria, sempre acompanhada do número da linha (e da seta de
// rumo), nunca só a cor. `fundo` pinta o ícone e a pílula; `texto` é a cor do número da linha sobre
// ele (relação de contraste >= 4,5:1 nos dois temas, conferido em tests/mapa-camadas.test.mjs);
// `contorno` é o fio em volta da pílula (decisão do gabinete, 09/12/2026): ônibus marinho e VLT verde com
// fio branco no claro; BRT amarelo com fio marinho no claro, para não sumir no mapa quase branco. No
// escuro a pílula do ônibus é clara com texto escuro e o fio é escuro.
export const COR_DO_VEICULO = {
  claro: {
    onibus: { fundo: "#0e2c4f", texto: "#ffffff", contorno: "#ffffff" },
    brt: { fundo: "#ffda00", texto: "#0e2c4f", contorno: "#0e2c4f" },
    vlt: { fundo: "#1b7a37", texto: "#ffffff", contorno: "#ffffff" },
  },
  escuro: {
    onibus: { fundo: "#8ec5ff", texto: "#08182b", contorno: "#0b1320" },
    brt: { fundo: "#ffda00", texto: "#0e2c4f", contorno: "#0b1320" },
    vlt: { fundo: "#6fdc8a", texto: "#05200d", contorno: "#0b1320" },
  },
};
export const NOMES_DO_VEICULO = { onibus: "Ônibus", brt: "BRT", vlt: "VLT" };

export const camadasPadrao = () => Object.fromEntries(CAMADAS.map((c) => [c.id, true]));

/** Modos de trilho (metro, trem, vlt, barcas) que estão ligados, na ordem do painel. */
export function trilhosLigados(camadas) {
  return CAMADAS.filter((c) => c.tipo.includes("trilho") && camadas[c.id]).map((c) => c.id);
}

/**
 * Foco da linha (18/12/2026, Rodada A): ao abrir uma linha, os chips das Camadas aparecem desligados (ônibus, BRT e VLT das outras
 * linhas, metrô, trem, Barcas e o traçado das minhas linhas) e só o traçado da linha fica. A pessoa pode religar qualquer um pelo
 * painel das Camadas, e ele volta na hora junto com a linha. As escolhas de antes (`camadas` e `opcoes`) ficam guardadas intactas:
 * elas são o retrato do que estava ligado e voltam inteiras ao fechar a linha. "Todos os pontos" não entra no foco (com a linha
 * aberta ele mostra os pontos dela).
 */
export const FOCO_DA_LINHA = Object.freeze({ onibus: false, brt: false, vlt: false, metro: false, trem: false, barcas: false, tracadoMinhas: false });
const CHAVES_DO_FOCO = Object.keys(FOCO_DA_LINHA);

/** O foco vale só para a linha em que foi mexido: outra linha (ou a mesma reaberta) começa do foco padrão. */
export function focoDaLinha(foco, linha) {
  if (!linha) return null;
  return foco?.linha === linha ? foco.valores : FOCO_DA_LINHA;
}

/** Liga ou desliga um item do foco da linha aberta (chip das Camadas, "Traçado das minhas linhas" ou "isolar"). */
export function mudarFoco(foco, linha, mudancas) {
  const valores = { ...focoDaLinha(foco, linha) };
  for (const [id, ligada] of Object.entries(mudancas)) if (CHAVES_DO_FOCO.includes(id)) valores[id] = Boolean(ligada);
  return { linha, valores };
}

/** O que o painel das Camadas mostra: com linha aberta, o foco por cima das escolhas guardadas. */
export function camadasNaTela(camadas, opcoes, linha, foco) {
  const f = focoDaLinha(foco, linha);
  if (!f) return { camadas, opcoes };
  const { tracadoMinhas, ...modos } = f;
  return { camadas: { ...camadas, ...modos }, opcoes: { ...opcoes, tracadoMinhas } };
}

/** Os outros ônibus aparecem (esmaecidos) se algum modo de veículo foi religado no foco; senão a linha fica isolada. */
export const linhaIsolada = (foco, linha) => {
  const f = focoDaLinha(foco, linha);
  return !f || !(f.onibus || f.brt || f.vlt);
};

/**
 * O que fica no mapa. Sem linha: o que a pessoa ligou. Com linha: o foco (por padrão, só o traçado dela). `outrosVeiculos` são os
 * modos dos veículos de OUTRAS linhas que aparecem esmaecidos (os da linha aberta aparecem sempre).
 */
export function camadasDaSelecao(camadas, linha, foco = null, opcoes = {}) {
  if (!linha) return { trilhos: trilhosLigados(camadas), barcasAoVivo: Boolean(camadas.barcas), tracadosFavoritos: true, outrosVeiculos: null };
  const tela = camadasNaTela(camadas, opcoes, linha, foco);
  return {
    trilhos: trilhosLigados(tela.camadas),
    barcasAoVivo: Boolean(tela.camadas.barcas),
    tracadosFavoritos: Boolean(tela.opcoes.tracadoMinhas),
    outrosVeiculos: veiculosLigados(tela.camadas),
  };
}

/** Conjunto de modos de veículo ao vivo (onibus, brt, vlt) que estão ligados. */
export function veiculosLigados(camadas) {
  return new Set(CAMADAS.filter((c) => c.tipo.startsWith("veiculos") && camadas[c.id]).map((c) => c.id));
}

/** Quantos veículos há por modo no retrato (usa `vivo.modos`, paralelo a `vivo.linhas`). */
export function contarPorModo(vivo) {
  const contagem = { onibus: 0, brt: 0, vlt: 0 };
  if (!vivo?.v || !vivo.modos) return contagem;
  for (const linhaV of vivo.v) {
    const modo = vivo.modos[linhaV[0]];
    if (modo in contagem) contagem[modo] += 1;
  }
  return contagem;
}

/** Aviso que aparece ao tocar num traçado ou estação: metrô, trem e barcas não têm GPS aberto. */
export function avisoDoModo(modo) {
  if (modo === "vlt") return "O VLT aparece ao vivo: cada trem é uma pílula verde, com sinal da API da Prefeitura. O VLT não entra na nota (IQT) dos ônibus.";
  const nome = NOMES_DO_MODO[modo];
  if (!nome) return null;
  const quem = modo === "barcas" ? "A concessionária das barcas" : modo === "trem" ? "A SuperVia" : "A concessionária do metrô";
  return `${quem} não abre a posição dos veículos em tempo real. Aqui só aparecem o traçado e as estações (camadas oficiais da Prefeitura); não há horário nem “chegando agora”.`;
}

// --- busca local: linhas, bairros e estações, tudo no aparelho (nada é enviado a serviço externo) ---

const semAcento = (t) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Caixa (oeste, sul, leste, norte) e centro de um bairro, a partir dos polígonos do `bairros.json`. */
export function indexarBairros(dados) {
  return (dados?.bairros ?? [])
    .map((b) => {
      let o = Infinity, s = Infinity, l = -Infinity, n = -Infinity;
      let somaLon = 0, somaLat = 0, pontos = 0;
      for (const anel of b.poligonos ?? []) {
        for (const [lon, lat] of anel[0] ? (typeof anel[0][0] === "number" ? anel : anel[0]) : []) {
          o = Math.min(o, lon); l = Math.max(l, lon); s = Math.min(s, lat); n = Math.max(n, lat);
          somaLon += lon; somaLat += lat; pontos += 1;
        }
      }
      if (!pontos) return null;
      // Centro = meio da caixa: simples e dentro do bairro na grande maioria dos casos; serve só
      // para enquadrar o mapa e para o "perto do centro do bairro".
      return { id: b.id, nome: b.nome, regiao: b.regiao ?? null, caixa: [o, s, l, n], centro: [(o + l) / 2, (s + n) / 2], poligonos: b.poligonos };
    })
    .filter(Boolean);
}

/** Estações (do trilhos.json) como itens de busca. */
export function indexarEstacoes(trilhos) {
  return (trilhos?.estacoes?.features ?? []).map((f) => ({
    nome: f.properties.nome,
    modo: f.properties.modo,
    centro: f.geometry.coordinates,
  }));
}

/**
 * Linhas da busca do mapa: [codigo, nome, consorcio|null, tipo|null]. O índice do painel (landing/indice.json) só tem as linhas de
 * ônibus com medição; BRT, frescões e VLT só estão na lista do mapa (mapa/lista-linhas.json), e por isso não apareciam na busca.
 */
export function juntarLinhasDaBusca(indice, lista) {
  const tipos = new Map((lista ?? []).map((l) => [l[0], l[2]]));
  const vistos = new Set((indice ?? []).map(([c]) => c));
  return [
    ...(indice ?? []).map(([c, nome, consorcio]) => [c, nome, consorcio ?? null, tipos.get(c) ?? null]),
    ...(lista ?? []).filter(([c]) => !vistos.has(c)).map(([c, nome, tipo]) => [c, nome, null, tipo]),
  ];
}

/** Tipo escrito antes do nome, no resultado da busca: "BRT · Penha - Terminal Alvorada". */
export const rotuloDaLinha = (tipo) => ({ brt: "BRT", vlt: "VLT", executivo: "Frescão" })[tipo] ?? "Linha";

/** Linhas que casam: código igual primeiro, depois o começo do código, depois parte do nome. "BRT" ou "BRT 35" olha só o BRT. */
function buscarLinhas(q, linhas) {
  const soBrt = /^brt(\s+|$)/.test(q);
  const termo = q.replace(soBrt ? /^brt\s*/ : /^linha\s+/, "");
  const base = soBrt ? linhas.filter((l) => l[3] === "brt") : linhas;
  const nota = ([c, n]) => (semAcento(c) === termo ? 0 : semAcento(c).startsWith(termo) ? 1 : semAcento(n).includes(termo) ? 2 : 3);
  return base
    .map((l, i) => [nota(l), i, l])
    .filter(([p]) => p < 3)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .slice(0, soBrt && !termo ? 40 : 8)
    .map(([, , l]) => l);
}

/**
 * Resultados da busca do mapa, por tipo: `linhas` ([codigo, nome, ...]), `bairros` e `estacoes`.
 * Linha casa pelo código ou por parte do nome (buscarLinhas); bairro e estação, por parte do nome.
 */
export function buscarNoMapa(texto, { linhas = [], bairros = [], estacoes = [] } = {}, limite = 5) {
  const q = semAcento(texto.trim());
  if (!q) return { linhas: [], bairros: [], estacoes: [] };
  const começa = (t) => semAcento(t).startsWith(q);
  const tem = (t) => semAcento(t).includes(q);
  const ordenar = (lista) => [...lista.filter((x) => começa(x.nome)), ...lista.filter((x) => !começa(x.nome))];
  return {
    linhas: buscarLinhas(q, linhas),
    bairros: ordenar(bairros.filter((b) => tem(b.nome))).slice(0, limite),
    estacoes: ordenar(estacoes.filter((e) => tem(e.nome))).slice(0, limite),
  };
}

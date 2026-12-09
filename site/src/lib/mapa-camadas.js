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
  claro: { metro: "#7a5cd6", trem: "#d6457f", vlt: "#2f9a4b", barcas: "#00a6a6" },
  escuro: { metro: "#a994f2", trem: "#f272a3", vlt: "#5ccb78", barcas: "#34c8c4" },
};

// Veículos ao vivo: cada modal tem cor própria, sempre acompanhada do número da linha (e da seta de
// rumo), nunca só a cor. `fundo` pinta o ícone e a pílula; `texto` é a cor do número da linha sobre
// ele (relação de contraste >= 4,5:1 nos dois temas, conferido em tests/mapa-camadas.test.mjs). No
// escuro a pílula é clara com texto escuro e o halo é escuro: lê bem sobre o mapa escuro.
export const COR_DO_VEICULO = {
  claro: {
    onibus: { fundo: "#005a91", texto: "#ffffff" },
    brt: { fundo: "#b13c08", texto: "#ffffff" },
    vlt: { fundo: "#1b7a37", texto: "#ffffff" },
  },
  escuro: {
    onibus: { fundo: "#8ec5ff", texto: "#08182b" },
    brt: { fundo: "#ffa66a", texto: "#2a1002" },
    vlt: { fundo: "#6fdc8a", texto: "#05200d" },
  },
};
export const NOMES_DO_VEICULO = { onibus: "Ônibus", brt: "BRT", vlt: "VLT" };

export const camadasPadrao = () => Object.fromEntries(CAMADAS.map((c) => [c.id, true]));

/** Modos de trilho (metro, trem, vlt, barcas) que estão ligados, na ordem do painel. */
export function trilhosLigados(camadas) {
  return CAMADAS.filter((c) => c.tipo.includes("trilho") && camadas[c.id]).map((c) => c.id);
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
  if (modo === "vlt") return "O VLT aparece ao vivo: cada trem é um ícone verde, com sinal da API da Prefeitura.";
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
 * Resultados da busca do mapa, por tipo: `linhas` ([codigo, nome]), `bairros` e `estacoes`.
 * Linha casa pelo começo do código ou por parte do nome; bairro e estação, por parte do nome.
 */
export function buscarNoMapa(texto, { linhas = [], bairros = [], estacoes = [] } = {}, limite = 5) {
  const q = semAcento(texto.trim());
  if (!q) return { linhas: [], bairros: [], estacoes: [] };
  const começa = (t) => semAcento(t).startsWith(q);
  const tem = (t) => semAcento(t).includes(q);
  const ordenar = (lista) => [...lista.filter((x) => começa(x.nome)), ...lista.filter((x) => !começa(x.nome))];
  return {
    linhas: linhas.filter(([c, n]) => começa(c) || tem(n)).slice(0, 8),
    bairros: ordenar(bairros.filter((b) => tem(b.nome))).slice(0, limite),
    estacoes: ordenar(estacoes.filter((e) => tem(e.nome))).slice(0, limite),
  };
}

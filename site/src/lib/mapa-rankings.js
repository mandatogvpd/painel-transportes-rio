// Rankings dentro do painel do mapa ao vivo (ilha RankingsMapa.jsx): peças puras, sem DOM, testadas em
// tests/mapa-rankings.test.mjs. Tudo sai de /dados/landing/linhas.json (gerado pelo robô, ver
// docs/METODOLOGIA-LANDING.md): aqui só se escolhe, ordena e formata. Nenhum número é calculado de novo
// nem estimado; o que não tem dado fica de fora e a tela diz isso.
//
// Dois rankings:
//  1. Qualidade (IQT): a nota oficial da Prefeitura (0 a 1) no último trimestre publicado (`linha.nota`).
//  2. Espera: o intervalo entre ônibus no pico da manhã (dias úteis), registrado pelo GPS e comparado com o
//     programado (`linha.intervalo`). O valor de ordenação é a razão oficial do robô (`intervalo.razao`,
//     registrado ÷ programado, média dos sentidos), a mesma dos rankings da página inicial.
import { horarioDoPico, numero, numeroRuim, periodoBR, trimestreBR } from "./landing-comum.js";

/** Quantas linhas cada lista mostra (a mesma regra dos rankings da página inicial: 10 de cada lado). */
export const TAMANHO = 10;

/** Nota do IQT abaixo disto é marcada com ícone e texto (a mesma linha de corte da aba Rankings do painel). */
export const NOTA_DE_ALERTA = 0.8;

const SENTIDOS = [
  ["ida", "Ida"],
  ["volta", "Volta"],
  ["circular", "Circular"],
];

const comparaCodigo = (a, b) => String(a).localeCompare(String(b), "pt-BR", { numeric: true });
const ehNumero = (v) => typeof v === "number" && Number.isFinite(v);

/** Regras de amostra que o robô usou (`criterios` de linhas.json), com os valores atuais como padrão. */
export function criteriosDe(dados) {
  const c = dados?.criterios ?? {};
  return {
    diasMinimos: ehNumero(c.dias_minimos) ? c.dias_minimos : 14,
    intervalosMinimos: ehNumero(c.intervalos_minimos) ? c.intervalos_minimos : 20,
    planejadoMaximoMin: ehNumero(c.intervalo_planejado_maximo_min) ? c.intervalo_planejado_maximo_min : 30,
    picoManha: Array.isArray(c.pico_manha) ? c.pico_manha : [6, 9],
  };
}

const listaDeLinhas = (dados) => Object.values(dados?.linhas ?? {}).filter((l) => l && l.codigo);

/** Nota oficial da linha (0 a 1) ou null. */
export const notaDaLinha = (linha) => (ehNumero(linha?.nota?.nota) ? linha.nota.nota : null);

/**
 * "Dados suficientes" no sentido da página inicial: a linha tem o indicador de quilometragem, que o robô só
 * gera com pelo menos `dias_minimos` (14) dias com dado nas últimas 4 semanas. Serve para não pôr no topo
 * ou no fim da lista uma linha que mal rodou no período.
 */
export function temDadosSuficientes(linha, criterios) {
  const dias = linha?.km?.dias;
  return ehNumero(dias) && dias >= criterios.diasMinimos;
}

/** Quilometragem planejada da linha no período (desempate entre notas iguais), 0 se não houver. */
const kmPlanejada = (linha) => (ehNumero(linha?.km?.km_planejada) ? linha.km.km_planejada : 0);

/**
 * "11ª linha" do ranking (Rodada B, 18/12/2026): com uma linha aberta, ela aparece marcada se estiver entre as `tamanho`
 * mostradas (`atual` no item, e aqui null); fora delas, volta { ...item, foraDoTopo: true } com a posição real dela na mesma
 * ordem; sem amostra mínima para entrar no ranking, { codigo, semPosicao: true } (nunca uma posição inventada). Sem linha
 * aberta, ou linha que não está nos dados do painel, null.
 */
export function suaLinhaNoRanking(ordenadas, codigo, tamanho, item, codigoDe, existe = true) {
  if (!codigo || !existe) return null;
  const i = ordenadas.findIndex((x) => codigoDe(x) === codigo);
  if (i < 0) return { codigo, semPosicao: true };
  if (i < tamanho) return null;
  return { ...item(ordenadas[i], i), foraDoTopo: true };
}

/**
 * Ranking de qualidade (nota oficial IQT): os `tamanho` piores ou melhores.
 * Empate de nota (a nota tem duas casas, então empata muito): ficam primeiro as linhas de maior quilometragem
 * planejada, como na aba Rankings do painel, e `empate` avisa quantas linhas têm a nota da borda.
 *
 * @param {object} dados  conteúdo de landing/linhas.json
 * @param {{ lado?: "piores"|"melhores", soComDadosSuficientes?: boolean, tamanho?: number }} [opcoes]
 */
export function montarRankingQualidade(dados, { lado = "piores", soComDadosSuficientes = true, tamanho = TAMANHO, linhaAtual = null } = {}) {
  const criterios = criteriosDe(dados);
  const comNota = listaDeLinhas(dados).filter((l) => notaDaLinha(l) !== null);
  const elegiveis = soComDadosSuficientes ? comNota.filter((l) => temDadosSuficientes(l, criterios)) : comNota;
  const sinal = lado === "piores" ? 1 : -1;
  const ordenadas = [...elegiveis].sort(
    (a, b) => sinal * (notaDaLinha(a) - notaDaLinha(b)) || kmPlanejada(b) - kmPlanejada(a) || comparaCodigo(a.codigo, b.codigo),
  );
  const mostradas = ordenadas.slice(0, tamanho);
  const item = (l, i) => ({
    posicao: i + 1,
    codigo: l.codigo,
    nome: l.nome ?? null,
    consorcio: l.consorcio ?? null,
    nota: notaDaLinha(l),
    notaTexto: numero(notaDaLinha(l), 2),
    abaixoDoAlerta: notaDaLinha(l) < NOTA_DE_ALERTA,
    atual: l.codigo === linhaAtual,
  });
  const itens = mostradas.map(item);

  // Empate na borda da lista: só avisa se ele deixa linhas de fora.
  let empate = null;
  if (mostradas.length === tamanho && ordenadas.length > tamanho) {
    const borda = notaDaLinha(mostradas[tamanho - 1]);
    if (notaDaLinha(ordenadas[tamanho]) === borda) {
      empate = {
        valor: borda,
        valorTexto: numero(borda, 2),
        quantidade: ordenadas.filter((l) => notaDaLinha(l) === borda).length,
        mostradas: mostradas.filter((l) => notaDaLinha(l) === borda).length,
      };
    }
  }

  const trimestre = comNota.find((l) => l.nota?.trimestre)?.nota.trimestre ?? dados?.periodos?.nota ?? null;
  return {
    lado,
    itens,
    empate,
    trimestre,
    trimestreTexto: trimestre ? trimestreBR(trimestre) : null,
    /** Linhas que entraram no ranking (com nota e, se o filtro estiver ligado, com dados suficientes). */
    total: elegiveis.length,
    /** Linhas com nota que o filtro de dados suficientes deixou de fora. */
    deixadasDeFora: comNota.length - elegiveis.length,
    diasMinimos: criterios.diasMinimos,
    suaLinha: suaLinhaNoRanking(ordenadas, linhaAtual, tamanho, item, (l) => l.codigo, listaDeLinhas(dados).some((l) => l.codigo === linhaAtual)),
  };
}

/** Texto de minutos como na página da linha: "15 min", "30,5 min". */
export const minutos = (v) => (ehNumero(v) ? `${numero(v, Number.isInteger(v) ? 0 : 1)} min` : "—");

/**
 * A diferença entre a espera registrada e a programada, como a página inicial a escreve (`esperaComparada`):
 * razão 1,6 → "+60%". `rotulo` é a frase inteira (para leitor de tela) e `rotuloCurto` cabe na coluna do número. `tipo`: "mais" (esperou mais que o programado), "menos" (os ônibus saíram com mais
 * frequência que o programado) ou "igual". `ruim` segue a regra única de números ruins do site
 * (`numeroRuim`: espera mais de 25% acima do programado).
 */
export function diferencaDeEspera(razao) {
  if (!ehNumero(razao) || razao <= 0) return { texto: "—", tipo: "sem-dado", rotulo: "sem dado", rotuloCurto: "sem dado", ruim: false };
  const dif = Math.round((razao - 1) * 100);
  if (dif === 0) return { texto: "0%", tipo: "igual", rotulo: "igual ao previsto", rotuloCurto: "como previsto", ruim: false };
  const texto = `${dif > 0 ? "+" : "−"}${Math.abs(dif)}%`;
  return dif > 0
    ? { texto, tipo: "mais", rotulo: "demora a mais que o previsto", rotuloCurto: "a mais que o previsto", ruim: numeroRuim(razao - 1, "menor") }
    : { texto, tipo: "menos", rotulo: "demora a menos que o previsto", rotuloCurto: "a menos que o previsto", ruim: false };
}

/** Um sentido da linha com os dois números em minutos, ou null se faltar dado válido. */
function sentidoDeEspera(chave, rotulo, s) {
  if (!s || !ehNumero(s.registrado_min) || !ehNumero(s.planejado_min) || s.planejado_min <= 0) return null;
  return {
    chave,
    rotulo,
    registradoMin: s.registrado_min,
    planejadoMin: s.planejado_min,
    registrado: minutos(s.registrado_min),
    planejado: minutos(s.planejado_min),
    intervalos: ehNumero(s.intervalos) ? s.intervalos : null,
  };
}

/**
 * Desvio médio do programado (0 = igual ao previsto): média, entre os sentidos, de |registrado ÷ programado − 1|.
 * Não se usa a razão média dos sentidos: ida 50% abaixo e volta 50% acima dariam razão 1,0 e a linha pareceria
 * perfeita, quando está irregular nos dois sentidos.
 */
export function desvioDoPrevisto(sentidos) {
  if (!sentidos?.length) return null;
  const soma = sentidos.reduce((t, s) => t + Math.abs(s.registradoMin / s.planejadoMin - 1), 0);
  return soma / sentidos.length;
}

/** Quanto mais perto de 1, mais vermelho: 0 = verde (melhor) e 1 = vermelho (pior), para pintar os números. */
const entre01 = (x) => Math.min(1, Math.max(0, x));

/** Os dois critérios de ordenação do ranking de espera. */
export const ORDENS_ESPERA = {
  /** Da maior para a menor razão (registrado ÷ programado). */
  "mais-espera": { rotulo: "Mais espera", valor: (x) => -x.razao },
  /** Do menor para o maior desvio médio do programado, para cima ou para baixo (ver desvioDoPrevisto). */
  "mais-regulares": { rotulo: "Mais regulares", valor: (x) => x.desvio },
};

/**
 * Ranking de espera: o intervalo entre ônibus registrado pelo GPS no pico da manhã (dias úteis), comparado ao
 * programado. Só entram linhas que o robô considerou com amostra (`intervalo.razao` existe: pelo menos 20
 * intervalos por sentido, linhas programadas com até 30 minutos entre ônibus).
 *
 * @param {object} dados  conteúdo de landing/linhas.json
 * @param {{ ordem?: "mais-espera"|"mais-regulares", tamanho?: number }} [opcoes]
 */
export function montarRankingEspera(dados, { ordem = "mais-espera", tamanho = TAMANHO, linhaAtual = null } = {}) {
  const criterios = criteriosDe(dados);
  const chaveOrdem = ORDENS_ESPERA[ordem] ? ordem : "mais-espera";
  const regra = ORDENS_ESPERA[chaveOrdem];
  const comDado = listaDeLinhas(dados)
    .map((l) => {
      const sentidos = SENTIDOS.map(([chave, rotulo]) => sentidoDeEspera(chave, rotulo, l.intervalo?.[chave])).filter(Boolean);
      return { linha: l, razao: l.intervalo?.razao, sentidos, desvio: desvioDoPrevisto(sentidos) };
    })
    .filter((x) => ehNumero(x.razao) && x.razao > 0 && x.sentidos.length > 0);
  comDado.sort((a, b) => regra.valor(a) - regra.valor(b) || comparaCodigo(a.linha.codigo, b.linha.codigo));
  const item = (x, i) => {
    const regular = chaveOrdem === "mais-regulares";
    const pct = Math.round(x.desvio * 100);
    return {
      posicao: i + 1,
      codigo: x.linha.codigo,
      nome: x.linha.nome ?? null,
      consorcio: x.linha.consorcio ?? null,
      razao: x.razao,
      desvio: x.desvio,
      // Mais regulares: o número é o desvio médio (sempre positivo); mais espera: a diferença oficial (+156%).
      diferenca: regular
        ? { texto: `${pct}%`, tipo: "desvio", rotulo: "de diferença média em relação ao previsto", rotuloCurto: "do previsto", ruim: x.desvio > 0.25 }
        : diferencaDeEspera(x.razao),
      // 0 (verde, melhor) a 1 (vermelho, pior): desvio de 40% ou mais, ou espera 100% acima do previsto, já é o vermelho cheio.
      gradiente: entre01(regular ? x.desvio / 0.4 : (x.razao - 1) / 1),
      sentidos: x.sentidos,
      atual: x.linha.codigo === linhaAtual,
    };
  };
  const itens = comDado.slice(0, tamanho).map(item);
  const todas = listaDeLinhas(dados).length;
  return {
    ordem: chaveOrdem,
    itens,
    total: comDado.length,
    /** Linhas do painel sem dado de espera (amostra mínima não atingida ou linha pouco frequente). */
    semDado: todas - comDado.length,
    suaLinha: suaLinhaNoRanking(comDado, linhaAtual, tamanho, item, (x) => x.linha.codigo, listaDeLinhas(dados).some((l) => l.codigo === linhaAtual)),
    periodo: dados?.periodos?.intervalo ?? null,
    periodoTexto: dados?.periodos?.intervalo ? periodoBR(dados.periodos.intervalo) : null,
    horario: horarioDoPico(criterios.picoManha),
    intervalosMinimos: criterios.intervalosMinimos,
    planejadoMaximoMin: criterios.planejadoMaximoMin,
  };
}

/**
 * Quantos veículos há agora em cada linha, no retrato ao vivo do mapa (`vivo`: { linhas: [códigos],
 * v: [[índice da linha, sentido, ...], ...] }). Devolve um Map código → quantidade; sem retrato, Map vazio.
 */
export function veiculosPorLinha(vivo) {
  const mapa = new Map();
  if (!Array.isArray(vivo?.linhas) || !Array.isArray(vivo?.v)) return mapa;
  for (const ponto of vivo.v) {
    const codigo = vivo.linhas[ponto?.[0]];
    if (codigo === undefined) continue;
    mapa.set(codigo, (mapa.get(codigo) ?? 0) + 1);
  }
  return mapa;
}

/** "1 ônibus agora" / "3 ônibus agora"; vazio quando não há veículo (ou o retrato não chegou). */
export function textoDeVeiculosAgora(quantidade) {
  if (!ehNumero(quantidade) || quantidade <= 0) return "";
  return `${numero(quantidade)} ônibus agora`;
}

/** Linha de apoio do item: "Consórcio · 3 ônibus agora" (sem o que faltar). */
export const apoioDoItem = (consorcio, quantidade) => [consorcio, textoDeVeiculosAgora(quantidade)].filter(Boolean).join(" · ");

/** Texto curto da fonte da nota: trimestre e quem publica (a nota não é alterada pelo painel). */
export function fonteDaQualidade(trimestre) {
  return trimestre
    ? `Nota oficial da Prefeitura (IQT, de 0 a 1), ${trimestreBR(trimestre)}. Fonte: SMTR, sem alteração.`
    : "Nota oficial da Prefeitura (IQT, de 0 a 1). Fonte: SMTR, sem alteração.";
}

// Textos do relatório executivo (linha e cidade), sem dependências, para rodar no build e nos testes
// (site/tests/relatorio.test.mjs). Nada é calculado de novo: só se escolhe e se escreve o que o robô já
// entregou (landing/linhas.json, rankings.json, cidade.json e viagens/linhas.json); o que não tem dado
// simplesmente não aparece. Um texto é uma lista de partes: string comum ou { b } (negrito azul).
import { numero, pct, periodoBR, periodosComPoucoServico, trimestreBR } from "./landing-comum.js";

const posTexto = (p) => (p ? `${p.posicao}º de ${numero(p.total)}` : null);
const plano = (...itens) => itens.flat().filter((x) => x !== "" && x != null);

/** "a, b e c" com cada item sendo uma lista de partes. */
function juntar(itens) {
  const saida = [];
  itens.forEach((it, i) => {
    if (i > 0) saida.push(i === itens.length - 1 ? " e " : ", ");
    saida.push(...it);
  });
  return saida;
}

/** Diferença do tempo entre ônibus frente ao programado: "12% acima do programado". */
function esperaPorExtenso(razao) {
  const dif = Math.round((razao - 1) * 100);
  if (dif === 0) return "igual ao programado";
  return `${Math.abs(dif)}% ${dif > 0 ? "acima" : "abaixo"} do programado`;
}

const SENTIDOS = [
  ["ida", "ida"],
  ["volta", "volta"],
  ["circular", "circular"],
];

/**
 * Sentidos da linha com dado de tempo entre ônibus num pico ("manha", o padrão, ou "tarde"):
 * [{ chave, rotulo, ...medidas }].
 */
export function sentidosDaLinha(linha, quando = "manha") {
  const intervalo = quando === "tarde" ? linha.intervalo_tarde : linha.intervalo;
  return SENTIDOS.filter(([c]) => intervalo?.[c]).map(([c, rotulo]) => ({ chave: c, rotulo, ...intervalo[c] }));
}

/** "4% das vezes na ida e 3% na volta": quanto dos intervalos passou do dobro do programado, por sentido. */
function dobroPorSentido(sentidos) {
  const partes = sentidos.map((s, i) => `${pct(s.pct_acima_do_dobro, 0)}${i === 0 ? " das vezes" : ""} na ${s.rotulo}`);
  return partes.join(partes.length > 2 ? ", " : " e ");
}

/** Põe a primeira letra da primeira parte (se for texto) em maiúscula: "rodou..." -> "Rodou...". */
function capitalizar(partes) {
  const [primeira, ...resto] = partes;
  return typeof primeira === "string" ? [primeira.charAt(0).toUpperCase() + primeira.slice(1), ...resto] : partes;
}

/**
 * Parágrafo do sumário executivo da linha: quem é e o que os números principais dizem, em poucas frases.
 * @param {{linha: object, posicoes: object, frota: object|null}} d
 */
export function sumarioDaLinha({ linha, posicoes, frota }) {
  const { nota, km, ar, intervalo, intervalo_tarde: tarde } = linha;
  const quem = plano(`A linha ${linha.codigo}`, linha.nome ? ` (${linha.nome})` : "");
  const itens = [];
  if (km?.pct != null) itens.push(plano("rodou ", { b: pct(km.pct) }, " do trajeto previsto"));
  if (ar?.pct_com_ar != null) itens.push(plano({ b: pct(ar.pct_com_ar) }, " das viagens foram em ônibus com ar-condicionado funcionando"));
  const razaoManha = typeof intervalo?.razao === "number" ? intervalo.razao : null;
  const razaoTarde = typeof tarde?.razao === "number" ? tarde.razao : null;
  if (razaoManha != null && razaoTarde != null) {
    itens.push(plano("o tempo entre ônibus ficou ", { b: esperaPorExtenso(razaoManha) }, " de manhã e ", { b: esperaPorExtenso(razaoTarde) }, " à tarde"));
  } else if (razaoManha != null) {
    itens.push(plano("o tempo entre ônibus, de manhã, ficou ", { b: esperaPorExtenso(razaoManha) }));
  } else if (razaoTarde != null) {
    itens.push(plano("o tempo entre ônibus, à tarde, ficou ", { b: esperaPorExtenso(razaoTarde) }));
  }
  const pFrota = frota
    ? plano("Em média, ", { b: `${numero(Math.round(frota.veiculosDia))} ônibus` }, " diferentes fizeram viagens na linha por dia.")
    : [];
  const sufixo = pFrota.length ? [" ", ...pFrota] : [];

  if (nota) {
    const comNota = plano(
      quem,
      " tem nota ",
      { b: numero(nota.nota, 2) },
      " da Prefeitura",
      posicoes.nota ? [", ", { b: `${posicoes.nota.posicao}º lugar` }, ` entre ${numero(posicoes.nota.total)} linhas com nota`] : [],
      ".",
    );
    return plano(comNota, itens.length ? [" ", ...capitalizar([...juntar(itens)]), "."] : [], sufixo);
  }
  if (itens.length) return plano(quem, " ", juntar(itens), ".", sufixo);
  if (frota) return plano(quem, " ainda não tem indicadores publicados. ", pFrota);
  return ["Esta linha ainda não tem indicadores publicados nos dados abertos."];
}

/**
 * Pontos da lista numerada do sumário: um por indicador com dado, cada um com a abertura em negrito e o
 * resto do texto. Só números que a página da linha também mostra.
 * @returns {{ lead: string, partes: (string|{b:string})[] }[]}
 */
export function achadosDaLinha({ linha, posicoes, frota }) {
  const lista = [];
  const manha = typeof linha.intervalo?.razao === "number";
  const tarde = typeof linha.intervalo_tarde?.razao === "number";
  if (manha || tarde) {
    // Um item só: a manhã (com a posição no ranking, que só existe para ela) e, em seguida, a tarde.
    const sentidosManha = sentidosDaLinha(linha);
    const sentidosTarde = sentidosDaLinha(linha, "tarde");
    const partes = [];
    if (manha) {
      partes.push(
        `De manhã, nos dias úteis, o tempo entre um ônibus e o seguinte ficou ${esperaPorExtenso(linha.intervalo.razao)}`,
        posicoes.intervalo ? ` (${posTexto(posicoes.intervalo)} linhas)` : "",
        ".",
        sentidosManha.length ? ` Demorou mais que o dobro do programado em ${dobroPorSentido(sentidosManha)}.` : "",
      );
    }
    if (tarde && manha) {
      partes.push(
        ` À tarde, ficou ${esperaPorExtenso(linha.intervalo_tarde.razao)}`,
        sentidosTarde.length ? ` e demorou mais que o dobro em ${dobroPorSentido(sentidosTarde)}` : "",
        ".",
      );
    } else if (tarde) {
      partes.push(
        `À tarde, nos dias úteis, o tempo entre um ônibus e o seguinte ficou ${esperaPorExtenso(linha.intervalo_tarde.razao)}.`,
        sentidosTarde.length ? ` Demorou mais que o dobro do programado em ${dobroPorSentido(sentidosTarde)}.` : "",
      );
    }
    lista.push({ lead: "Tempo entre ônibus.", partes: plano(partes) });
  }
  if (linha.km) {
    // Mesma frase da página da linha ("Em 1 de cada 14 períodos do dia (32 de 448), a linha rodou menos de 60% do previsto…").
    const pouco = periodosComPoucoServico(linha.km.faixas_abaixo_60, linha.km.faixas);
    lista.push({
      lead: "Trajeto rodado.",
      partes: plano(
        `Foram previstos ${numero(linha.km.km_planejada, 0)} km e rodados ${numero(linha.km.km_rodada_limitada, 0)} km, ${pct(linha.km.pct)} do previsto`,
        posicoes.km ? ` (${posTexto(posicoes.km)} linhas)` : "",
        pouco ? `. ${pouco.texto}` : ".",
      ),
    });
  }
  if (linha.ar?.viagens) {
    const a = linha.ar;
    lista.push({
      lead: "Ar-condicionado.",
      partes: plano(
        `${pct(a.pct_com_ar)} das viagens em ônibus com ar funcionando`,
        posicoes.ar ? ` (${posTexto(posicoes.ar)} linhas)` : "",
        `; ${pct(a.ar_com_problema / a.viagens)} com ar quebrado ou multado e ${pct(a.sem_ar / a.viagens)} sem ar.`,
      ),
    });
  }
  if (linha.nota) {
    lista.push({
      lead: "Nota da Prefeitura.",
      partes: plano(`Nota ${numero(linha.nota.nota, 2)} de 1 no ${trimestreBR(linha.nota.trimestre)}`, posicoes.nota ? `, ${posicoes.nota.posicao}º lugar entre ${numero(posicoes.nota.total)} linhas com nota` : "", "."),
    });
  }
  if (frota) {
    lista.push({
      lead: "Ônibus por dia.",
      partes: plano(
        `Em média, ${numero(Math.round(frota.veiculosDia))} ônibus diferentes fizeram viagens na linha por dia, com cerca de ${numero(Math.round(frota.viagensDia))} viagens diárias. Não é a frota cadastrada, que a Prefeitura não publica por linha.`,
      ),
    });
  }
  return lista;
}

/** Texto curto da faixa "Situação": o que os rankings dizem da linha (10 melhores e 10 piores). */
export function situacaoDaLinha({ positivos, atencao }) {
  const p = positivos.length;
  const a = atencao.length;
  const pTxt = `${p} ${p === 1 ? "destaque positivo" : "destaques positivos"}`;
  const aTxt = `${a} ${a === 1 ? "ponto de atenção" : "pontos de atenção"}`;
  if (p && a) return `${pTxt} e ${aTxt}`;
  if (p) return pTxt;
  if (a) return aTxt;
  return "Sem destaques nos rankings";
}

/** Fontes e períodos da linha: [indicador, período, fonte], só do que tem dado. */
export function fontesDaLinha({ linha, periodos, frota }) {
  const linhas = [];
  if (linha.nota) linhas.push(["Nota da Prefeitura", trimestreBR(linha.nota.trimestre), "Relatórios do IQT, SMTR"]);
  if (linha.km) linhas.push(["Trajeto rodado", periodoBR(periodos.km), "SMTR, subsídio por faixa horária"]);
  if (linha.intervalo || linha.intervalo_tarde) linhas.push(["Tempo entre ônibus", periodoBR(periodos.intervalo), "SMTR, partidas registradas por GPS"]);
  if (linha.ar) linhas.push(["Ar-condicionado", periodoBR(periodos.ar), "SMTR, viagens por tipo"]);
  if (frota) linhas.push(["Ônibus por dia", periodoBR(frota.periodo), "SMTR, viagens remuneradas"]);
  return linhas;
}

// ------------------------------------------------------------------ cidade

/** Parágrafo do sumário executivo da cidade. */
export function sumarioDaCidade(c) {
  const itens = [];
  if (c.km_pct != null) itens.push(plano("os ônibus rodaram ", { b: pct(c.km_pct) }, " do trajeto previsto"));
  if (c.ar_pct_com_ar != null) itens.push(plano({ b: pct(c.ar_pct_com_ar) }, " das viagens foram em ônibus com ar-condicionado funcionando"));
  const pico = c.intervalo_pico?.pct_acima_do_dobro;
  if (pico != null) itens.push(plano("no pico da manhã, ", { b: pct(pico) }, " dos intervalos passaram do dobro do programado"));
  const nota =
    c.nota_media_ponderada_km != null
      ? plano(" A nota média da Prefeitura é ", { b: numero(c.nota_media_ponderada_km, 2) }, " de 1, com mais peso para as linhas que mais rodam.")
      : [];
  if (!itens.length && !nota.length) return ["Os indicadores da cidade ainda não foram publicados."];
  return plano(itens.length ? capitalizar(plano(juntar(itens), ".")) : [], nota);
}

/**
 * Pontos da lista numerada da cidade, com os números de cada tema e o período de cada um.
 * @param {{ compacto: (v:number)=>string, inteiro: (v:number)=>string }} f  formatadores (ficam em lib/paineis.ts)
 */
export function achadosDaCidade(c, f) {
  const p = c.periodos;
  const lista = [];
  const faixas = c.km_faixas;
  if (faixas?.pct_abaixo_60 != null) {
    lista.push({
      lead: "Trajeto rodado.",
      partes: plano(`${pct(faixas.pct_abaixo_60)} das horas de serviço tiveram menos de 60% do previsto (${f.inteiro(faixas.abaixo_60)} de ${f.inteiro(faixas.faixas)} períodos do dia, ${periodoBR(p.km)}).`),
    });
  }
  const ar = c.ar_viagens;
  if (ar && ar.viagens > 0) {
    lista.push({
      lead: "Ar-condicionado.",
      partes: plano(`${pct(ar.ar_com_problema / ar.viagens)} das viagens foram em ônibus com ar quebrado ou multado (${f.inteiro(ar.ar_com_problema)} de ${f.inteiro(ar.viagens)} viagens, ${periodoBR(p.ar)}).`),
    });
  }
  if (c.intervalo_pico) {
    lista.push({
      lead: "Tempo entre ônibus.",
      partes: plano(`No pico da manhã dos dias úteis, ${f.inteiro(c.intervalo_pico.acima_do_dobro)} de ${f.inteiro(c.intervalo_pico.intervalos)} intervalos passaram do dobro do programado (${periodoBR(p.intervalo)}).`),
    });
  }
  const emb = c.embarques_por_dia_onibus;
  if (emb?.dia_util != null) {
    const sab = emb.sabado != null ? `, ${f.compacto(emb.sabado)} num sábado` : "";
    const dom = emb.domingo != null ? ` e ${f.compacto(emb.domingo)} num domingo` : "";
    lista.push({
      lead: "Embarques.",
      partes: plano(`Cerca de ${f.compacto(emb.dia_util)} num dia útil${sab}${dom} (${periodoBR(p.movimento)}).`),
    });
  }
  if (c.nota_media_ponderada_km != null) {
    lista.push({
      lead: "Nota da Prefeitura.",
      partes: plano(`Nota média ${numero(c.nota_media_ponderada_km, 2)} de 1 (${trimestreBR(p.nota)}); linhas que rodam mais pesam mais.`),
    });
  }
  return lista;
}

/** Fontes e períodos da cidade: [indicador, período, fonte]. */
export function fontesDaCidade(c) {
  const p = c.periodos;
  const linhas = [];
  if (c.nota_media_ponderada_km != null) linhas.push(["Nota da Prefeitura", trimestreBR(p.nota), "Relatórios do IQT, SMTR"]);
  if (c.km_pct != null) linhas.push(["Trajeto rodado", periodoBR(p.km), "SMTR, subsídio por faixa horária"]);
  if (c.intervalo_pico) linhas.push(["Tempo entre ônibus", periodoBR(p.intervalo), "SMTR, partidas registradas por GPS"]);
  if (c.ar_pct_com_ar != null) linhas.push(["Ar-condicionado", periodoBR(p.ar), "SMTR, viagens por tipo"]);
  if (c.embarques_por_dia_onibus) linhas.push(["Embarques em ônibus", periodoBR(p.movimento), "Bilhetagem (Jaé), só totais"]);
  return linhas;
}


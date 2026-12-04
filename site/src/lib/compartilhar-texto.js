// Textos e números do compartilhamento e do relatório executivo de uma linha (e da cidade), sem
// dependências, para rodar no build, no navegador e nos testes (site/tests/acoes.test.mjs).
// Nada é calculado de novo: só se escolhe, ordena e escreve o que o robô já entregou
// (landing/linhas.json, rankings.json, cidade.json e viagens/linhas.json). Linha ou número sem dado
// simplesmente não aparece.
import { esperaComparada, numero, pct } from "./landing-comum.js";

const posicaoTexto = (p) => (p ? `${p.posicao}º de ${numero(p.total)}` : null);

/**
 * Os números da linha que vão no cartão e no texto: cada item tem rótulo curto, valor grande e um
 * detalhe (onde a linha está no ranking geral, quando há).
 * @param {object} d  { nota, posNota, ar, posAr, km, posKm, intervalo, posIntervalo, intervaloTarde, frota }
 *   `intervalo` é o pico da manhã (o único com posição no ranking) e `intervaloTarde`, o da tarde.
 */
export function metricasDaLinha(d) {
  const lista = [];
  if (d.nota) {
    lista.push({
      chave: "nota",
      rotulo: "Nota da Prefeitura",
      valor: numero(d.nota.nota, 2),
      unidade: "de 1",
      posicao: posicaoTexto(d.posNota),
    });
  }
  if (d.ar?.pct_com_ar != null) {
    lista.push({
      chave: "ar",
      rotulo: "Ar-condicionado",
      valor: pct(d.ar.pct_com_ar),
      unidade: "das viagens",
      posicao: posicaoTexto(d.posAr),
    });
  }
  if (d.km?.pct != null) {
    lista.push({
      chave: "km",
      rotulo: "Rodou o que devia",
      valor: pct(d.km.pct),
      unidade: "do trajeto previsto",
      posicao: posicaoTexto(d.posKm),
    });
  }
  if (typeof d.intervalo?.razao === "number") {
    lista.push({
      chave: "espera",
      rotulo: "Tempo entre ônibus, de manhã",
      valor: esperaComparada(d.intervalo.razao),
      unidade: "frente ao programado",
      posicao: posicaoTexto(d.posIntervalo),
    });
  }
  if (typeof d.intervaloTarde?.razao === "number") {
    lista.push({
      chave: "espera_tarde",
      rotulo: "Tempo entre ônibus, à tarde",
      valor: esperaComparada(d.intervaloTarde.razao),
      unidade: "frente ao programado",
      posicao: null, // o ranking é só da manhã
    });
  }
  if (d.frota) {
    lista.push({
      chave: "frota",
      rotulo: "Ônibus na linha",
      valor: numero(Math.round(d.frota.veiculosDia)),
      unidade: "por dia, em média",
      posicao: null,
    });
  }
  return lista;
}

/**
 * Deixa o texto seguro para a mensagem do WhatsApp e para copiar: só letras do português, números e a
 * pontuação comum. Tira emoji, marcadores (•), travessões e o sinal de menos tipográfico (−), espaços
 * "especiais" (como o espaço sem quebra) e caracteres invisíveis, que em alguns aparelhos (WhatsApp
 * Desktop, certos Androids e iPhones) chegam como um quadrado ou um "?" estranho no meio do texto.
 * Letras acentuadas e "º" ficam: a URL leva tudo em UTF-8 (encodeURIComponent).
 */
export function textoSeguro(texto) {
  return String(texto ?? "")
    .normalize("NFC")
    .replace(/[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g, " ")
    .replace(/[\u200B-\u200D\u2060\uFEFF\uFE0E\uFE0F]/g, "")
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/[\u2018\u2019\u201A]/g, "'")
    .replace(/[\u201C\u201D\u201E]/g, '"')
    .replace(/[\u2022\u00B7\u25AA\u25CF\u25A0]/g, "-")
    .replace(/\p{Extended_Pictographic}/gu, "")
    .replace(/[^\n\x20-\x7E\u00A1-\u00FF]/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/ {2,}/g, " ")
    .trim();
}

/** "Espera entre ônibus de manhã: 27% menor que a programada" (ou "à tarde"; "igual à programada" sem diferença). */
function fraseDaEspera(razao, quando) {
  const dif = Math.round((razao - 1) * 100);
  const abertura = `Espera entre ônibus ${quando === "tarde" ? "à tarde" : "de manhã"}`;
  if (dif === 0) return `${abertura}: igual à programada`;
  return `${abertura}: ${Math.abs(dif)}% ${dif > 0 ? "maior" : "menor"} que a programada`;
}

/** Texto pronto para o WhatsApp (e para copiar): curto, direto, com o link da linha no fim. */
export function textoWhatsAppDaLinha(d) {
  const nome = d.nome ? ` (${d.nome})` : "";
  const m = Object.fromEntries(metricasDaLinha(d).map((x) => [x.chave, x]));
  const com = (x, texto) => (x?.posicao ? `${texto} (${x.posicao})` : texto);
  const linhas = [];
  if (m.nota) linhas.push(`- ${com(m.nota, `Nota da Prefeitura: ${m.nota.valor} de 1`)}`);
  if (m.ar) linhas.push(`- ${com(m.ar, `Ar-condicionado em ${m.ar.valor} das viagens`)}`);
  if (m.km) linhas.push(`- ${com(m.km, `Rodou ${m.km.valor} do trajeto previsto`)}`);
  if (m.espera) linhas.push(`- ${com(m.espera, fraseDaEspera(d.intervalo.razao, "manha"))}`);
  if (m.espera_tarde) linhas.push(`- ${fraseDaEspera(d.intervaloTarde.razao, "tarde")}`);
  if (m.frota) linhas.push(`- ${m.frota.valor} ônibus rodam nela por dia`);
  const corpo = linhas.length ? `\n\n${linhas.join("\n")}` : "";
  return textoSeguro(`Como está a linha ${d.codigo}${nome}?${corpo}\n\nVeja a sua linha também: ${d.url}`);
}

/** Texto para o WhatsApp do resumo da cidade. */
export function textoWhatsAppDaCidade(c) {
  const linhas = [];
  if (c.km_pct != null) linhas.push(`- Os ônibus rodaram ${pct(c.km_pct)} do trajeto previsto`);
  if (c.ar_pct_com_ar != null) linhas.push(`- ${pct(c.ar_pct_com_ar)} das viagens com ar-condicionado funcionando`);
  if (c.intervalo_pico?.pct_acima_do_dobro != null)
    linhas.push(`- Em ${pct(c.intervalo_pico.pct_acima_do_dobro)} das vezes, o ônibus demorou mais que o dobro do programado`);
  if (c.nota_media_ponderada_km != null) linhas.push(`- Nota média da Prefeitura: ${numero(c.nota_media_ponderada_km, 2)} de 1`);
  const corpo = linhas.length ? `\n\n${linhas.join("\n")}` : "";
  return textoSeguro(`Como andam os ônibus do Rio?${corpo}\n\nBusque a sua linha: ${c.url}`);
}

/** Os números da cidade no cartão. */
export function metricasDaCidade(c) {
  const lista = [];
  if (c.nota_media_ponderada_km != null) {
    lista.push({ chave: "nota", rotulo: "Nota média da Prefeitura", valor: numero(c.nota_media_ponderada_km, 2), unidade: "de 1", posicao: null });
  }
  if (c.ar_pct_com_ar != null) {
    lista.push({ chave: "ar", rotulo: "Ar-condicionado", valor: pct(c.ar_pct_com_ar), unidade: "das viagens", posicao: null });
  }
  if (c.km_pct != null) {
    lista.push({ chave: "km", rotulo: "Rodou o que devia", valor: pct(c.km_pct), unidade: "do trajeto previsto", posicao: null });
  }
  if (c.intervalo_pico?.pct_acima_do_dobro != null) {
    lista.push({
      chave: "espera",
      rotulo: "Demora acima do dobro",
      valor: pct(c.intervalo_pico.pct_acima_do_dobro),
      unidade: "das vezes, no pico da manhã",
      posicao: null,
    });
  }
  if (c.total_de_linhas) {
    lista.push({ chave: "linhas", rotulo: "Linhas acompanhadas", valor: numero(c.total_de_linhas), unidade: "no painel", posicao: null });
  }
  return lista;
}

/**
 * Destaques e pontos de atenção da linha para o relatório. Só o que os números sustentam: estar entre
 * as 10 melhores ou 10 piores de um ranking (as mesmas listas da página inicial) e a nota abaixo de
 * 0,80 (limite que a Prefeitura usa para a exclusividade no novo modelo de ônibus).
 * @param {object} d  { nota, posNota, posAr, posKm, posIntervalo, tamanho } — `tamanho` é o corte das listas (10)
 */
export function destaquesDaLinha(d, tamanho = 10) {
  const positivos = [];
  const atencao = [];
  const testar = (p, ok, ruim) => {
    if (!p) return;
    if (p.posicao <= tamanho) positivos.push(`${ok} (${p.posicao}º de ${numero(p.total)} linhas)`);
    else if (p.posicao > p.total - tamanho) atencao.push(`${ruim} (${p.posicao}º de ${numero(p.total)} linhas)`);
  };
  testar(d.posKm, "Entre as 10 linhas que mais rodam o que deviam", "Entre as 10 linhas que menos rodam o que deviam");
  testar(d.posAr, "Entre as 10 linhas com mais viagens com ar-condicionado funcionando", "Entre as 10 linhas com menos viagens com ar-condicionado funcionando");
  testar(d.posIntervalo, "Entre as 10 linhas em que o ônibus passa mais perto do tempo programado", "Entre as 10 linhas em que o ônibus mais demora em relação ao programado");
  if (d.nota && d.nota.nota < 0.8) {
    atencao.push(`Nota da Prefeitura abaixo de 0,80 (${numero(d.nota.nota, 2)}): a linha pode perder a exclusividade na troca para o novo modelo de ônibus`);
  } else if (d.posNota && d.posNota.posicao <= tamanho) {
    positivos.push(`Entre as 10 maiores notas da Prefeitura (${d.posNota.posicao}º de ${numero(d.posNota.total)} linhas)`);
  }
  return { positivos, atencao };
}

/** Link do WhatsApp com o texto pronto (texto limpo e em UTF-8, com escape de URL). */
export function urlWhatsApp(texto) {
  return `https://wa.me/?text=${encodeURIComponent(textoSeguro(texto))}`;
}

/** Endereço sem "https://" e sem a barra final: "painel-transportes-rio.pages.dev/linha/249". */
export function urlCurta(url) {
  return String(url).replace(/^https?:\/\//, "").replace(/\/+$/, "");
}

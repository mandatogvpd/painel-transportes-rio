// Testes das regras da landing (src/lib/landing-comum.js), com dados fictícios.
// Rodar: npm --prefix site run testar
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  esperaComparada,
  esperaPorExtenso,
  horaRio,
  horarioDoPico,
  minutosRio,
  partidasPlanejadasAgora,
  periodoBR,
  periodosComPoucoServico,
  posicaoNoRanking,
  recortarRanking,
  tipoDeDiaRio,
  valorDoRanking,
} from "../src/lib/landing-comum.js";

/** Ranking fictício: n linhas com os valores dados (da melhor para a pior), posição com empate. */
function ranking(valores) {
  let anterior = null;
  let posicao = 0;
  return valores.map((v, i) => {
    if (v !== anterior) {
      posicao = i + 1;
      anterior = v;
    }
    return [posicao, `L${String(i + 1).padStart(3, "0")}`, `Linha ${i + 1}`, "Consórcio A", v];
  });
}

test("com até 10 linhas, o ranking vai numa lista só", () => {
  const r = recortarRanking(ranking([0.9, 0.8, 0.7]), 10);
  assert.equal(r.unica, true);
  assert.equal(r.melhores.length, 3);
  assert.deepEqual(r.piores, []);
});

test("melhores e piores não repetem linha e os piores vêm do pior para o melhor", () => {
  const valores = Array.from({ length: 25 }, (_, i) => 1 - i * 0.01);
  const r = recortarRanking(ranking(valores), 10);
  assert.equal(r.melhores.length, 10);
  assert.equal(r.piores.length, 10);
  assert.equal(r.melhores[0][1], "L001");
  assert.equal(r.piores[0][1], "L025");
  const codigos = new Set([...r.melhores, ...r.piores].map((l) => l[1]));
  assert.equal(codigos.size, 20);
  assert.equal(r.empateMelhores, null);
  assert.equal(r.empatePiores, null);
});

test("com 15 linhas, os piores são só as 5 que sobram", () => {
  const valores = Array.from({ length: 15 }, (_, i) => 1 - i * 0.01);
  const r = recortarRanking(ranking(valores), 10);
  assert.equal(r.piores.length, 5);
  assert.equal(r.piores.at(-1)[1], "L011");
});

test("empate na borda que esconde linhas gera aviso; sem linhas escondidas, não", () => {
  // 9 valores diferentes e depois 5 linhas empatadas em 0,5: a 10ª e a 11ª empatam.
  const valores = [0.99, 0.98, 0.97, 0.96, 0.95, 0.94, 0.93, 0.92, 0.91, 0.5, 0.5, 0.5, 0.5, 0.5];
  const extras = Array.from({ length: 12 }, (_, i) => 0.4 - i * 0.01);
  const r = recortarRanking(ranking([...valores, ...extras]), 10);
  assert.deepEqual(r.empateMelhores, { valor: 0.5, quantidade: 5 });
  assert.equal(r.melhores[9][0], 10); // a posição é a mesma para todas as empatadas
  assert.equal(r.empatePiores, null);

  const semOcultas = recortarRanking(ranking([0.9, 0.8, 0.8, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.2, 0.1]), 10);
  assert.equal(semOcultas.empateMelhores, null); // as 12 aparecem nas duas listas
});

test("posição da linha no ranking", () => {
  const ordem = ranking([0.9, 0.8, 0.8, 0.7]);
  assert.deepEqual(posicaoNoRanking(ordem, "L003"), { posicao: 2, total: 4, valor: 0.8 });
  assert.equal(posicaoNoRanking(ordem, "XYZ"), null);
});

test("valores do ranking: porcentagem ou vezes o programado", () => {
  assert.equal(valorDoRanking("cumprimento", 0.912), "91,2%");
  assert.equal(valorDoRanking("ar", 1), "100,0%");
  assert.equal(valorDoRanking("intervalo", 1.25), "+25%");
  assert.equal(valorDoRanking("intervalo", 0.5), "−50%");
  assert.equal(valorDoRanking("intervalo", 1.004), "0%");
  assert.equal(valorDoRanking("intervalo", null), "—");
});

test("tempo entre ônibus por extenso: o sinal dito em palavras, na mesma conta do número", () => {
  // −52%: intervalo registrado menor que o programado = ônibus mais frequentes.
  assert.equal(esperaComparada(0.48), "−52%");
  assert.equal(esperaPorExtenso(0.48), "52% menos tempo entre um ônibus e outro que o programado (ônibus passando mais seguido)");
  assert.equal(esperaComparada(1.6), "+60%");
  assert.equal(esperaPorExtenso(1.6), "60% mais tempo entre um ônibus e outro que o programado (ônibus demorando mais)");
  assert.equal(esperaPorExtenso(1.004), "o mesmo tempo entre um ônibus e outro que o programado");
  assert.equal(esperaPorExtenso(null), "sem dado");
});

test("períodos do dia com pouco serviço: a frase simples e os números de verdade", () => {
  const EFEITO = "nessas horas, passaram bem menos ônibus";
  // Linha 232 (dados reais do período): 32 de 448 = 1 de cada 14, conta exata, sem "cerca de".
  const l232 = periodosComPoucoServico(32, 448);
  assert.equal(l232.destaque, "1 de cada 14 períodos do dia");
  assert.equal(
    l232.texto,
    `Em 1 de cada 14 períodos do dia (32 de 448), a linha rodou menos de 60% do previsto: ${EFEITO}.`,
  );
  // O texto completo é sempre "Em " + destaque + resto (a tela põe o destaque em negrito).
  assert.equal(l232.texto, `Em ${l232.destaque}${l232.resto}`);
  // Conta que não fecha: "cerca de".
  assert.equal(
    periodosComPoucoServico(48, 596).texto,
    `Em cerca de 1 de cada 12 períodos do dia (48 de 596), a linha rodou menos de 60% do previsto: ${EFEITO}.`,
  );
  // Fração grande: 1 de cada 3 (a metade para baixo entra em "cerca de metade").
  assert.equal(periodosComPoucoServico(10, 30).destaque, "1 de cada 3 períodos do dia");
  assert.equal(periodosComPoucoServico(5, 10).destaque, "cerca de metade dos períodos do dia");
  assert.equal(periodosComPoucoServico(9, 20).destaque, "cerca de metade dos períodos do dia");
  // Fração minúscula: "1 de cada 149" não ajuda; diz os números.
  const pouquinho = periodosComPoucoServico(3, 448);
  assert.equal(pouquinho.destaque, "apenas 3 dos 448 períodos do dia");
  assert.equal(pouquinho.texto, `Em apenas 3 dos 448 períodos do dia, a linha rodou menos de 60% do previsto: ${EFEITO}.`);
  // Nenhum período: sem o "nessas horas", que não teria de quê falar.
  assert.equal(
    periodosComPoucoServico(0, 448).texto,
    "Em nenhum dos 448 períodos do dia, a linha rodou menos de 60% do previsto.",
  );
  // Mais da metade e quase tudo.
  assert.equal(periodosComPoucoServico(60, 100).destaque, "mais da metade dos períodos do dia");
  assert.equal(periodosComPoucoServico(95, 100).destaque, "quase todos os períodos do dia");
  assert.equal(periodosComPoucoServico(100, 100).destaque, "quase todos os períodos do dia");
  // Número com separador de milhar, como no resto do site.
  assert.match(periodosComPoucoServico(1500, 16200).texto, /\(1\.500 de 16\.200\)/);
  // Dado que não faz sentido: a tela não escreve nada em vez de escrever errado.
  for (const [a, b] of [[null, 448], [32, null], [32, 0], [-1, 448], [500, 448], ["32", 448], [NaN, 448], [undefined, undefined]]) {
    assert.equal(periodosComPoucoServico(a, b), null, `${a}/${b}`);
  }
});

test("horário de um pico: a hora final do robô é exclusiva", () => {
  assert.equal(horarioDoPico([6, 9]), "6h às 8h59");
  // A tarde é o bloco de 3 horas da Prefeitura que começa às 15h.
  assert.equal(horarioDoPico([15, 18]), "15h às 17h59");
  // Dados antigos (sem o pico da tarde) ou fora de ordem: vazio, e a tela só mostra a manhã.
  for (const ruim of [undefined, null, [], [15], [15, 21, 22], ["15", "21"], [15.5, 21], [21, 15], [15, 15], "15h"]) {
    assert.equal(horarioDoPico(ruim), "", JSON.stringify(ruim));
  }
});

test("horário e tipo de dia no fuso do Rio", () => {
  // 10/01/2026 (sábado) 12:00 UTC = 09:00 no Rio.
  const sabado = Date.parse("2026-01-10T12:00:30Z");
  assert.equal(minutosRio(sabado), 9 * 60);
  assert.equal(horaRio("2026-01-10T12:00:30Z"), "09:00");
  assert.equal(tipoDeDiaRio(sabado), "sabado");
  // Domingo 01:00 UTC ainda é sábado 22:00 no Rio.
  assert.equal(tipoDeDiaRio(Date.parse("2026-01-11T01:00:00Z")), "sabado");
  assert.equal(tipoDeDiaRio(Date.parse("2026-01-11T15:00:00Z")), "domingo");
  assert.equal(tipoDeDiaRio(Date.parse("2026-01-12T15:00:00Z")), "dia_util");
  assert.equal(horaRio("não é data"), "—");
});

test("partidas programadas da faixa de agora, por sentido", () => {
  const planejado = {
    dia_util: {
      ida: [
        ["06:00", "06:59", 8],
        ["07:00", "07:59", 10],
      ],
      volta: [["06:00", "06:59", 6]],
    },
    domingo: { ida: [["23:00", "00:59", 2]] },
  };
  assert.deepEqual(partidasPlanejadasAgora(planejado, "dia_util", 6 * 60 + 30), {
    ida: { inicio: "06:00", fim: "06:59", partidas: 8 },
    volta: { inicio: "06:00", fim: "06:59", partidas: 6 },
  });
  assert.deepEqual(partidasPlanejadasAgora(planejado, "dia_util", 7 * 60 + 5), {
    ida: { inicio: "07:00", fim: "07:59", partidas: 10 },
  });
  assert.equal(partidasPlanejadasAgora(planejado, "dia_util", 12 * 60), null);
  assert.equal(partidasPlanejadasAgora(planejado, "sabado", 6 * 60), null);
  assert.equal(partidasPlanejadasAgora(null, "dia_util", 6 * 60), null);
  // Faixa que vira a meia-noite.
  assert.equal(partidasPlanejadasAgora(planejado, "domingo", 30).ida.partidas, 2);
});

test("período por extenso", () => {
  assert.equal(periodoBR({ inicio: "2026-10-27", fim: "2026-11-23" }), "de 27/10 a 23/11/2026");
  assert.equal(periodoBR({ inicio: "2025-12-20", fim: "2026-01-16" }), "de 20/12/2025 a 16/01/2026");
  assert.equal(periodoBR(null), "sem dado no período");
});

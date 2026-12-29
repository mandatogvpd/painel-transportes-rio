// Cumprimento nos horários de pico (6h–9h e 15h–18h, dias úteis): km rodado ÷ km planejado.
// Mesma conta da Nota Técnica: soma primeiro, divide depois, sem limitar cada faixa ao previsto.
// Os números vêm de subsidio/pico.json (robô, `paineis.pico`): um registro por mês e consórcio.

const MEDIDAS = ['km_planejada', 'km_apurada', 'km_planejada_manha', 'km_apurada_manha', 'km_planejada_tarde', 'km_apurada_tarde'];
const razao = (a, b) => (b > 0 ? a / b : null);

/** Soma os registros e devolve as razões: manhã, tarde, fora do pico e dia inteiro, e a parte do plano que cai nos picos. */
export function cumprimento(registros) {
  const s = Object.fromEntries(MEDIDAS.map(m => [m, registros.reduce((t, r) => t + (r[m] ?? 0), 0)]));
  const planejadoPico = s.km_planejada_manha + s.km_planejada_tarde;
  return {
    manha: razao(s.km_apurada_manha, s.km_planejada_manha),
    tarde: razao(s.km_apurada_tarde, s.km_planejada_tarde),
    fora: razao(s.km_apurada - s.km_apurada_manha - s.km_apurada_tarde, s.km_planejada - planejadoPico),
    dia: razao(s.km_apurada, s.km_planejada),
    partePico: razao(planejadoPico, s.km_planejada)
  };
}

/** Meses completos do ano mais recente que tenha ao menos um (em janeiro, continua o ano anterior até o mês fechar). */
export function mesesDoAno(meses) {
  const ano = meses.length ? meses[meses.length - 1].slice(0, 4) : '';
  return meses.filter(m => m.startsWith(ano));
}

/** Em quais meses e consórcios um dos picos chegou a 100%. */
export function chegaramACem(registros) {
  return registros
    .map(r => ({ mes: r.mes, consorcio: r.consorcio, ...cumprimento([r]) }))
    .filter(r => (r.manha ?? 0) >= 1 || (r.tarde ?? 0) >= 1);
}

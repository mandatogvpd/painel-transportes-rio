// Tempo entre um ônibus e outro, no cartão da linha: o pico da manhã e o pico da tarde, com a troca
// "Manhã | Tarde" no mesmo seletor em pílulas do movimento por horário (Segmentos). Só a página da linha
// tem a troca: o ranking da página inicial usa a manhã. Os números chegam prontos do robô (landing.py);
// aqui só se escolhe qual mostrar. A tarde é o bloco de 3 horas da Prefeitura das 15h às 17h59, calculado
// como a manhã (docs/METODOLOGIA-LANDING.md). Sem o horário da tarde (dados antigos), mostra só a manhã,
// sem a troca.
import { useState } from 'react';
import { LayoutGroup } from 'motion/react';
import Segmentos from './Segmentos';
import { numero, pct, periodoBR } from '../../lib/landing-comum.js';

const SENTIDOS = [
  ['ida', 'Ida'],
  ['volta', 'Volta'],
  ['circular', 'Circular']
];
const OPCOES = [
  { valor: 'manha', rotulo: 'Manhã' },
  { valor: 'tarde', rotulo: 'Tarde' }
];
const minutos = v => `${numero(v, Number.isInteger(v) ? 0 : 1)} min`;

/**
 * linha: código da linha. manha e tarde: o intervalo de cada período (ou nulo, sem a amostra mínima).
 * horarios: { manha: "6h às 8h59", tarde: "15h às 17h59" }. posicao: lugar da linha no ranking da
 * manhã (a tarde não tem ranking). minimo e maximoPlanejado: as regras de amostra, para a mensagem.
 */
export default function IntervaloLinha({ linha, manha, tarde, horarios, periodo, posicao, minimo, maximoPlanejado }) {
  const comTroca = Boolean(horarios.tarde);
  const [quando, setQuando] = useState(manha || !tarde || !comTroca ? 'manha' : 'tarde');
  // O painel só anima depois da primeira troca: ao abrir a página, ele já está lá (sem piscar).
  const [trocou, setTrocou] = useState(false);
  const atual = quando === 'manha' ? manha : tarde;
  const escolher = valor => {
    setQuando(valor);
    setTrocou(true);
  };
  return (
    <div className="intervalo-linha">
      <div className="intervalo-linha__topo">
        {comTroca && (
          <LayoutGroup id={`intervalo-${linha}`}>
            <Segmentos nome={`intervalo-${linha}`} rotulo="Horário de pico" opcoes={OPCOES} valor={quando} aoMudar={escolher} />
          </LayoutGroup>
        )}
        {quando === 'manha' && posicao && (
          <a className="posicao" data-posicao="intervalo" href="#ranking-intervalo">
            <span className="visualmente-oculto">Posição no ranking geral: </span>
            <b>{posicao.posicao}º</b> de {numero(posicao.total)}
          </a>
        )}
      </div>
      <div key={quando} className={trocou ? 'intervalo-linha__painel intervalo-linha__painel--entra' : 'intervalo-linha__painel'}>
        {atual ? (
          <>
            <ul className="intervalos">
              {SENTIDOS.filter(([chave]) => atual[chave]).map(([chave, rotulo]) => {
                const s = atual[chave];
                return (
                  <li key={chave}>
                    <span className="intervalos__sentido">{rotulo}</span>
                    <span>
                      um ônibus a cada <strong>{minutos(s.registrado_min)}</strong>{' '}
                      <span className="intervalos__plano">(programado: a cada {minutos(s.planejado_min)})</span>
                    </span>
                    <span className="intervalos__acima">
                      em {pct(s.pct_acima_do_dobro, 0)} das vezes, demorou mais que o dobro do programado
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="bloco__texto">
              Dias úteis, saídas das {horarios[quando]}, {periodoBR(periodo)}. Medido na saída do ônibus, pelo GPS: no meio do
              caminho, a espera pode ser diferente.
            </p>
          </>
        ) : (
          <p className="bloco__vazio">
            {quando === 'manha'
              ? `Poucos dados de manhã: menos de ${minimo} intervalos por sentido, ou a linha é programada com mais de ${maximoPlanejado} minutos entre ônibus.`
              : `Poucos dados à tarde: menos de ${minimo} intervalos por sentido, ou a linha é programada com mais de ${maximoPlanejado} minutos entre ônibus.`}
          </p>
        )}
      </div>
    </div>
  );
}

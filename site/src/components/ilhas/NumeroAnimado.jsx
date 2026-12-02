// Número que conta de 0 até o valor, uma vez (o contador Count Up do painel, em src/components/rb).
// O valor é o texto já formatado pela página ("2,3 mi", "90,0%"): aqui ele só é lido de volta em
// número para animar, sem cálculo novo. Leitores de tela ouvem só o valor final.
//   animar  — false: mostra o valor final parado (HTML do build, sem JavaScript, movimento reduzido);
//   comecar — true quando o número chega na tela; antes disso ele fica em 0, longe da vista;
//   atraso  — segundos de espera depois de chegar (para escalonar números que chegam juntos).
// `dica` (opcional): texto com o valor completo, num balão ao passar o mouse ou focar com o teclado.
import CountUp from '../rb/CountUp';
import { lerNumero } from './Indicadores';

export default function NumeroAnimado({ valor, dica, animar = false, comecar = false, atraso = 0, duracao = 1.4 }) {
  const n = lerNumero(valor);
  const props = dica
    ? { tabIndex: 0, 'data-dica': dica, className: 'indicador__valor indicador__valor--dica' }
    : { className: 'indicador__valor' };
  const lido = dica && <span className="visualmente-oculto">{dica}. </span>;
  if (!n || !animar) {
    return (
      <span {...props}>
        {lido}
        {valor}
      </span>
    );
  }
  return (
    <span {...props}>
      {lido}
      <span className="visualmente-oculto">{valor}</span>
      <span aria-hidden="true">
        <CountUp
          from={0}
          to={n.numero}
          decimals={n.casas}
          separator="."
          decimalSeparator=","
          prefix={n.prefixo}
          suffix={n.sufixo}
          duration={duracao}
          delay={atraso}
          easing="easeOut"
          trigger="load"
          startWhen={comecar}
        />
      </span>
    </span>
  );
}

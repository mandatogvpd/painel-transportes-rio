// Trecho de texto que troca de frase, vindo de cima para baixo (Rotating Text do Animate UI,
// @animate-ui/react/primitives/texts/rotating), sem caixa: texto limpo com o gradiente da marca (Gradient
// Text do React Bits) e um traço fino na frente (landing.css .texto-rotativo).
// - Troca sem parar (pedido do gabinete, dez/2026), a cada INTERVALO. Para dar tempo de ler, a troca
//   espera enquanto o mouse está em cima ou o foco do teclado está dentro (a WCAG 2.2.2 pede um jeito
//   de pausar movimento automático que dura mais de 5 s).
// - Começa quando o trecho aparece na tela; o componente para sozinho fora da tela e com a aba
//   escondida. Reserva a largura da frase mais longa (align="start"), então nada em volta pula.
// - Leitores de tela ouvem todas as frases uma vez (o componente já faz isso).
// - "Reduzir movimento": fica só a primeira frase, parada, sem trocar.
// - O HTML do build traz a primeira frase.
import { useEffect, useState } from 'react';
import { RotatingText, RotatingTextContainer } from '@animate-ui/react/primitives/texts/rotating';
import GradientText from '../rb/GradientText';

// Cores do gradiente: variáveis do tema (marinho e azul no claro, tons claros no escuro). O ciano fica
// de fora porque não tem contraste para texto.
const CORES = ['var(--marinho)', 'var(--azul)', 'var(--marinho)'];

/** Tempo até a 1ª troca e entre as trocas (ms). */
const ESPERA = 1200;
const INTERVALO = 2400;
/** Enquanto pausado, o próximo passo fica tão longe que na prática não acontece. */
const PAUSADO = 2 ** 30;

export default function TextoRotativo({ frases, className = '' }) {
  // Lido depois de montar: o HTML do build e a primeira passada no navegador ficam iguais.
  const [reduzir, setReduzir] = useState(false);
  const [pausado, setPausado] = useState(false);

  useEffect(() => {
    setReduzir(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
  }, []);

  if (reduzir) {
    return (
      <span className={`texto-rotativo ${className}`}>
        <span className="texto-rotativo__traco" aria-hidden="true" />
        <span className="texto-rotativo__frase">{frases[0]}</span>
      </span>
    );
  }

  return (
    <span
      className={`texto-rotativo ${className}`}
      onPointerEnter={() => setPausado(true)}
      onPointerLeave={() => setPausado(false)}
      onFocus={() => setPausado(true)}
      onBlur={() => setPausado(false)}
    >
      <span className="texto-rotativo__traco" aria-hidden="true" />
      <GradientText colors={CORES} variant="linear" animationSpeed={10} scale={2} className="texto-rotativo__frase">
        <RotatingTextContainer
          text={frases}
          y={22}
          delay={ESPERA}
          duration={pausado ? PAUSADO : INTERVALO}
          align="start"
          inView
          inViewOnce
          style={{ paddingBlock: 0 }}
        >
          <RotatingText className="texto-rotativo__texto" transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }} />
        </RotatingTextContainer>
      </GradientText>
    </span>
  );
}

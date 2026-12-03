// Trecho de texto que troca de frase, vindo de cima para baixo (Rotating Text do Animate UI,
// @animate-ui/react/primitives/texts/rotating), sem caixa: texto limpo com o gradiente da marca (Gradient
// Text do React Bits) e um traço fino na frente (landing.css .texto-rotativo).
// - Troca sem parar (pedido do gabinete, dez/2026), a cada INTERVALO. Para dar tempo de ler, a troca
//   espera enquanto o mouse está em cima ou o foco do teclado está dentro (a WCAG 2.2.2 pede um jeito
//   de pausar movimento automático que dura mais de 5 s).
// - Começa quando o trecho aparece na tela; o componente para sozinho fora da tela e com a aba
//   escondida. Reserva a largura da frase mais longa (align="start"), então nada em volta pula.
// - O traço ciano na frente da frase reage a cada frase nova: o disparo vem do próprio RotatingText
//   (onAnimationStart da ENTRADA da frase, não da saída da anterior), então traço e texto andam no
//   mesmo ciclo. A animação é CSS (landing.css .texto-rotativo__traco), só com transform e opacity.
// - Leitores de tela ouvem todas as frases uma vez (o componente já faz isso).
// - "Reduzir movimento": fica só a primeira frase, parada, sem trocar.
// - O HTML do build traz a primeira frase.
import { useCallback, useEffect, useRef, useState } from 'react';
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

/** Traço ciano: uma linha (cresce da esquerda), um brilho de entrada e uma varredura de luz discreta. */
function Traco({ refTraco }) {
  return (
    <span className="texto-rotativo__traco" ref={refTraco} aria-hidden="true">
      <span className="texto-rotativo__traco-brilho" />
      <span className="texto-rotativo__traco-linha" />
    </span>
  );
}

export default function TextoRotativo({ frases, className = '' }) {
  const traco = useRef(null);
  // Lido depois de montar: o HTML do build e a primeira passada no navegador ficam iguais.
  const [reduzir, setReduzir] = useState(false);
  const [pausado, setPausado] = useState(false);

  useEffect(() => {
    setReduzir(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
  }, []);

  /** Recomeça a animação do traço quando uma frase nova começa a entrar. */
  const frasePassou = useCallback((alvo) => {
    if (alvo?.opacity !== 1) return; // a saída da frase anterior não conta
    const el = traco.current;
    if (!el) return;
    el.classList.remove('texto-rotativo__traco--entra');
    void el.offsetWidth; // força o recomeço da animação
    el.classList.add('texto-rotativo__traco--entra');
  }, []);

  if (reduzir) {
    return (
      <span className={`texto-rotativo ${className}`}>
        <Traco />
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
      <Traco refTraco={traco} />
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
          <RotatingText
            className="texto-rotativo__texto"
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            onAnimationStart={frasePassou}
          />
        </RotatingTextContainer>
      </GradientText>
    </span>
  );
}

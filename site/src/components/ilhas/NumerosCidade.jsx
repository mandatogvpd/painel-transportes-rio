// Números da cidade na landing ("Como andam os ônibus do Rio"), em linhas como um quadro de
// horários: o número à esquerda, o que ele quer dizer à direita. O valor é o texto já formatado pela
// página, sem cálculo novo; leitores de tela ouvem só o valor final.
//
// Contagem: cada número roda uma vez, de 0 até o valor (NumeroAnimado.jsx), quando a linha dele
// chega na tela; as linhas que chegam juntas saem uma depois da outra, com um pequeno intervalo.
// As porcentagens ganham uma barra fina de 0 a 100% que corre junto com o número.
// O HTML do build já traz o valor final, que fica parado:
//   - sem JavaScript ou com "reduzir movimento";
//   - se a lista já está na tela (ou acima dela) quando a ilha carrega: nada de voltar a zero na
//     frente da pessoa.
// Fora disso, a ilha carrega cedo (client:idle em ResumoCidade.astro; com client:visible ela nascia já na tela e
// a contagem era pulada) e zera os
// números longe da vista.
import { useEffect, useRef, useState } from 'react';
import NumeroAnimado from './NumeroAnimado';
import { lerNumero } from './Indicadores';
import { numeroRuim } from '../../lib/landing-comum.js';

/** Intervalo entre as linhas que chegam na tela juntas (segundos). */
const ESCALONAR = 0.12;
/** Espera antes de contar (s): cada linha sobe e aparece (entrada de 0,9 s em landing-entrada.ts); a contagem
 *  só começa quando ela já está quase toda visível, senão a maior parte dela acontece no meio do esmaecido. */
const ESPERA_ENTRADA = 0.35;
/** Duração da contagem (s): longa o bastante para o olho acompanhar os números subindo. */
const DURACAO = 2;

/** "90,0%" → 0.9 (fração da barra); o que não é porcentagem → null. */
function fracao(valor) {
  const n = lerNumero(valor);
  if (!n || n.sufixo.trim() !== '%') return null;
  return Math.max(0, Math.min(1, n.numero / 100));
}

export default function NumerosCidade({ itens }) {
  const lista = useRef(null);
  const [animar, setAnimar] = useState(false);
  // Atraso (s) de cada linha, gravado quando ela chega na tela; sem atraso = ainda não chegou.
  const [atrasos, setAtrasos] = useState({});

  useEffect(() => {
    const ul = lista.current;
    if (!ul || !('IntersectionObserver' in window)) return undefined;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    if (ul.getBoundingClientRect().top < innerHeight) return undefined;
    setAnimar(true);
    const linhas = [...ul.children];
    const observador = new IntersectionObserver(
      (entradas) => {
        const chegaram = entradas.filter((e) => e.isIntersecting).map((e) => e.target);
        if (!chegaram.length) return;
        chegaram.forEach((l) => observador.unobserve(l));
        setAtrasos((antes) => {
          const depois = { ...antes };
          chegaram
            .map((l) => linhas.indexOf(l))
            .sort((a, b) => a - b)
            .forEach((k, ordem) => {
              if (!(k in depois)) depois[k] = ESPERA_ENTRADA + ordem * ESCALONAR;
            });
          return depois;
        });
      },
      { rootMargin: '0px 0px -8% 0px' },
    );
    linhas.forEach((l) => observador.observe(l));
    return () => observador.disconnect();
  }, []);

  return (
    <ul className="numeros" ref={lista}>
      {itens.map((i, k) => {
        const f = i.fracao ?? fracao(i.valor);
        // Porcentagem ruim (regra única do site, lib/landing-comum.js): barra e número ficam vermelhos.
        // A nota da Prefeitura (que traz `fracao`) tem a regra própria dela, abaixo de 0,80.
        const ruim = i.fracao === undefined && i.sentido && numeroRuim(f, i.sentido);
        const chegou = k in atrasos;
        const medida = !animar ? '' : chegou ? ' numeros__medida--corre' : ' numeros__medida--espera';
        return (
          <li className={`numeros__item${ruim ? ' numeros__item--ruim' : ''}`} key={k}>
            <span className="numeros__valor">
              <NumeroAnimado valor={i.valor} dica={i.dica} animar={animar} comecar={chegou} atraso={atrasos[k] ?? 0} duracao={DURACAO} />
              {f !== null && (
                <span
                  className={`numeros__medida${medida}`}
                  style={{ '--fracao': f, '--atraso': `${atrasos[k] ?? 0}s` }}
                  aria-hidden="true"
                >
                  <span />
                </span>
              )}
            </span>
            <span className="numeros__rotulo">
              {i.titulo && (
                <strong className="numeros__titulo">
                  {i.titulo}
                  {i.sentido && (
                    <span className="numeros__sentido">{i.sentido === 'menor' ? 'quanto menor, melhor' : 'quanto maior, melhor'}</span>
                  )}
                </strong>
              )}
              {i.rotulo}
              {i.escopo && <span className="numeros__escopo"> {i.escopo}</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

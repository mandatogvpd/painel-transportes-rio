// Grupo de opções em pílulas (uma escolhida por vez), com o fundo que desliza até a opção ativa.
// Usado nos rankings do painel e no movimento por horário da landing. Envolver em <LayoutGroup id>
// quando houver mais de um grupo na mesma ilha.
import { motion } from 'motion/react';

const MOLA = { type: 'spring', stiffness: 380, damping: 34 };

export default function Segmentos({ opcoes, valor, aoMudar, nome, rotulo, className = '' }) {
  return (
    <div className={`segmentos ${className}`.trim()} role="radiogroup" aria-label={rotulo}>
      {opcoes.map(o => {
        const ativo = o.valor === valor;
        return (
          <button
            key={o.valor}
            type="button"
            role="radio"
            aria-checked={ativo}
            className="segmentos__opcao"
            onClick={() => aoMudar(o.valor)}
            title={o.dica}
          >
            {ativo && <motion.span layoutId={`segmento-${nome}`} className="segmentos__fundo" transition={MOLA} />}
            <span className="segmentos__texto">{o.rotulo}</span>
          </button>
        );
      })}
    </div>
  );
}

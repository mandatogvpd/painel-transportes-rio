// Relato colaborativo ao vivo: "Como tá a [linha]?". Um toque avisa quem está esperando; "Outro..." abre a grade completa.
// Os relatos somem sozinhos em 1 hora e não guardam quem avisou (servidor D1, ou o aparelho quando não há banco). Regras em lib/mapa-relatos.js.
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { HugeiconsIcon } from '@hugeicons/react';
import { Alert02Icon, CurvyRightDirectionIcon, HourglassIcon, ThumbsUpIcon, TrafficConeIcon, UserGroupIcon, Wrench01Icon } from '@hugeicons/core-free-icons';
import { TIPOS_DE_RELATO, buscarRelatos, enviarRelato, textoDosRelatos } from '../../lib/mapa-relatos.js';

const ICONES = { tudo_certo: ThumbsUpIcon, lotado: UserGroupIcon, transito: TrafficConeIcon, nao_passou: HourglassIcon, desvio: CurvyRightDirectionIcon, acidente: Alert02Icon, veiculo: Wrench01Icon };
const RAPIDOS = ['tudo_certo', 'lotado', 'nao_passou', 'transito'];
const ROTULO_RAPIDO = { transito: 'Trânsito' };
const rotuloDe = (id) => TIPOS_DE_RELATO.find((t) => t.id === id)?.rotulo ?? id;

function ModalRelato({ linha, onEscolher, onFechar }) {
  const caixa = useRef(null);
  useEffect(() => {
    const anterior = document.activeElement;
    caixa.current?.querySelector('button')?.focus();
    const tecla = (e) => e.key === 'Escape' && onFechar();
    document.addEventListener('keydown', tecla);
    return () => {
      document.removeEventListener('keydown', tecla);
      anterior?.focus?.();
    };
  }, [onFechar]);
  return createPortal(
    <div className="mvl-modal" onClick={(e) => e.target === e.currentTarget && onFechar()}>
      <div className="mvl-modal__caixa" role="dialog" aria-modal="true" aria-labelledby="mvl-modal-titulo" ref={caixa}>
        <span className="mvl-modal__alca" aria-hidden="true" />
        <h2 id="mvl-modal-titulo">O que tá rolando com o {linha}?</h2>
        <p>Seu aviso aparece para quem está esperando essa linha e some sozinho em até 1 hora. Não mostramos quem avisou.</p>
        <div className="mvl-modal__grade">
          {TIPOS_DE_RELATO.map((t) => (
            <button key={t.id} type="button" className="mvl-modal__opcao" onClick={() => onEscolher(t.id)}>
              <HugeiconsIcon icon={ICONES[t.id]} size={22} strokeWidth={1.8} aria-hidden="true" />
              <span>{t.rotulo}</span>
            </button>
          ))}
        </div>
        <button type="button" className="mvl-modal__cancelar" onClick={onFechar}>Cancelar</button>
      </div>
    </div>,
    document.body,
  );
}

/** `onDados({total, porTipo})` avisa o cartão (para o texto de "Cobrar melhoria"). */
export default function RelatoLinha({ linha, rotuloLinha, onDados }) {
  const [dados, setDados] = useState(null);
  const [modal, setModal] = useState(false);
  const [aviso, setAviso] = useState('');
  const carregar = useCallback(() => buscarRelatos(linha).then((d) => { setDados(d); onDados?.(d); }), [linha, onDados]);
  useEffect(() => {
    setDados(null);
    carregar();
    const t = window.setInterval(carregar, 60_000);
    return () => window.clearInterval(t);
  }, [carregar]);
  const enviar = async (tipo) => {
    setModal(false);
    const r = await enviarRelato(linha, tipo);
    setAviso(r.limite ? 'Muitos avisos seguidos. Tente de novo daqui a pouco.' : `Obrigado! “${rotuloDe(tipo)}” aparece por até 1 hora${r.origem === 'aparelho' ? ' (neste aparelho)' : ''}.`);
    carregar();
  };
  const porTipo = dados?.porTipo ?? {};
  return (
    <section className="mvl-relato" aria-label={`Como tá a ${rotuloLinha}?`}>
      <h3 className="mvl-relato__titulo">Como tá a {rotuloLinha}?</h3>
      <p className="mvl-relato__sub">Um toque avisa quem está esperando</p>
      <div className="mvl-relato__chips">
        {RAPIDOS.map((id) => (
          <button key={id} type="button" className="mvl-relato__chip" onClick={() => enviar(id)}>
            <HugeiconsIcon icon={ICONES[id]} size={16} strokeWidth={1.8} aria-hidden="true" />
            {ROTULO_RAPIDO[id] ?? rotuloDe(id)}
            {porTipo[id] ? <b>{porTipo[id]}</b> : null}
          </button>
        ))}
        <button type="button" className="mvl-relato__chip mvl-relato__chip--outro" onClick={() => setModal(true)} aria-haspopup="dialog">Outro...</button>
      </div>
      <p className="mvl-relato__total" role="status">{aviso || (dados ? textoDosRelatos(dados.total) : 'Carregando os relatos…')}</p>
      {modal && <ModalRelato linha={rotuloLinha} onEscolher={enviar} onFechar={() => setModal(false)} />}
    </section>
  );
}

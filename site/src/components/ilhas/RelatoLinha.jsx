// Bloco de Participação do cartão da linha: "Como tá a [linha]?" + "Denuncie aqui!" (polimento da Rodada C, 19/12/2026).
// Um toque avisa quem está esperando; cada aparelho vota uma vez por tipo na janela do relato (o chip fica marcado, com
// aria-pressed) e o servidor também não soma o mesmo tipo duas vezes. O 2º toque no chip marcado desfaz o voto e tira 1 da conta
// (ajuste de 19/12/2026; lib/mapa-relatos.js, cancelarRelato). "Outro..." é sempre o último chip: abre a grade completa,
// que termina em "Outro assunto: Denuncie aqui!". Os relatos somem sozinhos em 1 hora e não guardam quem avisou (servidor D1, ou o
// aparelho quando não há banco). Regras em lib/mapa-relatos.js.
// Roubo/furto (Rodada C): abre a orientação (190, Delegacia Online, não substitui o boletim) e só vira relato se a pessoa tocar
// em "Avisar quem espera esta linha". Com o aviso dado (23/12/2026), o chip fica marcado e o 2º toque desfaz, como nos outros; a
// orientação continua aberta enquanto o aviso valer, para o 190 e a Delegacia Online ficarem à mão.
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { HugeiconsIcon } from '@hugeicons/react';
import { Alert02Icon, CurvyRightDirectionIcon, HourglassIcon, Megaphone01Icon, PoliceBadgeIcon, ThumbsUpIcon, TrafficConeIcon, UserGroupIcon, Wrench01Icon } from '@hugeicons/core-free-icons';
import { CHIPS_DO_RELATO, TIPOS_DE_RELATO, buscarRelatos, cancelarRelato, enviarRelato, meusVotos, textoDosRelatos } from '../../lib/mapa-relatos.js';
import DenuncieAqui, { OrientacaoRoubo } from './DenuncieAqui.jsx';

const ICONES = { tudo_certo: ThumbsUpIcon, lotado: UserGroupIcon, transito: TrafficConeIcon, nao_passou: HourglassIcon, desvio: CurvyRightDirectionIcon, acidente: Alert02Icon, veiculo: Wrench01Icon, roubo_furto: PoliceBadgeIcon };
const ROTULO_RAPIDO = { transito: 'Trânsito' };
const rotuloDe = (id) => TIPOS_DE_RELATO.find((t) => t.id === id)?.rotulo ?? id;
/** Conta já mostrada com +1/-1 num tipo (resposta imediata ao toque; a releitura do servidor ou do aparelho confirma em seguida). */
const ajustarConta = (d, tipo, delta) => {
  if (!d) return d;
  const n = Math.max(0, (d.porTipo?.[tipo] ?? 0) + delta);
  const porTipo = { ...d.porTipo, [tipo]: n };
  if (!n) delete porTipo[tipo];
  return { ...d, porTipo, total: Math.max(0, (d.total ?? 0) + delta) };
};

function ModalRelato({ linha, votados, onEscolher, onRoubo, onDenunciar, onFechar }) {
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
            <button key={t.id} type="button" className="mvl-modal__opcao" aria-pressed={votados.has(t.id) ? true : undefined} onClick={() => (t.orientacao && !votados.has(t.id) ? onRoubo() : onEscolher(t.id))}>
              <HugeiconsIcon icon={ICONES[t.id]} size={22} strokeWidth={1.8} aria-hidden="true" />
              <span>{t.rotulo}</span>
            </button>
          ))}
          <button type="button" className="mvl-modal__opcao mvl-modal__opcao--denuncia" onClick={onDenunciar}>
            <HugeiconsIcon icon={Megaphone01Icon} size={22} strokeWidth={1.8} aria-hidden="true" />
            <span>Outro assunto: Denuncie aqui!</span>
          </button>
        </div>
        <button type="button" className="mvl-modal__cancelar" onClick={onFechar}>Cancelar</button>
      </div>
    </div>,
    document.body,
  );
}

/** `onDados({total, porTipo})` avisa o cartão (para a lotação). `nomeLinha`/`ponto` vão para o texto da denúncia. */
export default function RelatoLinha({ linha, rotuloLinha, nomeLinha = '', ponto = '', onDados, children }) {
  const [dados, setDados] = useState(null);
  const [modal, setModal] = useState(false);
  const [aviso, setAviso] = useState('');
  const [roubo, setRoubo] = useState(false);
  const [denuncia, setDenuncia] = useState(false);
  const [votados, setVotados] = useState(() => new Set());
  const carregar = useCallback((fresco = false) => buscarRelatos(linha, fetch, { fresco }).then((d) => { setDados(d); onDados?.(d); }), [linha, onDados]);
  useEffect(() => {
    setDados(null);
    setRoubo(false);
    setAviso('');
    setVotados(meusVotos(linha));
    carregar();
    const t = window.setInterval(() => {
      carregar();
      setVotados(meusVotos(linha));
    }, 60_000);
    return () => window.clearInterval(t);
  }, [carregar, linha]);
  // O toque num voto já marcado desfaz o voto (chips, grade completa e cartão de roubo/furto).
  const enviar = async (tipo) => {
    setModal(false);
    if (tipo === 'roubo_furto') setRoubo(true); // desfeito o aviso, a orientação continua na tela
    if (votados.has(tipo)) {
      const r = await cancelarRelato(linha, tipo);
      if (!r.ok && !r.nada) {
        setAviso('Não deu para desfazer agora. Seu aviso continua na conta; tente de novo daqui a pouco.');
        return;
      }
      if (r.descontado) setDados((d) => ajustarConta(d, tipo, -1));
      setAviso(`Você desmarcou “${rotuloDe(tipo)}”. Seu aviso saiu da conta.`);
      setVotados(meusVotos(linha));
      carregar(true);
      return;
    }
    const r = await enviarRelato(linha, tipo);
    if (r.limite) setAviso('Muitos avisos seguidos. Tente de novo daqui a pouco.');
    else if (r.repetido) setAviso(`Você já avisou “${rotuloDe(tipo)}” nesta hora. Seu aviso já está na conta.`);
    else {
      if (r.contado !== false) setDados((d) => ajustarConta(d, tipo, 1));
      setAviso(`Obrigado! “${rotuloDe(tipo)}” aparece por até 1 hora${r.origem === 'aparelho' ? ' (neste aparelho)' : ''}. Toque de novo para desfazer.`);
    }
    setVotados(meusVotos(linha));
    carregar(true);
  };
  const porTipo = dados?.porTipo ?? {};
  const chip = (id) => {
    if (id === 'outro') {
      return (
        <button key={id} type="button" className="mvl-relato__chip mvl-relato__chip--outro" onClick={() => setModal(true)} aria-haspopup="dialog">
          Outro...
        </button>
      );
    }
    const ja = votados.has(id);
    if (id === 'roubo_furto' && !ja) {
      return (
        <button key={id} type="button" className="mvl-relato__chip mvl-relato__chip--roubo" aria-expanded={roubo} onClick={() => setRoubo((v) => !v)}>
          <HugeiconsIcon icon={ICONES.roubo_furto} size={16} strokeWidth={1.8} aria-hidden="true" />
          Roubo/furto
          {porTipo.roubo_furto ? <b>{porTipo.roubo_furto}</b> : null}
        </button>
      );
    }
    return (
      <button key={id} type="button" className="mvl-relato__chip" aria-pressed={ja} onClick={() => enviar(id)} title={ja ? 'Você avisou nesta hora · toque de novo para desfazer' : undefined}>
        <HugeiconsIcon icon={ICONES[id]} size={16} strokeWidth={1.8} aria-hidden="true" />
        {ROTULO_RAPIDO[id] ?? rotuloDe(id)}
        {porTipo[id] ? <b>{porTipo[id]}</b> : null}
      </button>
    );
  };
  return (
    <section className="mvl-relato mvl-participa" aria-label={`Como tá a ${rotuloLinha}?`}>
      <h3 className="mvl-relato__titulo">Como tá a {rotuloLinha}?</h3>
      <p className="mvl-relato__sub">Um toque avisa quem está esperando · toque de novo para desfazer</p>
      <div className="mvl-relato__chips">{CHIPS_DO_RELATO.map(chip)}</div>
      {(roubo || votados.has('roubo_furto')) && (
        <OrientacaoRoubo
          avisado={votados.has('roubo_furto')}
          onAvisar={() => enviar('roubo_furto')}
          onDesfazer={() => enviar('roubo_furto')}
        />
      )}
      <p className="mvl-relato__total" role="status">{aviso || (dados ? textoDosRelatos(dados.total) : 'Carregando os relatos…')}</p>
      {children}
      <div className="mvl-participa__rodape">
        <DenuncieAqui linha={linha} nomeLinha={nomeLinha} ponto={ponto} aberto={denuncia} onAberto={setDenuncia} />
      </div>
      {modal && (
        <ModalRelato
          linha={rotuloLinha}
          votados={votados}
          onEscolher={enviar}
          onRoubo={() => {
            setModal(false);
            setRoubo(true);
          }}
          onDenunciar={() => {
            setModal(false);
            setDenuncia(true);
          }}
          onFechar={() => setModal(false)}
        />
      )}
    </section>
  );
}

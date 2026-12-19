// "Denuncie aqui!" (cartões da linha e do ponto) e a orientação de roubo/furto. Regras e canais em lib/mapa-denuncia.js.
// Com PUBLIC_WHATSAPP_MOBILIZACAO no build, abre o WhatsApp da equipe de Mobilização com linha, ponto e hora; sem ela, leva ao
// 1746 e avisa que o canal direto entra em breve (nada de link quebrado nem número fictício). O 1746 aparece sempre.
import { Suspense, lazy, useEffect, useId, useRef, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Alert02Icon, Call02Icon, Cancel01Icon, Megaphone01Icon, WhatsappIcon } from '@hugeicons/core-free-icons';
import { LINK_DELEGACIA_ONLINE, ORIENTACAO_ROUBO, TELEFONE_EMERGENCIA, canaisDeDenuncia, textoDenuncia } from '../../lib/mapa-denuncia.js';
import { EXIBIR_FEED_DENUNCIAS } from '../../lib/denuncias-feed.js';
import '../../styles/mapa-denuncia.css';

// Feed de Denúncias (base pronta, DESLIGADA): sem PUBLIC_EXIBIR_FEED_DENUNCIAS=1 no build, o componente nem é baixado.
const FeedDenuncias = EXIBIR_FEED_DENUNCIAS ? lazy(() => import('./FeedDenuncias.jsx')) : null;

const Icone = ({ icone, tamanho = 16 }) => <HugeiconsIcon icon={icone} size={tamanho} strokeWidth={1.8} aria-hidden="true" />;

/** Orientação objetiva de roubo/furto. `onAvisar` (opcional): registra o relato "Roubo/furto" da linha. */
export function OrientacaoRoubo({ onAvisar, avisado = false }) {
  return (
    <div className="mvd-roubo" role="note" aria-label={ORIENTACAO_ROUBO.titulo}>
      <p className="mvd-roubo__titulo">
        <Icone icone={Alert02Icon} /> {ORIENTACAO_ROUBO.titulo}
      </p>
      <p>{ORIENTACAO_ROUBO.emergencia}</p>
      <p>{ORIENTACAO_ROUBO.registro}</p>
      <div className="mvd-acoes">
        <a className="mv-botao mvd-botao-190" href={`tel:${TELEFONE_EMERGENCIA}`}>
          <Icone icone={Call02Icon} /> Ligar {TELEFONE_EMERGENCIA}
        </a>
        <a className="mv-botao mv-botao--claro" href={LINK_DELEGACIA_ONLINE} target="_blank" rel="noopener noreferrer">
          Delegacia Online
        </a>
        {onAvisar && (
          <button type="button" className="mv-botao mv-botao--claro" onClick={onAvisar} disabled={avisado}>
            {avisado ? 'Aviso enviado' : 'Avisar quem espera esta linha'}
          </button>
        )}
      </div>
      <small className="mvd-nota">{ORIENTACAO_ROUBO.aviso}</small>
    </div>
  );
}

/**
 * Botão "Denuncie aqui!" que abre uma gaveta (<dialog> nativo: foco preso, Esc fecha) com os canais (polimento da Rodada C).
 * `linha`/`nomeLinha`/`ponto` entram no texto pronto (ponto só quando há). `aberto`/`onAberto` (opcionais) deixam o bloco de
 * Participação abrir a gaveta pelo "Outro...". `comRoubo`: mostra também o atalho "Roubo ou furto?" (cartão do ponto).
 * Com PUBLIC_EXIBIR_FEED_DENUNCIAS=1, a gaveta mostra também as denúncias aprovadas da linha (feed moderado); desligado, nada muda.
 */
export default function DenuncieAqui({ linha = '', nomeLinha = '', ponto = '', comRoubo = false, numeroMobilizacao, numero1746, aberto: abertoFora, onAberto }) {
  const [abertoDentro, setAbertoDentro] = useState(false);
  const aberto = abertoFora ?? abertoDentro;
  const mudar = (v) => (onAberto ? onAberto(v) : setAbertoDentro(v));
  const [roubo, setRoubo] = useState(false);
  const id = useId();
  const dialogo = useRef(null);
  // O texto leva a hora do toque: gerado ao abrir, não no carregamento do cartão.
  const [agoraMs, setAgoraMs] = useState(() => Date.now());
  useEffect(() => {
    const d = dialogo.current;
    if (!d) return;
    if (aberto && !d.open) {
      setAgoraMs(Date.now());
      if (typeof d.showModal === 'function') d.showModal();
      else d.setAttribute('open', '');
    } else if (!aberto && d.open) d.close();
  }, [aberto]);
  const texto = textoDenuncia({ linha, nomeLinha, ponto, agoraMs });
  const opcoes = { texto };
  if (numeroMobilizacao !== undefined) opcoes.numeroMobilizacao = numeroMobilizacao;
  if (numero1746 !== undefined) opcoes.numero1746 = numero1746;
  const canais = canaisDeDenuncia(opcoes);
  return (
    <section className="mvd" aria-label="Denunciar">
      <div className="mvd-linha">
        <button type="button" className="mvd-botao" aria-haspopup="dialog" aria-expanded={aberto} aria-controls={`${id}-painel`} onClick={() => mudar(true)}>
          <Icone icone={Megaphone01Icon} tamanho={18} /> Denuncie aqui!
        </button>
        {comRoubo && (
          <button type="button" className="mvd-roubo-atalho" aria-expanded={roubo} aria-controls={`${id}-roubo`} onClick={() => setRoubo((r) => !r)}>
            <Icone icone={Alert02Icon} tamanho={15} /> Roubo ou furto?
          </button>
        )}
      </div>
      {comRoubo && roubo && (
        <div id={`${id}-roubo`}>
          <OrientacaoRoubo />
        </div>
      )}
      <dialog
        ref={dialogo}
        className="mvd-gaveta"
        id={`${id}-painel`}
        aria-labelledby={`${id}-titulo`}
        onClose={() => mudar(false)}
        onClick={(e) => e.target === e.currentTarget && mudar(false)}
      >
        <div className="mvd-painel">
          <div className="mvd-gaveta__topo">
            <h2 id={`${id}-titulo`}>Denuncie aqui!</h2>
            <button type="button" className="mvd-gaveta__fechar" onClick={() => mudar(false)} aria-label="Fechar">
              <Icone icone={Cancel01Icon} tamanho={18} />
            </button>
          </div>
          {canais.mobilizacao ? (
            <>
              <p>Conte o que aconteceu para a equipe de Mobilização do mandato. A mensagem já vai com {linha ? `a linha ${linha}` : 'o ponto'}{linha && ponto ? ', o ponto' : ''} e a hora.</p>
              <a className="mv-botao mvd-zap" href={canais.mobilizacao.href} target="_blank" rel="noopener noreferrer">
                <Icone icone={WhatsappIcon} /> Abrir o WhatsApp da Mobilização
              </a>
              <p className="mvd-ou">Ou registre direto na Prefeitura, pelo 1746:</p>
            </>
          ) : (
            <p>
              <strong>O canal direto da equipe de Mobilização entra em breve.</strong> Enquanto isso, registre na Prefeitura, pelo 1746,
              informando a linha, o ponto, a hora e o que aconteceu.
            </p>
          )}
          <div className="mvd-acoes">
            {canais.alternativas.map((c) => (
              <a key={c.id} className="mv-botao mv-botao--claro" href={c.href} {...(c.externo ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
                {c.id === 'tel1746' ? <Icone icone={Call02Icon} /> : c.id === 'zap1746' ? <Icone icone={WhatsappIcon} /> : null}
                {c.rotulo}
              </a>
            ))}
          </div>
          <p className="mvd-texto" aria-label="Texto pronto da denúncia">{texto}</p>
          <small className="mvd-nota">A mensagem leva só a linha, o ponto e a hora: nada sobre você. Em caso de crime, registre também na polícia.</small>
          {FeedDenuncias && aberto && linha && (
            <Suspense fallback={null}>
              <FeedDenuncias linha={linha} />
            </Suspense>
          )}
        </div>
      </dialog>
    </section>
  );
}

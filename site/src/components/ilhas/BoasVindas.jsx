// Boas-vindas do mapa (primeira visita): capa, dois passos e "Pronto". 100% local: só guarda no aparelho
// (localStorage "mapa-boas-vindas") que a pessoa já viu; nada vai para servidor. "Pular" fica sempre à vista
// e "Ver apresentação", no Menu, abre tudo de novo. Preparado para o app de celular que vem depois.
// Decisão do gabinete de 10/12/2026 (docs/OPERACAO.md, "Boas-vindas e os três caminhos").
import { useEffect, useMemo, useRef, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  Bus01Icon,
  Bus03Icon,
  Cancel01Icon,
  Location01Icon,
  Notification01Icon,
  Search01Icon,
  ShipIcon,
  Train01Icon,
  TramIcon,
  ArrowRight01Icon,
  Home01Icon,
  InformationCircleIcon,
  Tick02Icon,
  Alert02Icon,
} from '@hugeicons/core-free-icons';
import { GABINETE, NOME } from '../../lib/identidade.js';
import { buscarNoMapa, NOMES_DO_MODO, rotuloDaLinha } from '../../lib/mapa-camadas.js';
import '../../styles/mapa-boasvindas.css';

const Icone = ({ icone, tamanho = 20 }) => <HugeiconsIcon icon={icone} size={tamanho} strokeWidth={1.8} aria-hidden="true" />;

const MODAIS = [
  { id: 'onibus', rotulo: 'Ônibus', icone: Bus01Icon },
  { id: 'brt', rotulo: 'BRT', icone: Bus03Icon },
  { id: 'vlt', rotulo: 'VLT', icone: TramIcon },
  { id: 'metro', rotulo: 'Metrô', icone: Train01Icon },
  { id: 'trem', rotulo: 'Trem', icone: Train01Icon },
  { id: 'barcas', rotulo: 'Barcas', icone: ShipIcon },
];

/** Prévia limpa do mapa (desenho; não mostra linha nem número de verdade): ruas, pílulas e a pessoa no centro. */
function PreviaDoMapa() {
  return (
    <svg className="bv-previa" viewBox="0 0 360 190" role="img" aria-label="Desenho do mapa: ônibus a caminho do ponto mais perto de você">
      <rect width="360" height="190" rx="18" className="bv-previa__fundo" />
      <g className="bv-previa__ruas" fill="none" strokeLinecap="round">
        <path d="M-10 128 C70 118 120 150 190 112 S310 70 380 84" strokeWidth="9" />
        <path d="M60 -10 C74 50 118 80 128 200" strokeWidth="7" />
        <path d="M250 -10 C238 44 262 96 244 200" strokeWidth="7" />
        <path d="M-10 52 C60 60 130 34 210 52 S320 40 380 28" strokeWidth="5" />
      </g>
      <g className="bv-previa__rota" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M30 140 C80 126 124 120 176 102" strokeWidth="5" />
      </g>
      <g className="bv-previa__pilula">
        <rect x="22" y="128" width="46" height="24" rx="12" fill="#2563eb" />
        <rect x="30" y="136" width="12" height="8" rx="2" fill="#fff" opacity="0.9" />
        <rect x="46" y="138" width="14" height="4" rx="2" fill="#fff" opacity="0.7" />
        <rect x="196" y="40" width="46" height="24" rx="12" fill="#00a651" />
        <rect x="204" y="48" width="12" height="8" rx="2" fill="#fff" opacity="0.9" />
        <rect x="220" y="50" width="14" height="4" rx="2" fill="#fff" opacity="0.7" />
        <rect x="268" y="112" width="46" height="24" rx="12" fill="#f97316" />
        <rect x="276" y="120" width="12" height="8" rx="2" fill="#fff" opacity="0.9" />
        <rect x="292" y="122" width="14" height="4" rx="2" fill="#fff" opacity="0.7" />
      </g>
      <g className="bv-previa__ponto">
        <circle cx="178" cy="100" r="26" className="bv-previa__halo" />
        <circle cx="178" cy="100" r="9" fill="#2f80ff" stroke="#fff" strokeWidth="3" />
      </g>
    </svg>
  );
}

function BuscaRapida({ indice, bairros, estacoes, aoDigitar, onLinha, onBairro, onEstacao }) {
  const [texto, setTexto] = useState('');
  const r = useMemo(() => buscarNoMapa(texto, { linhas: indice ?? [], bairros: bairros ?? [], estacoes: estacoes ?? [] }), [texto, indice, bairros, estacoes]);
  const total = r.linhas.length + r.bairros.length + r.estacoes.length;
  return (
    <div className="bv-busca">
      <label className="bv-busca__campo">
        <Icone icone={Search01Icon} />
        <span className="visualmente-oculto">Buscar linha, bairro ou estação</span>
        <input
          type="search"
          value={texto}
          placeholder="Linha, bairro ou estação"
          autoComplete="off"
          onChange={(ev) => {
            setTexto(ev.target.value);
            aoDigitar?.();
          }}
        />
      </label>
      {total > 0 && (
        <ul className="bv-busca__lista">
          {r.linhas.slice(0, 4).map(([codigo, nome, , tipo]) => (
            <li key={`l${codigo}`}>
              <button type="button" onClick={() => onLinha(codigo)}><strong>{codigo}</strong><span>{rotuloDaLinha(tipo)} · {nome}</span></button>
            </li>
          ))}
          {r.bairros.slice(0, 3).map((b) => (
            <li key={`b${b.id}`}>
              <button type="button" onClick={() => onBairro(b)}><strong>{b.nome}</strong><span>Bairro{b.regiao ? ` · ${b.regiao}` : ''}</span></button>
            </li>
          ))}
          {r.estacoes.slice(0, 3).map((e, k) => (
            <li key={`e${k}${e.nome}`}>
              <button type="button" onClick={() => onEstacao(e)}><strong>{e.nome}</strong><span>Estação · {NOMES_DO_MODO[e.modo]}</span></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Props: aberto, onFechar (marca como visto e fecha), onPedirLocalizacao (pede o GPS do aparelho),
 * geo ({estado}), localizacaoAtiva, busca ({indice, bairros, estacoes, aoDigitar}),
 * aoEscolherLinha / aoEscolherBairro / aoEscolherEstacao (já fecham a apresentação e levam ao mapa).
 */
export default function BoasVindas({ aberto, onFechar, onPedirLocalizacao, geo, localizacaoAtiva, busca, aoEscolherLinha, aoEscolherBairro, aoEscolherEstacao }) {
  const [tela, setTela] = useState('capa'); // capa | perto | fiscalizacao | pronto
  const [pediu, setPediu] = useState(false);
  const raiz = useRef(null);
  const pedindo = geo?.estado === 'pedindo';

  // Cada abertura recomeça na capa.
  useEffect(() => {
    if (aberto) {
      setTela('capa');
      setPediu(false);
    }
  }, [aberto]);

  // Depois do pedido de localização (aceito ou recusado), segue para o passo 2.
  useEffect(() => {
    if (tela === 'perto' && pediu && !pedindo) setTela('fiscalizacao');
  }, [pediu, pedindo, tela]);

  // Esc = pular; Tab fica dentro da janela; o foco vai para a janela ao abrir e a cada tela.
  useEffect(() => {
    if (!aberto) return undefined;
    const anterior = document.activeElement;
    const tecla = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onFechar();
        return;
      }
      if (e.key !== 'Tab' || !raiz.current) return;
      const alvos = [...raiz.current.querySelectorAll('a[href], button:not([disabled]), input')].filter((el) => el.offsetParent !== null);
      if (!alvos.length) return;
      const primeiro = alvos[0];
      const ultimo = alvos[alvos.length - 1];
      if (e.shiftKey && document.activeElement === primeiro) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && document.activeElement === ultimo) {
        e.preventDefault();
        primeiro.focus();
      }
    };
    document.addEventListener('keydown', tecla);
    return () => {
      document.removeEventListener('keydown', tecla);
      if (anterior instanceof HTMLElement && document.contains(anterior)) anterior.focus?.();
    };
  }, [aberto, onFechar]);
  useEffect(() => {
    if (aberto) raiz.current?.querySelector('[data-bv-foco]')?.focus();
  }, [aberto, tela]);

  if (!aberto) return null;
  const passo = tela === 'perto' ? 1 : tela === 'fiscalizacao' ? 2 : 0;
  const usarLocalizacao = () => {
    setPediu(true);
    onPedirLocalizacao();
  };

  return (
    <div className="bv" role="presentation">
      <div ref={raiz} className={`bv__janela bv__janela--${tela}`} role="dialog" aria-modal="true" aria-labelledby="bv-titulo" data-boas-vindas={tela}>
        <button type="button" className="bv__pular" onClick={onFechar}>
          Pular <Icone icone={Cancel01Icon} tamanho={16} />
        </button>

        {tela === 'capa' && (
          <>
            <header className="bv-capa">
              <h1 id="bv-titulo" className="bv-capa__titulo">
                <img className="bv-capa__logo" src="/marca/no-ponto-rio-fundo-escuro.svg" alt={NOME} width="456" height="387" />
              </h1>
              <p className="bv-capa__sub">Ônibus, BRT e VLT ao vivo, com metrô, trem e barcas no mesmo mapa</p>
              <p className="bv-capa__assinatura">{GABINETE}</p>
              <ul className="bv-modais" aria-label="O que aparece no mapa">
                {MODAIS.map((m) => (
                  <li key={m.id}>
                    <span className="bv-modais__icone"><Icone icone={m.icone} tamanho={18} /></span>
                    <span>{m.rotulo}</span>
                  </li>
                ))}
              </ul>
            </header>
            <div className="bv__corpo">
              <BuscaRapida
                indice={busca.indice}
                bairros={busca.bairros}
                estacoes={busca.estacoes}
                aoDigitar={busca.aoDigitar}
                onLinha={aoEscolherLinha}
                onBairro={aoEscolherBairro}
                onEstacao={aoEscolherEstacao}
              />
              <div className="bv__acoes">
                <button type="button" className="bv-botao bv-botao--principal" data-bv-foco onClick={() => setTela('perto')}>
                  Começar <Icone icone={ArrowRight01Icon} tamanho={18} />
                </button>
                <button type="button" className="bv-link" onClick={onFechar}>Ir direto para o mapa</button>
              </div>
              <nav className="bv-atalhos" aria-label="Outros caminhos do site">
                <a href="/painel/"><Icone icone={InformationCircleIcon} tamanho={18} /><span><strong>Painel de Dados</strong><small>Números e notas oficiais</small></span></a>
                <a href="/"><Icone icone={Home01Icon} tamanho={18} /><span><strong>Página inicial</strong><small>Como está a sua linha?</small></span></a>
              </nav>
            </div>
          </>
        )}

        {tela === 'perto' && (
          <div className="bv__corpo bv__corpo--passo">
            <p className="bv__passo">Passo 1 de 2</p>
            <PreviaDoMapa />
            <h1 id="bv-titulo" className="bv__titulo">Ônibus perto de você</h1>
            <p className="bv__texto">Com a sua localização, mostramos o que está chegando no ponto mais próximo. Não guardamos onde você esteve.</p>
            <div className="bv__acoes">
              <button type="button" className="bv-botao bv-botao--principal" data-bv-foco onClick={usarLocalizacao} disabled={pedindo}>
                <Icone icone={Location01Icon} tamanho={18} /> {pedindo ? 'Procurando…' : 'Usar minha localização'}
              </button>
              <button type="button" className="bv-botao bv-botao--claro" onClick={() => setTela('fiscalizacao')} disabled={pedindo}>Agora não</button>
            </div>
          </div>
        )}

        {tela === 'fiscalizacao' && (
          <div className="bv__corpo bv__corpo--passo">
            <p className="bv__passo">Passo 2 de 2</p>
            <span className="bv__selo" aria-hidden="true"><Icone icone={Notification01Icon} tamanho={28} /></span>
            <h1 id="bv-titulo" className="bv__titulo">Qualidade, alertas e fiscalização em tempo real</h1>
            <p className="bv__texto">Toque em qualquer linha para ver nota IQT, ar-condicionado e desvios na frota. Em breve, no aplicativo mobile, você também receberá avisos no celular sobre suas linhas, acidentes e interdições do COR.</p>
            <div className="bv__acoes">
              <button type="button" className="bv-botao bv-botao--principal" data-bv-foco onClick={() => setTela('pronto')}>
                Continuar <Icone icone={ArrowRight01Icon} tamanho={18} />
              </button>
              <a className="bv-link" href="/painel/">Conhecer o Painel de Dados</a>
            </div>
          </div>
        )}

        {tela === 'pronto' && (
          <div className="bv__corpo bv__corpo--passo">
            <span className="bv__selo bv__selo--ok" aria-hidden="true"><Icone icone={Tick02Icon} tamanho={28} /></span>
            <h1 id="bv-titulo" className="bv__titulo">Pronto</h1>
            <p className={`bv__status${localizacaoAtiva ? ' bv__status--ativa' : ''}`} role="status">
              <Icone icone={localizacaoAtiva ? Location01Icon : Alert02Icon} tamanho={18} />
              <span>
                Localização: <strong>{localizacaoAtiva ? 'Ativa' : 'Desligada'}</strong>
                <small>Dá para mudar quando quiser em <a href="/privacidade/">Privacidade</a>.</small>
              </span>
            </p>
            <div className="bv__acoes">
              <button type="button" className="bv-botao bv-botao--principal" data-bv-foco onClick={onFechar}>Ver o mapa</button>
            </div>
          </div>
        )}

        {passo > 0 && (
          <div className="bv__pontos" aria-hidden="true">
            <span className={passo >= 1 ? 'bv__ponto bv__ponto--ativo' : 'bv__ponto'} />
            <span className={passo >= 2 ? 'bv__ponto bv__ponto--ativo' : 'bv__ponto'} />
          </div>
        )}
      </div>
    </div>
  );
}

// Camadas do mapa ao vivo (botão flutuante que abre um popover): grade 2×3 de chips dos modais, interruptores
// (todos os pontos, só as minhas linhas, traçado das minhas linhas) e "Aparência" (mapa 2D/3D, ônibus simples/
// detalhado, tema). Nada depende só da cor: cada chip tem nome e estado (aria-pressed). Alvos de 44 px no toque.
import { useEffect, useRef, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Layers01Icon, Route01Icon, StarIcon, Location01Icon } from '@hugeicons/core-free-icons';
import { COR_DO_MODO, COR_DO_VEICULO } from '../../lib/mapa-camadas.js';

const CHIPS = [
  { id: 'onibus', rotulo: 'Ônibus' },
  { id: 'brt', rotulo: 'BRT' },
  { id: 'metro', rotulo: 'Metrô' },
  { id: 'trem', rotulo: 'Trem' },
  { id: 'vlt', rotulo: 'VLT' },
  { id: 'barcas', rotulo: 'Barcas' },
];
const TRACO = { metro: null, trem: null, vlt: null, barcas: '3 3' };

function Simbolo({ id, tema }) {
  if (id === 'onibus' || id === 'brt') return <span className="mv-chip__ponto" style={{ background: COR_DO_VEICULO[tema][id].fundo }} aria-hidden="true" />;
  const cor = COR_DO_MODO[tema][id];
  return (
    <svg className="mv-chip__traco" viewBox="0 0 22 8" aria-hidden="true" focusable="false">
      <line x1="1" y1="4" x2="21" y2="4" stroke={cor} strokeWidth="4" strokeLinecap={TRACO[id] ? 'butt' : 'round'} strokeDasharray={TRACO[id] ?? undefined} />
    </svg>
  );
}

function Interruptor({ icone, titulo, nota, ligado, onMudar, aviso }) {
  return (
    <button type="button" role="switch" aria-checked={ligado} className="mv-interruptor" onClick={() => onMudar(!ligado)}>
      <HugeiconsIcon icon={icone} size={20} strokeWidth={1.7} aria-hidden="true" />
      <span className="mv-interruptor__texto">
        <strong>{titulo}</strong>
        <small>{aviso ?? nota}</small>
      </span>
      <span className="mv-interruptor__chave" aria-hidden="true" />
    </button>
  );
}

function Segmentos({ rotulo, valor, opcoes, onMudar }) {
  // opcoes: [valor, nome, desabilitado?, dica?]
  return (
    <div className="mv-segmentos">
      <span className="mv-segmentos__rotulo" id={`seg-${rotulo}`}>{rotulo}</span>
      <div className="mv-segmentos__grupo" role="group" aria-labelledby={`seg-${rotulo}`}>
        {opcoes.map(([v, nome, desabilitado, dica]) => (
          <button key={String(v)} type="button" aria-pressed={valor === v} disabled={Boolean(desabilitado)} title={dica} onClick={() => onMudar(v)}>
            {nome}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function CamadasMapa({ camadas, onMudar, contagem, tema, opcoes, onOpcao, temaEscolha, onTema, nFavoritas, onOnibus, realistaDisponivel = true }) {
  const [aberto, setAberto] = useState(false);
  const raiz = useRef(null);
  const desligadas = CHIPS.filter((c) => !camadas[c.id]).length;

  // Fecha com Esc ou ao tocar fora.
  useEffect(() => {
    if (!aberto) return undefined;
    const fora = (e) => raiz.current && !raiz.current.contains(e.target) && setAberto(false);
    const tecla = (e) => e.key === 'Escape' && setAberto(false);
    document.addEventListener('pointerdown', fora);
    document.addEventListener('keydown', tecla);
    return () => {
      document.removeEventListener('pointerdown', fora);
      document.removeEventListener('keydown', tecla);
    };
  }, [aberto]);

  const semFavoritas = nFavoritas === 0 ? 'Marque linhas com ★ para usar' : null;
  return (
    <div className="mv-camadas" ref={raiz}>
      <button type="button" className="mv-controle" aria-expanded={aberto} aria-controls="mv-camadas-lista" aria-label={desligadas > 0 ? `Camadas do mapa, ${desligadas} desligada${desligadas > 1 ? 's' : ''}` : 'Camadas do mapa'} onClick={() => setAberto((a) => !a)}>
        <HugeiconsIcon icon={Layers01Icon} size={20} strokeWidth={1.8} aria-hidden="true" />
        {desligadas > 0 && <span className="mv-controle__marca" aria-hidden="true">{desligadas}</span>}
      </button>
      {aberto && (
        <div className="mv-camadas__popover mv-camadas__popover--novo" id="mv-camadas-lista" role="group" aria-label="Camadas do mapa">
          <p className="mv-camadas__titulo">Mostrar no mapa</p>
          <div className="mv-chips">
            {CHIPS.map((c) => {
              const ligada = camadas[c.id];
              const n = contagem?.[c.id];
              return (
                <button key={c.id} type="button" role="switch" aria-checked={ligada} className="mv-chip" onClick={() => onMudar(c.id, !ligada)} title={n !== undefined ? `${n.toLocaleString('pt-BR')} com sinal agora` : c.id === 'barcas' ? 'Sem posição ao vivo: só o trajeto aproximado' : 'Sem posição ao vivo: só traçado e estações'}>
                  <Simbolo id={c.id} tema={tema} />
                  <span>{c.rotulo}</span>
                </button>
              );
            })}
          </div>

          <div className="mv-interruptores">
            <Interruptor icone={Location01Icon} titulo="Todos os pontos" nota="Com o mapa de perto" ligado={camadas.pontos} onMudar={(v) => onMudar('pontos', v)} />
            <Interruptor icone={StarIcon} titulo="Só as minhas linhas" nota="Esconde os outros ônibus" aviso={semFavoritas} ligado={opcoes.soMinhas} onMudar={(v) => onOpcao('soMinhas', v)} />
            <Interruptor icone={Route01Icon} titulo="Traçado das minhas linhas" nota="Por onde elas passam" aviso={semFavoritas} ligado={opcoes.tracadoMinhas} onMudar={(v) => onOpcao('tracadoMinhas', v)} />
          </div>

          <p className="mv-camadas__titulo mv-camadas__titulo--aparencia">Aparência</p>
          <div className="mv-aparencia">
            <Segmentos rotulo="Mapa" valor={opcoes.mapa3d} opcoes={[[false, '2D'], [true, '3D']]} onMudar={(v) => onOpcao('mapa3d', v)} />
            <Segmentos
              rotulo="Ônibus"
              valor={opcoes.realista ? 'realista' : opcoes.detalhado ? 'pilula' : 'simples'}
              opcoes={[['simples', 'Simples'], ['pilula', 'Pílula'], ['realista', 'Realista', !realistaDisponivel, realistaDisponivel ? 'Ônibus em 3D, com a câmera inclinada' : 'Neste aparelho (ou com "reduzir movimento") o Realista fica desligado']]}
              onMudar={onOnibus}
            />
            {opcoes.realista && !realistaDisponivel && <p className="mv-nota">Realista desligado neste aparelho: usando pílulas.</p>}
            <Segmentos rotulo="Tema" valor={temaEscolha} opcoes={[['auto', 'Auto'], ['claro', 'Claro'], ['escuro', 'Escuro']]} onMudar={onTema} />
          </div>
        </div>
      )}
    </div>
  );
}

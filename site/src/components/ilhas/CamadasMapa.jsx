// Camadas do mapa ao vivo (botão flutuante que abre um popover): grade 2×3 de chips dos modais, interruptores
// (todos os pontos, só as minhas linhas, traçado das minhas linhas) e "Aparência" (mapa 2D/3D, ônibus simples/
// detalhado, tema). Nada depende só da cor: cada chip tem nome e estado (aria-pressed). Alvos de 44 px no toque.
import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Layers01Icon } from '@hugeicons/core-free-icons';
import { CHIPS } from './camadas-chips.js';

// O conteúdo do popover só baixa quando a pessoa abre as Camadas (ou passa o ponteiro no botão).
const carregarPainel = () => import('./CamadasPainel.jsx');
const CamadasPainel = lazy(carregarPainel);

export default function CamadasMapa({ camadas, onMudar, contagem, tema, opcoes, onOpcao, temaEscolha, onTema, nFavoritas, onOnibus, realistaDisponivel = true, linhaAberta = null }) {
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

  return (
    <div className="mv-camadas" ref={raiz}>
      <button type="button" className="mv-controle" aria-expanded={aberto} aria-controls="mv-camadas-lista" aria-label={desligadas > 0 ? `Camadas do mapa, ${desligadas} desligada${desligadas > 1 ? 's' : ''}` : 'Camadas do mapa'} onPointerEnter={carregarPainel} onFocus={carregarPainel} onClick={() => setAberto((a) => !a)}>
        <HugeiconsIcon icon={Layers01Icon} size={20} strokeWidth={1.8} aria-hidden="true" />
        {desligadas > 0 && <span className="mv-controle__marca" aria-hidden="true">{desligadas}</span>}
      </button>
      {aberto && (
        <Suspense fallback={null}>
          <CamadasPainel camadas={camadas} onMudar={onMudar} contagem={contagem} tema={tema} opcoes={opcoes} onOpcao={onOpcao} temaEscolha={temaEscolha} onTema={onTema} nFavoritas={nFavoritas} onOnibus={onOnibus} realistaDisponivel={realistaDisponivel} linhaAberta={linhaAberta} />
        </Suspense>
      )}
    </div>
  );
}

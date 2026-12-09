// Atalhos compactos do alto do painel: Casa, Trabalho e "Perto de mim" (localização do aparelho).
// Os lugares e a localização ficam só neste aparelho; nada é enviado ao painel. Quem usa o resultado
// é o PertoDeMim (carregado sob demanda): aqui só se escolhe a origem.
import { HugeiconsIcon } from '@hugeicons/react';
import { Alert02Icon, Briefcase01Icon, Gps01Icon, Home01Icon } from '@hugeicons/core-free-icons';

function Icone({ icone, tamanho = 18 }) {
  return <HugeiconsIcon icon={icone} size={tamanho} strokeWidth={1.8} aria-hidden="true" />;
}

function Atalho({ rotulo, icone, salvo, ativo, onUsar }) {
  return (
    <button
      type="button"
      className={`mv-atalho${salvo ? '' : ' mv-atalho--vazio'}`}
      aria-pressed={ativo}
      onClick={onUsar}
      aria-label={salvo ? `Ver pontos perto de ${rotulo}` : `${rotulo}: ainda não definido. Toque para escolher no mapa.`}
    >
      <Icone icone={icone} tamanho={17} />
      <span>{rotulo}</span>
    </button>
  );
}

export default function BarraLugares({ lugares, geo, escolhendo, origemFonte, onGps, onLugar, onCancelarEscolha }) {
  return (
    <div className="mv-lugares">
      <div className="mv-atalhos" role="group" aria-label="Ver pontos perto de">
        <Atalho rotulo="Casa" icone={Home01Icon} salvo={Boolean(lugares.casa)} ativo={origemFonte === 'casa'} onUsar={() => onLugar('casa')} />
        <Atalho rotulo="Trabalho" icone={Briefcase01Icon} salvo={Boolean(lugares.trabalho)} ativo={origemFonte === 'trabalho'} onUsar={() => onLugar('trabalho')} />
        <button type="button" className="mv-atalho mv-atalho--principal" onClick={onGps} disabled={geo.estado === 'pedindo'} aria-pressed={origemFonte === 'gps'}>
          <Icone icone={Gps01Icon} tamanho={17} />
          <span>{geo.estado === 'pedindo' ? 'Procurando…' : 'Perto de mim'}</span>
        </button>
      </div>
      {escolhendo && (
        <p className="mv-aviso" role="status">
          <Icone icone={Alert02Icon} />
          <span>Toque no mapa para definir {escolhendo === 'casa' ? 'Casa' : 'Trabalho'}.</span>
          <button type="button" onClick={onCancelarEscolha}>Cancelar</button>
        </p>
      )}
      {geo.texto && geo.estado !== 'ocioso' && (
        <p className="mv-aviso" role={geo.estado === 'pedindo' ? 'status' : 'alert'}>
          <Icone icone={Alert02Icon} />
          <span>{geo.texto}</span>
        </p>
      )}
    </div>
  );
}

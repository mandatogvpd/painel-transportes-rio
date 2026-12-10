// Atalhos compactos do alto do painel: Casa e Trabalho, lado a lado. A localização do aparelho ("perto de
// mim") fica no botão de GPS da régua do mapa e no cartão "Chegando perto de você".
// Os lugares e a localização ficam só neste aparelho; nada é enviado ao painel. Quem usa o resultado
// é o PertoDeMim (carregado sob demanda): aqui só se escolhe a origem.
import { useEffect, useState } from 'react';
import { TEXTO_PRECISAO, buscarEndereco, pareceEndereco, sugestoesLocais } from '../../lib/mapa-endereco.js';
import { HugeiconsIcon } from '@hugeicons/react';
import { Alert02Icon, Briefcase01Icon, Home01Icon } from '@hugeicons/core-free-icons';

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
      aria-label={ativo ? `${rotulo}: selecionado. Toque para fechar.` : salvo ? `Ver pontos perto de ${rotulo}` : `${rotulo}: ainda não definido. Toque para digitar o endereço.`}
    >
      <Icone icone={icone} tamanho={17} />
      <span>{rotulo}</span>
    </button>
  );
}

/** Digitar o endereço de Casa ou Trabalho. Sugestões locais na hora; rua e número só ao tocar em "Buscar endereço completo". */
function EscolherEndereco({ nome, bairros, estacoes, onEscolher, onCancelar, onDigitar }) {
  const [texto, setTexto] = useState('');
  const [achados, setAchados] = useState(null); // null = ainda não buscou
  const [buscando, setBuscando] = useState(false);
  const [erro, setErro] = useState('');
  const locais = sugestoesLocais(texto, { bairros, estacoes });
  const buscar = async () => {
    setBuscando(true);
    setErro('');
    try {
      setAchados(await buscarEndereco(texto));
    } catch {
      setAchados(null);
      setErro('Não consegui buscar o endereço agora. Tente de novo ou escolha no mapa.');
    } finally {
      setBuscando(false);
    }
  };
  const itens = (lista) =>
    lista.map((s, i) => (
      <li key={`${s.nome}-${i}`}>
        <button type="button" onClick={() => onEscolher(s.lat, s.lon)}>
          <b>{s.nome}</b>
          {s.detalhe && <small> · {s.detalhe}</small>}
          {s.precisao && <small className={`mv-endereco__precisao mv-endereco__precisao--${s.precisao}`}>{TEXTO_PRECISAO[s.precisao]}</small>}
        </button>
      </li>
    ));
  return (
    <div className="mv-endereco" role="group" aria-label={`Definir ${nome}`}>
      <label>
        <span>Endereço de {nome}</span>
        <input
          type="text"
          value={texto}
          onChange={(e) => { onDigitar?.(); setTexto(e.target.value); setAchados(null); setErro(''); }}
          placeholder="Rua e número, CEP ou bairro"
          autoComplete="off"
          enterKeyHint="search"
        />
      </label>
      {locais.length > 0 && <ul className="mv-endereco__lista">{itens(locais)}</ul>}
      {pareceEndereco(texto) && (
        <button type="button" className="mv-endereco__buscar" onClick={buscar} disabled={buscando}>
          {buscando ? 'Buscando…' : 'Buscar endereço completo'}
        </button>
      )}
      {achados && (achados.length > 0 ? <ul className="mv-endereco__lista">{itens(achados)}</ul> : <p className="mv-nota">Nenhum endereço encontrado no Rio. Confira o número ou use o CEP.</p>)}
      {erro && <p className="mv-nota" role="alert">{erro}</p>}
      <div className="mv-endereco__acoes">
        <button type="button" onClick={onCancelar}>Escolher no mapa</button>
      </div>
    </div>
  );
}

export default function BarraLugares({ lugares, geo, escolhendo, origemFonte, onLugar, onCancelarEscolha, bairros, estacoes, onEndereco, onDigitar }) {
  const [modoMapa, setModoMapa] = useState(false);
  useEffect(() => {
    if (!escolhendo) setModoMapa(false);
  }, [escolhendo]);
  return (
    <div className="mv-lugares">
      <div className="mv-atalhos" role="group" aria-label="Ver pontos perto de">
        <Atalho rotulo="Casa" icone={Home01Icon} salvo={Boolean(lugares.casa)} ativo={origemFonte === 'casa' || escolhendo === 'casa'} onUsar={() => onLugar('casa')} />
        <Atalho rotulo="Trabalho" icone={Briefcase01Icon} salvo={Boolean(lugares.trabalho)} ativo={origemFonte === 'trabalho' || escolhendo === 'trabalho'} onUsar={() => onLugar('trabalho')} />
      </div>
      {escolhendo && !modoMapa && (
        <EscolherEndereco nome={escolhendo === 'casa' ? 'Casa' : 'Trabalho'} bairros={bairros} estacoes={estacoes} onDigitar={onDigitar} onEscolher={onEndereco} onCancelar={() => setModoMapa(true)} />
      )}
      {escolhendo && modoMapa && (
        <p className="mv-aviso" role="status">
          <Icone icone={Alert02Icon} />
          <span>Toque no mapa para definir {escolhendo === 'casa' ? 'Casa' : 'Trabalho'}.</span>
          <button type="button" onClick={() => { setModoMapa(false); onCancelarEscolha(); }}>Cancelar</button>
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

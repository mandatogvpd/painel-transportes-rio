// Atalhos compactos do alto do painel: Casa e Trabalho, lado a lado. A localização do aparelho ("perto de
// mim") fica no botão de GPS da régua do mapa e no cartão "Chegando perto de você".
// Os lugares e a localização ficam só neste aparelho; nada é enviado ao painel. Quem usa o resultado
// é o PertoDeMim (carregado sob demanda): aqui só se escolhe a origem.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TEXTO_PRECISAO, cacheDaSessao, criarBuscadorEnderecos, deveBuscarRemoto, pareceEndereco, sugestoesLocais } from '../../lib/mapa-endereco.js';
import { carregarLogradouros } from '../../lib/mapa-endereco-local.js';
import { DESTINOS } from '../../lib/mapa-destinos.js';
import { HugeiconsIcon } from '@hugeicons/react';
import { Alert02Icon, Briefcase01Icon, Home01Icon } from '@hugeicons/core-free-icons';
import '../../styles/mapa-enderecos.css';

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

/**
 * Digitar o endereço de Casa ou Trabalho.
 * - Sugestões locais (lugares conhecidos, bairros, estações e ruas dos pontos de ônibus) aparecem na hora, sem rede.
 * - Com cara de endereço (número, CEP ou "Rua ..."), a busca completa sai sozinha após uma pausa na digitação: cancela a
 *   anterior, usa o cache da sessão e nunca deixa resposta velha trocar a nova (ver criarBuscadorEnderecos).
 *   O botão "Buscar endereço completo" faz a mesma busca na hora, sem esperar a pausa.
 */
function EscolherEndereco({ nome, bairros, estacoes, onEscolher, onCancelar, onDigitar }) {
  const [texto, setTexto] = useState('');
  const [achados, setAchados] = useState(null); // null = ainda sem resposta para este texto
  const [buscando, setBuscando] = useState(false);
  const [erro, setErro] = useState('');
  const [logradouros, setLogradouros] = useState(null);
  const buscador = useRef(null);
  buscador.current ??= criarBuscadorEnderecos({ cache: cacheDaSessao });
  useEffect(() => {
    let vivo = true;
    carregarLogradouros().then((lista) => vivo && setLogradouros(lista));
    return () => {
      vivo = false;
      buscador.current?.cancelar();
    };
  }, []);
  const locais = useMemo(() => {
    const todos = sugestoesLocais(texto, { bairros, estacoes, destinos: DESTINOS, logradouros });
    // Com resposta do servidor (mais precisa), as ruas dos pontos de ônibus saem da lista.
    return achados?.length ? todos.filter((x) => x.tipo !== 'logradouro') : todos;
  }, [texto, bairros, estacoes, logradouros, achados]);
  const pedir = useCallback((valor, imediato = false) => {
    setAchados(null);
    setErro('');
    buscador.current.pedir(valor, {
      imediato,
      aoCarregar: setBuscando,
      aoResultado: (lista, meta) => setAchados(meta?.limitado ? null : lista), // limitado (429): some só a busca remota; a local segue
      aoErro: () => setErro('Não consegui buscar o endereço agora. Tente de novo ou escolha no mapa.'),
    });
  }, []);
  const mudar = (valor) => {
    onDigitar?.();
    setTexto(valor);
    if (deveBuscarRemoto(valor)) pedir(valor);
    else {
      buscador.current.cancelar();
      setAchados(null);
      setBuscando(false);
      setErro('');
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
    <div className="mv-endereco" role="group" aria-label={`Definir ${nome}`} aria-busy={buscando}>
      <label>
        <span>Endereço de {nome}</span>
        <input
          type="text"
          value={texto}
          onChange={(e) => mudar(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && deveBuscarRemoto(texto)) pedir(texto, true);
          }}
          placeholder="Rua e número, CEP ou bairro"
          autoComplete="off"
          enterKeyHint="search"
        />
      </label>
      <div className="mv-endereco__carga" aria-hidden="true" />
      <span className="mv-endereco__sr" role="status">{buscando ? 'Buscando endereços…' : ''}</span>
      {achados?.length > 0 && <ul className="mv-endereco__lista">{itens(achados)}</ul>}
      {locais.length > 0 && <ul className="mv-endereco__lista">{itens(locais)}</ul>}
      {pareceEndereco(texto) && (
        <button type="button" className="mv-endereco__buscar" onClick={() => pedir(texto, true)}>
          Buscar endereço completo
        </button>
      )}
      {achados && achados.length === 0 && <p className="mv-nota">Nenhum endereço encontrado no Rio. Confira o número ou use o CEP.</p>}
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

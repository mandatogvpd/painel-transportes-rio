// "Chegando perto de você": pontos de ônibus em volta de um lugar e os ônibus que ainda vão passar
// por eles. Carregado sob demanda (React.lazy) pelo MapaVivo, junto com o h3-js, para não pesar na
// abertura do /mapa/. A localização fica no aparelho: o navegador só baixa os arquivos de pontos das
// células H3 em volta (public/dados/vivo/pontos/<célula>.json), que são iguais para todo mundo.
//
// Fatos medidos: pontos que faltam e distância pelo traçado oficial, mais a idade do sinal. Ao lado, desde a Rodada B
// (18/12/2026), "a X min daqui (estimativa)", sempre rotulado (lib/mapa-estimativa.js; método em docs/METODOLOGIA-MAPA.md). A distância até o ponto é a real a pé, pelas ruas (/api/caminho-pe); se o serviço
// oscilar, cai para a linha reta e diz que é em linha reta.
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  Alert02Icon,
  ArrowRight01Icon,
  Bus01Icon,
  Cancel01Icon,
  InformationCircleIcon,
  Location01Icon,
  Notification01Icon,
  StarIcon,
  WhatsappIcon,
} from '@hugeicons/core-free-icons';
import { carregarVelocidadeTipica, estimarChegada, textoMinutos, veiculosDoSentido } from '../../lib/mapa-estimativa.js';
import { alertaDoPonto, ehAlertaDoPonto } from '../../lib/mapa-sino.js';
import '../../styles/mapa-rankings.css'; // só o bloco .mvr-info (Como funciona)
import '../../styles/mapa-rodada3.css';
import LetreiroLed from './LetreiroLed.jsx';
import BotaoSino from './BotaoSino.jsx';
import SeloAr from './SeloAr.jsx';
import { carregarListaDeLinhas } from '../../lib/mapa-lista-dados.js';
import { melhorOpcao } from '../../lib/mapa-melhor-opcao.js';
import { estacoesPerto } from '../../lib/mapa-destinos.js';
import { NOMES_DO_MODO } from '../../lib/mapa-camadas.js';
import { contarDaLinha } from '../../lib/mapa-vivo.js';
import { horaRio } from '../../lib/landing-comum.js';
import { linkWhatsApp } from '../../lib/mapa-compartilhar.js';
import { gridDisk, latLngToCell } from 'h3-js';
import { corDaLinha, estiloDoDistintivo } from '../../lib/mapa-pilula.js';
import { buscarCaminhos, linhaDoCaminho, textoCaminho } from '../../lib/mapa-caminho-pe.js';
import { carregarCelula as carregarCelulaCompartilhada } from '../../lib/mapa-pontos-vista.js';
import { decodificarPolilinha, textoIdade } from '../../lib/mapa-vivo.js';
import DenuncieAqui from './DenuncieAqui.jsx';
import {
  ANEL_H3,
  LIMITE_PONTO_PERTO_M,
  RESOLUCAO_H3,
  chegadasAoPonto,
  distanciaReta,
  posicoesDosPontos,
  prepararTracado,
  salvarLugar,
  textoDistancia,
  textoPontos,
} from '../../lib/mapa-pontos.js';

const MAX_PONTOS_PERTO = 5;
const LINHAS_INICIAIS = 4;

function Icone({ icone, tamanho = 18 }) {
  return <HugeiconsIcon icon={icone} size={tamanho} strokeWidth={1.8} aria-hidden="true" />;
}

// Mesma carga (e mesmo cache) dos pontos da tela: só pede célula que tem arquivo.
const carregarCelula = (cel) => carregarCelulaCompartilhada(cel);

const linhasCache = new Map(); // código -> { dados, porSentido: Map }
async function carregarLinha(codigo) {
  if (linhasCache.has(codigo)) return linhasCache.get(codigo);
  let item = null;
  if (/^VLT/i.test(codigo)) return item; // o traçado do VLT está em trilhos.json: não há arquivo da linha (daria 404)
  try {
    const r = await fetch(`/dados/vivo/linhas/${encodeURIComponent(codigo)}.json`);
    if (r.ok) {
      const dados = await r.json();
      const fichas = new Map(dados.pontos.map((p) => [p.id, p]));
      const porSentido = new Map();
      for (const s of dados.sentidos) {
        const coordenadas = decodificarPolilinha(s.tracado);
        if (coordenadas.length < 2) continue;
        const tracado = prepararTracado(coordenadas);
        const sequencia = s.pontos.map((id) => fichas.get(id)).filter(Boolean);
        porSentido.set(s.id, {
          destino: s.destino,
          tracado,
          ids: sequencia.map((p) => p.id),
          along: posicoesDosPontos(tracado, sequencia),
        });
      }
      item = { dados, porSentido };
    }
  } catch {
    /* linha sem arquivo: aparece como "sem traçado" */
  }
  linhasCache.set(codigo, item);
  return item;
}

/** Ponto com as linhas já por nome: { id, nome, lat, lon, usos: [{ codigo, sentido, ordem }] }. */
function expandirPonto(celula, p) {
  const [id, nome, lat, lon, compactos] = p;
  return { id, nome, lat, lon, cel: celula.celula, usos: compactos.map(([i, sentido, ordem]) => ({ codigo: celula.linhas[i], sentido, ordem })) };
}

async function pontosEmVolta(lat, lon) {
  const centro = latLngToCell(lat, lon, RESOLUCAO_H3);
  const celulas = await Promise.all(gridDisk(centro, ANEL_H3).map(carregarCelula));
  const todos = [];
  for (const c of celulas) if (c) for (const p of c.pontos) todos.push(expandirPonto(c, p));
  return todos
    .map((p) => ({ ...p, dist: distanciaReta(lat, lon, p.lat, p.lon) }))
    .sort((a, b) => a.dist - b.dist);
}

const MAX_BADGES = 4;

/** Linhas do ponto sem repetir (uma linha pode passar nos dois sentidos), com o modal de cada uma. */
function linhasDoPonto(p, modoDe) {
  const vistos = new Set();
  const lista = [];
  for (const u of p.usos) {
    if (vistos.has(u.codigo)) continue;
    vistos.add(u.codigo);
    lista.push({ codigo: u.codigo, modo: modoDe(u.codigo) });
  }
  return lista;
}

/** Distância curta para o visor LED: "450 M" / "2,2 KM". */
const distanciaLed = (m) => (m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} M` : `${(m / 1000).toFixed(1).replace('.', ',')} KM`);

/**
 * Quadro de chegadas em LED (matriz de pontos, amarelo sobre #08111F): número da linha, destino e a distância REAL do ônibus mais perto, no
 * traçado oficial. Embaixo de cada linha, os pontos que faltam e a idade do sinal. O "a X min daqui" ao lado é estimativa, sempre rotulada (lib/mapa-estimativa.js).
 */
function Letreiro({ linhas, aoAbrirLinha, grande = false }) {
  return (
    <ul className={`mv-letreiro mvl-quadro${grande ? ' mv-letreiro--grande mvl-quadro--grande' : ''}`} aria-label="Ônibus a caminho deste ponto">
      {linhas.map((l) => {
        const c = l.chegadas[0];
        const destino = l.destino || l.nome || '';
        return (
          <li key={`${l.codigo}-${l.sentido}`} className="mvl-quadro__linha mv-letreiro__linha">
            <button type="button" className="mvl-quadro__led" onClick={() => aoAbrirLinha(l.codigo, l.sentido)} aria-label={`Abrir a linha ${l.codigo} no mapa${c ? `: ônibus a ${textoDistancia(c.metros)}` : ''}`}>
              <LetreiroLed fixo={l.codigo} textos={[destino]} direita={c ? distanciaLed(c.metros) : '--'} colunas={132} rotulo={`Linha ${l.codigo}, rumo a ${destino}${c ? `, ônibus a ${textoDistancia(c.metros)}` : ', sem ônibus a caminho'}`} />
            </button>
            <small className="mvl-quadro__sub">
              {c ? `${textoPontos(c.pontosAteAqui)}${c.min != null ? ` · ${textoMinutos(c.min)}` : ''} · sinal de há ${textoIdade(c.idade)}${c.ordem ? ` · veículo ${c.ordem}` : ''}${l.chegadas.length > 1 ? ` · mais ${l.chegadas.length - 1} atrás` : ''}` : l.semTracado ? 'Sem traçado para medir' : 'Nenhum ônibus a caminho no mapa agora'}
            </small>
          </li>
        );
      })}
    </ul>
  );
}

/** Cartão de um ponto próximo: ícone de parada, nome, distância, prévia das linhas e seta de ação. */
function CartaoPonto({ ponto, rota, modoDe, corDe, onEscolher }) {
  const distTexto = textoCaminho(rota, ponto.dist);
  const linhas = linhasDoPonto(ponto, modoDe);
  const mostradas = linhas.slice(0, MAX_BADGES);
  const resto = linhas.length - mostradas.length;
  return (
    <button type="button" className="mv-ponto-cartao" onClick={() => onEscolher(ponto)} aria-label={`${ponto.nome}, ${distTexto}, ${linhas.length} ${linhas.length === 1 ? 'linha' : 'linhas'}. Ver os ônibus a caminho.`}>
      <span className="mv-ponto-cartao__icone" aria-hidden="true">
        <Icone icone={Bus01Icon} tamanho={20} />
      </span>
      <span className="mv-ponto-cartao__corpo">
        <strong className="mv-ponto-cartao__nome">{ponto.nome}</strong>
        <span className="mv-ponto-cartao__dist">{distTexto}</span>
        <span className="mv-badges" aria-hidden="true">
          {mostradas.map((l) => (
            <span key={l.codigo} className="mv-badge" style={estiloDoDistintivo(corDe(l.codigo, l.modo))}>{l.codigo}</span>
          ))}
          {resto > 0 && <span className="mv-badge mv-badge--mais">+{resto}</span>}
        </span>
      </span>
      <span className="mv-ponto-cartao__seta" aria-hidden="true">
        <Icone icone={ArrowRight01Icon} />
      </span>
    </button>
  );
}

function PertoDeMim({ vivo, deslocamentoS, ponto, aoPonto, aoMapa, voarPara, escolhaRef, cliquePontoRef, aoAbrirLinha, origemInicial, lugares, setLugares, onLimpar, onEsquecer, aoOrigemManual, coresLinhas, estacoes = [], alertas = [], onSino, pontosFavoritos = [], onFavoritarPonto, avisarTodasAoAbrir = null, aoAvisarTodas }) {
  const [origem, setOrigem] = useState(null); // { lat, lon, fonte }
  const [escolhendo, setEscolhendo] = useState(false);
  const [perto, setPerto] = useState(null); // lista de pontos em volta, ou null enquanto não busca
  const [buscando, setBuscando] = useState(false);
  const [pontoSel, setPontoSel] = useState(null);
  const [chegadas, setChegadas] = useState(null);
  const [verTodas, setVerTodas] = useState(false);
  const [aviso, setAviso] = useState('');
  const [caminhos, setCaminhos] = useState({}); // id do ponto -> rota a pé (ou null = só linha reta)
  const [caminhoSel, setCaminhoSel] = useState(null); // rota a pé (com traçado) até o ponto aberto
  const [mudando, setMudando] = useState(false); // com um ponto aberto, os atalhos ficam recolhidos
  const [qualidade, setQualidade] = useState(null); // código -> { ar, nota } (lista leve do build)
  const [estPerto, setEstPerto] = useState([]); // "Como chegar": estações perto do destino, com a distância a pé
  useEffect(() => {
    let ativo = true;
    carregarListaDeLinhas().then((d) => ativo && setQualidade(d.porCodigo));
    return () => {
      ativo = false;
    };
  }, []);
  const vivoRef = useRef(vivo);
  vivoRef.current = { vivo, deslocamentoS };

  // Origem -> pontos em volta.
  useEffect(() => {
    if (!origem) return undefined;
    let cancelado = false;
    setBuscando(true);
    pontosEmVolta(origem.lat, origem.lon).then((todos) => {
      if (cancelado) return;
      setPerto(todos.filter((p) => p.dist <= LIMITE_PONTO_PERTO_M).slice(0, MAX_PONTOS_PERTO));
      setBuscando(false);
    });
    return () => {
      cancelado = true;
    };
  }, [origem]);

  // Pontos em volta -> distância real a pé de cada um (em lote). Até chegar, o cartão mostra a linha reta.
  useEffect(() => {
    setCaminhos({});
    if (!origem || !perto?.length) return undefined;
    const controle = new AbortController();
    buscarCaminhos(origem, perto, { sinal: controle.signal }).then((rotas) => {
      if (!controle.signal.aborted) setCaminhos(Object.fromEntries(perto.map((p, i) => [p.id, rotas[i]])));
    });
    return () => controle.abort();
  }, [origem, perto]);

  // "Como chegar": estações de metrô, trem, VLT, barca e BRT mais perto do destino, com a distância real a pé.
  useEffect(() => {
    setEstPerto([]);
    if (origem?.fonte !== 'destino') return undefined;
    const itens = estacoesPerto(estacoes, origem.lat, origem.lon, distanciaReta);
    if (!itens.length) return undefined;
    setEstPerto(itens.map((e) => ({ ...e, rota: null })));
    const controle = new AbortController();
    buscarCaminhos(origem, itens.map((e) => ({ lat: e.centro[1], lon: e.centro[0] })), { sinal: controle.signal }).then((rotas) => {
      if (!controle.signal.aborted) setEstPerto(itens.map((e, i) => ({ ...e, rota: rotas[i] })));
    });
    return () => controle.abort();
  }, [origem, estacoes]);

  // Ponto aberto + origem -> caminho a pé (com traçado) até ele.
  useEffect(() => {
    setCaminhoSel(null);
    if (!origem || !pontoSel) return undefined;
    const controle = new AbortController();
    buscarCaminhos(origem, [pontoSel], { tracado: true, sinal: controle.signal }).then(([rota]) => {
      if (!controle.signal.aborted) setCaminhoSel(rota);
    });
    return () => controle.abort();
  }, [origem, pontoSel]);

  // Ponto escolhido (ou vindo do endereço) -> dados do ponto.
  useEffect(() => {
    if (!ponto) {
      setPontoSel(null);
      setChegadas(null);
      return undefined;
    }
    let cancelado = false;
    carregarCelula(ponto.cel).then((c) => {
      if (cancelado) return;
      const achado = c?.pontos.find((p) => p[0] === ponto.id);
      if (!achado) {
        setPontoSel(null);
        setAviso('Não encontrei este ponto. O link pode ser de uma versão antiga dos dados.');
        return;
      }
      setAviso('');
      const p = expandirPonto(c, achado);
      setPontoSel(p);
      setVerTodas(false);
      voarPara(p.lat, p.lon, 16);
    });
    return () => {
      cancelado = true;
    };
  }, [ponto, voarPara]);

  // Ponto + posições ao vivo -> chegadas (refeito a cada retrato novo).
  useEffect(() => {
    if (!pontoSel || !vivo) return undefined;
    let cancelado = false;
    (async () => {
      const codigos = [...new Set(pontoSel.usos.map((u) => u.codigo))];
      await Promise.all([...codigos.map(carregarLinha), carregarVelocidadeTipica()]);
      if (cancelado) return;
      const linhas = pontoSel.usos.map((u) => {
        const info = linhasCache.get(u.codigo);
        const sentido = info?.porSentido.get(u.sentido);
        const indiceAlvo = sentido ? sentido.ids.indexOf(pontoSel.id) : -1;
        const nome = info?.dados.nome ?? '';
        if (!sentido || indiceAlvo < 0) return { ...u, destino: sentido?.destino, nome, chegadas: [], semTracado: true };
        const iLinha = vivo.linhas.indexOf(u.codigo);
        const veiculos = veiculosDoSentido(vivo, iLinha, u.sentido, sentido.tracado, deslocamentoS);
        const agoraMs = Date.now();
        const lista = chegadasAoPonto({ tracado: sentido.tracado, alongPontos: sentido.along, indiceAlvo, veiculos }).map((c) => {
          const e = estimarChegada(c, { previsto: info.dados.previsto, sentido: u.sentido, tracado: sentido.tracado, agoraMs });
          return { ...c, min: e.min, fonteMin: e.fonte };
        });
        return { ...u, destino: sentido.destino, nome, chegadas: lista };
      });
      linhas.sort((a, b) => (a.chegadas[0]?.metros ?? Infinity) - (b.chegadas[0]?.metros ?? Infinity));
      setChegadas(linhas);
    })();
    return () => {
      cancelado = true;
    };
  }, [pontoSel, vivo, deslocamentoS]);

  // O que aparece no mapa: a pessoa, os pontos em volta e o ponto escolhido.
  useEffect(() => {
    const features = [];
    if (origem) features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [origem.lon, origem.lat] }, properties: { tipo: 'eu', fonte: origem.fonte, precisao: origem.precisao ?? null } });
    const caminho = linhaDoCaminho(caminhoSel);
    if (caminho) features.push(caminho);
    for (const p of perto ?? []) {
      features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [p.lon, p.lat] }, properties: { tipo: 'ponto', id: p.id, cel: p.cel, nome: p.nome } });
    }
    if (pontoSel) features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [pontoSel.lon, pontoSel.lat] }, properties: { tipo: 'sel', id: pontoSel.id, cel: pontoSel.cel, nome: pontoSel.nome } });
    aoMapa({ type: 'FeatureCollection', features });
  }, [origem, perto, pontoSel, caminhoSel, aoMapa]);
  useEffect(() => () => aoMapa({ type: 'FeatureCollection', features: [] }), [aoMapa]);

  const escolher = useCallback(
    (p) => {
      aoPonto({ id: p.id, cel: p.cel });
    },
    [aoPonto],
  );
  useEffect(() => {
    cliquePontoRef.current = (props) => aoPonto({ id: props.id, cel: props.cel });
    return () => {
      cliquePontoRef.current = null;
    };
  }, [cliquePontoRef, aoPonto]);

  const usarOrigem = useCallback(
    (o) => {
      if (o.fonte !== 'gps') aoOrigemManual?.(); // a pessoa escolheu outro lugar: o GPS contínuo deixa de mandar na origem
      setOrigem(o);
      setEscolhendo(false);
      escolhaRef.current = null;
      aoPonto(null);
      voarPara(o.lat, o.lon, 15.5);
    },
    [aoPonto, escolhaRef, voarPara, aoOrigemManual],
  );

  // Origem vinda de fora (o centro de um bairro escolhido na busca): usada uma vez por pedido.
  const origemUsada = useRef(null);
  useEffect(() => {
    if (!origemInicial || origemUsada.current === origemInicial.em) return;
    origemUsada.current = origemInicial.em;
    // GPS contínuo (andando): a posição nova só troca a origem (pontos em volta e distâncias a pé), sem fechar o ponto aberto
    // nem mexer no zoom e na câmera; quem cuida da câmera é o botão de GPS (lib/mapa-gps.js).
    if (origemInicial.silencioso) {
      setOrigem((atual) => (atual && atual.fonte !== 'gps' ? atual : { lat: origemInicial.lat, lon: origemInicial.lon, fonte: origemInicial.fonte, precisao: origemInicial.precisao }));
      return;
    }
    usarOrigem({ lat: origemInicial.lat, lon: origemInicial.lon, fonte: origemInicial.fonte, precisao: origemInicial.precisao, nome: origemInicial.nome });
  }, [origemInicial, usarOrigem]);

  const comecarEscolha = () => {
    setEscolhendo(true);
    escolhaRef.current = (lat, lon) => usarOrigem({ lat, lon, fonte: 'mapa' });
  };
  const cancelarEscolha = () => {
    setEscolhendo(false);
    escolhaRef.current = null;
  };

  const guardar = (nome) => setLugares(salvarLugar(nome, origem));
  const esquecer = (nome) => (onEsquecer ? onEsquecer(nome) : setLugares(salvarLugar(nome, null)));

  const modoDe = useMemo(() => {
    const modos = new Map();
    vivo?.linhas?.forEach((c, i) => modos.set(c, vivo.modos?.[i] ?? 'onibus'));
    return (codigo) => modos.get(codigo) ?? 'onibus';
  }, [vivo]);
  const corDe = useCallback((codigo, modo) => corDaLinha(codigo, modo, coresLinhas), [coresLinhas]);
  const visiveis = useMemo(() => (chegadas ? (verTodas ? chegadas : chegadas.slice(0, LINHAS_INICIAIS)) : []), [chegadas, verTodas]);
  const linhasPerto = useMemo(() => {
    const vistos = new Map();
    for (const p of perto ?? []) for (const u of p.usos) if (!vistos.has(u.codigo)) vistos.set(u.codigo, { codigo: u.codigo, modo: modoDe(u.codigo), vivos: vivo ? contarDaLinha(vivo, u.codigo).total : 0 });
    return [...vistos.values()].slice(0, 12);
  }, [perto, vivo, modoDe]);
  const melhor = useMemo(() => {
    if (!chegadas) return null;
    const porCodigo = new Map();
    for (const l of chegadas) {
      const m = l.chegadas[0]?.metros;
      if (m == null) continue;
      const q = qualidade?.get(l.codigo);
      const atual = porCodigo.get(l.codigo);
      if (!atual || m < atual.metros) porCodigo.set(l.codigo, { codigo: l.codigo, metros: m, nota: q?.nota ?? null, ar: q?.ar ?? null });
    }
    return melhorOpcao([...porCodigo.values()]);
  }, [chegadas, qualidade]);
  // Aviso único para todas as linhas do ponto (conta como um alerta só).
  const alertaTodas = alertas.find((a) => ehAlertaDoPonto(a) && a.alvoId === pontoSel?.id) ?? null;
  const avisarTodas = useCallback(() => {
    if (pontoSel && onSino) onSino(alertaTodas ?? alertaDoPonto(pontoSel, pontoSel.usos));
  }, [pontoSel, onSino, alertaTodas]);
  // "Tô no ponto!": o mapa pede para já ligar o aviso de todas as linhas assim que o ponto abrir.
  useEffect(() => {
    if (!pontoSel || !avisarTodasAoAbrir || avisarTodasAoAbrir !== pontoSel.id) return;
    if (!alertaTodas && onSino) onSino(alertaDoPonto(pontoSel, pontoSel.usos));
    aoAvisarTodas?.();
  }, [pontoSel, avisarTodasAoAbrir, alertaTodas, onSino, aoAvisarTodas]);
  const favorito = Boolean(pontoSel && pontosFavoritos.some((p) => p.id === pontoSel.id));
  const distanciaAoPonto = origem && pontoSel ? textoCaminho(caminhoSel, distanciaReta(origem.lat, origem.lon, pontoSel.lat, pontoSel.lon)) : null;
  const rotuloOrigem = { gps: 'sua localização', mapa: origem?.nome ?? 'o ponto que você escolheu no mapa', bairro: 'o centro do bairro escolhido', casa: 'Casa', trabalho: 'Trabalho', destino: origem?.nome ?? 'o destino' };

  return (
    <section className="mv-perto" aria-labelledby="mv-perto-titulo">
      <div className="mv-perto__cab">
        <h2 id="mv-perto-titulo" className="mv-subtitulo">{origem?.fonte === 'destino' ? `Como chegar: ${origem.nome}` : 'Chegando perto de você'}</h2>
        {onLimpar && (
          <button type="button" className="mv-limpar" onClick={onLimpar} aria-label="Limpar a localização e voltar ao início">
            <Icone icone={Cancel01Icon} tamanho={15} /> Limpar
          </button>
        )}
      </div>
      {!origem && !pontoSel && !buscando && (
        <p className="mv-nota">Toque em Casa, Trabalho ou Perto de mim, acima, para ver os pontos de ônibus em volta e os ônibus a caminho.</p>
      )}

      {pontoSel && (
        <div className="mv-ponto">
          <div className="mv-ponto__topo">
            <div>
              <h3>{pontoSel.nome}</h3>
              {distanciaAoPonto != null && (
                <p className="mv-nota">{distanciaAoPonto} de {origem.fonte === 'casa' ? 'Casa' : origem.fonte === 'trabalho' ? 'Trabalho' : 'você'}</p>
              )}
            </div>
            <div className="mv-ponto__botoes">
              {onFavoritarPonto && (
                <button
                  type="button"
                  className="mv-fechar mv-ponto__fav"
                  aria-pressed={favorito}
                  aria-label={favorito ? `Tirar ${pontoSel.nome} dos seus pontos` : `Guardar ${pontoSel.nome} nos seus pontos`}
                  title={favorito ? 'Tirar dos seus pontos' : 'Guardar nos seus pontos'}
                  onClick={() => onFavoritarPonto({ id: pontoSel.id, cel: pontoSel.cel, nome: pontoSel.nome })}
                >
                  <Icone icone={StarIcon} />
                </button>
              )}
              <button type="button" className="mv-fechar" onClick={() => aoPonto(null)} aria-label="Fechar o ponto">
                <Icone icone={Cancel01Icon} />
              </button>
            </div>
          </div>

          {!chegadas && <p className="mv-nota">Calculando os ônibus a caminho…</p>}
          {chegadas && (
            <>
              <Letreiro linhas={visiveis} aoAbrirLinha={aoAbrirLinha} />
              {chegadas.length > LINHAS_INICIAIS && (
                <button type="button" className="mv-botao mv-botao--claro" onClick={() => setVerTodas((v) => !v)} aria-expanded={verTodas}>
                  {verTodas ? 'Ver menos' : `Ver todas (${chegadas.length} linhas passam aqui)`}
                </button>
              )}
              <div className="mv-ponto__acoes">
                <a
                  className="mv-botao mv-botao--claro mv-whatsapp"
                  href={linkWhatsApp(`Ponto ${pontoSel.nome}: veja os ônibus a caminho, ao vivo.
${location.origin}${location.pathname}?ponto=${encodeURIComponent(pontoSel.id)}&cel=${encodeURIComponent(ponto?.cel ?? '')}`)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Icone icone={WhatsappIcon} tamanho={16} /> WhatsApp
                </a>
              </div>
              <DenuncieAqui ponto={pontoSel.nome} comRoubo />
              <section className="mvl-passam" aria-label="Linhas que passam aqui">
                <div className="mvl-passam__cab">
                  <h4>Linhas que passam aqui</h4>
                  {onSino && (
                    <button type="button" className="mvl-passam__todas" role="switch" aria-checked={Boolean(alertaTodas)} onClick={avisarTodas}>
                      <Icone icone={Notification01Icon} tamanho={15} />
                      <span>{alertaTodas ? 'Avisando todas as linhas' : 'Avisar todas as linhas'}</span>
                    </button>
                  )}
                </div>
                {alertaTodas && <small className="mvl-passam__nota">Qualquer ônibus destas linhas, no sentido que para aqui, avisa ao chegar a 500 m deste ponto (cada ônibus uma vez a cada 10 min). Toque de novo para desligar.</small>}
                <ul>
                  {chegadas.map((l) => {
                    const q = qualidade?.get(l.codigo);
                    const modo = modoDe(l.codigo);
                    const ativo = alertas.some((a) => a.linha === l.codigo && a.alvoId === pontoSel.id);
                    return (
                      <li key={`${l.codigo}-${l.sentido}`}>
                        <button type="button" className="mvl-passam__linha" onClick={() => aoAbrirLinha(l.codigo, l.sentido)}>
                          <span className="mv-badge" style={estiloDoDistintivo(corDe(l.codigo, modo))}>{l.codigo}</span>
                          <span className="mvl-passam__texto">
                            <strong>→ {l.destino || l.nome}</strong>
                            <small>{l.nome}</small>
                          </span>
                          <SeloAr ar={q?.ar} />
                          {melhor?.codigo === l.codigo && l.chegadas[0] && <span className="mvl-melhor" title={`Combina ${melhor.motivos.join(', ')}`}>Melhor opção agora</span>}
                        </button>
                        {onSino && <BotaoSino linha={l.codigo} ativo={ativo} onClick={() => onSino({ linha: l.codigo, sentido: l.sentido, alvoId: pontoSel.id, alvoNome: pontoSel.nome, lat: pontoSel.lat, lon: pontoSel.lon })} />}
                      </li>
                    );
                  })}
                </ul>
                {melhor && <small className="mvl-passam__nota">Melhor opção agora: {melhor.motivos.join(', ')} (dados oficiais e ônibus ao vivo).</small>}
              </section>
              <details className="mvr-info">
                <summary>
                  <Icone icone={InformationCircleIcon} tamanho={15} /> Como funciona
                </summary>
                <div className="mvr-info__corpo">
                  <p>“A 4 pontos daqui” conta as paradas da linha até este ponto, incluindo ele. A distância do ônibus é a do trajeto oficial da linha (GTFS).</p>
                  <p>“A X min daqui” é uma estimativa: a distância que falta dividida pela velocidade média programada da linha neste horário (traçado e duração da viagem no GTFS da Prefeitura), descontando a idade do sinal. Não considera trânsito nem paradas. Sem dado para o horário, ou com sinal de mais de 3 minutos, não aparece.</p>
                  <p>A distância e o tempo a pé vêm do mapa aberto do OpenStreetMap, pelas ruas.</p>
                </div>
              </details>
            </>
          )}
        </div>
      )}

      {pontoSel && (
        <button type="button" className="mv-botao mv-botao--claro" onClick={() => setMudando((m) => !m)} aria-expanded={mudando}>
          {mudando ? 'Esconder atalhos' : 'Mudar de lugar'}
        </button>
      )}

      <div className="mv-perto__lugar" hidden={Boolean(pontoSel) && !mudando}>
        {origem && <p className="mv-nota">Pontos em volta de {rotuloOrigem[origem.fonte]}.</p>}
        {buscando && <p className="mv-nota">Procurando pontos em volta…</p>}
        {origem?.fonte === 'destino' && !pontoSel && (perto?.length > 0 || estPerto.length > 0) && (
          <div className="mvl-destino">
            {perto?.length > 0 && (
              <>
                <h3 className="mv-tela__subtitulo">Linhas que deixam mais perto</h3>
                <ul className="mvl-destino__linhas">
                  {linhasPerto.map((l) => (
                    <li key={l.codigo}>
                      <button type="button" className="mvl-destino__linha" onClick={() => aoAbrirLinha(l.codigo)} aria-label={`Abrir a linha ${l.codigo}`}>
                        <span className="mv-badge" style={estiloDoDistintivo(corDe(l.codigo, l.modo))}>{l.codigo}</span>
                        <SeloAr ar={qualidade?.get(l.codigo)?.ar} />
                        <small className={l.vivos > 0 ? 'mvl-destino__vivo' : ''}>{l.vivos > 0 ? `${l.vivos} ${l.vivos === 1 ? 'veículo' : 'veículos'} agora` : 'sem sinal agora'}</small>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {estPerto.length > 0 && (
              <>
                <h3 className="mv-tela__subtitulo">Estações perto</h3>
                <ul className="mvl-destino__estacoes">
                  {estPerto.map((e) => (
                    <li key={`${e.modo}-${e.nome}`}>
                      <strong>{e.nome}</strong>
                      <small>{NOMES_DO_MODO[e.modo] ?? e.modo} · {textoCaminho(e.rota, e.metros)}</small>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
        {perto && !pontoSel && (
          <>
            {perto.length === 0 ? (
              <p className="mv-nota">Nenhum ponto de ônibus num raio de {textoDistancia(LIMITE_PONTO_PERTO_M)}, no cadastro de pontos da Prefeitura (GTFS).</p>
            ) : (
              <ul className="mv-pontos" aria-label="Pontos de ônibus perto de você">
                {perto.map((p) => (
                  <li key={p.id}>
                    <CartaoPonto ponto={p} rota={caminhos[p.id] ?? null} modoDe={modoDe} corDe={corDe} onEscolher={escolher} />
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        {aviso && (
          <p className="mv-aviso" role="status">
            <Icone icone={Alert02Icon} />
            <span>{aviso}</span>
          </p>
        )}
        {origem && (origem.fonte === 'gps' || origem.fonte === 'mapa') && (
          <div className="mv-lugar__salvar">
            <span>Salvar como:</span>
            <button type="button" onClick={() => guardar('casa')}>Casa</button>
            <button type="button" onClick={() => guardar('trabalho')}>Trabalho</button>
          </div>
        )}
        {origem && (origem.fonte === 'casa' || origem.fonte === 'trabalho') && (
          <button type="button" className="mv-lugar__esquecer" onClick={() => esquecer(origem.fonte)}>
            Esquecer {origem.fonte === 'casa' ? 'Casa' : 'Trabalho'}
          </button>
        )}
        <div className="mv-atalhos">
          <button type="button" className="mv-atalho" onClick={escolhendo ? cancelarEscolha : comecarEscolha} aria-pressed={escolhendo}>
            <Icone icone={Location01Icon} tamanho={17} />
            <span>{escolhendo ? 'Cancelar escolha' : 'Escolher outro lugar no mapa'}</span>
          </button>
        </div>
        {escolhendo && (
          <p className="mv-aviso" role="status">
            <Icone icone={Location01Icon} />
            <span>Toque no mapa no lugar onde você está ou quer pegar o ônibus.</span>
          </p>
        )}
      </div>
    </section>
  );
}

export default memo(PertoDeMim);

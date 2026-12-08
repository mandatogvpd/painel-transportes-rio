// "Chegando perto de você": pontos de ônibus em volta de um lugar e os ônibus que ainda vão passar
// por eles. Carregado sob demanda (React.lazy) pelo MapaVivo, junto com o h3-js, para não pesar na
// abertura do /mapa/. A localização fica no aparelho: o navegador só baixa os arquivos de pontos das
// células H3 em volta (public/dados/vivo/pontos/<célula>.json), que são iguais para todo mundo.
//
// Só fatos medidos, nunca minutos de espera: pontos que faltam e distância pelo traçado oficial,
// mais a idade do sinal. A distância até o ponto é em linha reta, e o painel diz isso.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  Alert02Icon,
  Cancel01Icon,
  Location01Icon,
  Home01Icon,
  Briefcase01Icon,
} from '@hugeicons/core-free-icons';
import { gridDisk, latLngToCell } from 'h3-js';
import { decodificarPolilinha, textoIdade } from '../../lib/mapa-vivo.js';
import {
  ANEL_H3,
  LIMITE_PONTO_PERTO_M,
  RESOLUCAO_H3,
  chegadasAoPonto,
  distanciaReta,
  ehNavegadorInterno,
  lerLugares,
  posicoesDosPontos,
  prepararTracado,
  salvarLugar,
  textoDistancia,
  textoErroLocalizacao,
  textoPontos,
} from '../../lib/mapa-pontos.js';

const MAX_PONTOS_PERTO = 5;
const LINHAS_INICIAIS = 4;

function Icone({ icone, tamanho = 18 }) {
  return <HugeiconsIcon icon={icone} size={tamanho} strokeWidth={1.8} aria-hidden="true" />;
}

const celulasCache = new Map(); // célula -> dados | null
async function carregarCelula(cel) {
  if (celulasCache.has(cel)) return celulasCache.get(cel);
  let dados = null;
  try {
    const r = await fetch(`/dados/vivo/pontos/${cel}.json`);
    if (r.ok) dados = await r.json();
  } catch {
    /* célula sem arquivo: não há pontos ali */
  }
  celulasCache.set(cel, dados);
  return dados;
}

const linhasCache = new Map(); // código -> { dados, porSentido: Map }
async function carregarLinha(codigo) {
  if (linhasCache.has(codigo)) return linhasCache.get(codigo);
  let item = null;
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

function LugarBotao({ rotulo, icone, salvo, onUsar }) {
  return (
    <button type="button" className="mv-atalho" onClick={onUsar} aria-label={salvo ? `Usar ${rotulo}` : `${rotulo}: ainda não salvo. Toque para escolher.`}>
      <Icone icone={icone} tamanho={17} />
      <span>{rotulo}</span>
      {!salvo && <small>definir</small>}
    </button>
  );
}

export default function PertoDeMim({ vivo, deslocamentoS, ponto, aoPonto, aoMapa, voarPara, escolhaRef, cliquePontoRef, aoAbrirLinha, origemInicial }) {
  const [origem, setOrigem] = useState(null); // { lat, lon, fonte }
  const [geo, setGeo] = useState({ estado: 'ocioso', texto: '' });
  const [escolhendo, setEscolhendo] = useState(false);
  const [lugares, setLugares] = useState({ casa: null, trabalho: null });
  const [perto, setPerto] = useState(null); // lista de pontos em volta, ou null enquanto não busca
  const [buscando, setBuscando] = useState(false);
  const [pontoSel, setPontoSel] = useState(null);
  const [chegadas, setChegadas] = useState(null);
  const [verTodas, setVerTodas] = useState(false);
  const [aviso, setAviso] = useState('');
  const [mudando, setMudando] = useState(false); // com um ponto aberto, os atalhos ficam recolhidos
  const vivoRef = useRef(vivo);
  vivoRef.current = { vivo, deslocamentoS };

  useEffect(() => setLugares(lerLugares()), []);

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
      await Promise.all(codigos.map(carregarLinha));
      if (cancelado) return;
      const linhas = pontoSel.usos.map((u) => {
        const info = linhasCache.get(u.codigo);
        const sentido = info?.porSentido.get(u.sentido);
        const indiceAlvo = sentido ? sentido.ids.indexOf(pontoSel.id) : -1;
        const nome = info?.dados.nome ?? '';
        if (!sentido || indiceAlvo < 0) return { ...u, destino: sentido?.destino, nome, chegadas: [], semTracado: true };
        const iLinha = vivo.linhas.indexOf(u.codigo);
        const veiculos =
          iLinha < 0
            ? []
            : vivo.v
                .filter((x) => x[0] === iLinha && x[1] === u.sentido)
                .map((x) => ({ lat: x[2], lon: x[3], idade: x[5] + deslocamentoS, ordem: x[6] }));
        return {
          ...u,
          destino: sentido.destino,
          nome,
          chegadas: chegadasAoPonto({ tracado: sentido.tracado, alongPontos: sentido.along, indiceAlvo, veiculos }),
        };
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
    if (origem) features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [origem.lon, origem.lat] }, properties: { tipo: 'eu' } });
    for (const p of perto ?? []) {
      features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [p.lon, p.lat] }, properties: { tipo: 'ponto', id: p.id, cel: p.cel, nome: p.nome } });
    }
    if (pontoSel) features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [pontoSel.lon, pontoSel.lat] }, properties: { tipo: 'sel', id: pontoSel.id, cel: pontoSel.cel, nome: pontoSel.nome } });
    aoMapa({ type: 'FeatureCollection', features });
  }, [origem, perto, pontoSel, aoMapa]);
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
      setOrigem(o);
      setGeo({ estado: 'ocioso', texto: '' });
      setEscolhendo(false);
      escolhaRef.current = null;
      aoPonto(null);
      voarPara(o.lat, o.lon, 15.5);
    },
    [aoPonto, escolhaRef, voarPara],
  );

  // Origem vinda de fora (o centro de um bairro escolhido na busca): usada uma vez por pedido.
  const origemUsada = useRef(null);
  useEffect(() => {
    if (!origemInicial || origemUsada.current === origemInicial.em) return;
    origemUsada.current = origemInicial.em;
    usarOrigem({ lat: origemInicial.lat, lon: origemInicial.lon, fonte: origemInicial.fonte });
  }, [origemInicial, usarOrigem]);

  const pedirLocalizacao = () => {
    const interno = ehNavegadorInterno(navigator.userAgent);
    if (!navigator.geolocation) {
      setGeo({ estado: 'indisponivel', texto: textoErroLocalizacao(0, interno) });
      return;
    }
    setGeo({ estado: 'pedindo', texto: 'Procurando a sua localização…' });
    navigator.geolocation.getCurrentPosition(
      (pos) => usarOrigem({ lat: pos.coords.latitude, lon: pos.coords.longitude, fonte: 'gps' }),
      (erro) => setGeo({ estado: 'erro', texto: textoErroLocalizacao(erro.code, interno && erro.code === 1) }),
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 },
    );
  };

  const comecarEscolha = () => {
    setEscolhendo(true);
    escolhaRef.current = (lat, lon) => usarOrigem({ lat, lon, fonte: 'mapa' });
  };
  const cancelarEscolha = () => {
    setEscolhendo(false);
    escolhaRef.current = null;
  };

  const usarLugar = (nome) => {
    if (lugares[nome]) usarOrigem({ ...lugares[nome], fonte: nome });
    else {
      setAviso(`Para definir ${nome === 'casa' ? 'Casa' : 'Trabalho'}, escolha o lugar no mapa ou use a sua localização e toque em “Salvar como”.`);
      comecarEscolha();
    }
  };
  const guardar = (nome) => setLugares(salvarLugar(nome, origem));
  const esquecer = (nome) => setLugares(salvarLugar(nome, null));

  const visiveis = useMemo(() => (chegadas ? (verTodas ? chegadas : chegadas.slice(0, LINHAS_INICIAIS)) : []), [chegadas, verTodas]);
  const distanciaAoPonto = origem && pontoSel ? distanciaReta(origem.lat, origem.lon, pontoSel.lat, pontoSel.lon) : null;
  const rotuloOrigem = { gps: 'sua localização', mapa: 'o ponto que você escolheu no mapa', bairro: 'o centro do bairro escolhido', casa: 'Casa', trabalho: 'Trabalho' };

  return (
    <section className="mv-perto" aria-labelledby="mv-perto-titulo">
      <h2 id="mv-perto-titulo" className="mv-subtitulo">Chegando perto de você</h2>

      {pontoSel && (
        <div className="mv-ponto">
          <div className="mv-ponto__topo">
            <div>
              <h3>{pontoSel.nome}</h3>
              {distanciaAoPonto != null && (
                <p className="mv-nota">A {textoDistancia(distanciaAoPonto)} de você, em linha reta (não é o caminho a pé).</p>
              )}
            </div>
            <button type="button" className="mv-fechar" onClick={() => aoPonto(null)} aria-label="Fechar o ponto">
              <Icone icone={Cancel01Icon} />
            </button>
          </div>

          {!chegadas && <p className="mv-nota">Calculando os ônibus a caminho…</p>}
          {chegadas && (
            <>
              <ul className="mv-letreiro" aria-label="Ônibus a caminho deste ponto">
                {visiveis.map((l) => {
                  const c = l.chegadas[0];
                  return (
                    <li key={`${l.codigo}-${l.sentido}`} className="mv-letreiro__linha">
                      <button type="button" className="mv-letreiro__codigo" onClick={() => aoAbrirLinha(l.codigo, l.sentido)} aria-label={`Abrir a linha ${l.codigo} no mapa`}>
                        {l.codigo}
                      </button>
                      <div className="mv-letreiro__texto">
                        <span className="mv-letreiro__destino">{l.destino ? `rumo a ${l.destino}` : l.nome}</span>
                        {c ? (
                          <>
                            <span>
                              {textoPontos(c.pontosAteAqui)} · {textoDistancia(c.metros)} · sinal de há {textoIdade(c.idade)}
                            </span>
                            {c.ordem && <span className="mv-letreiro__veiculo">Veículo {c.ordem}</span>}
                            {l.chegadas.length > 1 && <span className="mv-letreiro__veiculo">Mais {l.chegadas.length - 1} atrás.</span>}
                          </>
                        ) : (
                          <span className="mv-letreiro__vazio">{l.semTracado ? 'Sem traçado para medir' : 'Nenhum ônibus a caminho no mapa agora'}</span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
              {chegadas.length > LINHAS_INICIAIS && (
                <button type="button" className="mv-botao mv-botao--claro" onClick={() => setVerTodas((v) => !v)} aria-expanded={verTodas}>
                  {verTodas ? 'Ver menos' : `Ver todas (${chegadas.length} linhas passam aqui)`}
                </button>
              )}
              <p className="mv-nota">
                “A 4 pontos daqui” conta as paradas da linha até este ponto, incluindo ele. A distância é a do trajeto oficial da linha (GTFS). O painel não estima minutos.
              </p>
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
      <div className="mv-atalhos" role="group" aria-label="Escolher o lugar">
        <button type="button" className="mv-atalho mv-atalho--principal" onClick={pedirLocalizacao} disabled={geo.estado === 'pedindo'}>
          <Icone icone={Location01Icon} tamanho={17} />
          <span>{geo.estado === 'pedindo' ? 'Procurando…' : 'Usar minha localização'}</span>
        </button>
        <LugarBotao rotulo="Casa" icone={Home01Icon} salvo={Boolean(lugares.casa)} onUsar={() => usarLugar('casa')} />
        <LugarBotao rotulo="Trabalho" icone={Briefcase01Icon} salvo={Boolean(lugares.trabalho)} onUsar={() => usarLugar('trabalho')} />
        <button type="button" className="mv-atalho" onClick={escolhendo ? cancelarEscolha : comecarEscolha} aria-pressed={escolhendo}>
          <span>{escolhendo ? 'Cancelar escolha' : 'Escolher no mapa'}</span>
        </button>
      </div>
      <p className="mv-nota">A localização e os atalhos ficam só neste aparelho; nada é enviado ao painel.</p>

      {escolhendo && (
        <p className="mv-aviso" role="status">
          <Icone icone={Location01Icon} />
          <span>Toque no mapa no lugar onde você está ou quer pegar o ônibus.</span>
        </p>
      )}
      {geo.texto && (
        <p className="mv-aviso" role={geo.estado === 'pedindo' ? 'status' : 'alert'}>
          <Icone icone={Alert02Icon} />
          <span>{geo.texto}</span>
          {geo.estado !== 'pedindo' && (
            <button type="button" onClick={comecarEscolha}>Escolher no mapa</button>
          )}
        </p>
      )}
      {aviso && (
        <p className="mv-aviso" role="status">
          <Icone icone={Alert02Icon} />
          <span>{aviso}</span>
        </p>
      )}

      {origem && (
        <div className="mv-lugar">
          <p className="mv-nota">Pontos em volta de {rotuloOrigem[origem.fonte]}.</p>
          {(origem.fonte === 'gps' || origem.fonte === 'mapa') && (
            <div className="mv-lugar__salvar">
              <span>Salvar como:</span>
              <button type="button" onClick={() => guardar('casa')}>Casa</button>
              <button type="button" onClick={() => guardar('trabalho')}>Trabalho</button>
            </div>
          )}
          {(origem.fonte === 'casa' || origem.fonte === 'trabalho') && (
            <button type="button" className="mv-lugar__esquecer" onClick={() => esquecer(origem.fonte)}>
              Esquecer {origem.fonte === 'casa' ? 'Casa' : 'Trabalho'}
            </button>
          )}
        </div>
      )}

      {buscando && <p className="mv-nota">Procurando pontos em volta…</p>}
      {perto && !pontoSel && (
        <>
          {perto.length === 0 ? (
            <p className="mv-nota">Nenhum ponto de ônibus a menos de {textoDistancia(LIMITE_PONTO_PERTO_M)} em linha reta, no cadastro de pontos da Prefeitura (GTFS).</p>
          ) : (
            <ul className="mv-pontos">
              {perto.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => escolher(p)}>
                    <strong>{p.nome}</strong>
                    <span>a {textoDistancia(p.dist)} em linha reta · {new Set(p.usos.map((u) => u.codigo)).size} linhas</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      </div>
    </section>
  );
}

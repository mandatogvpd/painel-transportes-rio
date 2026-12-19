// Busca da landing ("Como está a sua linha?"): a mesma busca de linhas do painel (SeletorLinhas). A lista (código, nome com os
// terminais e consórcio) vem de /dados/landing/indice.json, baixada quando o navegador está livre ou quando a pessoa chega no
// campo (o arquivo fica guardado pelo navegador entre as páginas).
//
// Sem `acoes` (páginas /linha/ e /linhas/), escolher uma linha abre a página dela. Com `acoes` (landing, Rodada B, 18/12/2026),
// a escolha mostra duas ações: "Ver no mapa ao vivo" (/mapa/?linha=) e "Ver como está a linha" (/linha/<código>/). Com 3 letras
// ou mais, a busca também acha pontos de ônibus e estações (índices baixados só nessa hora) e leva direto ao mapa naquele lugar.
import { useEffect, useMemo, useRef, useState } from 'react';
import SeletorLinhas from './SeletorLinhas';
import { buscarPontos } from '../../lib/mapa-busca-pontos.js';
import { NOMES_DO_MODO, indexarEstacoes } from '../../lib/mapa-camadas.js';

let promessa = null;

function carregarIndice() {
  promessa ??= fetch('/dados/landing/indice.json')
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(d =>
      d.linhas
        .map(([codigo, nome, consorcio]) => ({
          valor: codigo,
          rotulo: codigo,
          nome,
          detalhe: [nome, consorcio].filter(Boolean).join(' · ')
        }))
        .sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR', { numeric: true }))
    )
    .catch(erro => {
      promessa = null; // permite tentar de novo
      throw erro;
    });
  return promessa;
}

// Pontos e estações: só quando a pessoa digita 3 letras ou mais (o índice de pontos é maior que o de linhas).
let promessaLugares = null;
function carregarLugares() {
  const json = url => fetch(url).then(r => (r.ok ? r.json() : null)).catch(() => null);
  promessaLugares ??= Promise.all([json('/dados/vivo/pontos-busca.json'), json('/dados/vivo/trilhos.json')]).then(([pontos, trilhos]) => ({
    pontos,
    estacoes: indexarEstacoes(trilhos)
  }));
  return promessaLugares;
}
const semAcento = t => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Opções extras da busca: até 5 pontos de ônibus e 4 estações cujo nome casa com o texto. Valor "p:<id>|<célula>" ou "e:<nome>". */
export function opcoesDeLugares(lugares, texto) {
  const q = semAcento(texto).trim();
  if (!lugares || q.length < 3) return [];
  const vistas = new Set();
  const estacoes = [];
  for (const e of lugares.estacoes ?? []) {
    const k = `${e.nome}|${e.modo}`;
    if (vistas.has(k) || !semAcento(e.nome).includes(q)) continue;
    vistas.add(k);
    estacoes.push({ valor: `e:${e.nome}`, rotulo: e.nome, detalhe: `Estação · ${NOMES_DO_MODO[e.modo] ?? e.modo} · abrir no mapa` });
    if (estacoes.length >= 4) break;
  }
  const pontos = buscarPontos(lugares.pontos, texto, 5).map(p => ({
    valor: `p:${p.id}|${p.cel}`,
    rotulo: p.nome,
    detalhe: `Ponto de ônibus${p.bairro ? ` · ${p.bairro}` : ''} · abrir no mapa`
  }));
  return [...estacoes, ...pontos];
}

/** Endereço do mapa para uma opção de lugar (ponto ou estação), ou null se for uma linha. */
export function enderecoDoLugar(valor) {
  if (valor.startsWith('p:')) {
    const [id, cel] = valor.slice(2).split('|');
    return `/mapa/?ponto=${encodeURIComponent(id)}&cel=${encodeURIComponent(cel)}`;
  }
  if (valor.startsWith('e:')) return `/mapa/?estacao=${encodeURIComponent(valor.slice(2))}`;
  return null;
}

const FRASES = {
  esperando: 'Carregando as linhas…',
  carregando: 'Carregando as linhas…',
  pronta: 'Nenhuma linha encontrada. Confira o número no letreiro do ônibus.',
  erro: 'Não deu para carregar as linhas. Confira a internet e tente de novo.'
};

export default function BuscaLinha({ rotulo = 'Número ou nome da linha', exemplo = 'Digite o número ou o nome da linha', acoes = false }) {
  const [opcoes, setOpcoes] = useState([]);
  const [situacao, setSituacao] = useState('esperando');
  const situacaoAtual = useRef('esperando');
  const [lugares, setLugares] = useState(null);
  const [texto, setTexto] = useState('');
  const [escolhida, setEscolhida] = useState(null);
  const primeiraAcao = useRef(null);

  const carregar = () => {
    if (situacaoAtual.current === 'carregando' || situacaoAtual.current === 'pronta') return;
    situacaoAtual.current = 'carregando';
    setSituacao('carregando');
    carregarIndice()
      .then(lista => {
        situacaoAtual.current = 'pronta';
        setOpcoes(lista);
        setSituacao('pronta');
      })
      .catch(() => {
        situacaoAtual.current = 'erro';
        setSituacao('erro');
      });
  };

  useEffect(() => {
    // Adianta o download quando o navegador estiver livre (a pessoa costuma ir direto ao campo).
    if ('requestIdleCallback' in window) {
      const id = window.requestIdleCallback(carregar, { timeout: 2500 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(carregar, 1200);
    return () => window.clearTimeout(id);
  }, []);

  useEffect(() => {
    if (escolhida) primeiraAcao.current?.focus();
  }, [escolhida]);

  const todas = useMemo(() => (acoes ? [...opcoes, ...opcoesDeLugares(lugares, texto)] : opcoes), [acoes, opcoes, lugares, texto]);
  const aoDigitar = valor => {
    setTexto(valor);
    if (acoes && semAcento(valor).trim().length >= 3 && !lugares) carregarLugares().then(setLugares);
  };

  return (
    <div className="busca-linha" onFocusCapture={carregar} onPointerEnter={carregar}>
      <SeletorLinhas
        opcoes={todas}
        escolhidas={[]}
        maximo={1}
        rotulo={rotulo}
        exemplo={acoes ? 'Linha, ponto de ônibus ou estação' : exemplo}
        vazio={FRASES[situacao]}
        aoDigitar={aoDigitar}
        aoMudar={valores => {
          const v = valores[0];
          if (!v) return;
          const lugar = enderecoDoLugar(v);
          if (lugar) window.location.assign(lugar);
          else if (acoes) setEscolhida(opcoes.find(o => o.valor === v) ?? { valor: v, rotulo: v });
          else window.location.assign(`/linha/${encodeURIComponent(v)}/`);
        }}
      />
      {acoes && escolhida && (
        <div className="busca-linha__acoes" role="group" aria-label={`Linha ${escolhida.rotulo}: o que você quer ver?`}>
          <p className="busca-linha__escolhida">
            <strong>{escolhida.rotulo}</strong>
            {escolhida.nome && <span>{escolhida.nome}</span>}
          </p>
          <a ref={primeiraAcao} className="busca-linha__acao busca-linha__acao--mapa" href={`/mapa/?linha=${encodeURIComponent(escolhida.valor)}`}>
            Ver no mapa ao vivo
          </a>
          <a className="busca-linha__acao" href={`/linha/${encodeURIComponent(escolhida.valor)}/`}>
            Ver como está a linha
          </a>
          <button type="button" className="busca-linha__trocar" onClick={() => setEscolhida(null)}>
            Trocar de linha
          </button>
        </div>
      )}
    </div>
  );
}
